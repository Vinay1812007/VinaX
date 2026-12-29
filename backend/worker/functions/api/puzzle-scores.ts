/**
 * /api/puzzle-scores — comparing Daily Puzzle results with friends (schema 37).
 *
 *   GET  ?language=telugu&day=8 → 200 { share, friends: [{ handle, name, picture, tries, solved7, played7 }] }
 *        friends: people the caller follows who follow them back, and who also
 *        compare scores; `tries` for that day (null: not solved; absent: not
 *        played yet), and how many of the last seven days they solved.
 *        Nobody sees a day's scores before they have finished that day themselves.
 *   POST { language, day, tries: 1–6 | null } → 200 { ok }       kept only while the caller compares scores
 *   400 bad_request · 401 signed_out · 503 unavailable
 *
 * The switch is profiles.share_puzzle (PUT /api/profile { sharePuzzle }), off by default.
 */
import { CORS, json } from '../_lib/authShared';
import { readJsonCapped } from '../_lib/body';
import { db, q } from '../_lib/db';
import { intIn } from '../_lib/edge';
import { friendsOf } from '../_lib/friendAlerts';
import { rateLimit, rateLimitAsync } from '../_lib/ratelimit';
import { profileOf, requireAccount, type ProfileRow, type SocialEnv } from '../_lib/social';

const LANGUAGES = ['telugu', 'hindi', 'tamil', 'kannada', 'malayalam'];
interface ScoreRow { account_id: string; day: number; tries: number | null }

export const onRequestOptions = async (): Promise<Response> => new Response(null, { status: 204, headers: CORS });

export const onRequestGet = async (ctx: { request: Request; env: SocialEnv }): Promise<Response> => {
  const { request, env } = ctx;
  const limited = rateLimit(request, 'puzzle-scores-get', { capacity: 60, refillPerMinute: 60 }, env);
  if (limited) return limited;
  const who = await requireAccount(env, request);
  if ('fail' in who) return who.fail;
  const p = new URL(request.url).searchParams;
  const language = p.get('language') ?? '';
  const day = intIn(p.get('day'), 1, 100_000);
  if (!LANGUAGES.includes(language) || !day) return json({ error: 'bad_request' }, 400);
  const me = await profileOf(env, who.sub);
  if (!me.ok) return json({ error: 'unavailable' }, 503);
  if (me.value?.share_puzzle !== true) return json({ share: false, friends: [] });
  const friends = await friendsOf(env, who.sub);
  if (!friends.length) return json({ share: true, friends: [] });
  const profiles = await db.select<ProfileRow>(env, 'profiles', q().in('account_id', friends).eq('share_puzzle', 'true').select('account_id,handle,share_puzzle').limit(500));
  if (!profiles.ok) return json({ error: 'unavailable' }, 503);
  const ids = profiles.rows.map((x) => x.account_id);
  if (!ids.length) return json({ share: true, friends: [] });
  const [scores, names] = await Promise.all([
    db.select<ScoreRow>(env, 'puzzle_scores', q().eq('language', language).in('account_id', [...ids, who.sub]).gt('day', day - 7).lte('day', day).select('account_id,day,tries').limit(4000)),
    db.select<{ id: string; name: string | null; picture: string | null }>(env, 'accounts', q().in('id', ids).select('id,name,picture')),
  ]);
  if (!scores.ok) return json({ error: 'unavailable' }, 503);
  const done = scores.rows.some((s) => s.account_id === who.sub && s.day === day);
  const byId = new Map((names.ok ? names.rows : []).map((a) => [a.id, a]));
  const list = profiles.rows.map((x) => {
    const theirs = scores.rows.filter((s) => s.account_id === x.account_id);
    const today = theirs.find((s) => s.day === day);
    return {
      handle: x.handle, name: byId.get(x.account_id)?.name ?? null, picture: byId.get(x.account_id)?.picture ?? null,
      ...(done && today ? { tries: today.tries } : {}), played7: theirs.length, solved7: theirs.filter((s) => s.tries !== null).length,
    };
  });
  const rank = (x: { tries?: number | null }): number => (x.tries === undefined ? 9 : x.tries ?? 8);
  return json({ share: true, friends: list.sort((a, b) => rank(a) - rank(b) || b.solved7 - a.solved7) });
};

export const onRequestPost = async (ctx: { request: Request; env: SocialEnv }): Promise<Response> => {
  const { request, env } = ctx;
  const limited = await rateLimitAsync(request, 'puzzle-scores', { capacity: 30, refillPerMinute: 10 }, env);
  if (limited) return limited;
  const who = await requireAccount(env, request);
  if ('fail' in who) return who.fail;
  const read = await readJsonCapped<Record<string, unknown> | null>(request, 1_000);
  const b = read.ok ? read.value : null;
  const day = intIn(b?.day, 1, 100_000);
  const tries = b?.tries === null ? null : intIn(b?.tries, 1, 6);
  if (!b || !LANGUAGES.includes(String(b.language)) || !day || tries === undefined) return json({ error: 'bad_request' }, 400);
  if (b.tries !== null && tries === null) return json({ error: 'bad_request' }, 400);
  const me = await profileOf(env, who.sub);
  if (!me.ok) return json({ error: 'unavailable' }, 503);
  if (me.value?.share_puzzle !== true) return json({ ok: true });
  // The first result of a day stands.
  const w = await db.insert(env, 'puzzle_scores', { account_id: who.sub, language: b.language, day, tries }, { onConflict: 'account_id,language,day', ignoreDuplicates: true });
  return w.ok ? json({ ok: true }) : json({ error: 'unavailable' }, 503);
};
