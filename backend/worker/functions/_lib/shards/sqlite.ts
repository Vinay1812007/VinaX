/**
 * PostgREST on SQLite: answers the requests db.ts makes (the subset its Query
 * builder writes) from a Turso (libSQL) database or from Cloudflare D1's API,
 * so a route cannot tell a SQLite shard from Supabase.
 *
 *   GET    table?filters&select&order&limit&offset       (Prefer count=exact → content-range)
 *   POST   table[?on_conflict=cols]   body: row | rows   (Prefer resolution=merge|ignore-duplicates)
 *   PATCH  table?filters[&select]     body: patch
 *   DELETE table?filters
 *   + Prefer return=representation | return=minimal
 *
 * Filters: eq neq gt gte lt lte like ilike in is, not.<op>, or=(…).
 *
 * Only the tables in SQLITE_TABLES can be reached, and only their columns:
 * every identifier is checked against that list and every value is bound, so
 * no request text ever becomes SQL. jsonb columns are stored as TEXT and
 * parsed back, booleans as 0/1, timestamps as ISO-8601 text (UTC, `Z`).
 */
import type { DbError, DbFail } from '../db';
import type { Shard } from './config';

type ColType = 'text' | 'int' | 'bool' | 'json' | 'time';
interface TableDef { pk: string[]; columns: Record<string, ColType> }

/** Must match backend/supabase/shards/blobs.sqlite.sql and archive.sqlite.sql. */
export const SQLITE_TABLES: Record<string, TableDef> = {
  account_backups: {
    pk: ['account_id'],
    columns: { account_id: 'text', payload: 'json', version: 'int', bytes: 'int', updated_at: 'time' },
  },
  shared_playlists: {
    pk: ['id'],
    columns: {
      id: 'text', owner_id: 'text', name: 'text', description: 'text', songs: 'json', public: 'bool',
      collab_token: 'text', version: 'int', created_at: 'time', updated_at: 'time',
    },
  },
  event_archive: {
    pk: ['day', 'listener_id', 'part'],
    columns: { day: 'text', listener_id: 'text', part: 'int', n: 'int', data: 'json' },
  },
};

/** PostgREST's max-rows: a read never answers more. */
const MAX_ROWS = 1000;
/** D1 binds at most 100 values per statement. */
const MAX_ARGS = 100;

export type Fetcher = (url: string, init: RequestInit, ms?: number) => Promise<Response>;
export type Outcome = { ok: true; res: Response } | DbFail;

interface Stmt { sql: string; args: unknown[] }
interface StmtResult { rows: Record<string, unknown>[]; changes: number }
type Exec = { ok: true; results: StmtResult[] } | DbFail;

class Refused extends Error {
  constructor(readonly fail: DbFail) { super(fail.detail ?? fail.error); }
}
const fail = (error: DbError, status: number | null, code: string | null, detail: string | null): DbFail => ({ ok: false, error, status, code, detail });
const bad = (detail: string, code = 'PGRST100'): never => { throw new Refused(fail('bad_request', 400, code, detail)); };

// ---------------------------------------------------------------- request

