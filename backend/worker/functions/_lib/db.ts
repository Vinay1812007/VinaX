/**
 * The Worker's database client — PostgREST over fetch, service-role key.
 *
 * One small surface, every call answers a result object and never throws:
 *
 *   const r = await db.select<Row>(env, 'listeners', q().eq('platform', 'web').order('last_seen', 'desc').limit(50));
 *   if (!r.ok) return dbFailure(r);            // r.error names why
 *   r.rows                                      // typed rows
 *
 *   db.insert / db.upsert / db.update / db.remove / db.count / db.rpc
 *
 * Every request carries a deadline (DB_TIMEOUT_MS) that covers the whole
 * exchange, so a stalled database can never hold a route open. Reads that ask
 * for more than one page (PostgREST answers at most 1000 rows per request)
 * are paged transparently.
 *
 * The key is read from env and never leaves the Worker. Row-level security is
 * forced on every table with no policy, so this key is the only way in.
 *
 * Shards: with SHARD_MAP set, the blobs tables (account_backups,
 * shared_playlists: Turso) and the event archive (event_archive:
 * Cloudflare D1) are answered by their own databases, the
 * same API for the caller. See shards/config.ts and README.md (Database).
 */

import { ACCOUNT_COLUMN, GROUP_TABLES, groupOf, shardMap, type Group, type GroupName } from './shards/config';
import { callGroup, type CallOpts, type Deps } from './shards/route';
import { sqliteBytes } from './shards/sqlite';
import { breakerFor, isDownStatus } from './breaker';

export interface DbEnv {
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  /**
   * A PostgREST of our own in front of another Postgres (the tables live on
   * Aiven since 2026-12; Supabase keeps Storage and Realtime). The full base
   * URL, without Supabase's /rest/v1 prefix, and a JWT whose role claim is
   * service_role. When both are set they win over the Supabase pair.
   */
  DB_REST_URL?: string;
  DB_REST_KEY?: string;
  /**
   * Which free database holds which group of tables (JSON; see
   * shards/config.ts). Unset: every table is on the pair above.
   */
  SHARD_MAP?: string;
}

/** Deadline for one request, connect to last byte. */
export const DB_TIMEOUT_MS = 8_000;
/**
 * The size the hosting plan allows the whole database (Supabase free: 500 MB,
 * counted the way `pg_database_size` counts). The Dashboard warns from
 * DB_SIZE_WARN_SHARE of it; at or over it the host may stop saving new data.
 */
export const DB_SIZE_ALLOWANCE_BYTES = 500 * 1024 * 1024;
export const DB_SIZE_WARN_SHARE = 0.8;
/** How big the database is against what the plan allows, and whether it refuses writes. */
export interface DatabaseSize { bytes: number; allowanceBytes: number; readOnly: boolean }
/** db_size()'s answer (schema 30) as a DatabaseSize, or null when it is not one (an older database, a failed call). */
export function databaseSizeOf(v: unknown, allowanceBytes = DB_SIZE_ALLOWANCE_BYTES): DatabaseSize | null {
  const o = v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  const bytes = Number(o?.bytes);
  if (!o || !Number.isFinite(bytes) || bytes <= 0) return null;
  return { bytes, allowanceBytes, readOnly: o.readOnly === true };
}
/** PostgREST's default `max-rows`: a bigger limit is cut to this per request. */
export const DB_PAGE_ROWS = 1000;
/** Pages one read may take (subrequest budget). */
const MAX_PAGES = 20;

/**
 * Why a call failed:
 *   not_configured — neither DB_REST_URL + DB_REST_KEY nor SUPABASE_URL + the key is set
 *   unauthorized   — the database refused the key (401/403)
 *   not_found      — table or function missing (404): schema.sql not applied
 *   conflict       — a unique constraint refused the write (409)
 *   bad_request    — the query or payload was refused (other 4xx)
 *   unavailable    — 5xx, network failure, bad body, or the deadline passed; with code
 *                    `circuit_open`, the request was never sent (_lib/breaker.ts)
 */
export type DbError = 'not_configured' | 'unauthorized' | 'not_found' | 'conflict' | 'bad_request' | 'unavailable';

export interface DbFail {
  ok: false;
  error: DbError;
  status: number | null;
  /** PostgREST's own code when it sent one (PGRST204 = unknown column, 23505 = unique violation…). */
  code: string | null;
  /** A short, safe description for logs; never the key. */
  detail: string | null;
}
export type Rows<T> = { ok: true; rows: T[] } | (DbFail & { rows: [] });
export type Value<T> = { ok: true; value: T } | DbFail;

