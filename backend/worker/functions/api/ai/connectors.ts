/**
 * VinaX AI — the listener's connectors (connectors/, schema 27).
 *
 *   GET  /api/ai/connectors
 *        → 200 { enabled, custom, max, builtin: [{ id, name, description, tools: [name] }],
 *                items: [{ id, name, url, hasAuth, authKind, enabled, tools: [{ name, description }], toolsAt, lastError, createdAt, updatedAt }] }
 *   POST /api/ai/connectors { name, url, auth?: { token } | { header, value } }
 *        → 201 { connector }   connects to the server, lists its tools and keeps it
 *        → 400 bad_request | bad_url | bad_auth · 403 connectors_off · 409 too_many · 422 cannot_connect { reason }
 *   Both: 401 signed_out · 429 rate_limited · 503 unavailable
 *
 * The key is sealed before it is stored and never sent back. The server's
 * address must be a public https host (connectors/urlGuard.ts).
 */
import { bearer, readSession } from '../../_lib/googleAuth';
import { CORS, json } from '../../_lib/authShared';
import { readJsonCapped } from '../../_lib/body';
import { rateLimitAsync } from '../../_lib/ratelimit';
import { db, dbConfigured } from '../../_lib/db';
import { aiSettings } from '../../_lib/ai/config';
import { allowedUrl, builtinConnectors, cleanName, describeBuiltin, listConnectors, probeConnector, publicConnector, sealAuth, type ConnectorRow } from '../../_lib/ai/connectors';
import type { AiEnv } from '../../_lib/ai/types';

interface Ctx { request: Request; env: AiEnv }

export const onRequestOptions = async (): Promise<Response> => new Response(null, { status: 204, headers: { ...CORS, 'access-control-allow-methods': 'GET, POST, OPTIONS' } });

/** The session and the owner's switches, or the refusal. */
export async function connectorGate(ctx: Ctx, route: string, write: boolean): Promise<{ sub: string; settings: Awaited<ReturnType<typeof aiSettings>> } | Response> {
  const limited = await rateLimitAsync(ctx.request, route, write ? { capacity: 10, refillPerMinute: 10 } : { capacity: 30, refillPerMinute: 30 }, ctx.env);
  if (limited) return limited;
  const sub = await readSession(ctx.env, bearer(ctx.request));
  if (!sub) return json({ error: 'signed_out' }, 401);
  if (!dbConfigured(ctx.env)) return json({ error: 'unavailable' }, 503);
  const settings = await aiSettings(ctx.env);
  if (write && (!settings.connectors.enabled || !settings.connectors.custom)) return json({ error: 'connectors_off' }, 403);
  return { sub, settings };
}

export const onRequestGet = async (ctx: Ctx): Promise<Response> => {
  const g = await connectorGate(ctx, 'ai-connectors', false);
  if (g instanceof Response) return g;
  const rows = await listConnectors(ctx.env, g.sub);
  if (!rows.ok) return json({ error: 'unavailable' }, 503);
  const c = g.settings.connectors;
  return json({
    enabled: c.enabled,
    custom: c.enabled && c.custom,
    max: c.maxPerAccount,
    builtin: c.enabled ? builtinConnectors(ctx.env, c).map(describeBuiltin) : [],
    items: rows.rows.map(publicConnector),
  });
};

export const onRequestPost = async (ctx: Ctx): Promise<Response> => {
  const g = await connectorGate(ctx, 'ai-connectors-write', true);
  if (g instanceof Response) return g;
  const read = await readJsonCapped<{ name?: unknown; url?: unknown; auth?: unknown } | null>(ctx.request, 16_000);
  if (!read.ok || !read.value || typeof read.value !== 'object') return json({ error: 'bad_request' }, 400);
  const url = typeof read.value.url === 'string' ? read.value.url.trim() : '';
  if (!allowedUrl(url)) return json({ error: 'bad_url' }, 400);
  const name = cleanName(read.value.name) || new URL(url).hostname.replace(/^www\./, '').slice(0, 60);
  const auth = await sealAuth(ctx.env, read.value.auth);
  if (auth === 'bad') return json({ error: 'bad_auth' }, 400);
  const have = await listConnectors(ctx.env, g.sub);
  if (!have.ok) return json({ error: 'unavailable' }, 503);
  if (have.rows.length >= g.settings.connectors.maxPerAccount) return json({ error: 'too_many', max: g.settings.connectors.maxPerAccount }, 409);
  if (have.rows.some((r) => r.url === url)) return json({ error: 'duplicate' }, 409);
  const probe = await probeConnector(ctx.env, url, auth);
  if (!probe.ok) return json({ error: 'cannot_connect', reason: probe.error }, 422);
  const now = new Date().toISOString();
  const row: ConnectorRow = { id: crypto.randomUUID(), account_id: g.sub, name, url, auth, enabled: true, tools: probe.tools, tools_at: now, last_error: null, created_at: now, updated_at: now };
  const made = await db.insert<ConnectorRow>(ctx.env, 'ai_connectors', row, { returning: true });
  if (!made.ok) return made.code === '23503' ? json({ error: 'signed_out' }, 401) : json({ error: 'unavailable' }, 503);
  return json({ connector: publicConnector(made.rows[0] ?? row) }, 201);
};
