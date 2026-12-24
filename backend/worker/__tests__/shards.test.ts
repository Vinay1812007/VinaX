/**
 * Database shards (SHARD_MAP): routing by table group, hashing the blobs
 * tables over two SQLite databases, PostgREST-on-SQLite, dual writes while a group
 * moves, and the core functions that reach into a moved group.
 *
 * Turso and D1 are played by real SQLite databases (node:sqlite) behind fake
 * HTTP endpoints that speak their wire formats; Supabase and Neon by a
 * recorder that answers PostgREST-style.
 */
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { databaseUsage, db, q } from '../functions/_lib/db';
import { NO_DEVICE, partsOf, purgeArchive, rawDaysFor, runEventArchive, type ArchivePage } from '../functions/_lib/eventArchive';
import { fnv1a, shardMap, slotFor, type Group } from '../functions/_lib/shards/config';
import { comparator, eqValue } from '../functions/_lib/shards/route';
import * as database from '../functions/api/admin/database';
import { splitList, useLocalSqlite } from '../functions/_lib/shards/sqlite';
import { localSqlite } from '../../server/localSqlite';
import { copyPage, copyRefusal, moveGroup, repairKeys, verifyGroup } from '../functions/_lib/shards/backfill';

const SCHEMA = ['blobs', 'archive'].map((f) => readFileSync(new URL(`../../supabase/shards/${f}.sqlite.sql`, import.meta.url), 'utf8')).join('\n');

// ------------------------------------------------------------- fake servers

type Row = Record<string, unknown>;
interface PgCall { host: string; method: string; path: string; query: string; prefer: string; body: unknown }

let turso: DatabaseSync;
let d1: DatabaseSync;
let pg: PgCall[];
let d1Down: string;
let pgAnswer: (c: PgCall) => Response | null;

function fresh(): DatabaseSync {
  const d = new DatabaseSync(':memory:');
  d.exec(SCHEMA);
  return d;
}

const toWire = (v: unknown) =>
  v === null || v === undefined ? { type: 'null' }
    : typeof v === 'number' || typeof v === 'bigint' ? (Number.isInteger(Number(v)) ? { type: 'integer', value: String(v) } : { type: 'float', value: Number(v) })
      : { type: 'text', value: String(v) };
const fromWire = (v: { type: string; value?: unknown }) => (v.type === 'null' ? null : v.type === 'integer' ? Number(v.value) : v.value);

type Cond = { type: 'ok'; step: number } | { type: 'not'; cond: Cond };

/** Hrana-over-HTTP batch with step conditions, as Turso runs it. */
function libsql(database: DatabaseSync, body: { requests: Array<{ type: string; batch?: { steps: Array<{ stmt: { sql: string; args?: Array<{ type: string; value?: unknown }> }; condition?: Cond }> } }> }) {
  const results = body.requests.map((req) => {
    if (req.type === 'close') return { type: 'ok', response: { type: 'close' } };
    const stepResults: unknown[] = [];
    const stepErrors: unknown[] = [];
    const holds = (c: Cond): boolean => (c.type === 'ok' ? stepResults[c.step] != null : !holds(c.cond));
    req.batch!.steps.forEach((step, i) => {
      stepResults[i] = null;
      stepErrors[i] = null;
      if (step.condition && !holds(step.condition)) return;
      try {
        const st = database.prepare(step.stmt.sql);
        const args = (step.stmt.args ?? []).map(fromWire) as Array<string | number | null>;
        const rows = st.columns().length ? (st.all(...args) as Row[]) : (st.run(...args), []);
        const changes = Number((database.prepare('SELECT changes() AS c').get() as Row).c);
        const cols = st.columns().map((c) => ({ name: c.name }));
        stepResults[i] = { cols, rows: rows.map((r) => cols.map((c) => toWire(r[c.name]))), affected_row_count: changes };
      } catch (e) {
        stepErrors[i] = { message: (e as Error).message };
      }
    });
    return { type: 'ok', response: { type: 'batch', result: { step_results: stepResults, step_errors: stepErrors } } };
  });
  return new Response(JSON.stringify({ results }), { status: 200 });
}

/** Cloudflare's POST …/d1/database/<id>/query with a `batch`: one transaction. */
function d1Query(database: DatabaseSync, body: { batch: Array<{ sql: string; params?: Array<string | number | null> }> }) {
  try {
    database.exec('BEGIN');
    const results = body.batch.map((s) => {
      const st = database.prepare(s.sql);
      const rows = st.columns().length ? (st.all(...(s.params ?? [])) as Row[]) : (st.run(...(s.params ?? [])), []);
      return { success: true, results: rows, meta: { changes: Number((database.prepare('SELECT changes() AS c').get() as Row).c), size_after: 12_288 } };
    });
    database.exec('COMMIT');
    return new Response(JSON.stringify({ success: true, errors: [], messages: [], result: results }), { status: 200 });
  } catch (e) {
    database.exec('ROLLBACK');
    return new Response(JSON.stringify({ success: false, errors: [{ code: 7500, message: `${(e as Error).message}: SQLITE_ERROR` }], messages: [], result: [] }), { status: 400 });
  }
}