function ownRest(env: DbEnv): boolean {
  return !!(env.DB_REST_URL?.trim() && env.DB_REST_KEY?.trim());
}

export function dbConfigured(env: DbEnv): boolean {
  return ownRest(env) || !!(env.SUPABASE_URL?.trim() && env.SUPABASE_SERVICE_ROLE_KEY?.trim());
}

/** The JSON error code a route answers with for a failed database call. */
export function dbErrorCode(error: DbError): string {
  return `db_${error}`;
}

function errorFromStatus(status: number): DbError {
  if (status === 401 || status === 403) return 'unauthorized';
  if (status === 404) return 'not_found';
  if (status === 409) return 'conflict';
  if (status >= 400 && status < 500) return 'bad_request';
  return 'unavailable';
}

const fail = (error: DbError, status: number | null = null, code: string | null = null, detail: string | null = null): DbFail => ({
  ok: false, error, status, code, detail,
});

// ----------------------------------------------------------------- queries

/**
 * PostgREST filter builder. Values are encoded, so a listener's name with
 * a comma or an ampersand can never change the query.
 *
 *   q().eq('kind', 'play').gte('at', iso).select('id,at').order('at', 'desc').limit(100)
 *   q().or(`name.ilike.*${like(text)}*`, `handle.ilike.*${like(text)}*`)
 */
export class Query {
  private parts: string[] = [];
  private add(col: string, op: string, v: unknown): this {
    this.parts.push(`${col}=${op}.${encodeURIComponent(String(v))}`);
    return this;
  }
  eq(col: string, v: unknown): this { return this.add(col, 'eq', v); }
  neq(col: string, v: unknown): this { return this.add(col, 'neq', v); }
  gt(col: string, v: unknown): this { return this.add(col, 'gt', v); }
  gte(col: string, v: unknown): this { return this.add(col, 'gte', v); }
  lt(col: string, v: unknown): this { return this.add(col, 'lt', v); }
  lte(col: string, v: unknown): this { return this.add(col, 'lte', v); }
  /** Case-insensitive pattern; use `like()` to escape the text and `*` as the wildcard. */
  ilike(col: string, pattern: string): this { return this.add(col, 'ilike', pattern); }
  is(col: string, v: 'null' | 'true' | 'false'): this { return this.add(col, 'is', v); }
  not(col: string, op: string, v: unknown): this { this.parts.push(`${col}=not.${op}.${encodeURIComponent(String(v))}`); return this; }
  in(col: string, values: Array<string | number>): this {
    this.parts.push(`${col}=in.(${values.map((v) => encodeURIComponent(quoteValue(String(v)))).join(',')})`);
    return this;
  }
  /**
   * Disjunction of conditions, each `col.op.value`. The value part is sent as
   * a PostgREST quoted string, so commas, parentheses and quotes in a
   * listener's search text can never break out of the list.
   */
  or(...conds: string[]): this {
    const quoted = conds.map((c) => {
      const m = /^([^.]+)\.([^.]+)\.([\s\S]*)$/.exec(c);
      return m ? `${m[1]}.${m[2]}.${quoteValue(m[3])}` : c;
    });
    this.parts.push(`or=(${quoted.map((c) => encodeURIComponent(c)).join(',')})`);
    return this;
  }
  select(cols: string): this { this.parts.push(`select=${encodeURIComponent(cols)}`); return this; }
  order(col: string, dir: 'asc' | 'desc' = 'asc', nulls?: 'first' | 'last'): this {
    this.parts.push(`order=${col}.${dir}${nulls ? `.nulls${nulls}` : ''}`);
    return this;
  }
  limit(n: number): this { this.parts.push(`limit=${Math.max(0, Math.floor(n))}`); return this; }
  offset(n: number): this { this.parts.push(`offset=${Math.max(0, Math.floor(n))}`); return this; }
  /** An already-encoded fragment, for the rare operator this builder lacks. */
  raw(fragment: string): this { if (fragment) this.parts.push(fragment); return this; }
  toString(): string { return this.parts.join('&'); }
}

export const q = (): Query => new Query();

/**
 * Text made safe for an `ilike` pattern: the SQL wildcards are escaped, so the
 * `*` a caller adds around it is the only wildcard left (PostgREST turns it
 * into `%`). PostgREST has no way to escape a `*` inside the text itself, so
 * one becomes `_`, which matches one character and never "anything".
 */