export async function runSqlite(
  shard: Shard, table: string, method: string, qs: string, body: unknown, prefer: readonly string[], fetcher: Fetcher, timeoutMs?: number,
): Promise<Outcome> {
  const def = SQLITE_TABLES[table];
  if (!def) return fail('not_found', 404, '42P01', `table ${table} is not on a SQLite shard`);
  try {
    const params = parseQuery(qs);
    const want = (p: string) => prefer.includes(p);
    const representation = want('return=representation');

    if (method === 'GET') {
      const cols = selectCols(params, def);
      const where = buildWhere(params, def);
      const limit = Math.min(intParam(params, 'limit') ?? MAX_ROWS, MAX_ROWS);
      const offset = intParam(params, 'offset') ?? 0;
      const stmts: Stmt[] = [{ sql: `SELECT ${cols.map(qi).join(', ')} FROM ${qi(table)}${where.sql}${orderBy(params, def)} LIMIT ? OFFSET ?`, args: [...where.args, limit, offset] }];
      const counting = want('count=exact');
      if (counting) stmts.push({ sql: `SELECT COUNT(*) AS n FROM ${qi(table)}${where.sql}`, args: where.args });
      const r = await execute(shard, stmts, fetcher, timeoutMs);
      if (!r.ok) return r;
      const rows = r.results[0].rows.map((row) => decodeRow(row, def));
      const total = counting ? Number(r.results[1].rows[0]?.n ?? 0) : null;
      const range = rows.length ? `${offset}-${offset + rows.length - 1}` : '*';
      return answer(200, rows, { 'content-range': `${range}/${total ?? '*'}` });
    }

    if (method === 'POST') {
      const rows = (Array.isArray(body) ? body : [body]) as unknown[];
      if (!rows.length) return answer(201, representation ? [] : null);
      const conflict = params.get('on_conflict')?.split(',').map((c) => checkCol(c.trim(), def)) ?? def.pk;
      const mode = want('resolution=merge-duplicates') ? 'merge' : want('resolution=ignore-duplicates') ? 'ignore' : 'plain';
      const r = await execute(shard, insertStatements(table, def, rows, conflict, mode, representation), fetcher, timeoutMs);
      if (!r.ok) return r;
      return answer(201, representation ? r.results.flatMap((x) => x.rows.map((row) => decodeRow(row, def))) : null);
    }

    if (method === 'PATCH' || method === 'DELETE') {
      const where = buildWhere(params, def);
      const cols = selectCols(params, def).map(qi).join(', ');
      const returning = representation ? ` RETURNING ${cols}` : '';
      let stmt: Stmt;
      if (method === 'PATCH') {
        const patch = encodeRow(body, def);
        if (!patch.cols.length) bad('nothing to update');
        stmt = { sql: `UPDATE ${qi(table)} SET ${patch.cols.map((c) => `${qi(c)} = ?`).join(', ')}${where.sql}${returning}`, args: [...patch.args, ...where.args] };
      } else {
        stmt = { sql: `DELETE FROM ${qi(table)}${where.sql}${returning}`, args: where.args };
      }
      const r = await execute(shard, [stmt], fetcher, timeoutMs);
      if (!r.ok) return r;
      return representation ? answer(200, r.results[0].rows.map((row) => decodeRow(row, def))) : answer(204, null);
    }
    return fail('bad_request', 405, null, `method ${method} not supported on a SQLite shard`);
  } catch (e) {
    if (e instanceof Refused) return e.fail;
    throw e;
  }
}

function answer(status: number, body: unknown, headers: Record<string, string> = {}): Outcome {
  const text = body === null ? null : JSON.stringify(body);
  return { ok: true, res: new Response(text, { status, headers: { ...(text ? { 'content-type': 'application/json' } : {}), ...headers } }) };
}

// ----------------------------------------------------------------- parsing

function parseQuery(qs: string): Array<[string, string]> & { get(k: string): string | undefined } {
  const out = [] as unknown as Array<[string, string]> & { get(k: string): string | undefined };
  for (const part of qs.split('&')) {
    if (!part) continue;
    const eq = part.indexOf('=');
    try {
      out.push([decodeURIComponent(eq < 0 ? part : part.slice(0, eq)), decodeURIComponent(eq < 0 ? '' : part.slice(eq + 1))]);
    } catch {
      bad('query is not valid URL encoding');
    }
  }
  out.get = (k) => out.find(([key]) => key === k)?.[1];
  return out;
}

const RESERVED = new Set(['select', 'order', 'limit', 'offset', 'on_conflict', 'columns']);

function intParam(params: ReturnType<typeof parseQuery>, name: string): number | null {
  const v = params.get(name);
  if (v === undefined) return null;
  if (!/^\d+$/.test(v)) bad(`${name} must be a whole number`);
  return Number(v);
}

