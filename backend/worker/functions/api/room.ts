/**
 * Listen Together rooms — shared playback state every member polls.
 *
 *   POST { action: 'create', hostName?, song? }           → { code, hostToken }
 *   GET  ?code=…&hostToken=…                               → { room, now, took, memberCount, reactions, members? }
 *   POST { action: 'update', code, hostToken, song, queue, position, playing, consumedIds, at? }   host only → { ok, took, stamps }
 *   POST { action: 'request', code, song, by }             a guest asks for a song
 *   POST { action: 'react', code, deviceId, emoji, name }  one live reaction per member
 *   POST { action: 'heartbeat', code, deviceId, name }     presence
 *   POST { action: 'leave', code, deviceId }
 *   POST { action: 'end', code, hostToken }                host only
 *   15.0:
 *   POST { action: 'say', code, deviceId, name, text, id? } a chat line (≤ 200 chars, the room keeps 40)
 *   POST { action: 'skip', code, deviceId, songId }        vote to skip the current song (one per member)
 *   1.14 (schema 22) — a jam:
 *   GET  …&member=deviceId                                 also → { me, removed, people: [{ h, name }] }
 *   POST { action: 'control', code, deviceId, name, id, cmd, song?, songId? }
 *        a guest plays, pauses, skips (next / prev), adds or removes a song.
 *        play / pause / next / prev only while the host lets guests control
 *        playback; the host's app carries every command out (it owns the music).
 *   POST { action: 'kick', code, hostToken, who }          host only: remove someone (by handle)
 *   `update` also takes `guestControl` and the host's `deviceId` (so everyone
 *   can tell which person is the host).
 *   `heartbeat` also takes `app` (the app's version) and `sync` (its Listen
 *   Together sync protocol); `people` carry them, so a room can say whose app
 *   is too old to keep in step. An app older than 1.14 sends neither.
 *
 *   2026-12-29 — private and public rooms, photos, and the party:
 *   GET  ?public=1                                         → { rooms: [{ code, host, song, listeners, vibe }] }
 *        the public rooms whose host is here now. A room is private unless its
 *        host makes it public (`create` / `update` `isPublic`), and a private
 *        room is in no list: only its code opens it.
 *   POST { action: 'photo', code, deviceId, name, id, data, text? }  a photo in the chat (base64 JPEG, _lib/roomPhotos.ts)
 *   GET  ?code=…&photo=id                                  → the picture (no-store)
 *   POST { action: 'unsay', code, deviceId, id, hostToken? } take a chat line or photo back: its sender, or the host
 *        Photos are files on the server for as long as the room lives: `end`
 *        and the hourly sweep delete them. `update` `photos` switches them on
 *        or off; a public room starts with them off.
 *   POST { action: 'report', code, deviceId, id? | who?, reason }   tell the owner about a line, a photo or a
 *        person (schema 37). A reported photo is copied aside until the owner has looked (at most 7 days).
 *        People the owner banned are refused everywhere here, and see a room as someone removed from it.
 *   `update` `vibe`: the room's lights (VIBES), the same on every screen.
 *   `react` also takes the party moments (PARTY_EMOJI).
 *
 * A member is shown to the room by a HANDLE, never by device id: the first 12
 * hex of SHA-256(code:deviceId). The device id is what heartbeats and votes
 * are counted by, so handing it to others would let them speak as that member.
 *
 * The 6-character code is the JOIN credential (anyone with it may watch and
 * request). The host token, returned exactly once at create, authorises
 * `update` and `end`; it is never sent back to anyone. Since 15.0 everyone
 * in the room sees who is here by the name they gave (`names`), the chat,
 * and how many have voted to skip; the host's app skips when the votes pass
 * half the room. Rooms live in `rooms` and `room_members`; idle rooms are
 * swept by housekeeping.
 *
 * v23 — a host who lets people they follow join stores the code with their
 * profile (api/profile.ts, `jam`). profiles.jam_code references rooms.code
 * ON DELETE SET NULL, so `end` and the sweep clear it with the room, and a
 * code handed out again later never points friends at a stranger's room.
 *
 * Timing. Followers place the host's playhead from two readings of this
 * server's clock: `updated_at` (stamped when a host push ARRIVES) and `now`
 * (stamped when a poll arrives). Both answers also say how long the server
 * then spent on the database (`took`, ms), so a device can tell the network's
 * share of a round trip from the server's. Without it a guest counted the
 * database time as flight and sat a little behind the host.
 *
 * 1.12.11: a host that has worked out this server's clock (from those same
 * answers) sends `at` with a push: the server moment its `position` was read
 * at. It becomes `updated_at`, so how long that push took to get here no
 * longer matters. It is accepted only within a few seconds of the push's
 * arrival; a host that sends none is stamped on arrival as before.
 *
 * 1.13: the live line. Polling made a play, a pause or a chat line wait for
 * each phone's next poll (2 s for a guest, 4 s for the host). `create` and
 * every poll now also say where the room's live line is (`live`: Supabase
 * Realtime's address and the project's PUBLIC key, from REALTIME_URL and
 * REALTIME_KEY). Phones in a room hold one socket to it and pass each other
 * the host's play state, chat lines, "typing" and reactions as they happen.
 * Nothing here depends on it: this API stays the truth every phone polls, and
 * a phone that cannot open the socket carries on exactly as before. The
 * public key reads no table (schema.sql denies the anon role everything).
 */