beforeEach(() => {
  turso = fresh();
  d1 = fresh();
  pg = [];
  d1Down = '';
  pgAnswer = () => null;
  vi.stubGlobal('fetch', vi.fn(async (u: unknown, init?: RequestInit) => {
    const url = new URL(String(u));
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    if (url.host === 'blobs.turso.test') {
      expect((init?.headers as Record<string, string>).authorization).toBe('Bearer turso-token');
      return libsql(turso, body);
    }
    if (url.host === 'api.cloudflare.test') {
      expect((init?.headers as Record<string, string>).authorization).toBe('Bearer d1-token');
      expect(url.pathname).toBe('/client/v4/accounts/acc/d1/database/db1/query');
      if (d1Down) return new Response(JSON.stringify({ success: false, errors: [{ code: 10000, message: d1Down }] }), { status: 500 });
      return d1Query(d1, body);
    }
    const headers = (init?.headers ?? {}) as Record<string, string>;
    const call: PgCall = { host: url.host, method: init?.method ?? 'GET', path: url.pathname, query: url.search.slice(1), prefer: headers.prefer ?? '', body };
    pg.push(call);
    const custom = pgAnswer(call);
    if (custom) return custom;
    if (call.method === 'POST' && call.prefer.includes('return=representation')) {
      const rows = (Array.isArray(body) ? body : [body]).map((r: Row, i: number) => ({ id: `gen-${i}`, ...r }));
      return new Response(JSON.stringify(rows), { status: 201 });
    }
    return call.method === 'GET' ? new Response('[]', { status: 200, headers: { 'content-range': '*/0' } }) : new Response(null, { status: 204 });
  }));
});
afterEach(() => vi.unstubAllGlobals());

const BASE = { SUPABASE_URL: 'https://core.supabase.test', SUPABASE_SERVICE_ROLE_KEY: 'core-key' };
const SHARDS = {
  neon: { kind: 'postgrest', url: 'https://neon.test/', key: '$NEON_KEY' },
  turso: { kind: 'libsql', url: 'libsql://blobs.turso.test', key: 'turso-token' },
  local: { kind: 'sqlite', url: 'file:archive.db' },
  d1: { kind: 'd1', url: 'https://api.cloudflare.test/client/v4/accounts/acc/d1/database/db1', key: 'd1-token' },
};
function env(groups: Record<string, unknown>) {
  return { ...BASE, NEON_KEY: 'neon-jwt', SHARD_MAP: JSON.stringify({ shards: SHARDS, groups }) };
}
const BLOBS = env({ blobs: { shards: ['turso', 'd1'], read: 'new' } });
const blobsGroup = () => (shardMap(BLOBS) as { groups: { blobs: Group } }).groups.blobs;
const where = (key: string) => (slotFor(blobsGroup(), key).id === 'turso' ? turso : d1);
const other = (key: string) => (where(key) === turso ? d1 : turso);

/** Two account ids that hash to different shards. */
function oneOnEach(): [string, string] {
  let a = '';
  let b = '';
  for (let i = 0; !a || !b; i += 1) {
    const id = `acc_${i}`;
    if (slotFor(blobsGroup(), id).id === 'turso') a ||= id;
    else b ||= id;
  }
  return [a, b];
}

// ---------------------------------------------------------------- config

describe('SHARD_MAP', () => {
  it('unset: every table stays on Supabase', async () => {
    await db.select(BASE, 'account_backups', q().eq('account_id', 'a'));
    await db.select(BASE, 'shared_playlists', q().limit(1));
    expect(pg.map((c) => `${c.host}${c.path}`)).toEqual(['core.supabase.test/rest/v1/account_backups', 'core.supabase.test/rest/v1/shared_playlists']);
  });

  it('reads $NAME keys from env and refuses an unusable map, for the grouped tables only', async () => {
    const m = shardMap(env({ blobs: { shards: ['neon'], read: 'new' } }));
    expect(typeof m === 'object' && m?.groups.blobs?.slots[0].key).toBe('neon-jwt');
    expect(shardMap({ SHARD_MAP: '{' })).toBe('SHARD_MAP is not valid JSON');
    expect(shardMap({ NEON_KEY: 'k', SHARD_MAP: JSON.stringify({ shards: SHARDS, groups: { blobs: { shards: ['nope'], read: 'new' } } }) })).toMatch(/no shard "nope"/);
    expect(shardMap({ SHARD_MAP: JSON.stringify({ shards: SHARDS, groups: {} }) })).toBe('shard "neon": key is empty');

    const broken = { ...BASE, SHARD_MAP: '{' };
    const moved = await db.select(broken, 'account_backups', q().eq('account_id', 'a'));
    expect(moved.ok).toBe(false);
    if (!moved.ok) expect(moved.error).toBe('not_configured');
    expect((await db.select(broken, 'listeners', q().limit(1))).ok).toBe(true);
  });

  it('skips the retired "ai" group and its database, so an old map keeps the rest working', async () => {
    const groups = { ai: { shards: ['neon'], read: 'new', dualWrite: true }, blobs: { shards: ['turso'], read: 'new' }, archive: { shards: ['d1'] } };
    const old = { ...BASE, SHARD_MAP: JSON.stringify({ shards: SHARDS, groups }) }; // the key of "neon" is already gone
    const m = shardMap(old);
    expect(typeof m === 'object' && Object.keys(m?.groups ?? {})).toEqual(['blobs', 'archive']);
    expect((await db.insert(old, 'account_backups', { account_id: 'a', payload: {} })).ok).toBe(true);
    expect(pg).toEqual([]);
    // A database another group still uses is not skipped.
    expect(shardMap({ SHARD_MAP: JSON.stringify({ shards: SHARDS, groups: { ...groups, blobs: { shards: ['neon'], read: 'new' } } }) })).toBe('shard "neon": key is empty');
    expect(shardMap(env({ nope: { shards: ['neon'], read: 'new' } }))).toMatch(/unknown group "nope"/);
  });

  it('hashes with FNV-1a, stable everywhere', () => {
    expect(fnv1a('a')).toBe(0xe40c292c);
    expect(fnv1a('')).toBe(0x811c9dc5);
  });
});