function checkCol(col: string, def: TableDef): string {
  if (!Object.prototype.hasOwnProperty.call(def.columns, col)) bad(`column "${col}" does not exist`, '42703');
  return col;
}

/** Identifiers are checked against the table list first; quoting is belt and braces. */
const qi = (name: string) => `"${name.replace(/"/g, '""')}"`;

function selectCols(params: ReturnType<typeof parseQuery>, def: TableDef): string[] {
  const sel = (params.get('select') ?? '*').trim();
  if (sel === '*' || sel === '') return Object.keys(def.columns);
  return sel.split(',').map((c) => checkCol(c.trim(), def));
}

function orderBy(params: ReturnType<typeof parseQuery>, def: TableDef): string {
  const order = params.get('order');
  if (!order) return '';
  return ` ORDER BY ${order.split(',').map((term) => {
    const [col, dir = 'asc', nulls] = term.trim().split('.');
    checkCol(col, def);
    if (dir !== 'asc' && dir !== 'desc') bad(`order direction must be asc or desc`);
    if (nulls !== undefined && nulls !== 'nullsfirst' && nulls !== 'nullslast') bad('order nulls must be nullsfirst or nullslast');
    // PostgREST (Postgres) puts NULLs last ascending and first descending.
    const n = nulls ?? (dir === 'asc' ? 'nullslast' : 'nullsfirst');
    return `${qi(col)} ${dir.toUpperCase()} NULLS ${n === 'nullsfirst' ? 'FIRST' : 'LAST'}`;
  }).join(', ')}`;
}

/** `a,"b,c",d` → ['a', 'b,c', 'd']; inside quotes a backslash escapes the next character. Quotes are kept on the item when keepQuotes. */
export function splitList(s: string, keepQuotes = false): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i];
    if (quoted && ch === '\\' && i + 1 < s.length) {
      cur += keepQuotes ? ch + s[i + 1] : s[i + 1];
      i += 1;
    } else if (ch === '"') {
      quoted = !quoted;
      if (keepQuotes) cur += ch;
    } else if (ch === ',' && !quoted) {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  if (cur !== '' || out.length) out.push(cur);
  return out;
}

const unquote = (v: string) => (/^".*"$/s.test(v) ? splitList(v)[0] ?? '' : v);

const OPS: Record<string, string> = { eq: '=', neq: '!=', gt: '>', gte: '>=', lt: '<', lte: '<=' };

function condition(col: string, expr: string, def: TableDef): Stmt {
  checkCol(col, def);
  const type = def.columns[col];
  let negate = false;
  if (expr.startsWith('not.')) {
    negate = true;
    expr = expr.slice(4);
  }
  const dot = expr.indexOf('.');
  if (dot < 0) bad(`filter on "${col}" must look like op.value`);
  const op = expr.slice(0, dot);
  const value = expr.slice(dot + 1);
  let c: Stmt;
  if (op in OPS) {
    c = { sql: `${qi(col)} ${OPS[op]} ?`, args: [filterValue(unquote(value), type)] };
  } else if (op === 'like' || op === 'ilike') {
    // PostgREST's * is SQL's %; a backslash escape (like() in db.ts) passes through.
    c = { sql: `${qi(col)} LIKE ? ESCAPE '\\'`, args: [unquote(value).replace(/\\.|\*/g, (m) => (m === '*' ? '%' : m))] };
  } else if (op === 'in') {
    const m = /^\((.*)\)$/s.exec(value);
    if (!m) bad(`in filter on "${col}" must be in.(a,b)`);
    const items = m![1] === '' ? [] : splitList(m![1]);
    c = items.length ? { sql: `${qi(col)} IN (${items.map(() => '?').join(', ')})`, args: items.map((v) => filterValue(v, type)) } : { sql: '0', args: [] };
  } else if (op === 'is') {
    const v = value.toLowerCase();
    if (v === 'null') c = { sql: `${qi(col)} IS NULL`, args: [] };
    else if (v === 'true' || v === 'false') c = { sql: `${qi(col)} = ?`, args: [v === 'true' ? 1 : 0] };
    else bad(`is filter takes null, true or false`);
  } else {
    bad(`unknown filter operator "${op}"`);
  }
  return negate ? { sql: `NOT (${c!.sql})`, args: c!.args } : c!;
}

