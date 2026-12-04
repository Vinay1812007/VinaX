/**
 * VinaX AI — one of the listener's skills.
 *
 *   PATCH  /api/ai/skills/:id { name?, description?, instructions?, triggers?, enabled? } → 200 { skill }
 *   DELETE /api/ai/skills/:id → 200 { ok: true }
 *   → 400 bad_request | bad_name | bad_description | bad_instructions · 401 signed_out · 404 not_found · 409 duplicate · 429 · 503
 */
import { CORS, json } from '../../../_lib/authShared';
import { readJsonCapped } from '../../../_lib/body';
import { deleteSkill, getSkill, listSkills, publicSkill, updateSkill } from '../../../_lib/ai/skills';
import { isUuid } from '../../../_lib/ai/store';
import type { AiEnv } from '../../../_lib/ai/types';
import { readSkillFields, skillGate } from '../skills';

interface Ctx { request: Request; env: AiEnv; params?: { id?: string } }

export const onRequestOptions = async (): Promise<Response> => new Response(null, { status: 204, headers: { ...CORS, 'access-control-allow-methods': 'PATCH, DELETE, OPTIONS' } });

export const onRequestPatch = async (ctx: Ctx): Promise<Response> => {
  const g = await skillGate(ctx, true);
  if (g instanceof Response) return g;
  const id = ctx.params?.id;
  if (!isUuid(id)) return json({ error: 'not_found' }, 404);
  const read = await readJsonCapped<Record<string, unknown> | null>(ctx.request, 64_000);
  if (!read.ok || !read.value || typeof read.value !== 'object' || Array.isArray(read.value)) return json({ error: 'bad_request' }, 400);
  const fields = readSkillFields(read.value, true);
  if ('error' in fields) return json({ error: fields.error }, 400);
  if (!Object.keys(fields).length) return json({ error: 'bad_request' }, 400);
  const current = await getSkill(ctx.env, g.sub, id);
  if (!current.ok) return json({ error: 'unavailable' }, 503);
  if (!current.value) return json({ error: 'not_found' }, 404);
  if (fields.name && fields.name.toLowerCase() !== current.value.name.toLowerCase()) {
    const all = await listSkills(ctx.env, g.sub);
    if (!all.ok) return json({ error: 'unavailable' }, 503);
    if (all.rows.some((r) => r.id !== id && r.name.toLowerCase() === fields.name!.toLowerCase())) return json({ error: 'duplicate' }, 409);
  }
  const saved = await updateSkill(ctx.env, g.sub, id, fields);
  if (!saved.ok) return json({ error: 'unavailable' }, 503);
  return json({ skill: publicSkill(saved.rows[0] ?? { ...current.value, ...fields }) });
};

export const onRequestDelete = async (ctx: Ctx): Promise<Response> => {
  const g = await skillGate(ctx, true);
  if (g instanceof Response) return g;
  const id = ctx.params?.id;
  if (!isUuid(id)) return json({ error: 'not_found' }, 404);
  const gone = await deleteSkill(ctx.env, g.sub, id);
  if (!gone.ok) return json({ error: 'unavailable' }, 503);
  if (!gone.rows.length) return json({ error: 'not_found' }, 404);
  return json({ ok: true });
};