export function like(text: string): string {
  return text.replace(/[\\%_]/g, (c) => `\\${c}`).replace(/\*/g, '_').replace(/\s+/g, ' ').trim();
}

/** A PostgREST quoted value: double quotes, with backslashes and quotes escaped. */
export function quoteValue(v: string): string {
  return `"${v.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

// ------------------------------------------------------------------ fetch

/** The PostgREST base (everything before the table or rpc/ path) and its key. */
function endpoint(env: DbEnv): { url: string; key: string } | null {
  if (ownRest(env)) return { url: env.DB_REST_URL!.trim().replace(/\/+$/, ''), key: env.DB_REST_KEY!.trim() };
  if (!dbConfigured(env)) return null;
  return { url: `${env.SUPABASE_URL!.trim().replace(/\/+$/, '')}/rest/v1`, key: env.SUPABASE_SERVICE_ROLE_KEY!.trim() };
}

const NULL_BODY = new Set([101, 103, 204, 205, 304]);

/** fetch with a deadline on the WHOLE exchange: the body is buffered under the same timer. */
export async function dbFetch(url: string, init: RequestInit = {}, ms = DB_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    const body = NULL_BODY.has(res.status) ? null : await res.arrayBuffer();
    return new Response(body, { status: res.status, statusText: res.statusText, headers: res.headers });
  } finally {
    clearTimeout(timer);
  }
}

type Outcome = { ok: true; res: Response } | DbFail;

/** One PostgREST request to Supabase (or DB_REST_URL): the core tables. */
async function callCore(env: DbEnv, method: string, path: string, body: unknown, opts: CallOpts): Promise<Outcome> {
  const ep = endpoint(env);
  if (!ep) return fail('not_configured');
  return callAt(ep, method, path, body, opts);
}

/** Shards reach PostgREST through the same call, with their own url and key. */
const SHARD_DEPS: Deps = {
  postgrest: (shard, method, path, body, opts) => callAt({ url: shard.url, key: shard.key }, method, path, body, opts),
  fetcher: (url, init, ms) => dbFetch(url, init, ms),
};

/**
 * Every request goes through here. A table of a group that
 * SHARD_MAP names is answered by that group's shards when the group reads
 * "new", by Supabase when it reads "old"; with dualWrite on, every write goes
 * to both sides (the answer is the reading side's).
 */
async function call(env: DbEnv, method: string, path: string, body: unknown, opts: CallOpts): Promise<Outcome> {
  const mark = path.indexOf('?');
  const resource = mark < 0 ? path : path.slice(0, mark);
  const qs = mark < 0 ? '' : path.slice(mark + 1);
  const name = groupOf(resource);
  if (!name) return callCore(env, method, path, body, opts);
  const map = shardMap(env);
  // A broken map fails CLOSED for the grouped tables: never read a stale copy by mistake.
  if (typeof map === 'string') return fail('not_configured', null, null, map);
  const group = map?.groups[name];
  if (!group) return callCore(env, method, path, body, opts);

  type Side = (query: string, payload: unknown, o: CallOpts) => Promise<Outcome>;
  const toNew: Side = (query, payload, o) => callGroup(SHARD_DEPS, group, method, resource, query, payload, o);
  const toOld: Side = (query, payload, o) => callCore(env, method, query ? `${resource}?${query}` : resource, payload, o);
  const primary = group.read === 'new' ? toNew : toOld;
  const isWrite = method !== 'GET';
  if (!isWrite || !group.dualWrite) return primary(qs, body, opts);

  const secondary = group.read === 'new' ? toOld : toNew;
  const report = (r: Outcome) => {
    if (!r.ok) console.warn(JSON.stringify({ at: 'db.dualWrite', group: name, table: resource, method, to: group.read === 'new' ? 'old' : 'new', error: r.error, code: r.code, detail: r.detail }));
  };
  const prefer = (opts.prefer ?? []).filter((p) => !p.startsWith('return='));

  if (method === 'POST') {
    // The copy must be the very row written (ids and defaults made by the
    // database), so the first side answers with the rows and the second side
    // upserts exactly those on its primary key.
    const wantsRows = (opts.prefer ?? []).includes('return=representation');
    const first = await primary(qs, body, { ...opts, prefer: [...prefer, 'return=representation'] });
    if (!first.ok) return first;
    const text = await first.res.text();
    let rows: unknown[] = [];
    try {
      const parsed = text ? (JSON.parse(text) as unknown) : [];
      rows = Array.isArray(parsed) ? parsed : [parsed];
    } catch { /* nothing to copy */ }
    if (rows.length) report(await secondary('', rows, { timeoutMs: opts.timeoutMs, prefer: ['resolution=merge-duplicates', 'return=minimal'] }));
    return { ok: true, res: wantsRows ? new Response(text, { status: first.res.status, headers: { 'content-type': 'application/json' } }) : new Response(null, { status: 201 }) };
  }

  const first = await primary(qs, body, opts);
  if (!first.ok) return first;
  report(await secondary(qs, body, { ...opts, prefer: [...prefer, 'return=minimal'] }));
  return first;
}

async function callAt(ep: { url: string; key: string }, method: string, path: string, body: unknown, opts: CallOpts): Promise<Outcome> {
  const headers: Record<string, string> = {
    apikey: ep.key,
    authorization: `Bearer ${ep.key}`,
    'content-type': 'application/json',
    ...(opts.prefer?.length ? { prefer: opts.prefer.join(',') } : {}),
    ...(opts.headers ?? {}),
  };
  const breaker = breakerFor(`database ${ep.url}`);
  if (!breaker.allows()) return fail('unavailable', null, 'circuit_open', 'the database is not answering');
  const startedAt = Date.now();
  try {
    const res = await dbFetch(`${ep.url}/${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }, opts.timeoutMs);
    if (isDownStatus(res.status)) breaker.failed(startedAt);
    else breaker.succeeded();
    if (res.ok) return { ok: true, res };
    const parsed = (await res.json().catch(() => null)) as { code?: unknown; message?: unknown; details?: unknown } | null;
    const code = typeof parsed?.code === 'string' ? parsed.code : null;
    const detail = typeof parsed?.message === 'string' ? parsed.message.slice(0, 200) : null;
    const error = code === '23505' ? 'conflict' : errorFromStatus(res.status);
    return fail(error, res.status, code, detail);
  } catch (e) {
    breaker.failed(startedAt);
    const aborted = e instanceof Error && e.name === 'AbortError';
    return fail('unavailable', null, null, aborted ? 'timeout' : 'network');
  }
}