// ------------------------------------------------------------ blobs shards

describe('blobs on Turso + D1', () => {
  it('the account backup flow: first copy, read, versioned update, stale update', async () => {
    const [a] = oneOnEach();
    const made = await db.insert<Row>(BLOBS, 'account_backups', { account_id: a, payload: { library: [1, 2] }, version: 1, bytes: 20, updated_at: '2026-12-11T10:00:00Z' }, { returning: true, onConflict: 'account_id', ignoreDuplicates: true });
    expect(made.ok && made.rows).toEqual([{ account_id: a, payload: { library: [1, 2] }, version: 1, bytes: 20, updated_at: '2026-12-11T10:00:00.000Z' }]);
    // The row sits on its own shard only.
    expect(where(a).prepare('SELECT count(*) AS n FROM account_backups').get()).toEqual({ n: 1 });
    expect(other(a).prepare('SELECT count(*) AS n FROM account_backups').get()).toEqual({ n: 0 });

    const again = await db.insert<Row>(BLOBS, 'account_backups', { account_id: a, payload: {}, version: 1, bytes: 2 }, { returning: true, onConflict: 'account_id', ignoreDuplicates: true });
    expect(again.ok && again.rows).toEqual([]); // a collision answers no rows

    const head = await db.one<Row>(BLOBS, 'account_backups', q().eq('account_id', a).select('version,updated_at'));
    expect(head.ok && head.value).toEqual({ version: 1, updated_at: '2026-12-11T10:00:00.000Z' });

    const done = await db.update<Row>(BLOBS, 'account_backups', q().eq('account_id', a).eq('version', 1).select('version,updated_at'), { payload: { library: [3] }, version: 2, bytes: 14, updated_at: '2026-12-11T11:00:00Z' }, { returning: true });
    expect(done.ok && done.rows).toEqual([{ version: 2, updated_at: '2026-12-11T11:00:00.000Z' }]);
    const stale = await db.update<Row>(BLOBS, 'account_backups', q().eq('account_id', a).eq('version', 1), { version: 2 }, { returning: true });
    expect(stale.ok && stale.rows).toEqual([]);

    const full = await db.one<Row>(BLOBS, 'account_backups', q().eq('account_id', a).select('version,updated_at,payload'));
    expect(full.ok && full.value?.payload).toEqual({ library: [3] });
    expect(pg).toEqual([]); // Supabase never asked
  });

  it('a plain insert of an existing key is a conflict (23505), as on Postgres', async () => {
    const row = { id: 'abcdefabcdef', owner_id: 'o1', name: 'Mix', songs: [], public: false, version: 1 };
    expect((await db.insert(BLOBS, 'shared_playlists', row)).ok).toBe(true);
    const dup = await db.insert(BLOBS, 'shared_playlists', row);
    expect(dup.ok).toBe(false);
    if (!dup.ok) expect([dup.error, dup.code]).toEqual(['conflict', '23505']);
    const badRow = await db.insert(BLOBS, 'shared_playlists', { id: 'x1', owner_id: 'o1', name: '', songs: [] });
    expect(!badRow.ok && badRow.code).toBe('23514'); // the name length check
  });

  it('lists across shards in order, with limit, offset and an exact count', async () => {
    const ids = Array.from({ length: 8 }, (_, i) => `pl${String(i).padStart(10, '0')}`);
    await db.insert(BLOBS, 'shared_playlists', ids.map((id, i) => ({ id, owner_id: 'owner', name: `P${i}`, songs: [{ id: i }], public: i % 2 === 0, updated_at: `2026-12-0${i + 1}T00:00:00Z` })));
    await db.insert(BLOBS, 'shared_playlists', { id: 'someoneelse', owner_id: 'x', name: 'X', songs: [] });
    expect(new Set(ids.map((id) => slotFor(blobsGroup(), id).id)).size).toBe(2); // really spread

    const page = await db.select<Row>(BLOBS, 'shared_playlists', q().eq('owner_id', 'owner').order('updated_at', 'desc').limit(3).offset(1));
    expect(page.ok && page.rows.map((r) => r.name)).toEqual(['P6', 'P5', 'P4']);
    expect(page.ok && page.rows[0].public).toBe(true);
    expect(page.ok && page.rows[0].songs).toEqual([{ id: 6 }]);
    const n = await db.count(BLOBS, 'shared_playlists', q().eq('owner_id', 'owner'));
    expect(n.ok && n.value).toBe(8);

    const gone = await db.remove<Row>(BLOBS, 'shared_playlists', q().eq('owner_id', 'owner'), { returning: true });
    expect(gone.ok && gone.rows.length).toBe(8);
    expect((await db.count(BLOBS, 'shared_playlists')).ok && (await db.count(BLOBS, 'shared_playlists'))).toEqual({ ok: true, value: 1 });
  });

  it('understands the filters the Query builder writes', async () => {
    await db.insert(BLOBS, 'shared_playlists', [
      { id: 'a1', owner_id: 'o', name: 'Road, "trip" 50%', description: null, songs: [], updated_at: '2026-01-01T00:00:00Z' },
      { id: 'b2', owner_id: 'o', name: 'Gym', description: 'loud', songs: [], updated_at: '2026-06-01T00:00:00Z' },
      { id: 'c3', owner_id: 'o', name: 'Sleep', description: null, songs: [], updated_at: '2026-12-01T00:00:00Z' },
    ]);
    const names = async (query: ReturnType<typeof q>) => {
      const r = await db.select<Row>(BLOBS, 'shared_playlists', query.order('id'));
      return r.ok ? r.rows.map((x) => x.id) : r.error;
    };
    expect(await names(q().in('id', ['a1', 'c3']))).toEqual(['a1', 'c3']);
    expect(await names(q().is('description', 'null'))).toEqual(['a1', 'c3']);
    expect(await names(q().not('id', 'eq', 'b2'))).toEqual(['a1', 'c3']);
    expect(await names(q().gte('updated_at', '2026-06-01T00:00:00.000+00:00'))).toEqual(['b2', 'c3']);
    expect(await names(q().ilike('name', '*road, "TRIP" 50\\%*'))).toEqual(['a1']);
    expect(await names(q().or('name.ilike.*sle*', 'description.eq.loud'))).toEqual(['b2', 'c3']);
    expect(await names(q().eq('nope', 1))).toBe('bad_request'); // unknown column, never SQL
  });

  it('rows without the hash key are refused; Supabase is untouched', async () => {
    const r = await db.insert(BLOBS, 'account_backups', { payload: {} });
    expect(!r.ok && r.error).toBe('bad_request');
    expect(pg).toEqual([]);
  });

  it('weights: a shard listed twice takes two slots', () => {
    const m = shardMap(env({ blobs: { shards: ['turso', 'turso', 'd1'], read: 'new' } }));
    const g = (m as { groups: { blobs: Group } }).groups.blobs;
    const share = Array.from({ length: 3000 }, (_, i) => slotFor(g, `k${i}`).id).filter((id) => id === 'turso').length / 3000;
    expect(share).toBeGreaterThan(0.6);
    expect(share).toBeLessThan(0.73);
  });
});

