/**
 * POST /api/push/subscribe { endpoint, keys: { p256dh, auth }, lang?, tzOffset?, previous? }
 *   (Authorization: Bearer vx1… when the listener is signed in with Google)
 *   → 200 { ok: true }
 *   → 400 bad_request | endpoint_rejected
 *   → 503 not_configured          no database on this Worker
 *
 * Keeps a browser push subscription as a `push_devices` row (channel `web`),
 * with the language, the device's UTC offset (quiet hours) and the edge's
 * coarse geo so the owner can send to a city. Re-subscribing refreshes the
 * row and switches it back on.
 *
 * Console rebuild — a request that carries the listener's VinaX session links the
 * device to that Google account (`account_id`); without one the link is
 * cleared (signed out). The console only sends to linked devices.
 *
 * 1.35 — `previous` is the endpoint this one replaces (the service worker's
 * `pushsubscriptionchange`, which has no session): the new row takes over its
 * account and language and the old one is switched off. An endpoint is a
 * secret only that browser and this server hold.
 */
import { db, dbConfigured, q, type DbEnv } from '../../_lib/db';
import { bearer, readSession, type AuthEnv } from '../../_lib/googleAuth';
import { asObject, clip, edgeGeo, intIn, jsonResponse } from '../../_lib/edge';
import { rateLimit } from '../../_lib/ratelimit';

/**
 * Known Web Push service hosts. Anything else would let an attacker register
 * an arbitrary URL as their "endpoint" and turn later fan-outs into an
 * authenticated beacon from Cloudflare's edge. Per-region hosts are matched
 * by pattern, never by suffix alone.
 */
const ALLOWED_PUSH_HOSTS: Array<string | RegExp> = [
  'fcm.googleapis.com',
  /^updates(-\w+)?\.push\.services\.mozilla\.com$/,
  /^wns2-[a-z0-9-]+\.notify\.windows\.com$/,
  'web.push.apple.com',
  /^api\.push\.apple\.com$/,
];

export function isAllowedPushEndpoint(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:') return false;
  const host = url.host.toLowerCase();
  return ALLOWED_PUSH_HOSTS.some((rule) => (typeof rule === 'string' ? host === rule : rule.test(host)));
}

/** Device UTC offset in minutes east, inside the real range, else null. */
export const cleanTzOffset = (v: unknown): number | null => intIn(v, -840, 840);

/** The Google account the request's session belongs to, or null (no session, forged, expired). */
export async function accountOfRequest(request: Request, env: AuthEnv): Promise<string | null> {
  const token = bearer(request);
  return token ? readSession(env, token) : null;
}

export const onRequestPost = async (context: { request: Request; env: DbEnv & AuthEnv }): Promise<Response> => {
  const { request, env } = context;
  const limited = rateLimit(request, 'push-subscribe', { capacity: 10, refillPerMinute: 10 }, env);
  if (limited) return limited;
  const body = asObject(await request.json().catch(() => null));
  const keys = asObject(body?.keys);
  const endpoint = clip(body?.endpoint, 2048);
  const p256dh = clip(keys?.p256dh, 200);
  const auth = clip(keys?.auth, 100);
  if (!endpoint || !p256dh || !auth) return jsonResponse({ error: 'bad_request' }, 400);
  if (!isAllowedPushEndpoint(endpoint)) return jsonResponse({ error: 'endpoint_rejected' }, 400);
  if (!dbConfigured(env)) return jsonResponse({ error: 'not_configured' }, 503);
  const geo = edgeGeo(request);
  let accountId = await accountOfRequest(request, env);
  let lang = clip(body?.lang, 8)?.toLowerCase() ?? null;
  const previous = clip(body?.previous, 2048);
  if (previous && previous !== endpoint && isAllowedPushEndpoint(previous)) {
    const was = q().eq('target', previous).eq('channel', 'web');
    const old = await db.select<{ account_id: string | null; lang: string | null }>(env, 'push_devices', q().eq('target', previous).eq('channel', 'web').eq('active', 'true').select('account_id,lang').limit(1));
    // Switched off meanwhile (or never known): nothing to carry on.
    if (old.ok && !old.rows.length && !accountId) return jsonResponse({ ok: true, linked: false });
    accountId ??= old.rows[0]?.account_id ?? null;
    lang ??= old.rows[0]?.lang ?? null;
    await db.update(env, 'push_devices', was, { active: false, updated_at: new Date().toISOString() });
  }
  const row = {
    channel: 'web',
    target: endpoint,
    p256dh,
    auth,
    platform: 'web',
    lang,
    country: geo.country,
    region: geo.region,
    city: geo.city,
    tz_offset: cleanTzOffset(body?.tzOffset),
    account_id: accountId,
    active: true,
    updated_at: new Date().toISOString(),
  };
  let r = await db.upsert(env, 'push_devices', row, 'target');
  // Never lose the device: a session for an account that no longer exists, or
  // a database still on schema 7 (no account_id column), saves it unlinked.
  if (!r.ok) {
    const { account_id: _linked, ...unlinked } = row;
    void _linked;
    r = await db.upsert(env, 'push_devices', unlinked, 'target');
  }
  return r.ok ? jsonResponse({ ok: true, linked: !!accountId }) : jsonResponse({ error: 'unavailable' }, 503);
};
