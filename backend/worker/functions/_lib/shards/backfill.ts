/**
 * Moving a group's existing rows from Supabase to its own shards.
 *
 * The app keeps reading Supabase (read "old") with dualWrite on, so every new
 * write already lands on both sides; this copies what was there before, one
 * page per call, parents before children, as upserts (safe to run again).
 * Then verify compares the two sides, and repair re-copies the rows that
 * differ (a row changed while its page was being copied).
 *
 * Driven by POST /api/admin/database (actions shard_copy, shard_verify,
 * shard_repair) — backend/scripts/shard-move.sh loops it.
 */
import { q, shardSide, type DbEnv } from '../db';
import { HASH_KEY, shardMap, type MovableGroup } from './config';

/** Copy order (a parent table before the tables that point to it) and a total order to page by. */
export const COPY_PLAN: Record<MovableGroup, ReadonlyArray<{ table: string; order: string }>> = {
  ai: [
    { table: 'ai_projects', order: 'id.asc' },
    { table: 'ai_conversations', order: 'created_at.asc,id.asc' },
    // A reply is younger than the message it answers, so parents come first.
    { table: 'ai_messages', order: 'created_at.asc,id.asc' },
    { table: 'ai_attachments', order: 'created_at.asc,id.asc' },
    { table: 'ai_shares', order: 'id.asc' },
    { table: 'ai_memories', order: 'id.asc' },
    { table: 'ai_memory_prefs', order: 'account_id.asc' },
    { table: 'ai_feedback', order: 'message_id.asc,account_id.asc' },
    { table: 'ai_connectors', order: 'id.asc' },
    { table: 'ai_skills', order: 'id.asc' },
    { table: 'ai_daily_usage', order: 'day.asc,kind.asc' },
  ],
  blobs: [
    { table: 'account_backups', order: 'account_id.asc' },
    { table: 'shared_playlists', order: 'id.asc' },
  ],
};

export const isGroup = (v: unknown): v is MovableGroup => v === 'ai' || v === 'blobs';

/** Why the copy may not run now, or null. */
export function copyRefusal(env: DbEnv, group: MovableGroup): string | null {
  const map = shardMap(env);
  if (typeof map === 'string') return map;
  const g = map?.groups[group];
  if (!g) return `SHARD_MAP has no "${group}" group`;
  // Copying old → new is only right while old is the live copy and new writes reach both.
  if (g.read !== 'old') return `group "${group}" already reads "new": copying would overwrite newer rows`;
  if (!g.dualWrite) return `turn on dualWrite for "${group}" first, or rows written during the copy are lost`;
  return null;
}

export interface CopyStep {
  table: string;
  offset: number;
  copied: number;
  /** Where the next call starts; null when the group is done. */
  next: { table: string; offset: number } | null;
}

export async function copyPage(env: DbEnv, group: MovableGroup, table: string | undefined, offset: number, limit: number): Promise<{ ok: true; step: CopyStep } | { ok: false; error: string }> {
  const plan = COPY_PLAN[group];
  const at = table ? plan.findIndex((p) => p.table === table) : 0;
  if (at < 0) return { ok: false, error: `${table} is not in the ${group} group` };
  const { table: t, order } = plan[at];
  const rows = await shardSide.selectOld<Record<string, unknown>>(env, t, q().raw(`order=${order}`).limit(limit).offset(offset));
  if (!rows.ok) return { ok: false, error: `read ${t}: ${rows.error}${rows.detail ? ` (${rows.detail})` : ''}` };
  if (rows.rows.length) {
    const put = await shardSide.upsert(env, t, rows.rows);
    if (!put.ok) return { ok: false, error: `write ${t} at ${offset}: ${put.error}${put.detail ? ` (${put.detail})` : ''}` };
  }
  const more = rows.rows.length === limit;
  const next = more ? { table: t, offset: offset + limit } : at + 1 < plan.length ? { table: plan[at + 1].table, offset: 0 } : null;
  return { ok: true, step: { table: t, offset, copied: rows.rows.length, next } };
}

export interface TableCheck {
  table: string;
  old: number | null;
  new: number | null;
  /** Keys whose version differs (or that are missing on one side): blobs only, at most 100. */
  differ?: string[];
}

