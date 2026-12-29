/**
 * /api/party — Listen Together parties planned for later (schema 37).
 *
 *   GET  ?id=<id>                        → 200 { party }     anyone with the link; 404 not_found
 *   GET                                  → 200 { parties }   the signed-in person's: planned by them, or that they said yes to
 *   POST { title, startsAt }             → 200 { party }     plan one (at most 10 ahead, up to 60 days)
 *   POST { action: 'change', id, title?, startsAt? }         its host
 *   POST { action: 'cancel', id }                            its host
 *   POST { action: 'going', id, on }                         a guest: told when the room opens
 *   POST { action: 'open', id, code, hostToken }             its host, with the room they just opened: guests are told now
 *   400 bad_request · 401 signed_out · 403 forbidden · 404 not_found · 409 too_many / ended · 503 unavailable
 *
 *   party { id, title, startsAt, host, picture, guests, mine, going, cancelled, code }
 *
 * `code` is the room, only while it is live: whoever has the party's link may
 * join, as with a room's own link. A party is deleted a week after its time.
 */
import { bearer, readSession } from '../_lib/googleAuth';
import { CORS, json } from '../_lib/authShared';
import { readJsonCapped } from '../_lib/body';
import { db, dbConfigured, q, since } from '../_lib/db';
import { asObject, clip } from '../_lib/edge';
import { alertFriends } from '../_lib/friendAlerts';
import type { PushEnv } from '../_lib/pushSend';
import { rateLimit, rateLimitAsync } from '../_lib/ratelimit';
import { safeEqual } from '../_lib/safe-compare';
import { JAM_LIVE_MS, ROOM_CODE_RE, liveRoomCodes, newId, requireAccount, type SocialEnv } from '../_lib/social';

type Env = SocialEnv & PushEnv;
type Ctx = { request: Request; env: Env; waitUntil?: (p: Promise<unknown>) => void };
interface PartyRow { id: string; account_id: string; title: string; starts_at: string; room_code: string | null; opened_at: string | null; cancelled_at: string | null }

const DAY = 86_400_000;
export const MAX_AHEAD_MS = 60 * DAY;
export const MAX_PLANNED = 10;
const ID = /^[a-z0-9]{12}$/;

export const onRequestOptions = async (): Promise<Response> => new Response(null, { status: 204, headers: CORS });

/** Rows as the app sees them, for `viewer` (null: signed out). */
async function shown(env: Env, rows: PartyRow[], viewer: string | null) {
  if (!rows.length) return [];
  const [hosts, guests, live] = await Promise.all([
    db.select<{ id: string; name: string | null; picture: string | null }>(env, 'accounts', q().in('id', [...new Set(rows.map((r) => r.account_id))]).select('id,name,picture')),
    db.select<{ party_id: string; account_id: string }>(env, 'party_guests', q().in('party_id', rows.map((r) => r.id)).select('party_id,account_id').limit(20_000)),
    liveRoomCodes(env, rows.map((r) => (r.cancelled_at ? null : r.room_code))),
  ]);
  const who = new Map((hosts.ok ? hosts.rows : []).map((h) => [h.id, h]));
  const all = guests.ok ? guests.rows : [];
  return rows.map((r) => ({
    id: r.id, title: r.title, startsAt: r.starts_at, host: who.get(r.account_id)?.name ?? 'Someone', picture: who.get(r.account_id)?.picture ?? null,
    guests: all.filter((g) => g.party_id === r.id).length, mine: viewer === r.account_id, going: !!viewer && all.some((g) => g.party_id === r.id && g.account_id === viewer),
    cancelled: !!r.cancelled_at, code: r.room_code && live.has(r.room_code) ? r.room_code : null,
  }));
}

export const onRequestGet = async (ctx: Ctx): Promise<Response> => {
  const { request, env } = ctx;
  const limited = rateLimit(request, 'party-read', { capacity: 60, refillPerMinute: 60 }, env);
  if (limited) return limited;
  if (!dbConfigured(env)) return json({ error: 'unavailable' }, 503);
  const id = new URL(request.url).searchParams.get('id');
  if (id !== null) {
    if (!ID.test(id)) return json({ error: 'not_found' }, 404);
    const [r, viewer] = await Promise.all([db.one<PartyRow>(env, 'parties', q().eq('id', id)), readSession(env, bearer(request))]);
    if (!r.ok) return json({ error: 'unavailable' }, 503);
    if (!r.value) return json({ error: 'not_found' }, 404);
    return json({ party: (await shown(env, [r.value], viewer))[0] });
  }
  const who = await requireAccount(env, request);
  if ('fail' in who) return who.fail;
  const from = since(12 * 3_600_000);
  const [mine, yes] = await Promise.all([
    db.select<PartyRow>(env, 'parties', q().eq('account_id', who.sub).is('cancelled_at', 'null').gte('starts_at', from).order('starts_at', 'asc').limit(50)),
    db.select<{ party_id: string }>(env, 'party_guests', q().eq('account_id', who.sub).select('party_id').limit(200)),
  ]);
  if (!mine.ok || !yes.ok) return json({ error: 'unavailable' }, 503);
  const theirs = yes.rows.length ? await db.select<PartyRow>(env, 'parties', q().in('id', yes.rows.map((x) => x.party_id)).is('cancelled_at', 'null').gte('starts_at', from).order('starts_at', 'asc').limit(50)) : { ok: true as const, rows: [] as PartyRow[] };
  if (!theirs.ok) return json({ error: 'unavailable' }, 503);
  const rows = [...mine.rows, ...theirs.rows.filter((t) => t.account_id !== who.sub)].sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
  return json({ parties: await shown(env, rows, who.sub) });
};