import { db, dbConfigured, q, type DbEnv } from '../_lib/db';
import { asObject, clip, jsonResponse } from '../_lib/edge';
import { rateLimit } from '../_lib/ratelimit';
import { readJsonCapped } from '../_lib/body';
import { cleanJpeg, newPhotoId, PHOTO_MAX_BYTES, photoBytes, ROOM_PHOTOS_MAX, type RoomPhotos } from '../_lib/roomPhotos';
import { safeEqual } from '../_lib/safe-compare';
import { flagOff } from '../_lib/clientConfig';
import { setting } from '../_lib/settings';
import { accountOfMember, isBanned, REPORT_REASONS, type ReportEnv } from '../_lib/roomSafety';

type Env = DbEnv & ReportEnv & { REALTIME_URL?: string; REALTIME_KEY?: string; ROOM_PHOTOS?: RoomPhotos };

/** Where the room's live line is, when the Worker has been told. */
export function liveLine(env: { REALTIME_URL?: string; REALTIME_KEY?: string }): { url: string; key: string } | null {
  const url = (env.REALTIME_URL ?? '').trim();
  const key = (env.REALTIME_KEY ?? '').trim();
  // Only Supabase Realtime over TLS, and only a key that is public by design:
  // a secret or service key pasted here by mistake is never handed out.
  if (!/^wss:\/\/[a-z0-9-]+\.supabase\.co\/realtime\/v1$/.test(url)) return null;
  if (!key || key.length > 400) return null;
  if (key.startsWith('eyJ')) {
    try {
      const claims = JSON.parse(atob(key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))) as { role?: unknown };
      if (claims.role !== 'anon') return null;
    } catch {
      return null;
    }
  } else if (!key.startsWith('sb_publishable_')) return null;
  return { url, key };
}

const CORS: Record<string, string> = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'content-type',
  // The Android app calls from another origin: without this the browser asks
  // permission again every five seconds, an extra round trip before a push.
  'access-control-max-age': '86400',
};
/** How far before its arrival a push may say its position was read (ms). */
const PUSH_AT_MAX_AGE_MS = 5000;
/** …and how far after: two clocks that agree to a tenth of a second. */
const PUSH_AT_MAX_AHEAD_MS = 100;

/** The server moment (ms) a host push's position belongs to. */
export function pushMoment(at: unknown, arrived: number): number {
  if (typeof at !== 'number' || !Number.isFinite(at)) return arrived;
  return Math.round(Math.min(arrived + PUSH_AT_MAX_AHEAD_MS, Math.max(arrived - PUSH_AT_MAX_AGE_MS, at)));
}
const json = (body: unknown, status = 200): Response => jsonResponse(body, status, CORS);

/**
 * Budgets are per client address and sized for a PARTY: 40 phones in one home
 * share one address. A guest polls every 2 s (30 a minute), or every 4 to 6 s
 * in a full room whose live line is up, and heartbeats every 6 s (10 a
 * minute). Until 2026-12-30 GET was 200, which the seventh phone used up: from
 * there on every phone in the house was refused now and then and drifted.
 * Starting rooms and sending photos stay tight.
 */
const ROOM_RL: Record<string, { capacity: number; refillPerMinute: number }> = {
  create: { capacity: 3, refillPerMinute: 3 },
  heartbeat: { capacity: 500, refillPerMinute: 500 },
  request: { capacity: 60, refillPerMinute: 60 },
  react: { capacity: 240, refillPerMinute: 240 },
  leave: { capacity: 60, refillPerMinute: 60 },
  update: { capacity: 120, refillPerMinute: 120 },
  end: { capacity: 20, refillPerMinute: 20 },
  say: { capacity: 90, refillPerMinute: 90 },
  skip: { capacity: 60, refillPerMinute: 60 },
  control: { capacity: 120, refillPerMinute: 120 },
  kick: { capacity: 20, refillPerMinute: 20 },
  photo: { capacity: 12, refillPerMinute: 12 },
  unsay: { capacity: 30, refillPerMinute: 30 },
  report: { capacity: 10, refillPerMinute: 5 },
  GET: { capacity: 900, refillPerMinute: 900 },
  // A room's photos load together, for everyone behind one address.
  PHOTO: { capacity: 300, refillPerMinute: 300 },
};
export const CHAT_MAX = 40;
export const CHAT_TEXT_MAX = 200;

/** The only emojis a reaction may carry. */
export const REACTION_EMOJI: readonly string[] = ['❤️', '🔥', '😂', '👏', '🎉', '😍'];
/** The party moments: one tap, the same effect on every screen (confetti, fireworks, a light show, a wave, a countdown). */
export const PARTY_EMOJI: readonly string[] = ['🎊', '🎆', '💡', '👋', '🥁'];
const isReaction = (e: string): boolean => REACTION_EMOJI.includes(e) || PARTY_EMOJI.includes(e);
/** The lights a host can give the room. */
export const VIBES: readonly string[] = ['off', 'disco', 'neon', 'festival', 'romantic', 'chill'];
/** How long a reaction stays in polls. */
const REACTION_WINDOW_MS = 8_000;
/** A member counts as present for this long after their last heartbeat. */
const PRESENCE_MS = 12_000;
const QUEUE_MAX = 12;
const MEMBER_ID_MAX = 64;
/** The commands a guest may send the host. */
export const CONTROL_CMDS: readonly string[] = ['play', 'pause', 'next', 'prev', 'add', 'remove'];
/** …of which these move the music, and need the host's "guests can control playback". */
const PLAYBACK_CMDS: readonly string[] = ['play', 'pause', 'next', 'prev'];
const REMOVED_MAX = 100;