function buildWhere(params: ReturnType<typeof parseQuery>, def: TableDef): Stmt {
  const parts: Stmt[] = [];
  for (const [key, value] of params) {
    if (RESERVED.has(key)) continue;
    if (key === 'or') {
      const m = /^\((.*)\)$/s.exec(value);
      if (!m) bad('or must be or=(cond,cond)');
      const conds = splitList(m![1], true).map((item) => {
        const dot = item.indexOf('.');
        if (dot < 0) bad(`or condition "${item}" must be col.op.value`);
        return condition(item.slice(0, dot), item.slice(dot + 1), def);
      });
      if (conds.length) parts.push({ sql: `(${conds.map((c) => c.sql).join(' OR ')})`, args: conds.flatMap((c) => c.args) });
      continue;
    }
    parts.push(condition(key, value, def));
  }
  if (!parts.length) return { sql: '', args: [] };
  return { sql: ` WHERE ${parts.map((p) => p.sql).join(' AND ')}`, args: parts.flatMap((p) => p.args) };
}

// ------------------------------------------------------------------ values

function isoTime(v: unknown): string {
  const t = typeof v === 'number' ? v : Date.parse(String(v));
  if (!Number.isFinite(t)) bad(`"${String(v)}" is not a timestamp`, '22007');
  return new Date(t).toISOString();
}

function filterValue(v: string, type: ColType): unknown {
  switch (type) {
    case 'int':
      if (!/^-?\d+(\.\d+)?$/.test(v)) bad(`"${v}" is not a number`, '22P02');
      return Number(v);
    case 'bool':
      if (v !== 'true' && v !== 'false') bad(`"${v}" is not a boolean`, '22P02');
      return v === 'true' ? 1 : 0;
    case 'time':
      return isoTime(v);
    default:
      return v;
  }
}

function toDb(v: unknown, type: ColType): unknown {
  if (v === null || v === undefined) return null;
  switch (type) {
    case 'json': return JSON.stringify(v);
    case 'bool': return v ? 1 : 0;
    case 'int': {
      const n = Number(v);
      if (!Number.isFinite(n)) bad(`"${String(v)}" is not a number`, '22P02');
      return n;
    }
    case 'time': return isoTime(v);
    default: return typeof v === 'string' ? v : JSON.stringify(v);
  }
}

function fromDb(v: unknown, type: ColType): unknown {
  if (v === null || v === undefined) return null;
  switch (type) {
    case 'json':
      if (typeof v !== 'string') return v;
      try { return JSON.parse(v); } catch { return v; }
    case 'bool': return Boolean(Number(v));
    case 'int': return Number(v);
    default: return String(v);
  }
}

function decodeRow(row: Record<string, unknown>, def: TableDef): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) out[k] = def.columns[k] ? fromDb(v, def.columns[k]) : v;
  return out;
}

function encodeRow(row: unknown, def: TableDef): { cols: string[]; args: unknown[] } {
  if (!row || typeof row !== 'object' || Array.isArray(row)) bad('each row must be a JSON object', 'PGRST102');
  const cols = Object.keys(row as object).filter((k) => (row as Record<string, unknown>)[k] !== undefined);
  for (const c of cols) if (!def.columns[c]) bad(`column "${c}" does not exist`, 'PGRST204');
  return { cols, args: cols.map((c) => toDb((row as Record<string, unknown>)[c], def.columns[c])) };
}

