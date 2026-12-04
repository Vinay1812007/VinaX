/**
 * VinaX AI — the listener's own skills (schema version 29, `ai_skills`):
 * made in Settings → Capabilities → Skills, by hand or from a SKILL.md
 * file. A skill is a name, a one-line description, optional trigger words
 * and the instructions VinaX AI follows when it is used.
 */
import { db, q, type DbEnv, type Rows, type Value } from '../../db';

export interface SkillRow {
  id: string;
  account_id: string;
  name: string;
  description: string;
  /** Comma-separated words or phrases that make the page pick the skill. */
  triggers: string;
  instructions: string;
  enabled: boolean;
  created_at: string;
  updated_at: string;
}

export const SKILL_COLS = 'id,account_id,name,description,triggers,instructions,enabled,created_at,updated_at';
export const SKILL_LIMITS = Object.freeze({ name: 64, description: 300, triggers: 500, instructions: 20_000, perAccount: 30 });

// eslint-disable-next-line no-control-regex
const oneLine = (v: unknown, max: number): string => (typeof v === 'string' ? v.replace(/[\u0000-\u001F\u007F<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');

export const cleanSkillName = (v: unknown): string => oneLine(v, SKILL_LIMITS.name);
export const cleanSkillDescription = (v: unknown): string => oneLine(v, SKILL_LIMITS.description);

/** Trigger phrases: lower case, comma-separated, each 2–60 characters, at most 20. */
export function cleanTriggers(v: unknown): string {
  const raw = Array.isArray(v) ? v.join(',') : typeof v === 'string' ? v : '';
  const out: string[] = [];
  for (const part of raw.split(/[,\n]/)) {
    const t = oneLine(part, 60).toLowerCase();
    if (t.length < 2 || out.includes(t)) continue;
    out.push(t);
    if (out.length >= 20) break;
  }
  return out.join(', ').slice(0, SKILL_LIMITS.triggers);
}

/** Instructions: control characters out (tabs and new lines stay), capped. */
export function cleanInstructions(v: unknown): string {
  if (typeof v !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  return v.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, SKILL_LIMITS.instructions);
}

export function listSkills(env: DbEnv, accountId: string): Promise<Rows<SkillRow>> {
  return db.select<SkillRow>(env, 'ai_skills', q().eq('account_id', accountId).select(SKILL_COLS).order('created_at'));
}

export function getSkill(env: DbEnv, accountId: string, id: string): Promise<Value<SkillRow | null>> {
  return db.one<SkillRow>(env, 'ai_skills', q().eq('account_id', accountId).eq('id', id).select(SKILL_COLS));
}

export function updateSkill(env: DbEnv, accountId: string, id: string, patch: Partial<Pick<SkillRow, 'name' | 'description' | 'triggers' | 'instructions' | 'enabled'>>): Promise<Rows<SkillRow>> {
  return db.update<SkillRow>(env, 'ai_skills', q().eq('account_id', accountId).eq('id', id), { ...patch, updated_at: new Date().toISOString() }, { returning: true });
}

export function deleteSkill(env: DbEnv, accountId: string, id: string): Promise<Rows<SkillRow>> {
  return db.remove<SkillRow>(env, 'ai_skills', q().eq('account_id', accountId).eq('id', id), { returning: true });
}

/** What the page is sent (no account id). */
export const publicSkill = (r: SkillRow): Record<string, unknown> => ({
  id: r.id,
  name: r.name,
  description: r.description,
  triggers: r.triggers ? r.triggers.split(',').map((t) => t.trim()).filter(Boolean) : [],
  instructions: r.instructions,
  enabled: r.enabled,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});