// ------------------------------------------------------ a group on Postgres

describe('a group on another Postgres', () => {
  it('read new: the group goes there, the rest stays on Supabase', async () => {
    const e = env({ blobs: { shards: ['neon'], read: 'new' } });
    await db.select(e, 'account_backups', q().eq('account_id', 'a').limit(5));
    await db.rpc(e, 'stats_overview');
    await db.select(e, 'accounts', q().limit(1));
    expect(pg.map((c) => `${c.host}${c.path}?${c.query}`)).toEqual([
      'neon.test/account_backups?account_id=eq.a&limit=5',
      'core.supabase.test/rest/v1/rpc/stats_overview?',
      'core.supabase.test/rest/v1/accounts?limit=1',
    ]);
  });

  it('dual write while moving: the row Supabase made is upserted, as is, on the other side', async () => {
    const e = env({ blobs: { shards: ['neon'], read: 'old', dualWrite: true } });
    const r = await db.insert(e, 'shared_playlists', { owner_id: 'a', name: 'Hi' });
    expect(r.ok && r.rows).toEqual([]); // the caller did not ask for rows
    expect(pg.map((c) => [c.host, c.method, c.prefer, c.body])).toEqual([
      ['core.supabase.test', 'POST', 'return=representation', { owner_id: 'a', name: 'Hi' }],
      ['neon.test', 'POST', 'resolution=merge-duplicates,return=minimal', [{ id: 'gen-0', owner_id: 'a', name: 'Hi' }]],
    ]);

    pg = [];
    await db.update(e, 'shared_playlists', q().eq('id', 'gen-0'), { name: 'Renamed' }, { returning: true });
    expect(pg.map((c) => [c.host, c.method, c.query, c.prefer])).toEqual([
      ['core.supabase.test', 'PATCH', 'id=eq.gen-0', 'return=representation'],
      ['neon.test', 'PATCH', 'id=eq.gen-0', 'return=minimal'],
    ]);
  });

  it('a failed copy is logged, never returned', async () => {
    const e = env({ blobs: { shards: ['neon'], read: 'old', dualWrite: true } });
    pgAnswer = (c) => (c.host === 'neon.test' ? new Response('{"message":"down"}', { status: 503 }) : null);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const r = await db.remove(e, 'shared_playlists', q().eq('id', 'p1'));
    expect(r.ok).toBe(true);
    expect(warn.mock.calls[0][0]).toContain('"at":"db.dualWrite"');
    warn.mockRestore();
  });
});

// ------------------------------------------------------------- across shards

