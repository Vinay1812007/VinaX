/**
 * VinaX AI — skills (README.md (VinaX AI) "Skills"): instructions for one
 * kind of task, used for a reply when the request calls for it.
 *
 *   builtin.ts  the skills that come with VinaX
 *   store.ts    the listener's own skills (ai_skills, schema 29)
 */
export * from './builtin';
export * from './store';

import type { DbEnv } from '../../db';
import { isUuid } from '../store';
import { builtinSkill } from './builtin';
import { getSkill } from './store';

/** The skill a reply uses, as the prompt and the reply's tool list see it. */
export interface ActiveSkill {
  id: string;
  name: string;
  instructions: string;
  /** The listener wrote it (their instructions are marked as theirs). */
  custom: boolean;
}

/** The id a chat request names: a built-in id or a uuid, or null. */
export function cleanSkillId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const id = raw.trim();
  if (builtinSkill(id) || isUuid(id)) return id;
  return null;
}

/**
 * The skill for this reply: a built-in one (unless the listener switched it
 * off, `off`), or one of the listener's own that is switched on. Null when
 * the id is unknown, someone else's, off, or the database does not answer
 * (the reply then goes without a skill).
 */
export async function activeSkill(env: DbEnv, accountId: string, id: string | null, off: readonly string[] = []): Promise<ActiveSkill | null> {
  if (!id) return null;
  const b = builtinSkill(id);
  if (b) return off.includes(b.id) ? null : { id: b.id, name: b.name, instructions: b.instructions, custom: false };
  if (!isUuid(id)) return null;
  const r = await getSkill(env, accountId, id);
  if (!r.ok || !r.value || !r.value.enabled) return null;
  return { id: r.value.id, name: r.value.name, instructions: r.value.instructions, custom: true };
}
