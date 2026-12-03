/**
 * VinaX AI — one of the listener's connectors.
 *
 *   PATCH  /api/ai/connectors/:id { name?, enabled?, url?, auth?: { token } | { header, value } | null }
 *          → 200 { connector }   a new address or key is connected to first (422 cannot_connect otherwise); auth null removes the key
 *   POST   /api/ai/connectors/:id { action: "refresh" }
 *          → 200 { connector }   reads the server's tool list again
 *   DELETE /api/ai/connectors/:id → 200 { ok: true }
 *   → 400 bad_request | bad_url | bad_auth · 401 signed_out · 403 connectors_off · 404 not_found · 422 cannot_connect · 429 · 503
 */
import { CORS, json } from '../../../_lib/authShared';
import { readJsonCapped } from '../../../_lib/body';
import { allowedUrl, cleanName, deleteConnector, getConnector, probeConnector, publicConnector, sealAuth, updateConnector, type ConnectorAuth, type ConnectorRow } from '../../../_lib/ai/connectors';
import { isUuid } from '../../../_lib/ai/store';
import type { AiEnv } from '../../../_lib/ai/types';
import { connectorGate } from '../connectors';

interface Ctx { request: Request; env: AiEnv; params?: { id?: string } }

export const onRequestOptions = async (): Promise<Response> => new Response(null, { status: 204, headers: { ...CORS, 'access-control-allow-methods': 'PATCH, POST, DELETE, OPTIONS' } });

async function owned(ctx: Ctx): Promise<{ sub: string; row: ConnectorRow } | Response> {
  const g = await connectorGate(ctx, 'ai-connectors-write', true);
  if (g instanceof Response) return g;
  const id = ctx.params?.id;
  if (!isUuid(id)) return json({ error: 'not_found' }, 404);
  const r = await getConnector(ctx.env, g.sub, id);
  if (!r.ok) return json({ error: 'unavailable' }, 503);
  if (!r.value) return json({ error: 'not_found' }, 404);
  return { sub: g.sub, row: r.value };
}

const refreshed = async (ctx: Ctx, sub: string, row: ConnectorRow, url: string, auth: ConnectorAuth | null, extra: Partial<Pick<ConnectorRow, 'name' | 'enabled'>>): Promise<Response> => {
  const probe = await probeConnector(ctx.env, url, auth);
  if (!probe.ok) return json({ error: 'cannot_connect', reason: probe.error }, 422);
  const saved = await updateConnector(ctx.env, sub, row.id, { ...extra, url, auth, tools: probe.tools, tools_at: new Date().toISOString(), last_error: null });
  if (!saved.ok) return json({ error: 'unavailable' }, 503);
  return json({ connector: publicConnector(saved.rows[0] ?? { ...row, ...extra, url, auth, tools: probe.tools }) });
};

export const onRequestPatch = async (ctx: Ctx): Promise<Response> => {
  const o = await owned(ctx);
  if (o instanceof Response) return o;
  const read = await readJsonCapped<{ name?: unknown; enabled?: unknown; url?: unknown; auth?: unknown } | null>(ctx.request, 16_000);
  if (!read.ok || !read.value || typeof read.value !== 'object') return json({ error: 'bad_request' }, 400);
  const b = read.value;
  const extra: Partial<Pick<ConnectorRow, 'name' | 'enabled'>> = {};
  if (b.name !== undefined) {
    const name = cleanName(b.name);
    if (!name) return json({ error: 'bad_request' }, 400);
    extra.name = name;
  }
  if (b.enabled !== undefined) extra.enabled = b.enabled === true;
  let url = o.row.url;
  if (b.url !== undefined) {
    url = typeof b.url === 'string' ? b.url.trim() : '';
    if (!allowedUrl(url)) return json({ error: 'bad_url' }, 400);
  }
  let auth = o.row.auth;
  if (b.auth !== undefined) {
    if (b.auth === null) auth = null;
    else {
      const sealed = await sealAuth(ctx.env, b.auth);
      if (sealed === 'bad' || sealed === null) return json({ error: 'bad_auth' }, 400);
      auth = sealed;
    }
  }
  // A new address or key must connect before it is kept.
  if (url !== o.row.url || b.auth !== undefined) return refreshed(ctx, o.sub, o.row, url, auth, extra);
  if (!Object.keys(extra).length) return json({ connector: publicConnector(o.row) });
  const saved = await updateConnector(ctx.env, o.sub, o.row.id, extra);
  if (!saved.ok) return json({ error: 'unavailable' }, 503);
  return json({ connector: publicConnector(saved.rows[0] ?? { ...o.row, ...extra }) });
};

export const onRequestPost = async (ctx: Ctx): Promise<Response> => {
  const o = await owned(ctx);
  if (o instanceof Response) return o;
  const read = await readJsonCapped<{ action?: unknown } | null>(ctx.request, 2_000);
  if (!read.ok || read.value?.action !== 'refresh') return json({ error: 'bad_request' }, 400);
  return refreshed(ctx, o.sub, o.row, o.row.url, o.row.auth, {});
};

export const onRequestDelete = async (ctx: Ctx): Promise<Response> => {
  const o = await owned(ctx);
  if (o instanceof Response) return o;
  const gone = await deleteConnector(ctx.env, o.sub, o.row.id);
  if (!gone.ok) return json({ error: 'unavailable' }, 503);
  return json({ ok: true });
};