function insertStatements(table: string, def: TableDef, rows: unknown[], conflict: string[], mode: 'merge' | 'ignore' | 'plain', returning: boolean): Stmt[] {
  // Rows with the same columns share a statement, MAX_ARGS values at most.
  const byShape = new Map<string, Array<{ cols: string[]; args: unknown[] }>>();
  for (const row of rows) {
    const enc = encodeRow(row, def);
    const shape = enc.cols.join(',');
    byShape.set(shape, [...(byShape.get(shape) ?? []), enc]);
  }
  const all = returning ? ` RETURNING ${Object.keys(def.columns).map(qi).join(', ')}` : '';
  const stmts: Stmt[] = [];
  for (const [, group] of byShape) {
    const cols = group[0].cols;
    if (!cols.length) bad('a row has no columns', 'PGRST102');
    const per = Math.max(1, Math.floor(MAX_ARGS / cols.length));
    let tail = '';
    if (mode === 'ignore') tail = ` ON CONFLICT (${conflict.map(qi).join(', ')}) DO NOTHING`;
    if (mode === 'merge') {
      const set = cols.filter((c) => !conflict.includes(c));
      tail = set.length
        ? ` ON CONFLICT (${conflict.map(qi).join(', ')}) DO UPDATE SET ${set.map((c) => `${qi(c)} = excluded.${qi(c)}`).join(', ')}`
        : ` ON CONFLICT (${conflict.map(qi).join(', ')}) DO NOTHING`;
    }
    for (let i = 0; i < group.length; i += per) {
      const chunk = group.slice(i, i + per);
      stmts.push({
        sql: `INSERT INTO ${qi(table)} (${cols.map(qi).join(', ')}) VALUES ${chunk.map(() => `(${cols.map(() => '?').join(', ')})`).join(', ')}${tail}${all}`,
        args: chunk.flatMap((r) => r.args),
      });
    }
  }
  return stmts;
}

// ----------------------------------------------------------------- drivers

/**
 * SQLite files on the machine itself. Only the Node server has them
 * (server/localSqlite.ts gives this at start); a Worker answers "unavailable".
 */
export interface LocalSqlite {
  /** The statements in one transaction; throws SQLite's error. */
  run(file: string, stmts: Stmt[]): StmtResult[];
  bytes(file: string): number;
}
let local: LocalSqlite | null = null;
export function useLocalSqlite(files: LocalSqlite | null): void { local = files; }

function onLocal<T>(shard: Shard, work: (files: LocalSqlite, file: string) => T): { ok: true; value: T } | DbFail {
  if (!local) return fail('unavailable', null, null, 'no databases on this server');
  try {
    return { ok: true, value: work(local, shard.url.slice('file:'.length)) };
  } catch (e) {
    return sqliteFailure(null, e instanceof Error ? e.message : String(e));
  }
}

/** Runs the statements in one transaction on the shard. */
export async function execute(shard: Shard, stmts: Stmt[], fetcher: Fetcher, timeoutMs?: number): Promise<Exec> {
  if (shard.kind === 'sqlite') {
    const r = onLocal(shard, (files, file) => files.run(file, stmts));
    return r.ok ? { ok: true, results: r.value } : r;
  }
  try {
    return shard.kind === 'libsql' ? await execLibsql(shard, stmts, fetcher, timeoutMs) : await execD1(shard, stmts, fetcher, timeoutMs);
  } catch (e) {
    const aborted = e instanceof Error && e.name === 'AbortError';
    return fail('unavailable', null, null, aborted ? 'timeout' : 'network');
  }
}