/** How the room shows a member: never the device id itself (see the header). */
export async function memberHandle(code: string, memberId: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${code}:${memberId}`)));
  return Array.from(d.slice(0, 6), (b) => b.toString(16).padStart(2, '0')).join('');
}
const HANDLE = /^[0-9a-f]{12}$/;
/** The name a phone gives a chat line. */
const LINE_ID = /^[A-Za-z0-9_-]{6,24}$/;

interface Jam {
  /** Guests may play, pause and skip. On unless the host turned it off. */
  guestControl?: boolean;
  /** The host's handle. */
  host?: string;
  /** In the public list. Private unless the host says so. */
  isPublic?: boolean;
  /** Photos in the chat; when never set: on in a private room, off in a public one. */
  photos?: boolean;
  vibe?: string;
  /** Member ids the host removed: they are not counted, shown or heard. */
  removed?: string[];
}
const jamOf = (r: RoomRow): Jam => (r.jam && typeof r.jam === 'object' && !Array.isArray(r.jam) ? (r.jam as Jam) : {});
const photosOn = (j: Jam): boolean => j.photos ?? j.isPublic !== true;
const vibeOf = (j: Jam): string => (typeof j.vibe === 'string' && VIBES.includes(j.vibe) ? j.vibe : 'off');
const removedOf = (r: RoomRow): Set<string> => new Set(Array.isArray(jamOf(r).removed) ? jamOf(r).removed : []);

/** `h`: the sender's handle, who may take the line back. `m`: their member id, for a report; it never leaves the server. */
interface ChatLine { by: string; text: string; at: string; id?: string; h?: string; m?: string; photo?: { id: string; w: number; h: number } }

interface RoomRow {
  code: string;
  host_token: string;
  host_name: string | null;
  current: unknown;
  queue: unknown;
  requests: unknown;
  position: number;
  playing: boolean;
  updated_at: string;
  messages?: ChatLine[];
  skip_votes?: string[];
  jam?: unknown;
  controls?: unknown;
}
/** `h`: the handle of the guest who added it (they may take it out again). */
interface Track { song: unknown; by: string | null; h?: string | null }

export const onRequestOptions = async (): Promise<Response> => new Response(null, { status: 204, headers: CORS });

/** Room code: 6 chars from a confusables-free alphabet, from the platform CSPRNG. */
export function newCode(): string {
  const a = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const buf = new Uint8Array(6);
  crypto.getRandomValues(buf);
  let c = '';
  for (let i = 0; i < 6; i += 1) c += a[buf[i] % a.length];
  return c;
}

/** Host secret: 32 random bytes, base64url. */
export function newHostToken(): string {
  const buf = new Uint8Array(32);
  crypto.getRandomValues(buf);
  let s = '';
  for (const b of buf) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const codeOf = (v: unknown): string | null => {
  const c = clip(v, 8)?.toUpperCase() ?? null;
  return c && /^[A-Z0-9]{4,8}$/.test(c) ? c : null;
};
const memberOf = (v: unknown): string | null => clip(v, MEMBER_ID_MAX);

/**
 * A song as the room keeps it: the id and what a room shows (title, subtitle,
 * artwork, artists), ≤ 4 KB. Stream URLs are NOT kept, on purpose: the room
 * names the song and every device fetches its own stream from the catalogue,
 * so a host can never point a guest's player at an address of its choosing.
 */
function cleanSong(raw: unknown): Record<string, unknown> | null {
  const s = asObject(raw);
  if (!s) return null;
  const out: Record<string, unknown> = {};
  for (const k of ['id', 'title', 'subtitle', 'image', 'url', 'duration', 'language', 'year']) {
    const v = s[k];
    if (typeof v === 'string') out[k] = v.slice(0, k === 'url' || k === 'image' ? 512 : 200);
    else if (typeof v === 'number' && Number.isFinite(v)) out[k] = v;
  }
  for (const k of ['artists', 'images', 'downloadUrls']) if (Array.isArray(s[k])) out[k] = (s[k] as unknown[]).slice(0, 8);
  if (!out.id || typeof out.id !== 'string') return null;
  return JSON.stringify(out).length <= 4096 ? out : { id: out.id, title: out.title ?? null, subtitle: out.subtitle ?? null, image: out.image ?? null };
}

function trackList(raw: unknown, cap: number): Track[] {
  if (!Array.isArray(raw)) return [];
  const out: Track[] = [];
  for (const t of raw.slice(0, cap)) {
    const o = asObject(t);
    const song = cleanSong(o?.song);
    const h = typeof o?.h === 'string' && HANDLE.test(o.h) ? o.h : null;
    if (song) out.push({ song, by: clip(o?.by, 40), ...(h ? { h } : {}) });
  }
  return out;
}
const tracks = (raw: unknown): Track[] => (Array.isArray(raw) ? (raw as Track[]) : []);
const songId = (t: Track): string => String((asObject(t.song)?.id as unknown) ?? '');

/** The room as the app sees it (host_token never leaves). */
function publicRoom(r: RoomRow, photosHere: boolean) {
  const jam = jamOf(r);
  return {
    host_name: r.host_name,
    song: r.current ?? null,
    queue: tracks(r.queue),
    requests: tracks(r.requests),
    position: typeof r.position === 'number' ? r.position : 0,
    playing: r.playing === true,
    updated_at: r.updated_at,
    // 15.0 — the chat and the skip votes for the current song.
    messages: Array.isArray(r.messages) ? r.messages.slice(-CHAT_MAX).map(({ m: _member, ...line }) => line) : [],
    skipVotes: Array.isArray(r.skip_votes) ? r.skip_votes.length : 0,
    // 1.14 — the jam: may guests play, pause and skip, and which person is the host.
    guestControl: jam.guestControl !== false,
    hostH: typeof jam.host === 'string' && HANDLE.test(jam.host) ? jam.host : null,
    isPublic: jam.isPublic === true,
    photos: photosHere && photosOn(jam),
    vibe: vibeOf(jam),
  };
}

async function readRoom(env: Env, code: string): Promise<{ ok: true; room: RoomRow | null } | { ok: false }> {
  const r = await db.one<RoomRow>(env, 'rooms', q().eq('code', code));
  return r.ok ? { ok: true, room: r.value } : { ok: false };
}

/** The owner's switches for rooms (App Settings › Features): is this one off for everyone? */
const switchedOff = async (env: Env, key: 'publicRooms' | 'roomPhotos'): Promise<boolean> => flagOff(await setting(env, 'flags').catch(() => null), key);

/** Host authorisation: the stored token must match in constant time. */
async function requireHost(env: Env, code: string, provided: string | null): Promise<{ room: RoomRow } | { fail: Response }> {
  const r = await readRoom(env, code);
  if (!r.ok) return { fail: json({ error: 'unavailable' }, 503) };
  if (!r.room) return { fail: json({ error: 'not_found' }, 404) };
  if (!provided || !safeEqual(provided, r.room.host_token)) return { fail: json({ error: 'forbidden' }, 403) };
  return { room: r.room };
}

/** What a host push changes in the jam's settings (nothing it did not send). */
async function jamUpdate(code: string, room: RoomRow, body: Record<string, unknown>): Promise<{ jam?: Jam }> {
  const jam = jamOf(room);
  const next: Jam = { ...jam };
  if (typeof body.guestControl === 'boolean') next.guestControl = body.guestControl;
  const device = memberOf(body.deviceId);
  if (device) next.host = await memberHandle(code, device);
  if (typeof body.isPublic === 'boolean') next.isPublic = body.isPublic;
  if (typeof body.photos === 'boolean') next.photos = body.photos;
  if (typeof body.vibe === 'string' && VIBES.includes(body.vibe)) next.vibe = body.vibe;
  return (['guestControl', 'host', 'isPublic', 'photos', 'vibe'] as const).every((k) => next[k] === jam[k]) ? {} : { jam: next };
}

/** A public room is listed while its host's app has spoken in the last three minutes (as a friend's room is, api/profile.ts). */
const LISTED_MS = 180_000;
const LISTED_MAX = 30;

/** The public rooms, fullest first: what a card shows, nothing about who is inside. */
async function publicRooms(env: Env): Promise<Response> {
  if (await switchedOff(env, 'publicRooms')) return json({ rooms: [] });
  const now = Date.now();
  const r = await db.select<Pick<RoomRow, 'code' | 'host_name' | 'current' | 'jam' | 'playing'>>(
    env, 'rooms', q().eq('jam->>isPublic', 'true').gte('updated_at', new Date(now - LISTED_MS).toISOString()).select('code,host_name,current,jam,playing').order('updated_at', 'desc').limit(LISTED_MAX * 2),
  );
  if (!r.ok) return json({ error: 'unavailable' }, 503);
  const count = new Map<string, number>();
  if (r.rows.length) {
    const m = await db.select<{ room_code: string }>(env, 'room_members', q().in('room_code', r.rows.map((x) => x.code)).gte('last_seen', new Date(now - PRESENCE_MS).toISOString()).select('room_code').limit(2000));
    if (m.ok) for (const x of m.rows) count.set(x.room_code, (count.get(x.room_code) ?? 0) + 1);
  }
  const rooms = r.rows
    .map((x) => {
      const song = asObject(x.current);
      return { code: x.code, host: x.host_name ?? 'Someone', song: song ? { id: song.id, title: song.title ?? '', subtitle: song.subtitle ?? '', images: Array.isArray(song.images) ? song.images : [] } : null, playing: x.playing === true, listeners: Math.max(1, count.get(x.code) ?? 0), vibe: vibeOf((asObject(x.jam) ?? {}) as Jam) };
    })
    .sort((a, b) => b.listeners - a.listeners)
    .slice(0, LISTED_MAX);
  return json({ rooms });
}

/** One picture. Its id is 24 random hex the room's chat names, so it is asked for with the code and the id. */
async function photo(env: Env, code: string, id: string): Promise<Response> {
  const bytes = await env.ROOM_PHOTOS?.get(code, id);
  if (!bytes) return json({ error: 'not_found' }, 404);
  return new Response(bytes as unknown as BodyInit, {
    headers: { ...CORS, 'content-type': 'image/jpeg', 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff', 'x-robots-tag': 'noindex', 'cross-origin-resource-policy': 'cross-origin' },
  });
}

export const onRequestGet = async (context: { request: Request; env: Env }): Promise<Response> => {
  const { request, env } = context;
  const url = new URL(request.url);
  const photoId = url.searchParams.get('photo');
  const limited = photoId ? rateLimit(request, 'room-photo-get', ROOM_RL.PHOTO, env) : rateLimit(request, 'room-get', ROOM_RL.GET, env);
  if (limited) return limited;
  if (!dbConfigured(env)) return json({ error: 'not_configured' }, 503);
  if (url.searchParams.get('public')) return publicRooms(env);
  const code = codeOf(url.searchParams.get('code'));
  if (!code) return json({ error: 'bad_request' }, 400);
  if (photoId) return photo(env, code, photoId);
  const hostToken = clip(url.searchParams.get('hostToken'), 64);
  const asker = memberOf(url.searchParams.get('member'));

  const now = Date.now();
  const [room, members] = await Promise.all([
    readRoom(env, code),
    db.select<{ member_id: string; name: string | null; last_seen: string; reaction: string | null; reacted_at: string | null; app?: string | null; sync?: number | null }>(
      env, 'room_members', q().eq('room_code', code).gte('last_seen', new Date(now - 86_400_000).toISOString()).select('member_id,name,last_seen,reaction,reacted_at,app,sync').limit(200),
    ),
  ]);
  if (!room.ok) return json({ error: 'unavailable' }, 503);
  // 1.14 — someone the host removed is not counted, shown or heard.
  const removed = room.room ? removedOf(room.room) : new Set<string>();
  const present = members.ok ? members.rows.filter((m) => Date.parse(m.last_seen) >= now - PRESENCE_MS && !removed.has(m.member_id)) : [];
  const reactSince = now - REACTION_WINDOW_MS;
  const reactions = (members.ok ? members.rows : [])
    .filter((m) => !removed.has(m.member_id))
    .filter((m) => m.reaction && m.reacted_at && isReaction(m.reaction) && Date.parse(m.reacted_at) >= reactSince)
    .map((m) => ({ e: m.reaction as string, at: m.reacted_at as string }));
  const hostAuthorized = !!(room.room && hostToken && safeEqual(hostToken, room.room.host_token));
  // 15.0 — a skip vote counts only while its member is here.
  if (room.room && Array.isArray(room.room.skip_votes)) {
    const here = new Set((members.ok ? members.rows : []).filter((m) => Date.parse(m.last_seen) >= now - PRESENCE_MS && !removed.has(m.member_id)).map((m) => m.member_id));
    room.room.skip_votes = room.room.skip_votes.filter((id) => here.has(id));
  }
  // A mistyped code and an ended room both read `room: null` — the app shows "session ended".
  const body: Record<string, unknown> = {
    room: room.room ? publicRoom(room.room, !!env.ROOM_PHOTOS && !(await switchedOff(env, 'roomPhotos'))) : null,
    // The server's clock when it answered: followers project the host's position from it.
    now,
    // How long this answer took to prepare after `now` was read (the database).
    took: Math.max(0, Date.now() - now),
    memberCount: present.length,
    reactions,
  };
  // 15.0 — everyone sees the names members gave (a name is what a member
  // chose to show the room); the host's list is the same list.
  const names = present.map((m) => m.name).filter((n): n is string => !!n);
  body.names = names;
  if (hostAuthorized) body.members = names;
  // 1.14 — who is here, by handle, so the room can say who added a song and
  // the host can remove someone; and who the asker is in that list.
  body.people = await Promise.all(present.map(async (m) => ({
    h: await memberHandle(code, m.member_id),
    name: m.name ?? 'Listener',
    // The member's app version and sync protocol; absent: an app older than 1.14.
    ...(m.app ? { app: m.app } : {}),
    ...(typeof m.sync === 'number' ? { sync: m.sync } : {}),
  })));
  if (asker && room.room) {
    body.me = await memberHandle(code, asker);
    // Someone the host removed sees no more of the chat or its photos.
    if (removed.has(asker) || (await isBanned(env, asker, now))) { body.removed = true; (body.room as { messages: unknown[] }).messages = []; }
  }
  // The guests' commands are for the host's app only.
  if (hostAuthorized && room.room) body.controls = Array.isArray(room.room.controls) ? room.room.controls : [];
  const live = liveLine(env);
  if (live) body.live = live;
  return json(body);
};

/** The largest request: a photo in base64, and a little around it. */
const BODY_MAX = Math.ceil(PHOTO_MAX_BYTES * 1.4) + 4096;

/** The settings a room starts with. */
async function firstJam(code: string, body: Record<string, unknown>): Promise<Jam> {
  return (await jamUpdate(code, { jam: {} } as RoomRow, { isPublic: body.isPublic, vibe: body.vibe, deviceId: body.deviceId })).jam ?? {};
}

/** The chat with one more line: 40 lines and ROOM_PHOTOS_MAX photos, the oldest first to go (with their files). */
function withLine(env: Env, code: string, kept: ChatLine[], line: ChatLine): ChatLine[] {
  const all = [...kept, line];
  const next = all.slice(-CHAT_MAX);
  const pictures = next.filter((m) => m.photo);
  const tooMany = new Set(pictures.slice(0, Math.max(0, pictures.length - ROOM_PHOTOS_MAX)));
  const out = next.filter((m) => !tooMany.has(m));
  for (const m of all) if (m.photo && !out.includes(m)) void env.ROOM_PHOTOS?.remove(code, m.photo.id);
  return out;
}

export const onRequestPost = async (context: { request: Request; env: Env }): Promise<Response> => {
  const { request, env } = context;
  if (!dbConfigured(env)) return json({ error: 'not_configured' }, 503);
  const read = await readJsonCapped<unknown>(request, BODY_MAX);
  if (!read.ok && read.reason === 'too_large') return json({ error: 'too_large' }, 413);
  const body = asObject(read.ok ? read.value : null) ?? {};
  const action = clip(body.action, 12) ?? '';
  const budget = ROOM_RL[action];
  if (!budget) return json({ error: 'unknown_action' }, 400);
  const limited = rateLimit(request, `room-${action}`, budget, env);
  if (limited) return limited;
  const arrived = Date.now();
  const now = new Date(arrived).toISOString();

  // Someone the owner banned: no room of their own, and nothing in anyone else's. Leaving always works.
  if (action !== 'leave' && action !== 'end' && (await isBanned(env, memberOf(body.deviceId), arrived))) return json({ error: action === 'create' ? 'banned' : 'removed' }, 403);

  if (action === 'create') {
    // The random code can collide: insert with ignore-duplicates and retry
    // with fresh keys when the answer comes back empty (nothing written).
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const code = newCode();
      const hostToken = newHostToken();
      const r = await db.insert<{ code: string }>(env, 'rooms', {
        code,
        host_token: hostToken,
        host_name: clip(body.hostName, 60),
        current: cleanSong(body.song),
        queue: [],
        requests: [],
        position: 0,
        playing: false,
        jam: await firstJam(code, body),
        created_at: now,
        updated_at: now,
      }, { returning: true, onConflict: 'code', ignoreDuplicates: true });
      if (!r.ok) return json({ error: r.error === 'not_found' ? 'needs_migration' : 'create_failed', message: r.error === 'not_found' ? 'The rooms table is missing — run backend/supabase/schema.sql' : undefined }, r.error === 'not_found' ? 503 : 500);
      if (r.rows.length) return json({ code, hostToken, live: liveLine(env) ?? undefined });
    }
    return json({ error: 'code_space_exhausted' }, 503);
  }

  const code = codeOf(body.code);
  if (!code) return json({ error: 'bad_request' }, 400);

  if (action === 'update') {
    const host = await requireHost(env, code, clip(body.hostToken, 64));
    if ('fail' in host) return host.fail;
    // A state push must never clobber a guest request that raced it: only the
    // requests the host says it consumed leave the list.
    const consumed = new Set(Array.isArray(body.consumedIds) ? (body.consumedIds as unknown[]).filter((x): x is string => typeof x === 'string') : []);
    const requests = tracks(host.room.requests).filter((t) => !consumed.has(songId(t)));
    const nextSong = cleanSong(body.song);
    const changed = String(nextSong?.id ?? '') !== String(asObject(host.room.current)?.id ?? '');
    const r = await db.update(env, 'rooms', q().eq('code', code), {
      current: nextSong,
      queue: trackList(body.queue, QUEUE_MAX),
      requests,
      position: typeof body.position === 'number' && Number.isFinite(body.position) ? body.position : 0,
      playing: body.playing === true,
      updated_at: new Date(pushMoment(body.at, arrived)).toISOString(),
      // 15.0 — a new song starts with no skip votes.
      ...(changed ? { skip_votes: [] } : {}),
      // 1.14 — the jam's settings, as the host's app last said them.
      ...(await jamUpdate(code, host.room, body)),
    });
    // `took` and `stamps` are only for installed apps up to 1.16.2: they
    // send `at` once `stamps` says it is honoured, and lead by the measured
    // trip until then. Today's app always sends `at` and reads neither.
    return json({ ok: r.ok, took: Math.max(0, Date.now() - arrived), stamps: true });
  }

  if (action === 'request') {
    const song = cleanSong(body.song);
    if (!song) return json({ error: 'bad_song' }, 400);
    const r = await db.rpc<boolean>(env, 'room_request', { p_code: code, p_song: { id: song.id, title: song.title ?? '', subtitle: song.subtitle ?? '', image: song.image ?? '' }, p_by: clip(body.by, 40) ?? '' });
    if (!r.ok) return json({ error: 'unavailable' }, 503);
    if (r.value !== true) return json({ error: 'not_found' }, 404);
    return json({ ok: true });
  }

  const memberId = memberOf(body.deviceId);

  if (action === 'control') {
    const cmd = clip(body.cmd, 8) ?? '';
    const id = clip(body.id, 24) ?? '';
    if (!memberId || !CONTROL_CMDS.includes(cmd) || !/^[A-Za-z0-9_-]{6,24}$/.test(id)) return json({ error: 'bad_request' }, 400);
    const song = cmd === 'add' ? cleanSong(body.song) : null;
    const forSong = clip(body.songId, 64);
    if (cmd === 'add' && !song) return json({ error: 'bad_song' }, 400);
    if (cmd === 'remove' && !forSong) return json({ error: 'bad_request' }, 400);
    const r = await readRoom(env, code);
    if (!r.ok) return json({ error: 'unavailable' }, 503);
    if (!r.room) return json({ error: 'not_found' }, 404);
    if (removedOf(r.room).has(memberId)) return json({ error: 'removed' }, 403);
    if (PLAYBACK_CMDS.includes(cmd) && jamOf(r.room).guestControl === false) return json({ error: 'no_control' }, 403);
    const h = await memberHandle(code, memberId);
    const command = {
      id,
      cmd,
      h,
      by: clip(body.name, 40) ?? 'Someone',
      ...(song ? { song: { id: song.id, title: song.title ?? '', subtitle: song.subtitle ?? '', image: song.image ?? '' } } : {}),
      ...(forSong ? { songId: forSong } : {}),
    };
    const w = await db.rpc<boolean>(env, 'room_control', { p_code: code, p_cmd: command });
    if (!w.ok) return json({ error: w.error === 'not_found' ? 'needs_migration' : 'unavailable' }, 503);
    if (w.value !== true) return json({ error: 'not_found' }, 404);
    // Sending a command is being here.
    void db.upsert(env, 'room_members', { room_code: code, member_id: memberId, name: clip(body.name, 60), last_seen: now }, 'room_code,member_id');
    return json({ ok: true });
  }

  if (action === 'kick') {
    const host = await requireHost(env, code, clip(body.hostToken, 64));
    if ('fail' in host) return host.fail;
    const who = clip(body.who, 12) ?? '';
    if (!HANDLE.test(who)) return json({ error: 'bad_request' }, 400);
    const rows = await db.select<{ member_id: string }>(env, 'room_members', q().eq('room_code', code).select('member_id').limit(200));
    if (!rows.ok) return json({ error: 'unavailable' }, 503);
    const hit: string[] = [];
    for (const m of rows.rows) if ((await memberHandle(code, m.member_id)) === who) hit.push(m.member_id);
    if (!hit.length) return json({ error: 'not_member' }, 404);
    const jam = jamOf(host.room);
    // The host cannot remove itself.
    if (jam.host === who) return json({ error: 'bad_request' }, 400);
    const removed = [...new Set([...(jam.removed ?? []), ...hit])].slice(-REMOVED_MAX);
    const w = await db.update(env, 'rooms', q().eq('code', code), { jam: { ...jam, removed } });
    for (const id of hit) void db.remove(env, 'room_members', q().eq('room_code', code).eq('member_id', id));
    return json({ ok: w.ok });
  }

  if (action === 'react') {
    const emoji = clip(body.emoji, 8);
    if (!memberId || !emoji || !isReaction(emoji)) return json({ error: 'bad_request' }, 400);
    // Each member writes only their OWN row, so reactions never race each
    // other and one live reaction per member limits spam. Doubles as a heartbeat.
    const r = await db.upsert(env, 'room_members', { room_code: code, member_id: memberId, name: clip(body.name, 60), last_seen: now, reaction: emoji, reacted_at: now }, 'room_code,member_id');
    return json({ ok: r.ok });
  }

  if (action === 'heartbeat') {
    if (!memberId) return json({ error: 'bad_request' }, 400);
    const app = clip(body.app, 24);
    const sync = typeof body.sync === 'number' && Number.isInteger(body.sync) && body.sync > 0 && body.sync < 1000 ? body.sync : null;
    const r = await db.upsert(env, 'room_members', {
      room_code: code,
      member_id: memberId,
      name: clip(body.name, 60),
      last_seen: now,
      ...(app && /^\d+\.\d+\.\d+/.test(app) ? { app } : {}),
      ...(sync ? { sync } : {}),
    }, 'room_code,member_id');
    // A heartbeat for a room that no longer exists is refused by the foreign key: tell the guest.
    if (!r.ok && (r.error === 'bad_request' || r.error === 'conflict')) return json({ error: 'not_found' }, 404);
    return json({ ok: r.ok });
  }

  if (action === 'say') {
    const text = clip(body.text, CHAT_TEXT_MAX);
    if (!memberId || !text) return json({ error: 'bad_request' }, 400);
    const r = await readRoom(env, code);
    if (!r.ok) return json({ error: 'unavailable' }, 503);
    if (!r.room) return json({ error: 'not_found' }, 404);
    if (removedOf(r.room).has(memberId)) return json({ error: 'removed' }, 403);
    // 1.13: the sender names each line (`id`), so a phone that already showed
    // it from the live line knows this stored copy is the same one.
    const id = clip(body.id, 24);
    const line: ChatLine = { by: clip(body.name, 40) ?? 'Someone', text, at: now, h: await memberHandle(code, memberId), m: memberId, ...(id && LINE_ID.test(id) ? { id } : {}) };
    const kept = Array.isArray(r.room.messages) ? r.room.messages : [];
    // A retry of a line the room already has changes nothing.
    if (line.id && kept.some((m) => m.id === line.id)) return json({ ok: true });
    const messages = withLine(env, code, kept, line);
    // `updated_at` stays as the host's last push left it: followers measure the
    // host's playhead from it, and a chat line that moved it made every guest
    // jump back a few seconds.
    const w = await db.update(env, 'rooms', q().eq('code', code), { messages });
    // Saying something is being here.
    void db.upsert(env, 'room_members', { room_code: code, member_id: memberId, name: clip(body.name, 60), last_seen: now }, 'room_code,member_id');
    return json({ ok: w.ok });
  }

  if (action === 'photo') {
    const id = clip(body.id, 24) ?? '';
    if (!memberId || !LINE_ID.test(id)) return json({ error: 'bad_request' }, 400);
    const raw = photoBytes(body.data);
    const picture = raw && cleanJpeg(raw);
    if (!picture) return json({ error: 'bad_photo' }, 400);
    const r = await readRoom(env, code);
    if (!r.ok) return json({ error: 'unavailable' }, 503);
    if (!r.room) return json({ error: 'not_found' }, 404);
    if (removedOf(r.room).has(memberId)) return json({ error: 'removed' }, 403);
    if (!env.ROOM_PHOTOS || !photosOn(jamOf(r.room)) || (await switchedOff(env, 'roomPhotos'))) return json({ error: 'photos_off' }, 403);
    const kept = Array.isArray(r.room.messages) ? r.room.messages : [];
    const had = kept.find((m) => m.id === id);
    if (had) return json({ ok: true, photo: had.photo });
    const photoId = newPhotoId();
    if (!(await env.ROOM_PHOTOS.put(code, photoId, picture.bytes))) return json({ error: 'full' }, 507);
    // The words double as what an app older than this shows in place of the picture.
    const line: ChatLine = { by: clip(body.name, 40) ?? 'Someone', text: clip(body.text, CHAT_TEXT_MAX) ?? '📷 Photo', at: now, id, h: await memberHandle(code, memberId), m: memberId, photo: { id: photoId, w: picture.w, h: picture.h } };
    // Only into a room that is still there: one that ended meanwhile keeps nothing.
    const w = await db.update<{ code: string }>(env, 'rooms', q().eq('code', code), { messages: withLine(env, code, kept, line) }, { returning: true });
    if (!w.ok || !w.rows.length) {
      await env.ROOM_PHOTOS.remove(code, photoId);
      return json({ error: w.ok ? 'not_found' : 'unavailable' }, w.ok ? 404 : 503);
    }
    return json({ ok: true, photo: line.photo });
  }

  if (action === 'unsay') {
    const id = clip(body.id, 24) ?? '';
    if (!memberId || !LINE_ID.test(id)) return json({ error: 'bad_request' }, 400);
    const r = await readRoom(env, code);
    if (!r.ok) return json({ error: 'unavailable' }, 503);
    if (!r.room) return json({ error: 'not_found' }, 404);
    const kept = Array.isArray(r.room.messages) ? r.room.messages : [];
    const line = kept.find((m) => m.id === id);
    if (!line) return json({ ok: true });
    const token = clip(body.hostToken, 64);
    const host = !!token && safeEqual(token, r.room.host_token);
    if (!host && line.h !== (await memberHandle(code, memberId))) return json({ error: 'forbidden' }, 403);
    const w = await db.update(env, 'rooms', q().eq('code', code), { messages: kept.filter((m) => m !== line) });
    if (w.ok && line.photo) await env.ROOM_PHOTOS?.remove(code, line.photo.id);
    return json({ ok: w.ok });
  }

  if (action === 'report') {
    const reason = REPORT_REASONS.find((x) => x === body.reason);
    const id = clip(body.id, 24);
    const who = clip(body.who, 12);
    if (!memberId || !reason || !(id || who)) return json({ error: 'bad_request' }, 400);
    const r = await readRoom(env, code);
    if (!r.ok) return json({ error: 'unavailable' }, 503);
    if (!r.room) return json({ error: 'not_found' }, 404);
    const kept = Array.isArray(r.room.messages) ? r.room.messages : [];
    const line = id ? kept.find((x) => x.id === id) : undefined;
    const handle = line?.h ?? who;
    let about = line?.m ?? kept.find((x) => x.h === handle && x.m)?.m ?? null;
    let name = line?.by ?? null;
    if (handle && (!about || !name)) {
      const rows = await db.select<{ member_id: string; name: string | null }>(env, 'room_members', q().eq('room_code', code).select('member_id,name').limit(200));
      for (const m of rows.ok ? rows.rows : []) {
        if ((await memberHandle(code, m.member_id)) !== handle) continue;
        about ??= m.member_id;
        name ??= m.name;
      }
    }
    if (!about) return json({ error: 'not_member' }, 404);
    if (about === memberId) return json({ error: 'bad_request' }, 400);
    if (line?.photo && env.REPORT_PHOTOS) {
      const bytes = await env.ROOM_PHOTOS?.get(code, line.photo.id);
      if (bytes) await env.REPORT_PHOTOS.put(code, line.photo.id, bytes);
    }
    const [aboutAccount, byAccount] = await Promise.all([accountOfMember(env, about), accountOfMember(env, memberId)]);
    const w = await db.insert(env, 'room_reports', {
      status: 'open', room_code: code, room_public: jamOf(r.room).isPublic === true, host_name: r.room.host_name, reason,
      about_member: about, about_name: name, about_account: aboutAccount, by_member: memberId, by_account: byAccount,
      line: line ? { id: line.id, text: line.photo ? null : line.text, at: line.at, ...(line.photo ? { photo: line.photo } : {}) } : null,
    });
    // Reported already by this person: it is on the owner's list.
    if (!w.ok && w.code !== '23505') return json({ error: 'unavailable' }, 503);
    return json({ ok: true });
  }

  if (action === 'skip') {
    if (!memberId) return json({ error: 'bad_request' }, 400);
    const r = await readRoom(env, code);
    if (!r.ok) return json({ error: 'unavailable' }, 503);
    if (!r.room) return json({ error: 'not_found' }, 404);
    if (removedOf(r.room).has(memberId)) return json({ error: 'removed' }, 403);
    // A vote names the song it is for, so a late vote never counts against the next one.
    const forSong = clip(body.songId, 64);
    const current = String(asObject(r.room.current)?.id ?? '');
    if (!forSong || forSong !== current) return json({ ok: true, skipVotes: Array.isArray(r.room.skip_votes) ? r.room.skip_votes.length : 0, stale: true });
    // Only a member who is here may vote: the voter's own row must be fresh.
    const member = await db.one<{ last_seen: string }>(env, 'room_members', q().eq('room_code', code).eq('member_id', memberId).select('last_seen'));
    if (!member.ok) return json({ error: 'unavailable' }, 503);
    if (!member.value || Date.parse(member.value.last_seen) < Date.now() - PRESENCE_MS) return json({ error: 'not_member' }, 403);
    const votes = new Set(Array.isArray(r.room.skip_votes) ? r.room.skip_votes : []);
    votes.add(memberId);
    const w = await db.update(env, 'rooms', q().eq('code', code), { skip_votes: [...votes].slice(0, 200) });
    return json({ ok: w.ok, skipVotes: votes.size });
  }

  if (action === 'leave') {
    if (!memberId) return json({ error: 'bad_request' }, 400);
    const r = await db.remove(env, 'room_members', q().eq('room_code', code).eq('member_id', memberId));
    return json({ ok: r.ok });
  }

  if (action === 'end') {
    const host = await requireHost(env, code, clip(body.hostToken, 64));
    if ('fail' in host) return host.fail;
    const r = await db.remove(env, 'rooms', q().eq('code', code)); // members cascade
    // The room's photos go with it, now.
    await env.ROOM_PHOTOS?.end(code).catch((e: unknown) => console.warn('[room] photos not removed', e));
    return json({ ok: r.ok });
  }

  return json({ error: 'unknown_action' }, 400);
};