describe('core functions that reach a moved group', () => {
  const ALL = BLOBS;

  it('deleting an account deletes its rows on every shard', async () => {
    const [a, b] = oneOnEach();
    for (const id of [a, b]) await db.insert(ALL, 'account_backups', { account_id: id, payload: {} });
    await db.insert(ALL, 'shared_playlists', [{ id: 'p1', owner_id: a, name: 'A', songs: [] }, { id: 'p2', owner_id: b, name: 'B', songs: [] }]);
    pgAnswer = (c) => (c.path.endsWith('/accounts') && c.method === 'DELETE' ? new Response(JSON.stringify([{ id: a }]), { status: 200 }) : null);

    const r = await db.remove(ALL, 'accounts', q().eq('id', a));
    expect(r.ok && r.rows).toEqual([]);
    expect(where(a).prepare('SELECT account_id FROM account_backups').all()).toEqual([]);
    expect((await db.select<Row>(ALL, 'shared_playlists', q().order('id'))).ok && (await db.select<Row>(ALL, 'shared_playlists', q())).rows).toHaveLength(1);
  });

  it('delete_listener finds the account first, then cascades', async () => {
    const [a] = oneOnEach();
    await db.insert(ALL, 'account_backups', { account_id: a, payload: {} });
    pgAnswer = (c) => (c.path.endsWith('/listeners') && c.method === 'GET' ? new Response(JSON.stringify([{ account_id: a }]), { status: 200 }) : c.path.endsWith('/rpc/delete_listener') ? new Response('{"listener":1}', { status: 200 }) : null);
    const r = await db.rpc(ALL, 'delete_listener', { p_listener: 'd_1' });
    expect(r.ok && r.value).toEqual({ listener: 1 });
    expect(where(a).prepare('SELECT count(*) AS n FROM account_backups').get()).toEqual({ n: 0 });
  });

  it('table_counts and user_profile take the moved tables from their shards', async () => {
    const [a, b] = oneOnEach();
    for (const id of [a, b]) await db.insert(ALL, 'account_backups', { account_id: id, payload: {}, version: 7, bytes: 99, updated_at: '2026-12-11T00:00:00Z' });
    pgAnswer = (c) => {
      if (c.path.endsWith('/rpc/table_counts')) return new Response(JSON.stringify({ accounts: 5, account_backups: 0 }), { status: 200 });
      if (c.path.endsWith('/rpc/user_profile')) return new Response(JSON.stringify({ account: { id: a }, backup: null }), { status: 200 });
      return null;
    };
    const counts = await db.rpc<Record<string, number>>(ALL, 'table_counts');
    expect(counts.ok && counts.value).toEqual({ accounts: 5, account_backups: 2 });
    const profile = await db.rpc<Row>(ALL, 'user_profile', { p_account: a });
    expect(profile.ok && profile.value.backup).toEqual({ version: 7, bytes: 99, updatedAt: '2026-12-11T00:00:00.000Z' });
  });
});

// ------------------------------------------------------------ moving data