async function rowsOf<T>(r: { ok: true; res: Response } | DbFail): Promise<Rows<T>> {
  if (!r.ok) return { ...r, rows: [] };
  if (r.res.status === 204) return { ok: true, rows: [] };
  const text = await r.res.text();
  if (!text) return { ok: true, rows: [] };
  try {
    const body = JSON.parse(text) as unknown;
    return { ok: true, rows: Array.isArray(body) ? (body as T[]) : [body as T] };
  } catch {
    return { ...fail('unavailable', r.res.status, null, 'bad body'), rows: [] };
  }
}

const queryString = (query: Query | string | undefined): string => (query === undefined ? '' : String(query));
const limitOf = (qs: string): number | null => {
  const m = /(^|&)limit=(\d+)(?=&|$)/.exec(qs);
  return m ? Number(m[2]) : null;
};

// -------------------------------------------------------------------- api

export const db = {
  /**
   * SELECT. A `limit` above DB_PAGE_ROWS without an `offset` is read in pages
   * of DB_PAGE_ROWS (up to MAX_PAGES), so `limit(5000)` really yields 5000.
   */
  async select<T>(env: DbEnv, table: string, query?: Query | string, opts: CallOpts = {}): Promise<Rows<T>> {
    const qs = queryString(query);
    const wanted = limitOf(qs);
    if (wanted !== null && wanted > DB_PAGE_ROWS && !/(^|&)offset=/.test(qs)) {
      const out: T[] = [];
      const total = Math.min(wanted, DB_PAGE_ROWS * MAX_PAGES);
      for (let from = 0; from < total; from += DB_PAGE_ROWS) {
        const take = Math.min(DB_PAGE_ROWS, total - from);
        const page = await rowsOf<T>(await call(env, 'GET', `${table}?${qs.replace(/(^|&)limit=\d+(?=&|$)/, `$1limit=${take}&offset=${from}`)}`, undefined, opts));
        if (!page.ok) return page;
        out.push(...page.rows);
        if (page.rows.length < take) break;
      }
      return { ok: true, rows: out };
    }
    return rowsOf<T>(await call(env, 'GET', qs ? `${table}?${qs}` : table, undefined, opts));
  },

  /** The first row, null when there is none. */
  async one<T>(env: DbEnv, table: string, query: Query | string, opts: CallOpts = {}): Promise<Value<T | null>> {
    const r = await db.select<T>(env, table, `${queryString(query)}&limit=1`.replace(/^&/, ''), opts);
    return r.ok ? { ok: true, value: r.rows[0] ?? null } : r;
  },

  /**
   * INSERT one row or many. `returning` answers the rows written (default: nothing moves back).
   * `ignoreDuplicates` with `onConflict` skips a row whose key exists — the
   * returned rows are then EMPTY on a collision, which is how a caller tells.
   */
  async insert<T = unknown>(env: DbEnv, table: string, rows: unknown, opts: { returning?: boolean; onConflict?: string; ignoreDuplicates?: boolean; timeoutMs?: number } = {}): Promise<Rows<T>> {
    const prefer = [opts.returning ? 'return=representation' : 'return=minimal'];
    if (opts.ignoreDuplicates) prefer.push('resolution=ignore-duplicates');
    const path = opts.onConflict ? `${table}?on_conflict=${encodeURIComponent(opts.onConflict)}` : table;
    return rowsOf<T>(await call(env, 'POST', path, rows, { prefer, timeoutMs: opts.timeoutMs }));
  },

  /** INSERT … ON CONFLICT (onConflict) DO UPDATE with every column sent. */
  async upsert<T = unknown>(env: DbEnv, table: string, rows: unknown, onConflict: string, opts: { returning?: boolean; timeoutMs?: number } = {}): Promise<Rows<T>> {
    const prefer = ['resolution=merge-duplicates', opts.returning ? 'return=representation' : 'return=minimal'];
    return rowsOf<T>(await call(env, 'POST', `${table}?on_conflict=${encodeURIComponent(onConflict)}`, rows, { prefer, timeoutMs: opts.timeoutMs }));
  },

  /** UPDATE the rows the query matches. With `returning`, [] means nothing matched. */
  async update<T = unknown>(env: DbEnv, table: string, query: Query | string, patch: unknown, opts: { returning?: boolean; timeoutMs?: number } = {}): Promise<Rows<T>> {
    const prefer = [opts.returning ? 'return=representation' : 'return=minimal'];
    return rowsOf<T>(await call(env, 'PATCH', `${table}?${queryString(query)}`, patch, { prefer, timeoutMs: opts.timeoutMs }));
  },

  /** DELETE the rows the query matches. With `returning`, the rows removed ([] = nothing matched). */
  async remove<T = unknown>(env: DbEnv, table: string, query: Query | string, opts: { returning?: boolean; timeoutMs?: number } = {}): Promise<Rows<T>> {
    const qs = queryString(query);
    if (!qs) return { ...fail('bad_request', null, null, 'refusing to delete without a filter'), rows: [] };
    if (table === 'accounts' && writingGroups(env).length) {
      // On Supabase the account's backup and playlists cascade; on
      // another database they cannot, so they are deleted here by account id.
      const r = await rowsOf<T>(await call(env, 'DELETE', `${table}?${qs}`, undefined, { prefer: ['return=representation'], timeoutMs: opts.timeoutMs }));
      if (r.ok) await cascadeAccounts(env, r.rows.map((row) => String((row as { id?: unknown }).id ?? '')).filter(Boolean));
      return opts.returning || !r.ok ? r : { ok: true, rows: [] };
    }
    const prefer = [opts.returning ? 'return=representation' : 'return=minimal'];
    return rowsOf<T>(await call(env, 'DELETE', `${table}?${qs}`, undefined, { prefer, timeoutMs: opts.timeoutMs }));
  },

  /** Exact row count (no rows move). */
  async count(env: DbEnv, table: string, query?: Query | string, opts: CallOpts = {}): Promise<Value<number>> {
    // `select=*` unless the caller chose columns: a view or a keyed table may
    // have no `id`, and PostgREST refuses an unknown column with a 400.
    const qs = queryString(query);
    const r = await call(env, 'GET', `${table}?limit=1${/(^|&)select=/.test(qs) ? '' : '&select=*'}${qs ? `&${qs}` : ''}`, undefined, { ...opts, prefer: ['count=exact'] });
    if (!r.ok) return r;
    const total = Number((r.res.headers.get('content-range') ?? '').split('/')[1]);
    return Number.isFinite(total) ? { ok: true, value: total } : fail('unavailable', r.res.status, null, 'no content-range');
  },

  /**
   * Call a function (POST /rpc/<name>). The answer is whatever it returns,
   * parsed. The few core functions that also read a moved group's tables are
   * completed from that group's shards (crossShardRpc).
   */
  async rpc<T>(env: DbEnv, fn: string, args: Record<string, unknown> = {}, opts: CallOpts = {}): Promise<Value<T>> {
    if (CROSS_SHARD.has(fn) && writingGroups(env).length) return crossShardRpc(env, fn, args, opts) as Promise<Value<T>>;
    return rpcOn<T>(env, fn, args, opts);
  },
};