/** A SQLite error message → the PostgREST-style failure db.ts callers already handle. */
export function sqliteFailure(status: number | null, message: string): DbFail {
  const detail = message.slice(0, 200);
  if (/UNIQUE constraint failed|PRIMARY KEY/i.test(message)) return fail('conflict', 409, '23505', detail);
  if (/NOT NULL constraint failed/i.test(message)) return fail('bad_request', 400, '23502', detail);
  if (/CHECK constraint failed/i.test(message)) return fail('bad_request', 400, '23514', detail);
  if (/FOREIGN KEY constraint failed/i.test(message)) return fail('bad_request', 400, '23503', detail);
  if (/no such table/i.test(message)) return fail('not_found', 404, '42P01', detail);
  if (/no such column|syntax error|datatype mismatch/i.test(message)) return fail('bad_request', 400, '42703', detail);
  if (status === 401 || status === 403) return fail('unauthorized', status, null, detail);
  if (status !== null && status >= 400 && status < 500) return fail('bad_request', status, null, detail);
  return fail('unavailable', status, null, detail);
}

// Turso / libSQL: the Hrana-over-HTTP pipeline. A batch runs its steps in
// order; with BEGIN, each step only runs when the one before it succeeded and
// a failure rolls back, so a multi-statement write is all or nothing.
type LibsqlValue = { type: 'null' } | { type: 'integer'; value: string } | { type: 'float'; value: number } | { type: 'text'; value: string } | { type: 'blob'; base64: string };

function toLibsql(v: unknown): LibsqlValue {
  if (v === null || v === undefined) return { type: 'null' };
  if (typeof v === 'boolean') return { type: 'integer', value: v ? '1' : '0' };
  if (typeof v === 'number') return Number.isInteger(v) ? { type: 'integer', value: String(v) } : { type: 'float', value: v };
  return { type: 'text', value: String(v) };
}

function fromLibsql(v: LibsqlValue | undefined): unknown {
  if (!v || v.type === 'null') return null;
  if (v.type === 'integer') return Number(v.value);
  if (v.type === 'blob') return v.base64;
  return v.value;
}

interface LibsqlResult { cols: Array<{ name: string }>; rows: LibsqlValue[][]; affected_row_count: number }

async function execLibsql(shard: Shard, stmts: Stmt[], fetcher: Fetcher, timeoutMs?: number): Promise<Exec> {
  const tx = stmts.length > 1;
  const steps: Array<{ stmt: { sql: string; args?: LibsqlValue[] }; condition?: unknown }> = [];
  if (tx) steps.push({ stmt: { sql: 'BEGIN' } });
  for (const s of stmts) {
    const prev = steps.length - 1;
    steps.push({ stmt: { sql: s.sql, args: s.args.map(toLibsql) }, ...(prev >= 0 ? { condition: { type: 'ok', step: prev } } : {}) });
  }
  if (tx) {
    steps.push({ stmt: { sql: 'COMMIT' }, condition: { type: 'ok', step: steps.length - 1 } });
    steps.push({ stmt: { sql: 'ROLLBACK' }, condition: { type: 'not', cond: { type: 'ok', step: steps.length - 1 } } });
  }
  const url = `${shard.url.replace(/^libsql:\/\//, 'https://')}/v2/pipeline`;
  const res = await fetcher(url, {
    method: 'POST',
    headers: { authorization: `Bearer ${shard.key}`, 'content-type': 'application/json' },
    body: JSON.stringify({ requests: [{ type: 'batch', batch: { steps } }, { type: 'close' }] }),
  }, timeoutMs);
  const text = await res.text();
  if (!res.ok) return sqliteFailure(res.status, text);
  let body: { results?: Array<{ type: string; error?: { message?: string }; response?: { result?: { step_results?: Array<LibsqlResult | null>; step_errors?: Array<{ message?: string } | null> } } }> };
  try { body = JSON.parse(text); } catch { return fail('unavailable', res.status, null, 'bad body'); }
  const first = body.results?.[0];
  if (!first || first.type !== 'ok') return sqliteFailure(400, first?.error?.message ?? 'libsql error');
  const result = first.response?.result;
  const stepErr = result?.step_errors?.find((e) => e && e.message);
  if (stepErr) return sqliteFailure(400, stepErr.message ?? 'libsql error');
  const offset = tx ? 1 : 0;
  const results: StmtResult[] = [];
  for (let i = 0; i < stmts.length; i += 1) {
    const r = result?.step_results?.[i + offset];
    if (!r) return fail('unavailable', res.status, null, 'missing step result');
    results.push({ rows: r.rows.map((row) => Object.fromEntries(r.cols.map((c, j) => [c.name, fromLibsql(row[j])]))), changes: r.affected_row_count });
  }
  return { ok: true, results };
}