describe('copying a group from Supabase', () => {
  const MOVING = env({ blobs: { shards: ['turso', 'd1'], read: 'old', dualWrite: true } });
  const old = Array.from({ length: 5 }, (_, i) => ({ account_id: `acc_${i}`, payload: { n: i }, version: 1, bytes: 9, updated_at: '2026-12-01T00:00:00+00:00' }));

  beforeEach(() => {
    pgAnswer = (c) => {
      if (c.host !== 'core.supabase.test' || c.method !== 'GET') return null;
      const params = new URLSearchParams(c.query);
      if (c.path.endsWith('/shared_playlists')) return new Response('[]', { status: 200, headers: { 'content-range': '*/0' } });
      let rows: Row[] = old;
      const inList = params.get('account_id');
      if (inList?.startsWith('in.')) rows = rows.filter((r) => inList.includes(`"${String(r.account_id)}"`));
      const from = Number(params.get('offset') ?? 0);
      const page = rows.slice(from, from + Number(params.get('limit') ?? 1000));
      return new Response(JSON.stringify(page), { status: 200, headers: { 'content-range': `0-0/${rows.length}` } });
    };
  });

  it('the console offers a copy only while it is safe', async () => {
    const ask = async (e: object) => ((await (await database.onRequestGet({ request: new Request('https://x.test/api/admin/database', { headers: { authorization: 'Bearer pw' } }), env: { ...e, ADMIN_LOGIN_PASSWORD: 'pw' } } as never)).json()) as { copies: string[] }).copies;
    pgAnswer = (c) => (c.path.endsWith('/meta') ? new Response('[{"value":{"version":31}}]', { status: 200 }) : null);
    expect(await ask(MOVING)).toEqual(['blobs']);
    expect(await ask(BLOBS)).toEqual([]);
    expect(await ask(BASE)).toEqual([]);
  });

  it('refuses unless the group still reads old with dualWrite on', () => {
    expect(copyRefusal(BLOBS, 'blobs')).toMatch(/already reads "new"/);
    expect(copyRefusal(env({ blobs: { shards: ['turso'], read: 'old' } }), 'blobs')).toMatch(/dualWrite/);
    expect(copyRefusal(MOVING, 'blobs')).toBeNull();
  });

  it('copies page by page onto each row\'s shard, then verifies and repairs', async () => {
    const first = await copyPage(MOVING, 'blobs', undefined, 0, 3);
    expect(first.ok && first.step).toEqual({ table: 'account_backups', offset: 0, copied: 3, next: { table: 'account_backups', offset: 3 } });
    const second = await copyPage(MOVING, 'blobs', 'account_backups', 3, 3);
    expect(second.ok && second.step.next).toEqual({ table: 'shared_playlists', offset: 0 });
    const last = await copyPage(MOVING, 'blobs', 'shared_playlists', 0, 3);
    expect(last.ok && last.step.next).toBeNull();
    for (const r of old) expect(where(r.account_id).prepare('SELECT version FROM account_backups WHERE account_id = ?').get(r.account_id)).toEqual({ version: 1 });

    let checks = await verifyGroup(MOVING, 'blobs');
    expect(checks[0]).toEqual({ table: 'account_backups', old: 5, new: 5, differ: [] });

    where('acc_2').prepare('UPDATE account_backups SET version = 0 WHERE account_id = ?').run('acc_2');
    checks = await verifyGroup(MOVING, 'blobs');
    expect(checks[0].differ).toEqual(['acc_2']);
    expect(await repairKeys(MOVING, 'account_backups', ['acc_2'])).toEqual({ ok: true, copied: 1 });
    expect((await verifyGroup(MOVING, 'blobs'))[0].differ).toEqual([]);
  });

  describe('the whole move, up to the switch', () => {
    it('copies everything and says both sides match', async () => {
      const lines: string[] = [];
      const r = await moveGroup(MOVING, 'blobs', (l) => lines.push(l));
      expect(r.match).toBe(true);
      expect(r.tables.map((t) => [t.table, t.old, t.new])).toEqual([['account_backups', 5, 5], ['shared_playlists', 0, 0]]);
      expect(lines).toEqual(['account_backups: 5 rows copied', 'shared_playlists: 0 rows copied']);
    });

    it('copies again what changed while it was copying', async () => {
      const answer = pgAnswer;
      let reads = 0;
      // The first full page shows acc_3 as it was; every later read shows version 2.
      pgAnswer = (c) => {
        const r = answer(c);
        if (!r || !c.path.endsWith('/account_backups')) return r;
        reads += 1;
        if (reads === 1) return r;
        const page = old.map((o) => (o.account_id === 'acc_3' ? { ...o, version: 2 } : o)).filter((o) => !c.query.includes('in.') || decodeURIComponent(c.query).includes(`"${o.account_id}"`));
        return new Response(JSON.stringify(Number(new URLSearchParams(c.query).get('offset') ?? 0) ? [] : page), { status: 200, headers: { 'content-range': '0-0/5' } });
      };
      const r = await moveGroup(MOVING, 'blobs');
      expect(r.match).toBe(true);
      expect(where('acc_3').prepare('SELECT version FROM account_backups WHERE account_id = ?').get('acc_3')).toEqual({ version: 2 });
    });

    it('never says match when a side cannot be read, a row is extra, or the group already switched', async () => {
      const answer = pgAnswer;
      pgAnswer = (c) => (c.query.includes('version') && c.path.endsWith('/account_backups') ? new Response('{"message":"x"}', { status: 500 }) : answer(c));
      expect((await moveGroup(MOVING, 'blobs')).match).toBe(false);
      pgAnswer = answer;
      where('acc_99').prepare("INSERT INTO account_backups (account_id, payload) VALUES ('acc_99', '{}')").run();
      expect((await moveGroup(MOVING, 'blobs')).match).toBe(false);
      expect(await moveGroup(BLOBS, 'blobs')).toMatchObject({ match: false, error: expect.stringMatching(/already reads/) });
    });
  });
});

// ------------------------------------------------------------------- pieces

// --------------------------------------------------------------- archive