async function rpcOn<T>(env: DbEnv, fn: string, args: Record<string, unknown>, opts: CallOpts): Promise<Value<T>> {
  const r = await call(env, 'POST', `rpc/${fn}`, args, opts);
  if (!r.ok) return r;
  const text = await r.res.text();
  try {
    return { ok: true, value: (text ? JSON.parse(text) : null) as T };
  } catch {
    return fail('unavailable', r.res.status, null, 'bad body');
  }
}

// ------------------------------------------------------- across shards

/** The groups whose own shards take writes now (read there, or dual-written). */
function writingGroups(env: DbEnv): Array<[GroupName, Group]> {
  const map = shardMap(env);
  if (!map || typeof map === 'string') return [];
  return (Object.entries(map.groups) as Array<[GroupName, Group]>).filter(([, g]) => g.read === 'new' || g.dualWrite);
}

/** The event archive's group, when SHARD_MAP names one. */
export function archiveGroup(env: DbEnv): Group | null {
  const map = shardMap(env);
  return map && typeof map !== 'string' ? map.groups.archive ?? null : null;
}

/** The groups that are read from their own shards. */
function readingGroups(env: DbEnv): Array<[GroupName, Group]> {
  return writingGroups(env).filter(([, g]) => g.read === 'new');
}

/** Deletes, on the groups' shards, every row that belongs to these accounts (what ON DELETE CASCADE does on Supabase). */
async function cascadeAccounts(env: DbEnv, ids: string[]): Promise<void> {
  for (const [name, group] of writingGroups(env)) {
    for (const table of GROUP_TABLES[name]) {
      const col = ACCOUNT_COLUMN[table];
      if (!col) continue;
      for (const id of ids) {
        const r = await callGroup(SHARD_DEPS, group, 'DELETE', table, `${col}=eq.${encodeURIComponent(id)}`, undefined, { prefer: ['return=minimal'] });
        if (!r.ok) console.warn(JSON.stringify({ at: 'db.cascade', group: name, table, error: r.error, detail: r.detail }));
      }
    }
  }
}

