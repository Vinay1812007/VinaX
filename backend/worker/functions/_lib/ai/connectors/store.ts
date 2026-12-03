/**
 * VinaX AI — the listener's own connectors (schema version 27,
 * `ai_connectors`): remote MCP servers they added in Settings → Connectors,
 * with an optional key (sealed, secret.ts) and the server's tool list,
 * cached and refreshed every few hours or on request.
 */
import { db, q, type DbEnv, type Rows, type Value } from '../../db';
import type { AuthEnv } from '../../googleAuth';
import { McpClient, McpError } from './mcp';
import { openSecret, sealSecret } from './secret';
import type { ActiveConnector, ConnectorAuth, ConnectorRow, ToolDef } from './types';
import { allowedUrl } from './urlGuard';

export const COLS = 'id,account_id,name,url,auth,enabled,tools,tools_at,last_error,created_at,updated_at';
export const NAME_MAX = 60;
export const DEFAULT_MAX_PER_ACCOUNT = 10;
/** A cached tool list this old is read again before a reply. */
export const TOOLS_FRESH_MS = 6 * 60 * 60_000;

// eslint-disable-next-line no-control-regex
export const cleanName = (v: unknown): string => (typeof v === 'string' ? v.replace(/[\u0000-\u001F\u007F<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX) : '');

/** `vinax_music`-style slug for tool names, unique among `taken`. */
export function slugFor(name: string, taken: ReadonlySet<string>): string {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 24) || 'connector';
  let slug = base;
  for (let i = 2; taken.has(slug); i++) slug = `${base}_${i}`;
  return slug;
}

export function listConnectors(env: DbEnv, accountId: string): Promise<Rows<ConnectorRow>> {
  return db.select<ConnectorRow>(env, 'ai_connectors', q().eq('account_id', accountId).select(COLS).order('created_at'));
}

export function getConnector(env: DbEnv, accountId: string, id: string): Promise<Value<ConnectorRow | null>> {
  return db.one<ConnectorRow>(env, 'ai_connectors', q().eq('account_id', accountId).eq('id', id).select(COLS));
}

export function updateConnector(env: DbEnv, accountId: string, id: string, patch: Partial<Pick<ConnectorRow, 'name' | 'url' | 'auth' | 'enabled' | 'tools' | 'tools_at' | 'last_error' | 'updated_at'>>): Promise<Rows<ConnectorRow>> {
  return db.update<ConnectorRow>(env, 'ai_connectors', q().eq('account_id', accountId).eq('id', id), { ...patch, updated_at: patch.updated_at ?? new Date().toISOString() }, { returning: true });
}

export function deleteConnector(env: DbEnv, accountId: string, id: string): Promise<Rows<ConnectorRow>> {
  return db.remove<ConnectorRow>(env, 'ai_connectors', q().eq('account_id', accountId).eq('id', id), { returning: true });
}

/** The auth a request sends: the sealed key opened, as headers. */
export async function authHeaders(env: AuthEnv, auth: ConnectorAuth | null): Promise<Record<string, string> | null> {
  if (!auth) return {};
  const value = await openSecret(env, auth.sealed);
  if (!value) return null;
  if (auth.kind === 'header' && auth.header) return { [auth.header]: value };
  return { authorization: `Bearer ${value}` };
}

/** Seal a key from the page: `{ token }` is a bearer key; `{ header, value }` a named header. */
export async function sealAuth(env: AuthEnv, raw: unknown): Promise<ConnectorAuth | null | 'bad'> {
  const v = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
  if (!v) return null;
  const token = typeof v.token === 'string' ? v.token.trim() : '';
  const header = typeof v.header === 'string' ? v.header.trim() : '';
  const value = typeof v.value === 'string' ? v.value.trim() : '';
  if (token) {
    if (token.length > 2_000) return 'bad';
    const sealed = await sealSecret(env, token);
    return sealed ? { kind: 'bearer', sealed } : 'bad';
  }
  if (header && value) {
    if (!/^[A-Za-z][A-Za-z0-9-]{0,60}$/.test(header) || value.length > 2_000 || /^(host|content-length|mcp-session-id)$/i.test(header)) return 'bad';
    const sealed = await sealSecret(env, value);
    return sealed ? { kind: 'header', header, sealed } : 'bad';
  }
  return null;
}

/** Connect to a server and list its tools; the error kind when it cannot. */
export async function probeConnector(env: AuthEnv, url: string, auth: ConnectorAuth | null, fetcher: typeof fetch = fetch): Promise<{ ok: true; tools: ToolDef[] } | { ok: false; error: string }> {
  if (!allowedUrl(url)) return { ok: false, error: 'bad_url' };
  const headers = await authHeaders(env, auth);
  if (headers === null) return { ok: false, error: 'auth_unreadable' };
  try {
    const tools = await new McpClient({ url, headers }, fetcher).listTools();
    return { ok: true, tools };
  } catch (e) {
    return { ok: false, error: e instanceof McpError ? e.kind : 'network' };
  }
}

/** What the page is shown of a connector: never the key, only whether one is set. */
export function publicConnector(r: ConnectorRow): Record<string, unknown> {
  return {
    id: r.id,
    name: r.name,
    url: r.url,
    hasAuth: !!r.auth,
    authKind: r.auth?.kind ?? null,
    enabled: r.enabled,
    tools: Array.isArray(r.tools) ? r.tools.map((t) => ({ name: t.name, description: t.description })) : [],
    toolsAt: r.tools_at,
    lastError: r.last_error,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

/**
 * The listener's connectors in `ids`, enabled, as the chat uses them. A
 * stale or missing tool list is read again now (within `budgetMs`); a server
 * that does not answer keeps its cached list, or is left out with its error
 * written on the row.
 */
export async function activeCustomConnectors(env: DbEnv & AuthEnv, accountId: string, ids: readonly string[], taken: Set<string>, opts: { fetcher?: typeof fetch; now?: number; budgetMs?: number } = {}): Promise<ActiveConnector[]> {
  if (!ids.length) return [];
  const rows = await db.select<ConnectorRow>(env, 'ai_connectors', q().eq('account_id', accountId).is('enabled', 'true').in('id', [...ids]).select(COLS));
  if (!rows.ok) return [];
  const now = opts.now ?? Date.now();
  const out: ActiveConnector[] = [];
  await Promise.all(rows.rows.map(async (r) => {
    let tools = Array.isArray(r.tools) ? r.tools : null;
    const stale = !r.tools_at || now - Date.parse(r.tools_at) > TOOLS_FRESH_MS;
    if (!tools || stale) {
      const probe = await Promise.race([
        probeConnector(env, r.url, r.auth, opts.fetcher),
        new Promise<{ ok: false; error: string }>((res) => setTimeout(() => res({ ok: false, error: 'timeout' }), opts.budgetMs ?? 8_000)),
      ]);
      if (probe.ok) {
        tools = probe.tools;
        void updateConnector(env, accountId, r.id, { tools, tools_at: new Date(now).toISOString(), last_error: null }).catch(() => undefined);
      } else if (!tools) {
        void updateConnector(env, accountId, r.id, { last_error: probe.error }).catch(() => undefined);
      }
    }
    if (!tools?.length) return;
    const slug = slugFor(r.name, taken);
    taken.add(slug);
    out.push({ id: r.id, slug, name: r.name, kind: 'mcp', tools, url: r.url, auth: r.auth });
  }));
  // The order the listener gave.
  return out.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
}