/** Row counts on both sides; for the versioned blobs tables, every key's version too. */
export async function verifyGroup(env: DbEnv, group: MovableGroup): Promise<TableCheck[]> {
  const out: TableCheck[] = [];
  for (const { table } of COPY_PLAN[group]) {
    const [o, n] = await Promise.all([shardSide.countOld(env, table), shardSide.count(env, table)]);
    const check: TableCheck = { table, old: o.ok ? o.value : null, new: n.ok ? n.value : null };
    const key = HASH_KEY[table];
    if (group === 'blobs' && key) {
      const differ = await versionDiff(env, table, key);
      // A comparison that could not finish is not a match: the count says "unknown".
      if (differ) check.differ = differ;
      else check.old = null;
    }
    out.push(check);
  }
  return out;
}

/** Keys whose version is not the same on both sides; null when a side could not be read to the end. */
async function versionDiff(env: DbEnv, table: string, key: string): Promise<string[] | null> {
  const differ: string[] = [];
  const PAGE = 90; // D1 binds at most 100 values a statement, and the keys are bound
  for (let offset = 0; differ.length < 100; offset += PAGE) {
    const old = await shardSide.selectOld<Record<string, unknown>>(env, table, q().select(`${key},version`).raw(`order=${key}.asc`).limit(PAGE).offset(offset));
    if (!old.ok) return null;
    if (!old.rows.length) break;
    const keys = old.rows.map((r) => String(r[key]));
    const mine = await shardSide.select<Record<string, unknown>>(env, table, q().select(`${key},version`).in(key, keys));
    if (!mine.ok) return null;
    const have = new Map(mine.rows.map((r) => [String(r[key]), Number(r.version)]));
    for (const r of old.rows) if (have.get(String(r[key])) !== Number(r.version)) differ.push(String(r[key]));
    if (old.rows.length < PAGE) break;
  }
  return differ.slice(0, 100);
}

/** Copies these keys again from Supabase. */
export async function repairKeys(env: DbEnv, table: string, keys: string[]): Promise<{ ok: true; copied: number } | { ok: false; error: string }> {
  const key = HASH_KEY[table];
  if (!key) return { ok: false, error: `${table} has no key to repair by` };
  if (!keys.length || keys.length > 90) return { ok: false, error: 'give 1 to 90 keys at a time' };
  const rows = await shardSide.selectOld<Record<string, unknown>>(env, table, q().in(key, keys));
  if (!rows.ok) return { ok: false, error: `read ${table}: ${rows.error}` };
  if (rows.rows.length) {
    const put = await shardSide.upsert(env, table, rows.rows);
    if (!put.ok) return { ok: false, error: `write ${table}: ${put.error}${put.detail ? ` (${put.detail})` : ''}` };
  }
  return { ok: true, copied: rows.rows.length };
}

/** Both sides hold the same rows (and, for blobs, the same versions). */
export const sameOnBothSides = (t: TableCheck): boolean => t.old !== null && t.old === t.new && !t.differ?.length;

/**
 * The whole move of a group up to the switch: copy every page, compare, copy
 * again what changed meanwhile, compare again. `match` is true only when every
 * table is the same on both sides; nothing may read "new" before that.
 * Used by backend/scripts/shard-cli.ts on the API server.
 */
export async function moveGroup(env: DbEnv, group: MovableGroup, log: (line: string) => void = () => undefined): Promise<{ match: boolean; tables: TableCheck[]; error?: string }> {
  const refusal = copyRefusal(env, group);
  if (refusal) return { match: false, tables: [], error: refusal };
  const limit = group === 'blobs' ? 20 : 200;
  let at: CopyStep['next'] = { table: COPY_PLAN[group][0].table, offset: 0 };
  const copied = new Map<string, number>();
  while (at) {
    const r = await copyPage(env, group, at.table, at.offset, limit);
    if (!r.ok) return { match: false, tables: [], error: r.error };
    copied.set(r.step.table, (copied.get(r.step.table) ?? 0) + r.step.copied);
    if (r.step.next?.table !== r.step.table) log(`${r.step.table}: ${copied.get(r.step.table)} rows copied`);
    at = r.step.next;
  }
  let tables = await verifyGroup(env, group);
  // People keep using the app: a backup saved during the copy is copied once more.
  for (let round = 0; round < 3 && !tables.every(sameOnBothSides); round += 1) {
    for (const t of tables) {
      for (let i = 0; i < (t.differ?.length ?? 0); i += 90) {
        const r = await repairKeys(env, t.table, t.differ!.slice(i, i + 90));
        if (!r.ok) return { match: false, tables, error: r.error };
      }
    }
    tables = await verifyGroup(env, group);
  }
  return { match: tables.every(sameOnBothSides), tables };
}
