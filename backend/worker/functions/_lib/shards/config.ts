/**
 * Database shards: which free database holds which tables.
 *
 * The tables are split by GROUP, because the SQL functions join tables of one
 * group and never reach into another:
 *
 *   core    — everything else (accounts, listeners, events, stats…): Supabase, as before
 *   blobs   — account_backups and shared_playlists: hashed by key over N SQLite
 *             shards (Turso)
 *   archive — event_archive, the raw usage events older than the recent days:
 *             SQLite shards only (a file on the server). It never lived on Supabase,
 *             so it has no "old" side: naming the group turns the archive on
 *             (_lib/eventArchive.ts)
 *
 * The map is one env value, SHARD_MAP (JSON). Unset, every table stays on the
 * Supabase pair and nothing changes. Moving a group is a series of edits to
 * that value, each one reversible without a deploy:
 *
 *   { "shards": {
 *       "turso": { "kind": "libsql",    "url": "libsql://vinax-blobs-me.turso.io", "key": "$TURSO_TOKEN" },
 *       "local": { "kind": "sqlite",    "url": "file:archive.db" } },
 *     "groups": {
 *       "blobs":   { "shards": ["turso"], "read": "new", "dualWrite": false },
 *       "archive": { "shards": ["local"] } } }
 *
 *   read: "old"   reads (and rpc) go to Supabase;  "new": to the group's shards
 *   dualWrite     every insert/update/delete also goes to the other side
 *
 * A key written "$NAME" is read from env NAME, so the secrets can live apart
 * from the map. A shard id listed twice in a group's `shards` takes two hash
 * slots (a weight). A shard may carry `allowanceMb`, the size its plan allows,
 * when that is not the free plan's (ALLOWANCE_MB).
 */

export type ShardKind = 'postgrest' | 'libsql' | 'd1' | 'sqlite';
export type GroupName = 'blobs' | 'archive';
/** The groups whose rows once lived on Supabase and can be copied from there. */
export type MovableGroup = Exclude<GroupName, 'archive'>;

export interface Shard {
  id: string;
  kind: ShardKind;
  /** postgrest: the base before the table (Supabase: …/rest/v1). libsql: libsql:// or https://. d1: Cloudflare's API URL of the database, up to its id. sqlite: file:<name>.db, in the server's data folder. */
  url: string;
  /** Empty for sqlite. */
  key: string;
  /** What the plan lets this database hold, in bytes. */
  allowanceBytes: number;
}

/** The free plans' size per database (2026-12): Neon 1 GB a project, Turso 5 GB, D1 500 MB a database. sqlite: our own cap on the server's disk. */
export const ALLOWANCE_MB: Record<ShardKind, number> = { postgrest: 1024, libsql: 5 * 1024, d1: 500, sqlite: 5 * 1024 };

export interface Group {
  /** Hash slots, in order (an id may repeat). */
  slots: Shard[];
  read: 'old' | 'new';
  dualWrite: boolean;
}

export interface ShardMap {
  groups: Partial<Record<GroupName, Group>>;
}

/** The tables each group owns. Every other table is core. */
export const GROUP_TABLES: Record<GroupName, readonly string[]> = {
  blobs: ['account_backups', 'shared_playlists'],
  archive: ['event_archive'],
};

/**
 * Groups this version no longer has, which a server's SHARD_MAP may still
 * name: skipped, with the databases only they use, so an old map keeps the
 * other groups working. "ai" held the chats of VinaX AI (removed in 1.40).
 */
const RETIRED_GROUPS = new Set(['ai']);

/** The column a blobs table is hashed on. */
export const HASH_KEY: Record<string, string> = {
  account_backups: 'account_id',
  shared_playlists: 'id',
  event_archive: 'listener_id',
};

/** Tables whose rows belong to an account, and the column naming it: what deleting the account must also delete on a shard. */
export const ACCOUNT_COLUMN: Record<string, string> = {
  account_backups: 'account_id',
  shared_playlists: 'owner_id',
};

const TABLE_GROUP = new Map<string, GroupName>();
for (const g of Object.keys(GROUP_TABLES) as GroupName[]) {
  for (const t of GROUP_TABLES[g]) TABLE_GROUP.set(t, g);
}

/** The group of a table; null for core (every `rpc/<fn>` is core). */
export function groupOf(resource: string): GroupName | null {
  return TABLE_GROUP.get(resource) ?? null;
}