describe('the event archive on D1', () => {
  const ARCHIVE = env({ archive: { shards: ['d1'] } });
  const rowsOf = (n: number, from = 0) => Array.from({ length: n }, (_, i) => [from + i, i * 1000, 'heartbeat', 0, 0, true, null, null, null]);
  const device = (listener_id: string, n: number): ArchivePage => ({ day: '2026-12-01', listener_id, n, data: { songs: [['s1', 'Song', 'Artist', null, 'telugu']], places: [['web', '1.0', 'IN', null, null]], rows: rowsOf(n) } });

  /** Supabase with one finished day of these devices waiting. */
  function waiting(devices: ArchivePage[], over: { archive?: number; bytes?: number } = {}) {
    const total = devices.reduce((n, d) => n + d.n, 0);
    let moved = false;
    pgAnswer = (c) => {
      const b = c.body as Record<string, unknown>;
      const json = (v: unknown) => new Response(JSON.stringify(v), { status: 200 });
      if (c.path.endsWith('/rpc/db_size')) return json({ bytes: over.bytes ?? 100 * 1024 * 1024, readOnly: false });
      if (c.path.endsWith('/rpc/events_next_day')) return json(moved ? null : { day: '2026-12-01', events: total, archive: over.archive ?? total });
      if (c.path.endsWith('/rpc/events_archive_page')) return json(devices.filter((d) => b.p_after === null || d.listener_id > String(b.p_after)).slice(0, Number(b.p_limit)));
      if (c.path.endsWith('/rpc/events_compact')) { moved = true; return json({ day: b.p_day, moved: total }); }
      return null;
    };
  }
  const compacted = () => pg.filter((c) => c.path.endsWith('/rpc/events_compact')).map((c) => c.body);
  const held = () => Number((d1.prepare('SELECT COALESCE(SUM(n), 0) AS n FROM event_archive').get() as Row).n);

  it('copies a day, counts it, then moves it; every page of devices', async () => {
    waiting(Array.from({ length: 120 }, (_, i) => device(i === 0 ? '' : `d_${String(i).padStart(3, '0')}`, 3)));
    const run = await runEventArchive(ARCHIVE);
    expect(run).toMatchObject({ state: 'ok', days: ['2026-12-01'], events: 360, rawDays: 3, more: false });
    expect(pg.filter((c) => c.path.endsWith('/rpc/events_archive_page')).map((c) => (c.body as Row).p_after)).toEqual([null, 'd_049', 'd_099']);
    expect(held()).toBe(360);
    expect((d1.prepare('SELECT COUNT(*) AS n FROM event_archive WHERE listener_id = ?').get(NO_DEVICE) as Row).n).toBe(1);
    expect(compacted()).toEqual([{ p_day: '2026-12-01', p_archived: 360 }]);
  });

  it('moves nothing when the archive is down, and starts the day again next time', async () => {
    waiting([device('d_1', 5)]);
    d1Down = 'internal error';
    const run = await runEventArchive(ARCHIVE);
    expect(run.state).toBe('failed');
    expect(compacted()).toEqual([]);
    // A copy that stopped half way is replaced, not added to.
    d1Down = '';
    d1.exec("INSERT INTO event_archive (day, listener_id, part, n, data) VALUES ('2026-12-01', 'd_old', 0, 4, '{}')");
    expect(await runEventArchive(ARCHIVE)).toMatchObject({ state: 'ok', events: 5 });
    expect(held()).toBe(5);
  });

  it('moves nothing when the count does not match', async () => {
    waiting([device('d_1', 5)], { archive: 6 });
    expect(await runEventArchive(ARCHIVE)).toMatchObject({ state: 'failed', error: '2026-12-01: the archive holds 5 of 6 events' });
    expect(compacted()).toEqual([]);
  });

  it('is off without an archive group, and fails closed on a broken map', async () => {
    waiting([device('d_1', 5)]);
    expect((await runEventArchive(BLOBS)).state).toBe('off');
    expect((await runEventArchive({ ...BASE, SHARD_MAP: '{' })).state).toBe('failed');
    expect(shardMap(env({ archive: { shards: ['neon'] } }))).toContain('SQLite shards only');
    expect(compacted()).toEqual([]);
  });

  it('keeps three days raw however full the database is (the least events_compact takes)', () => {
    expect([null, 0.5, 0.7, 0.84, 0.85, 1.2].map(rawDaysFor)).toEqual([3, 3, 3, 3, 3, 3]);
  });

  it('splits a day that is too long for one value; nothing is lost', () => {
    const big = device('d_1', 30_000);
    const parts = partsOf(big);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every((p) => JSON.stringify(p.data).length < 1_000_000)).toBe(true);
    expect(parts.reduce((n, p) => n + p.n, 0)).toBe(30_000);
    expect(parts.flatMap((p) => (p.data as { rows: unknown[] }).rows)).toEqual(big.data.rows);
    expect(parts.map((p) => 'songs' in (p.data as Row))).toEqual(parts.map((_, i) => i === 0));
  });

  it('deletes by age (India days) and with the person, archive first', async () => {
    for (const [day, who] of [['2026-11-01', 'd_1'], ['2026-11-02', 'd_1'], ['2026-11-02', 'd_2']]) {
      d1.prepare('INSERT INTO event_archive (day, listener_id, part, n, data) VALUES (?, ?, 0, 1, ?)').run(day, who, '{}');
    }
    // 20:00 UTC on 1 December is already 2 December in India.
    expect(await purgeArchive(ARCHIVE, 30, Date.parse('2026-12-01T20:00:00Z'))).toEqual({ ok: true });
    expect(held()).toBe(2);
    pgAnswer = (c) => (c.method === 'GET' && c.path.endsWith('/accounts') ? new Response(JSON.stringify([{ listener_id: 'd_1' }]), { status: 200 })
      : c.path.endsWith('/rpc/delete_listener') ? new Response('{"listener":1}', { status: 200 }) : null);
    d1Down = 'internal error';
    expect((await db.rpc(ARCHIVE, 'delete_listener', { p_listener: null, p_account: 'a_1' })).ok).toBe(false);
    expect(pg.some((c) => c.path.endsWith('/rpc/delete_listener'))).toBe(false);
    d1Down = '';
    expect((await db.rpc(ARCHIVE, 'delete_listener', { p_listener: null, p_account: 'a_1' })).ok).toBe(true);
    expect((d1.prepare('SELECT listener_id FROM event_archive').all() as Row[]).map((r) => r.listener_id)).toEqual(['d_2']);
  });

  describe('in a file on the server', () => {
    const LOCAL = env({ archive: { shards: ['local'] } });
    let dir: string;
    let files: ReturnType<typeof localSqlite>;
    beforeEach(() => {
      dir = mkdtempSync(join(tmpdir(), 'vinax-archive-'));
      files = localSqlite(dir);
      useLocalSqlite(files);
    });
    afterEach(() => { files.close(); useLocalSqlite(null); rmSync(dir, { recursive: true, force: true }); });
    const make = () => {
      const f = new DatabaseSync(join(dir, 'archive.db'));
      f.exec(readFileSync(new URL('../../supabase/shards/archive.sqlite.sql', import.meta.url), 'utf8'));
      f.close();
    };
    const inFile = async () => (await db.select<Row>(LOCAL, 'event_archive', q().select('day,listener_id,part,n').order('listener_id'))) as { ok: boolean; rows: Row[] };

    it('without its file it stops, moves nothing and makes no empty one', async () => {
      waiting([device('d_1', 5)]);
      expect(await runEventArchive(LOCAL)).toMatchObject({ state: 'failed', error: expect.stringContaining('no database file archive.db') });
      expect(compacted()).toEqual([]);
      expect(existsSync(join(dir, 'archive.db'))).toBe(false);
      useLocalSqlite(null);
      expect(await db.select(LOCAL, 'event_archive', q())).toMatchObject({ ok: false, error: 'unavailable' });
    });

    it('copies a day, counts it and moves it; deletes by age and with the person', async () => {
      make();
      waiting([device('d_1', 5), device('d_2', 3)]);
      expect(await runEventArchive(LOCAL)).toMatchObject({ state: 'ok', days: ['2026-12-01'], events: 8 });
      expect((await inFile()).rows).toEqual([{ day: '2026-12-01', listener_id: 'd_1', part: 0, n: 5 }, { day: '2026-12-01', listener_id: 'd_2', part: 0, n: 3 }]);
      expect((await databaseUsage(LOCAL))[1]).toMatchObject({ provider: 'This server', bytes: expect.any(Number) });
      pgAnswer = (c) => (c.path.endsWith('/rpc/delete_listener') ? new Response('{"listener":1}', { status: 200 }) : null);
      expect((await db.rpc(LOCAL, 'delete_listener', { p_listener: 'd_1', p_account: null })).ok).toBe(true);
      expect((await inFile()).rows.map((r) => r.listener_id)).toEqual(['d_2']);
      expect(await purgeArchive(LOCAL, 1, Date.parse('2026-12-20T00:00:00Z'))).toEqual({ ok: true });
      expect((await inFile()).rows).toEqual([]);
      // Nothing went to D1.
      expect(held()).toBe(0);
    });

    it('a write that fails half way leaves nothing', async () => {
      make();
      const row = (n: number | null) => ({ day: '2026-12-01', listener_id: `d_${n}`, part: 0, n, data: {} });
      expect(await db.insert(LOCAL, 'event_archive', [row(1), row(null)])).toMatchObject({ ok: false, code: '23502' });
      expect((await inFile()).rows).toEqual([]);
    });

    it('takes only a plain file name', () => {
      const bad = (url: string) => shardMap({ ...BASE, SHARD_MAP: JSON.stringify({ shards: { local: { kind: 'sqlite', url } }, groups: { archive: { shards: ['local'] } } }) });
      for (const url of ['file:../x.db', 'file:/etc/x.db', '/x.db', 'https://x.db']) expect(bad(url)).toContain('file:<name>.db');
    });
  });

  it('a spent daily allowance on D1 reads as unavailable, not as a bad query', async () => {
    d1Down = 'D1_ERROR: Exceeded daily limit of rows written';
    expect(await db.select(ARCHIVE, 'event_archive', q().eq('day', 'x'))).toMatchObject({ ok: false, error: 'unavailable' });
  });

  it('says how full every database is', async () => {
    pgAnswer = (c) => (c.path.endsWith('/rpc/db_size') ? new Response(JSON.stringify({ bytes: c.host === 'neon.test' ? 10 : 20, readOnly: false }), { status: 200 }) : null);
    const all = await databaseUsage(env({ blobs: { shards: ['turso', 'neon'], read: 'new' }, archive: { shards: ['d1'] } }));
    expect(all.map((d) => [d.id, d.provider, d.allowanceBytes / 1024 / 1024])).toEqual([['core', 'Supabase', 500], ['turso', 'Turso', 5120], ['neon', 'Neon', 1024], ['d1', 'Cloudflare D1', 500]]);
    expect(all.map((d) => d.bytes)).toEqual([20, expect.any(Number), 10, 12_288]);
    d1Down = 'no';
    expect((await databaseUsage(ARCHIVE))[1]).toMatchObject({ bytes: null, error: 'unavailable' });
  });
});

describe('helpers', () => {
  it('splitList honours quotes and escapes', () => {
    expect(splitList('"a,b",c,"d\\"e"')).toEqual(['a,b', 'c', 'd"e']);
    expect(splitList('name.ilike."*x,y*",id.eq.1', true)).toEqual(['name.ilike."*x,y*"', 'id.eq.1']);
  });
  it('eqValue finds the pinned key', () => {
    expect(eqValue('version=eq.1&account_id=eq.a%2Cb&select=x', 'account_id')).toBe('a,b');
    expect(eqValue('account_id=in.(a)', 'account_id')).toBeNull();
  });
  it('orders like Postgres: nulls last ascending, first descending', () => {
    const rows = [{ v: 2 }, { v: null }, { v: 1 }];
    expect([...rows].sort(comparator('v.asc')).map((r) => r.v)).toEqual([1, 2, null]);
    expect([...rows].sort(comparator('v.desc')).map((r) => r.v)).toEqual([null, 2, 1]);
    expect([...rows].sort(comparator('v.desc.nullslast')).map((r) => r.v)).toEqual([2, 1, null]);
  });
});