const CROSS_SHARD = new Set(['delete_listener', 'table_counts', 'table_stats', 'listener_profile', 'user_profile']);

async function crossShardRpc(env: DbEnv, fn: string, args: Record<string, unknown>, opts: CallOpts): Promise<Value<unknown>> {
  const str = (v: unknown) => (typeof v === 'string' && v ? v : null);

  if (fn === 'delete_listener') {
    // Learn the account first: once the function ran, nothing points to it.
    let account = str(args.p_account);
    const listener = str(args.p_listener);
    // The archive goes first, and a failure stops the delete: afterwards no
    // row is left that says which device to look for.
    if (archiveGroup(env)) {
      let device = listener;
      if (!device && account) {
        const a = await db.one<{ listener_id: string | null }>(env, 'accounts', q().eq('id', account).select('listener_id'));
        if (!a.ok) return a;
        device = str(a.value?.listener_id);
      }
      if (device) {
        const gone = await db.remove(env, 'event_archive', q().eq('listener_id', device));
        if (!gone.ok) return { ok: false, error: gone.error, status: gone.status, code: gone.code, detail: `event archive: ${gone.detail ?? gone.error}` };
      }
    }
    if (!account && listener) {
      const l = await db.one<{ account_id: string | null }>(env, 'listeners', q().eq('id', listener).select('account_id'));
      account = l.ok ? str(l.value?.account_id) : null;
      if (!account) {
        const a = await db.one<{ id: string }>(env, 'accounts', q().eq('listener_id', listener).select('id'));
        account = a.ok ? str(a.value?.id) : null;
      }
    }
    const r = await rpcOn(env, fn, args, opts);
    if (r.ok && account) await cascadeAccounts(env, [account]);
    return r;
  }

  const r = await rpcOn<unknown>(env, fn, args, opts);
  if (!r.ok || !r.value || typeof r.value !== 'object') return r;
  const reading = readingGroups(env);

  if (fn === 'table_counts') {
    const counts = { ...(r.value as Record<string, number>) };
    for (const [name] of reading) {
      for (const table of GROUP_TABLES[name]) {
        if (!(table in counts)) continue;
        const c = await db.count(env, table);
        if (c.ok) counts[table] = c.value;
      }
    }
    return { ok: true, value: counts };
  }

  if (fn === 'table_stats' && Array.isArray(r.value)) {
    type Stat = { name: string; rows: number; bytes: number; shard?: string };
    let stats = (r.value as Stat[]).map((t) => ({ ...t, shard: 'core' }));
    for (const [name, group] of reading) {
      const moved = new Set(GROUP_TABLES[name]);
      stats = stats.filter((t) => !moved.has(t.name));
      const ids = [...new Set(group.slots.map((s) => s.id))].join(',');
      const own = group.slots[0].kind === 'postgrest' && new Set(group.slots.map((s) => s.id)).size === 1
        ? await callGroup(SHARD_DEPS, group, 'POST', 'rpc/table_stats', '', {}, opts)
        : null;
      const ownRows = own?.ok ? ((await own.res.json().catch(() => [])) as Stat[]) : [];
      for (const table of moved) {
        const hit = Array.isArray(ownRows) ? ownRows.find((t) => t.name === table) : undefined;
        if (hit) { stats.push({ ...hit, shard: ids }); continue; }
        const c = await db.count(env, table);
        stats.push({ name: table, rows: c.ok ? c.value : 0, bytes: 0, shard: ids });
      }
    }
    return { ok: true, value: stats.sort((a, b) => a.name.localeCompare(b.name)) };
  }

  if ((fn === 'listener_profile' || fn === 'user_profile') && reading.some(([n]) => n === 'blobs')) {
    const value = { ...(r.value as Record<string, unknown>) };
    const account = fn === 'user_profile' ? str(args.p_account) : str((value.account as { id?: unknown } | null)?.id);
    if (account) {
      const b = await db.one<{ version: number; bytes: number; updated_at: string }>(env, 'account_backups', q().eq('account_id', account).select('version,bytes,updated_at'));
      if (b.ok) value.backup = b.value ? { version: b.value.version, bytes: b.value.bytes, updatedAt: b.value.updated_at } : null;
    }
    return { ok: true, value };
  }
  return r;
}