/** FNV-1a, 32 bit: small, fast and the same everywhere (the backfill script uses this too). */
export function fnv1a(text: string): number {
  let h = 0x811c9dc5;
  const bytes = new TextEncoder().encode(text);
  for (const b of bytes) {
    h ^= b;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** The shard a key lives on. */
export function slotFor(group: Group, key: string): Shard {
  return group.slots[fnv1a(key) % group.slots.length];
}

/** Each shard of a group once, in slot order. */
export function distinctShards(group: Group): Shard[] {
  const seen = new Set<string>();
  return group.slots.filter((s) => (seen.has(s.id) ? false : (seen.add(s.id), true)));
}

// ------------------------------------------------------------------ parse

const KINDS = new Set<ShardKind>(['postgrest', 'libsql', 'd1', 'sqlite']);
const cache = new Map<string, ShardMap | string>();

/**
 * The parsed SHARD_MAP: null when unset (all core), a string naming the
 * problem when it is unusable. A bad map fails CLOSED: a group that moved
 * must never be read from the stale copy by mistake.
 */
export function shardMap(env: object): ShardMap | null | string {
  const raw = (env as Record<string, unknown>).SHARD_MAP;
  if (typeof raw !== 'string' || !raw.trim()) return null;
  // Keys may be "$NAME" references, so the cache is per map AND per resolved key set.
  const refs = [...raw.matchAll(/"\$([A-Z0-9_]+)"/g)].map((m) => `${m[1]}=${String((env as Record<string, unknown>)[m[1]] ?? '')}`);
  const cacheKey = `${raw}\n${refs.join('\n')}`;
  const hit = cache.get(cacheKey);
  if (hit !== undefined) return hit;
  const parsed = parse(raw, env as Record<string, unknown>);
  if (cache.size > 16) cache.clear();
  cache.set(cacheKey, parsed);
  return parsed;
}

function parse(raw: string, env: Record<string, unknown>): ShardMap | string {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return 'SHARD_MAP is not valid JSON';
  }
  if (!json || typeof json !== 'object') return 'SHARD_MAP must be an object';
  const { shards: rawShards, groups: rawGroups } = json as { shards?: unknown; groups?: unknown };
  if (!rawShards || typeof rawShards !== 'object') return 'SHARD_MAP.shards must be an object';
  if (!rawGroups || typeof rawGroups !== 'object') return 'SHARD_MAP.groups must be an object';

  const namedBy = (retired: boolean): Set<string> =>
    new Set(Object.entries(rawGroups).filter(([name]) => RETIRED_GROUPS.has(name) === retired).flatMap(([, g]) => ((g as { shards?: unknown[] } | null)?.shards ?? []).map(String)));
  const inUse = namedBy(false);
  const unused = new Set([...namedBy(true)].filter((id) => !inUse.has(id)));

  const shards = new Map<string, Shard>();
  for (const [id, v] of Object.entries(rawShards as Record<string, unknown>)) {
    if (unused.has(id)) continue;
    const s = v as { kind?: unknown; url?: unknown; key?: unknown; allowanceMb?: unknown };
    if (!KINDS.has(s?.kind as ShardKind)) return `shard "${id}": kind must be postgrest, libsql, d1 or sqlite`;
    if (s.kind === 'sqlite' && !(typeof s.url === 'string' && /^file:[a-z0-9_-]+\.db$/.test(s.url))) return `shard "${id}": url must be file:<name>.db`;
    if (s.kind !== 'sqlite' && (typeof s.url !== 'string' || !/^(https?|libsql):\/\//.test(s.url.trim()))) return `shard "${id}": url must be http(s):// or libsql://`;
    let key = typeof s.key === 'string' ? s.key.trim() : '';
    if (key.startsWith('$')) key = String(env[key.slice(1)] ?? '').trim();
    if (!key && s.kind !== 'sqlite') return `shard "${id}": key is empty`;
    const kind = s.kind as ShardKind;
    const mb = typeof s.allowanceMb === 'number' && s.allowanceMb > 0 ? s.allowanceMb : ALLOWANCE_MB[kind];
    shards.set(id, { id, kind, url: String(s.url).trim().replace(/\/+$/, ''), key, allowanceBytes: mb * 1024 * 1024 });
  }

  const groups: ShardMap['groups'] = {};
  for (const [name, v] of Object.entries(rawGroups as Record<string, unknown>)) {
    if (RETIRED_GROUPS.has(name)) continue;
    if (!(name in GROUP_TABLES)) return `unknown group "${name}" (use blobs or archive)`;
    const g = v as { shards?: unknown; read?: unknown; dualWrite?: unknown };
    if (!Array.isArray(g?.shards) || !g.shards.length) return `group "${name}": shards must be a non-empty list`;
    const slots: Shard[] = [];
    for (const id of g.shards) {
      const s = shards.get(String(id));
      if (!s) return `group "${name}": no shard "${String(id)}"`;
      slots.push(s);
    }
    if (name === 'archive') {
      if (slots.some((s) => s.kind === 'postgrest')) return 'group "archive": SQLite shards only (sqlite, d1 or libsql)';
      groups.archive = { slots, read: 'new', dualWrite: false };
      continue;
    }
    if (g.read !== 'old' && g.read !== 'new') return `group "${name}": read must be "old" or "new"`;
    groups[name as GroupName] = { slots, read: g.read, dualWrite: g.dualWrite === true };
  }
  return { groups };
}
