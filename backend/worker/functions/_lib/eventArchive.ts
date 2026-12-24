/**
 * Keeping `events` small (schema 31). Supabase's free plan allows 500 MB, and
 * raw usage events grow by more than 100 MB a week. So `events` holds only the last
 * RAW_DAYS India days; each older day, oldest first:
 *
 *   1. is copied raw to the archive (event_archive: a file on the server), a page of
 *      devices at a time;
 *   2. is counted there: the archive must hold exactly the day's rows;
 *   3. only then moves, in one transaction, to events_old, the compact
 *      history the console reads through events_all (events_compact()).
 *
 * If the archive does not answer, or holds another number of rows, nothing
 * leaves `events` and the next run starts that day again. Without an `archive`
 * group in SHARD_MAP nothing moves at all.
 *
 * Runs hourly as the event-archive job, and page after page by hand with
 * backend/scripts/events-archive.sh (POST /api/admin/database,
 * action events_archive).
 */
import { archiveGroup, databaseSizeOf, db, q, type DbEnv, type DbFail, type Value } from './db';
import { shardMap } from './shards/config';

/**
 * India days kept raw: three, the least events_compact() takes. It was 8
 * (7-day windows exact to the second) until 2026-12-19: on the free database
 * (0.5 GB of memory) 8 raw days made `events` 136 MB, the database swapped,
 * and the console's people pages took 20 to 70 seconds. Since schema 32 those
 * pages read activity_days, so the raw days only need to cover the days not
 * rolled up yet.
 */
export const RAW_DAYS = 3;
/** When the database fills up, fewer days stay raw (none below RAW_DAYS: three is the least events_compact() takes). */
const RAW_DAYS_WHEN_FULL: ReadonlyArray<{ share: number; days: number }> = [];
/** Devices per page of a day. */
const PAGE = 50;
/** Cloudflare D1 (the archive until 2026-12-24) takes at most 2 MB in one value. */
const PART_BYTES = 900_000;
/** A device without an id (some events) in the archive, where every row needs one. */
export const NO_DEVICE = '-';

export interface ArchivePage { day: string; listener_id: string; n: number; data: { songs: unknown[]; places: unknown[]; rows: unknown[] } }
export interface ArchiveRow { day: string; listener_id: string; part: number; n: number; data: unknown }

export interface ArchiveRun {
  /** off: SHARD_MAP names no archive. */
  state: 'off' | 'ok' | 'failed';
  /** Days moved in this run. */
  days: string[];
  events: number;
  rawDays: number;
  /** Another day is waiting. */
  more: boolean;
  error?: string;
}

/** How many days stay raw, from how full the database is (null: not known). */
export function rawDaysFor(share: number | null): number {
  return RAW_DAYS_WHEN_FULL.find((s) => share !== null && share >= s.share)?.days ?? RAW_DAYS;
}

/**
 * The archive rows of one device's day: one, or several when it sent more
 * than fits in one value. songs and places are in part 0 only.
 */
export function partsOf(p: ArchivePage): ArchiveRow[] {
  const base = { day: p.day, listener_id: p.listener_id || NO_DEVICE };
  const size = (v: unknown) => JSON.stringify(v).length;
  const chunks: unknown[][] = [[]];
  let used = 0;
  for (const row of p.data.rows) {
    const s = size(row) + 1;
    if (used + s > PART_BYTES && chunks[chunks.length - 1].length) { chunks.push([]); used = 0; }
    chunks[chunks.length - 1].push(row);
    used += s;
  }
  // A list of songs too long for one value is only possible from a script
  // flooding the app's address: the rows are kept, their songs are not
  // (events_old still has the song of every play).
  const head = size(p.data.songs) + size(p.data.places);
  const lists = head <= PART_BYTES ? { songs: p.data.songs, places: p.data.places } : { songs: [], places: [], dropped: true };
  return chunks.map((rows, part) => ({ ...base, part, n: rows.length, data: part === 0 ? { ...lists, rows } : { rows } }));
}

const why = (what: string, r: DbFail): string => `${what}: ${r.error}${r.detail ? ` (${r.detail})` : ''}`;

