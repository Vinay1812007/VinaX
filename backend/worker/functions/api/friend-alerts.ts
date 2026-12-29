/**
 * /api/friend-alerts — which notifications about friends this person gets (schema 37).
 *
 *   GET → 200 { off: ['rooms' | 'playlists' | 'followers' | 'parties'] }
 *   PUT { off: [...] } → 200 { off }
 *   400 bad_request · 401 signed_out · 503 unavailable
 *
 * It holds for the person, on every device of theirs.
 */
import { CORS, json } from '../_lib/authShared';
import { readJsonCapped } from '../_lib/body';
import { db, q } from '../_lib/db';
import { isFriendKind } from '../_lib/friendAlerts';
import { rateLimitAsync } from '../_lib/ratelimit';
import { requireAccount, type SocialEnv } from '../_lib/social';

export const onRequestOptions = async (): Promise<Response> => new Response(null, { status: 204, headers: { ...CORS, 'access-control-allow-methods': 'GET, PUT, OPTIONS' } });

export const onRequestGet = async (ctx: { request: Request; env: SocialEnv }): Promise<Response> => {
  const who = await requireAccount(ctx.env, ctx.request);
  if ('fail' in who) return who.fail;
  const r = await db.one<{ alerts_off: string[] | null }>(ctx.env, 'accounts', q().eq('id', who.sub).select('alerts_off'));
  return r.ok ? json({ off: (r.value?.alerts_off ?? []).filter(isFriendKind) }) : json({ error: 'unavailable' }, 503);
};

export const onRequestPut = async (ctx: { request: Request; env: SocialEnv }): Promise<Response> => {
  const limited = await rateLimitAsync(ctx.request, 'friend-alerts', { capacity: 20, refillPerMinute: 20 }, ctx.env);
  if (limited) return limited;
  const who = await requireAccount(ctx.env, ctx.request);
  if ('fail' in who) return who.fail;
  const read = await readJsonCapped<{ off?: unknown } | null>(ctx.request, 1_000);
  if (!read.ok || !Array.isArray(read.value?.off)) return json({ error: 'bad_request' }, 400);
  const off = [...new Set(read.value.off.filter(isFriendKind))];
  const w = await db.update(ctx.env, 'accounts', q().eq('id', who.sub), { alerts_off: off });
  return w.ok ? json({ off }) : json({ error: 'unavailable' }, 503);
};