/** The first failed result among several, or null when every call succeeded. */
export function firstFailure(...results: Array<{ ok: true } | DbFail>): DbFail | null {
  for (const r of results) if (!r.ok) return r;
  return null;
}

/** ISO string for `now - ms`. */
export const since = (ms: number, now = Date.now()): string => new Date(now - ms).toISOString();
export const DAY_MS = 86_400_000;

// --------------------------------------------------- how full each one is

export interface DatabaseUsage {
  /** 'core', or the shard's id in SHARD_MAP. */
  id: string;
  provider: 'Supabase' | 'Postgres' | 'Neon' | 'Turso' | 'Cloudflare D1' | 'This server';
  /** What it holds, in plain words. */
  holds: string;
  /** null: it did not say. */
  bytes: number | null;
  allowanceBytes: number;
  readOnly?: boolean;
  error?: string;
}

const HOLDS: Record<GroupName, string> = {
  blobs: 'Library backups and shared playlists',
  archive: 'Raw activity older than the recent days',
};

/**
 * Every database's size against what its plan allows. Asking wakes a Neon
 * database that sleeps, so this runs hourly (housekeeping) and when the
 * console's Database page is open, never in the 5-minute jobs.
 */
export async function databaseUsage(env: DbEnv, timeoutMs = 5_000): Promise<DatabaseUsage[]> {
  const core = (async (): Promise<DatabaseUsage> => {
    const r = await rpcOn<unknown>(env, 'db_size', {}, { timeoutMs });
    const size = r.ok ? databaseSizeOf(r.value) : null;
    return {
      id: 'core', provider: ownRest(env) ? 'Postgres' : 'Supabase', holds: 'Users, devices, recent activity, statistics and settings',
      bytes: size?.bytes ?? null, allowanceBytes: DB_SIZE_ALLOWANCE_BYTES, ...(size ? { readOnly: size.readOnly } : { error: r.ok ? 'no size' : r.error }),
    };
  })();
  const map = shardMap(env);
  const held = new Map<string, { shard: Group['slots'][number]; holds: string[] }>();
  if (map && typeof map !== 'string') {
    for (const [name, g] of Object.entries(map.groups) as Array<[GroupName, Group]>) {
      for (const s of g.slots) {
        const h = held.get(s.id) ?? { shard: s, holds: [] };
        if (!h.holds.includes(HOLDS[name])) h.holds.push(HOLDS[name]);
        held.set(s.id, h);
      }
    }
  }
  const shards = [...held.values()].map(async ({ shard, holds }): Promise<DatabaseUsage> => {
    const base = {
      id: shard.id, holds: holds.join(' · '), allowanceBytes: shard.allowanceBytes,
      provider: shard.kind === 'sqlite' ? 'This server' as const : shard.kind === 'd1' ? 'Cloudflare D1' as const : shard.kind === 'libsql' ? 'Turso' as const : 'Neon' as const,
    };
    if (shard.kind !== 'postgrest') {
      const r = await sqliteBytes(shard, SHARD_DEPS.fetcher, timeoutMs);
      return r.ok ? { ...base, bytes: r.bytes } : { ...base, bytes: null, error: r.error };
    }
    const r = await SHARD_DEPS.postgrest(shard, 'POST', 'rpc/db_size', {}, { timeoutMs });
    const size = r.ok ? databaseSizeOf(await r.res.json().catch(() => null), shard.allowanceBytes) : null;
    return size ? { ...base, bytes: size.bytes, readOnly: size.readOnly } : { ...base, bytes: null, error: r.ok ? 'no size' : r.error };
  });
  return Promise.all([core, ...shards]);
}