/** Copies one day raw to the archive. Answers the rows the archive holds, or the reason it failed. */
async function copyDay(env: DbEnv, day: string): Promise<{ ok: true; n: number } | { ok: false; error: string }> {
  // A copy a run left unfinished goes first, so the count below is this copy's.
  const clean = await db.remove(env, 'event_archive', q().eq('day', day), { timeoutMs: 30_000 });
  if (!clean.ok) return { ok: false, error: why('archive', clean) };
  let after: string | null = null;
  for (;;) {
    const page: Value<ArchivePage[]> = await db.rpc<ArchivePage[]>(env, 'events_archive_page', { p_day: day, p_after: after, p_limit: PAGE }, { timeoutMs: 30_000 });
    if (!page.ok) return { ok: false, error: why('read', page) };
    const devices: ArchivePage[] = Array.isArray(page.value) ? page.value : [];
    if (!devices.length) break;
    // Values are up to 1 MB each: a request carries a few, not the whole page.
    let batch: ArchiveRow[] = [];
    let bytes = 0;
    const flush = async (): Promise<DbFail | null> => {
      if (!batch.length) return null;
      const put = await db.insert(env, 'event_archive', batch, { timeoutMs: 30_000 });
      batch = [];
      bytes = 0;
      return put.ok ? null : put;
    };
    for (const row of devices.flatMap(partsOf)) {
      batch.push(row);
      bytes += JSON.stringify(row.data).length;
      if (bytes > 2 * PART_BYTES) {
        const failed = await flush();
        if (failed) return { ok: false, error: why('archive', failed) };
      }
    }
    const failed = await flush();
    if (failed) return { ok: false, error: why('archive', failed) };
    after = devices[devices.length - 1].listener_id;
    if (devices.length < PAGE) break;
  }
  const held = await db.select<{ n: number }>(env, 'event_archive', q().eq('day', day).select('n').order('listener_id').order('part').limit(20_000));
  if (!held.ok) return { ok: false, error: why('archive', held) };
  return { ok: true, n: held.rows.reduce((sum, r) => sum + Number(r.n), 0) };
}

/** Moves up to `maxDays` finished days out of `events`. Never throws. */
export async function runEventArchive(env: DbEnv, maxDays = 1): Promise<ArchiveRun> {
  const out: ArchiveRun = { state: 'ok', days: [], events: 0, rawDays: RAW_DAYS, more: false };
  const failed = (error: string): ArchiveRun => ({ ...out, state: 'failed', error });
  const map = shardMap(env);
  if (typeof map === 'string') return failed(map);
  if (!archiveGroup(env)) return { ...out, state: 'off' };
  const size = await db.rpc<unknown>(env, 'db_size');
  const known = size.ok ? databaseSizeOf(size.value) : null;
  out.rawDays = rawDaysFor(known ? known.bytes / known.allowanceBytes : null);
  for (;;) {
    const next = await db.rpc<{ day: string; events: number; archive: number } | null>(env, 'events_next_day', { p_keep_days: out.rawDays }, { timeoutMs: 20_000 });
    if (!next.ok) return failed(why('read', next));
    if (!next.value) return out;
    if (out.days.length >= maxDays) return { ...out, more: true };
    const { day, archive } = next.value;
    const copy = await copyDay(env, day);
    if (!copy.ok) return failed(`${day}: ${copy.error}`);
    if (copy.n !== archive) return failed(`${day}: the archive holds ${copy.n} of ${archive} events`);
    const moved = await db.rpc<{ moved: number; reason?: string }>(env, 'events_compact', { p_day: day, p_archived: archive }, { timeoutMs: 60_000 });
    if (!moved.ok) return failed(`${day}: ${why('move', moved)}`);
    if (!moved.value?.moved) return failed(`${day}: not moved (${moved.value?.reason ?? 'no answer'})`);
    out.days.push(day);
    out.events += moved.value.moved;
  }
}

/** Deletes the archive's days older than the retention period (the day the period ends in goes whole). */
export async function purgeArchive(env: DbEnv, keepDays: number, now = Date.now()): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!archiveGroup(env)) return { ok: true };
  const cut = new Date(now - keepDays * 86_400_000 + 330 * 60_000).toISOString().slice(0, 10); // the India day it was then
  const r = await db.remove(env, 'event_archive', q().lt('day', cut), { timeoutMs: 30_000 });
  return r.ok ? { ok: true } : { ok: false, error: why('archive', r) };
}
