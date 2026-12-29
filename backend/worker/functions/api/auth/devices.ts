/**
 * Settings › Account › Your devices (schema 37), for the signed-in listener.
 *
 * GET  /api/auth/devices → 200 { signIns: [{ at, browser, platform, appVersion, place, newDevice, method? }] }
 *        the last 90 days, newest first (at most 30). Never an IP address.
 * POST /api/auth/devices { action: 'sign-out-everywhere' } → 200 { session }
 *        Every session made before now is over, on every device; the caller gets
 *        a new one and stays. Their other devices stop getting this person's
 *        notifications at once, and find themselves signed out on their next request
 *        (within a minute).
 *   401 signed_out · 503 not_configured / unavailable
 */
import { bearer, forgetBlocked, issueSession, readSession, type AuthEnv } from '../../_lib/googleAuth';
import { CORS, json } from '../../_lib/authShared';
import { readJsonCapped } from '../../_lib/body';
import { db, dbConfigured, q, type DbEnv } from '../../_lib/db';
import { placeOf } from '../../_lib/email';
import { rateLimitAsync } from '../../_lib/ratelimit';

type Env = AuthEnv & DbEnv;
interface SignInRow { at: string; browser: string | null; platform: string | null; app_version: string | null; country: string | null; region: string | null; area?: string | null; city: string | null; new_device: boolean }

export const onRequestOptions = async (): Promise<Response> => new Response(null, { status: 204, headers: CORS });

export const onRequestGet = async (ctx: { request: Request; env: Env }): Promise<Response> => {
  const { request, env } = ctx;
  const sub = await readSession(env, bearer(request));
  if (!sub) return json({ error: 'signed_out' }, 401);
  if (!dbConfigured(env)) return json({ error: 'not_configured' }, 503);
  const r = await db.select<SignInRow>(env, 'sign_ins', q().eq('account_id', sub).select('at,browser,platform,app_version,country,region,area,city,new_device').order('at', 'desc').limit(30));
  if (!r.ok) return json({ error: 'unavailable' }, 503);
  return json({ signIns: r.rows.map((x) => ({ at: x.at, browser: x.browser, platform: x.platform, appVersion: x.app_version, place: placeOf(x), newDevice: x.new_device })) });
};

export const onRequestPost = async (ctx: { request: Request; env: Env }): Promise<Response> => {
  const { request, env } = ctx;
  const limited = await rateLimitAsync(request, 'auth-devices', { capacity: 5, refillPerMinute: 3 }, env);
  if (limited) return limited;
  const sub = await readSession(env, bearer(request));
  if (!sub) return json({ error: 'signed_out' }, 401);
  if (!dbConfigured(env)) return json({ error: 'not_configured' }, 503);
  const read = await readJsonCapped<{ action?: unknown; pushTarget?: unknown } | null>(request, 8_000);
  if (!read.ok || read.value?.action !== 'sign-out-everywhere') return json({ error: 'bad_request' }, 400);
  // Sessions say when they were made in whole seconds: this one is made in the second the others end.
  const now = Math.floor(Date.now() / 1000) * 1000;
  const session = await issueSession(env, sub, now);
  if (!session) return json({ error: 'not_configured' }, 503);
  const w = await db.update(env, 'accounts', q().eq('id', sub), { sessions_from: new Date(now).toISOString() });
  if (!w.ok) return json({ error: 'unavailable' }, 503);
  forgetBlocked(sub);
  // Every phone and browser of theirs; this one says who it is again when it registers next (the app does so at once).
  await db.update(env, 'push_devices', q().eq('account_id', sub), { account_id: null });
  return json({ session });
};