// Cloudflare D1, through Cloudflare's own API (an API token that may only edit
// D1): one `batch`, which D1 runs as a transaction. It answers one result per
// statement, with `meta.size_after`, the size of the database in bytes.
interface D1Answer {
  success?: boolean;
  errors?: Array<{ message?: string }>;
  result?: Array<{ success?: boolean; results?: Record<string, unknown>[]; meta?: { changes?: number; size_after?: number } }>;
}

async function d1Batch(shard: Shard, stmts: Stmt[], fetcher: Fetcher, timeoutMs?: number): Promise<{ ok: true; result: NonNullable<D1Answer['result']> } | DbFail> {
  const res = await fetcher(`${shard.url}/query`, {
    method: 'POST',
    headers: { authorization: `Bearer ${shard.key}`, 'content-type': 'application/json' },
    body: JSON.stringify({ batch: stmts.map((s) => ({ sql: s.sql, params: s.args.map((a) => (typeof a === 'boolean' ? (a ? 1 : 0) : a ?? null)) })) }),
  }, timeoutMs);
  const text = await res.text();
  let body: D1Answer;
  try { body = JSON.parse(text); } catch { return fail('unavailable', res.status, null, 'bad body'); }
  if (!res.ok || body.success !== true) {
    const message = body.errors?.[0]?.message ?? text;
    // 429: Cloudflare's API rate limit, or the plan's rows for today are spent. Worth another try later.
    if (res.status === 429 || /daily|limit exceeded|rate limit/i.test(message)) return fail('unavailable', res.status, null, message.slice(0, 200));
    return sqliteFailure(res.ok ? 400 : res.status, message);
  }
  if (!Array.isArray(body.result) || body.result.length !== stmts.length) return fail('unavailable', res.status, null, 'bad body');
  return { ok: true, result: body.result };
}

async function execD1(shard: Shard, stmts: Stmt[], fetcher: Fetcher, timeoutMs?: number): Promise<Exec> {
  const r = await d1Batch(shard, stmts, fetcher, timeoutMs);
  if (!r.ok) return r;
  return { ok: true, results: r.result.map((x) => ({ rows: x.results ?? [], changes: x.meta?.changes ?? 0 })) };
}

/** How many bytes a SQLite shard takes; a failure says why it is not known. */
export async function sqliteBytes(shard: Shard, fetcher: Fetcher, timeoutMs?: number): Promise<{ ok: true; bytes: number } | DbFail> {
  if (shard.kind === 'sqlite') {
    const r = onLocal(shard, (files, file) => files.bytes(file));
    return r.ok ? { ok: true, bytes: r.value } : r;
  }
  try {
    if (shard.kind === 'd1') {
      const r = await d1Batch(shard, [{ sql: 'SELECT 1', args: [] }], fetcher, timeoutMs);
      if (!r.ok) return r;
      const bytes = Number(r.result[0].meta?.size_after);
      return Number.isFinite(bytes) ? { ok: true, bytes } : fail('unavailable', null, null, 'no size in the answer');
    }
    const r = await execLibsql(shard, [{ sql: 'SELECT page_count * page_size AS bytes FROM pragma_page_count(), pragma_page_size()', args: [] }], fetcher, timeoutMs);
    if (!r.ok) return r;
    const bytes = Number(r.results[0].rows[0]?.bytes);
    return Number.isFinite(bytes) ? { ok: true, bytes } : fail('unavailable', null, null, 'no size in the answer');
  } catch (e) {
    return fail('unavailable', null, null, e instanceof Error && e.name === 'AbortError' ? 'timeout' : 'network');
  }
}