// ------------------------------------------------------- moving a group

/**
 * Straight to a group's own shards, past the read/dual-write switches: what
 * the copy job (shards/backfill.ts) uses to fill a group's new home while
 * the app still reads the old one.
 */
export const shardSide = {
  async upsert(env: DbEnv, table: string, rows: unknown[]): Promise<Rows<never>> {
    const g = groupState(env, table);
    if (!g.ok) return { ...g, rows: [] };
    return rowsOf<never>(await callGroup(SHARD_DEPS, g.group, 'POST', table, '', rows, { prefer: ['resolution=merge-duplicates', 'return=minimal'] }));
  },
  async select<T>(env: DbEnv, table: string, query: Query | string): Promise<Rows<T>> {
    const g = groupState(env, table);
    if (!g.ok) return { ...g, rows: [] };
    return rowsOf<T>(await callGroup(SHARD_DEPS, g.group, 'GET', table, queryString(query), undefined, {}));
  },
  async count(env: DbEnv, table: string): Promise<Value<number>> {
    const g = groupState(env, table);
    if (!g.ok) return g;
    const r = await callGroup(SHARD_DEPS, g.group, 'GET', table, 'limit=1', undefined, { prefer: ['count=exact'] });
    if (!r.ok) return r;
    const total = Number((r.res.headers.get('content-range') ?? '').split('/')[1]);
    return Number.isFinite(total) ? { ok: true, value: total } : fail('unavailable', r.res.status, null, 'no content-range');
  },
  /** Supabase's copy, whatever the group reads. */
  async selectOld<T>(env: DbEnv, table: string, query: Query | string): Promise<Rows<T>> {
    const qs = queryString(query);
    return rowsOf<T>(await callCore(env, 'GET', qs ? `${table}?${qs}` : table, undefined, {}));
  },
  async countOld(env: DbEnv, table: string): Promise<Value<number>> {
    const r = await callCore(env, 'GET', `${table}?limit=1`, undefined, { prefer: ['count=exact'] });
    if (!r.ok) return r;
    const total = Number((r.res.headers.get('content-range') ?? '').split('/')[1]);
    return Number.isFinite(total) ? { ok: true, value: total } : fail('unavailable', r.res.status, null, 'no content-range');
  },
};

function groupState(env: DbEnv, table: string): { ok: true; group: Group } | DbFail {
  const name = groupOf(table);
  const map = shardMap(env);
  if (typeof map === 'string') return fail('not_configured', null, null, map);
  const group = name ? map?.groups[name] : undefined;
  return group ? { ok: true, group } : fail('not_configured', null, null, `${table} is in no group of SHARD_MAP`);
}
