/**
 * One request to a group's own shards (the "new" side of a group).
 *
 *   ai     one Postgres shard: the request goes there as is.
 *   blobs  rows are hashed on HASH_KEY over the group's slots:
 *          - an insert is split by row and sent to each row's shard;
 *          - a request whose filter names the key (`account_id=eq.x`) goes to that shard;
 *          - anything else goes to every shard and the answers are merged
 *            (rows concatenated, then ordered, offset and limited as asked;
 *            counts added).
 */
import type { DbFail } from '../db';
import { HASH_KEY, distinctShards, slotFor, type Group, type Shard } from './config';
import { runSqlite, type Fetcher, type Outcome } from './sqlite';

export interface CallOpts {
  timeoutMs?: number;
  prefer?: string[];
  headers?: Record<string, string>;
}

export interface Deps {
  /** db.ts's PostgREST call, aimed at a shard's url and key. */
  postgrest(shard: Shard, method: string, path: string, body: unknown, opts: CallOpts): Promise<Outcome>;
  fetcher: Fetcher;
}

const fail = (detail: string): DbFail => ({ ok: false, error: 'bad_request', status: 400, code: null, detail });

export async function callGroup(deps: Deps, group: Group, method: string, resource: string, qs: string, body: unknown, opts: CallOpts): Promise<Outcome> {
  const one = (shard: Shard, query: string, payload: unknown): Promise<Outcome> =>
    shard.kind === 'postgrest'
      ? deps.postgrest(shard, method, query ? `${resource}?${query}` : resource, payload, opts)
      : runSqlite(shard, resource, method, query, payload, opts.prefer ?? [], deps.fetcher, opts.timeoutMs);

  const shards = distinctShards(group);
  if (resource.startsWith('rpc/')) {
    if (shards[0].kind !== 'postgrest') return fail(`${resource} needs a Postgres shard`);
    return deps.postgrest(shards[0], method, resource, body, opts);
  }
  if (shards.length === 1) return one(shards[0], qs, body);

  const key = HASH_KEY[resource];
  if (!key) return fail(`${resource} has no hash key`);

  if (method === 'POST') {
    const rows = (Array.isArray(body) ? body : [body]) as Array<Record<string, unknown>>;
    const buckets = new Map<Shard, Array<Record<string, unknown>>>();
    for (const row of rows) {
      const v = row?.[key];
      if (v === undefined || v === null || v === '') return fail(`every ${resource} row needs ${key}`);
      const shard = slotFor(group, String(v));
      buckets.set(shard, [...(buckets.get(shard) ?? []), row]);
    }
    const out: unknown[] = [];
    let first: Response | null = null;
    for (const [shard, part] of buckets) {
      const r = await one(shard, qs, Array.isArray(body) ? part : part[0]);
      if (!r.ok) return r;
      first ??= r.res;
      out.push(...(await rowsIn(r.res)));
    }
    if (!first) return { ok: true, res: new Response(null, { status: 201 }) };
    const representation = (opts.prefer ?? []).includes('return=representation');
    return { ok: true, res: jsonResponse(201, representation ? out : null) };
  }

  const pinned = eqValue(qs, key);
  if (pinned !== null) return one(slotFor(group, pinned), qs, body);

  // No key in the filter: every shard.
  if (method === 'GET') return fanOutRead(shards, qs, (s, q) => one(s, q, undefined));
  const out: unknown[] = [];
  let status = 204;
  for (const shard of shards) {
    const r = await one(shard, qs, body);
    if (!r.ok) return r;
    if (r.res.status !== 204) status = r.res.status;
    out.push(...(await rowsIn(r.res)));
  }
  return { ok: true, res: jsonResponse(status, status === 204 ? null : out) };
}

/** The value of `col=eq.<v>` in a query string, decoded; null when the filter does not pin it. */
export function eqValue(qs: string, col: string): string | null {
  for (const part of qs.split('&')) {
    if (part.startsWith(`${col}=eq.`)) {
      try { return decodeURIComponent(part.slice(col.length + 4)); } catch { return null; }
    }
  }
  return null;
}

async function rowsIn(res: Response): Promise<unknown[]> {
  if (res.status === 204) return [];
  const text = await res.clone().text();
  if (!text) return [];
  try {
    const body = JSON.parse(text) as unknown;
    return Array.isArray(body) ? body : [body];
  } catch {
    return [];
  }
}

function jsonResponse(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return body === null
    ? new Response(null, { status: status === 200 ? 204 : status, headers })
    : new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
}

/**
 * A read over every shard: each is asked for offset+limit rows from the start,
 * the rows are merged in the query's order, then offset and limit apply.
 */
async function fanOutRead(shards: Shard[], qs: string, read: (s: Shard, q: string) => Promise<Outcome>): Promise<Outcome> {
  const parts = qs ? qs.split('&') : [];
  const get = (k: string) => parts.find((p) => p.startsWith(`${k}=`))?.slice(k.length + 1);
  const limit = get('limit') !== undefined ? Number(get('limit')) : null;
  const offset = get('offset') !== undefined ? Number(get('offset')) : 0;
  const rest = parts.filter((p) => !p.startsWith('limit=') && !p.startsWith('offset='));
  if (limit !== null) rest.push(`limit=${offset + limit}`);
  const shardQs = rest.join('&');

  const rows: Array<Record<string, unknown>> = [];
  let total: number | null = 0;
  for (const shard of shards) {
    const r = await read(shard, shardQs);
    if (!r.ok) return r;
    rows.push(...((await rowsIn(r.res)) as Array<Record<string, unknown>>));
    const t = Number((r.res.headers.get('content-range') ?? '').split('/')[1]);
    total = total !== null && Number.isFinite(t) ? total + t : null;
  }
  const order = get('order');
  if (order) rows.sort(comparator(decodeURIComponent(order)));
  const page = rows.slice(offset, limit === null ? undefined : offset + limit);
  const range = page.length ? `${offset}-${offset + page.length - 1}` : '*';
  return { ok: true, res: jsonResponse(200, page, { 'content-range': `${range}/${total ?? '*'}` }) };
}

/** Postgres order: NULLs last ascending, first descending, unless nullsfirst/nullslast says otherwise. */
export function comparator(order: string): (a: Record<string, unknown>, b: Record<string, unknown>) => number {
  const terms = order.split(',').map((t) => {
    const [col, dir = 'asc', nulls] = t.trim().split('.');
    const desc = dir === 'desc';
    return { col, desc, nullsFirst: nulls ? nulls === 'nullsfirst' : desc };
  });
  return (a, b) => {
    for (const { col, desc, nullsFirst } of terms) {
      const x = a[col];
      const y = b[col];
      if (x == null || y == null) {
        if (x == null && y == null) continue;
        return (x == null) === nullsFirst ? -1 : 1;
      }
      const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x) < String(y) ? -1 : String(x) > String(y) ? 1 : 0;
      if (c) return desc ? -c : c;
    }
    return 0;
  };
}