/** A time within the next 60 days (five minutes ago still counts), or null. */
export function startTime(raw: unknown, now = Date.now()): string | null {
  const t = typeof raw === 'string' ? Date.parse(raw) : NaN;
  return Number.isFinite(t) && t > now - 5 * 60_000 && t < now + MAX_AHEAD_MS ? new Date(t).toISOString() : null;
}

export const onRequestPost = async (ctx: Ctx): Promise<Response> => {
  const { request, env } = ctx;
  const limited = await rateLimitAsync(request, 'party', { capacity: 20, refillPerMinute: 10 }, env);
  if (limited) return limited;
  const who = await requireAccount(env, request);
  if ('fail' in who) return who.fail;
  const read = await readJsonCapped<unknown>(request, 4_096);
  const body = asObject(read.ok ? read.value : null);
  if (!body) return json({ error: 'bad_request' }, 400);
  const title = clip(body.title, 60);
  const startsAt = startTime(body.startsAt);
  const answer = async (row: PartyRow): Promise<Response> => json({ party: (await shown(env, [row], who.sub))[0] });

  if (body.action === undefined) {
    if (!title || !startsAt) return json({ error: 'bad_request', field: title ? 'startsAt' : 'title' }, 400);
    const planned = await db.count(env, 'parties', q().eq('account_id', who.sub).is('cancelled_at', 'null').gte('starts_at', new Date().toISOString()));
    if (!planned.ok) return json({ error: 'unavailable' }, 503);
    if (planned.value >= MAX_PLANNED) return json({ error: 'too_many' }, 409);
    const made = await db.insert<PartyRow>(env, 'parties', { id: newId(), account_id: who.sub, title, starts_at: startsAt }, { returning: true });
    if (!made.ok || !made.rows[0]) return json({ error: 'unavailable' }, 503);
    return answer(made.rows[0]);
  }

  const id = typeof body.id === 'string' && ID.test(body.id) ? body.id : null;
  if (!id) return json({ error: 'bad_request' }, 400);
  const found = await db.one<PartyRow>(env, 'parties', q().eq('id', id));
  if (!found.ok) return json({ error: 'unavailable' }, 503);
  const party = found.value;
  if (!party) return json({ error: 'not_found' }, 404);

  if (body.action === 'going') {
    if (typeof body.on !== 'boolean') return json({ error: 'bad_request' }, 400);
    if (party.cancelled_at) return json({ error: 'ended' }, 409);
    const w = body.on
      ? await db.insert(env, 'party_guests', { party_id: id, account_id: who.sub }, { onConflict: 'party_id,account_id', ignoreDuplicates: true })
      : await db.remove(env, 'party_guests', q().eq('party_id', id).eq('account_id', who.sub));
    return w.ok ? answer(party) : json({ error: 'unavailable' }, 503);
  }

  if (party.account_id !== who.sub) return json({ error: 'forbidden' }, 403);
  const save = async (patch: Partial<PartyRow> & { reminded_at?: null }): Promise<Response | PartyRow> => {
    const w = await db.update<PartyRow>(env, 'parties', q().eq('id', id), patch, { returning: true });
    return w.ok && w.rows[0] ? w.rows[0] : json({ error: 'unavailable' }, 503);
  };
  let saved: Response | PartyRow;
  if (body.action === 'cancel') saved = await save({ cancelled_at: new Date().toISOString() });
  else if (body.action === 'change') {
    if (!title && !startsAt) return json({ error: 'bad_request' }, 400);
    saved = await save({ ...(title ? { title } : {}), ...(startsAt ? { starts_at: startsAt, reminded_at: null } : {}) });
  } else if (body.action === 'open') {
    const code = typeof body.code === 'string' ? body.code.trim().toUpperCase() : '';
    const token = clip(body.hostToken, 64);
    if (!ROOM_CODE_RE.test(code) || !token) return json({ error: 'bad_request' }, 400);
    // Only the room this person really hosts (as profile.ts checks a shared room).
    const room = await db.one<{ host_token: string; updated_at: string }>(env, 'rooms', q().eq('code', code).select('host_token,updated_at'));
    if (!room.ok) return json({ error: 'unavailable' }, 503);
    if (!room.value || !safeEqual(token, room.value.host_token)) return json({ error: 'forbidden' }, 403);
    if (!(Date.now() - Date.parse(room.value.updated_at) < JAM_LIVE_MS)) return json({ error: 'ended' }, 409);
    saved = await save({ room_code: code, opened_at: new Date().toISOString() });
    if (!(saved instanceof Response)) {
      const [guests, host] = await Promise.all([
        db.select<{ account_id: string }>(env, 'party_guests', q().eq('party_id', id).select('account_id').limit(5000)),
        db.one<{ name: string | null }>(env, 'accounts', q().eq('id', who.sub).select('name')),
      ]);
      const by = (host.ok ? host.value?.name : null) ?? 'The host';
      // Once per party: a host who opens it again (their app closed) tells nobody twice.
      const tell = alertFriends(env, (guests.ok ? guests.rows : []).filter((g) => g.account_id !== who.sub).map((g) => ({ account: g.account_id, kind: 'parties' as const, key: `party:${id}:${g.account_id}`, data: { by, id, title: party.title } })));
      if (ctx.waitUntil) ctx.waitUntil(tell);
      else await tell;
    }
  } else return json({ error: 'bad_request' }, 400);
  return saved instanceof Response ? saved : answer(saved);
};
