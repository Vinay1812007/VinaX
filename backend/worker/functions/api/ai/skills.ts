/**
 * VinaX AI — skills (skills/, schema 29).
 *
 *   GET  /api/ai/skills
 *        → 200 { max, builtin: [{ id, name, description, triggers }], items: [{ id, name, description, triggers, instructions, enabled, createdAt, updatedAt }] }
 *   POST /api/ai/skills { name, description, instructions, triggers?: string | string[] }
 *        → 201 { skill }
 *        → 400 bad_request | bad_name | bad_description | bad_instructions · 409 too_many | duplicate
 *   Both: 401 signed_out · 429 rate_limited · 503 unavailable
 *
 * Which built-in skills are on is the listener's choice on each device
 * (the page sends the ones switched off with each message).
 */
import { bearer, readSession } from '../../_lib/googleAuth';
import { CORS, json } from '../../_lib/authShared';
import { readJsonCapped } from '../../_lib/body';
import { rateLimitAsync } from '../../_lib/ratelimit';
import { db, dbConfigured } from '../../_lib/db';
import { BUILTIN_SKILLS, SKILL_LIMITS, cleanInstructions, cleanSkillDescription, cleanSkillName, cleanTriggers, listSkills, publicSkill, type SkillRow } from '../../_lib/ai/skills';
import type { AiEnv } from '../../_lib/ai/types';

interface Ctx { request: Request; env: AiEnv }

export const onRequestOptions = async (): Promise<Response> => new Response(null, { status: 204, headers: { ...CORS, 'access-control-allow-methods': 'GET, POST, OPTIONS' } });

/** The signed-in account, or the refusal. */
export async function skillGate(ctx: Ctx, write: boolean): Promise<{ sub: string } | Response> {
  const limited = await rateLimitAsync(ctx.request, write ? 'ai-skills-write' : 'ai-skills', write ? { capacity: 20, refillPerMinute: 20 } : { capacity: 30, refillPerMinute: 30 }, ctx.env);
  if (limited) return limited;
  const sub = await readSession(ctx.env, bearer(ctx.request));
  if (!sub) return json({ error: 'signed_out' }, 401);
  if (!dbConfigured(ctx.env)) return json({ error: 'unavailable' }, 503);
  return { sub };
}

/** A skill's fields from a request body; `partial` leaves out what was not sent. */
export function readSkillFields(v: Record<string, unknown>, partial: boolean): Partial<Pick<SkillRow, 'name' | 'description' | 'triggers' | 'instructions' | 'enabled'>> | { error: string } {
  const out: Partial<Pick<SkillRow, 'name' | 'description' | 'triggers' | 'instructions' | 'enabled'>> = {};
  if (!partial || 'name' in v) { const name = cleanSkillName(v.name); if (!name) return { error: 'bad_name' }; out.name = name; }
  if (!partial || 'description' in v) { const d = cleanSkillDescription(v.description); if (!d) return { error: 'bad_description' }; out.description = d; }
  if (!partial || 'instructions' in v) { const ins = cleanInstructions(v.instructions); if (!ins) return { error: 'bad_instructions' }; out.instructions = ins; }
  if (!partial || 'triggers' in v) out.triggers = cleanTriggers(v.triggers);
  if ('enabled' in v) { if (typeof v.enabled !== 'boolean') return { error: 'bad_request' }; out.enabled = v.enabled; }
  return out;
}

export const onRequestGet = async (ctx: Ctx): Promise<Response> => {
  const g = await skillGate(ctx, false);
  if (g instanceof Response) return g;
  const rows = await listSkills(ctx.env, g.sub);
  if (!rows.ok) return json({ error: 'unavailable' }, 503);
  return json({
    max: SKILL_LIMITS.perAccount,
    limits: { name: SKILL_LIMITS.name, description: SKILL_LIMITS.description, instructions: SKILL_LIMITS.instructions },
    builtin: BUILTIN_SKILLS.map((s) => ({ id: s.id, name: s.name, description: s.description, triggers: s.triggers })),
    items: rows.rows.map(publicSkill),
  });
};

export const onRequestPost = async (ctx: Ctx): Promise<Response> => {
  const g = await skillGate(ctx, true);
  if (g instanceof Response) return g;
  const read = await readJsonCapped<Record<string, unknown> | null>(ctx.request, 64_000);
  if (!read.ok || !read.value || typeof read.value !== 'object' || Array.isArray(read.value)) return json({ error: 'bad_request' }, 400);
  const fields = readSkillFields(read.value, false);
  if ('error' in fields) return json({ error: fields.error }, 400);
  const have = await listSkills(ctx.env, g.sub);
  if (!have.ok) return json({ error: 'unavailable' }, 503);
  if (have.rows.length >= SKILL_LIMITS.perAccount) return json({ error: 'too_many', max: SKILL_LIMITS.perAccount }, 409);
  if (have.rows.some((r) => r.name.toLowerCase() === fields.name!.toLowerCase())) return json({ error: 'duplicate' }, 409);
  const now = new Date().toISOString();
  const row: SkillRow = {
    id: crypto.randomUUID(), account_id: g.sub, name: fields.name!, description: fields.description!, triggers: fields.triggers ?? '',
    instructions: fields.instructions!, enabled: fields.enabled ?? true, created_at: now, updated_at: now,
  };
  const made = await db.insert<SkillRow>(ctx.env, 'ai_skills', row, { returning: true });
  if (!made.ok) return made.code === '23503' ? json({ error: 'signed_out' }, 401) : json({ error: 'unavailable' }, 503);
  return json({ skill: publicSkill(made.rows[0] ?? row) }, 201);
};
