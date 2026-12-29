/**
 * Room Reports (schema 37): what people reported in Listen Together rooms,
 * and who is kept out of them.
 *
 * GET  /api/admin/room-reports[?status=open|closed]  → { configured, open, reports, bans }
 *        reports [{ id, at, room, isPublic, host, reason, line { text, at, photo }, about { name, user, reports }, by, status, outcome, closedAt, closedBy, live }]
 *        bans    [{ id, name, user, reason, at, until, by }]      `id` is an opaque key: device ids never leave this route
 * GET  /api/admin/room-reports?photo=<report id>     → { photo: 'data:image/jpeg;base64,…' | null }
 * POST { action: 'dismiss', id }                     nothing wrong
 *      { action: 'remove', id }                      take the line or photo out of the room, and the person out of that room
 *      { action: 'ban', id, days? }                  everything they said goes, and they are kept out of every room (no days: until
 *                                                    lifted); a room they host ends
 *      { action: 'unban', id }                       id = the ban's key
 * Closing a report closes every open report about the same person in that room.
 */
import { adminJson, badRequest, dbFailure } from '../../_lib/admin';
import { adminGet, adminPost } from '../../_lib/adminRoute';
import { db, q, firstFailure, type DbEnv } from '../../_lib/db';
import { intIn } from '../../_lib/edge';
import { forgetBans, type ReportEnv } from '../../_lib/roomSafety';
import { memberHandle } from '../room';

interface ReportRow {
  id: number; at: string; room_code: string; room_public: boolean; host_name: string | null; reason: string; about_member: string; about_name: string | null; about_account: string | null;
  line: { id?: string; text?: string | null; at?: string; photo?: { id: string; w: number; h: number } } | null; by_member: string; by_account: string | null;
  status: string; outcome: string | null; closed_at: string | null; closed_by: string | null;
}
interface BanRow { member_id: string; name: string | null; account_id: string | null; reason: string | null; at: string; until: string | null; by_admin: string | null }
interface AccountRow { id: string; name: string | null; email: string | null; picture: string | null }

const keyOf = async (member: string): Promise<string> =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`ban:${member}`))).slice(0, 12), (b) => b.toString(16).padStart(2, '0')).join('');

async function accountsOf(env: DbEnv, ids: Array<string | null>): Promise<Map<string, AccountRow>> {
  const want = [...new Set(ids.filter((x): x is string => !!x))];
  if (!want.length) return new Map();
  const r = await db.select<AccountRow>(env, 'accounts', q().in('id', want).select('id,name,email,picture'));
  return new Map((r.ok ? r.rows : []).map((a) => [a.id, a]));
}

const reportById = (env: DbEnv, id: number) => db.one<ReportRow>(env, 'room_reports', q().eq('id', id));

export const onRequestGet = adminGet(async ({ env, url }) => {
  const photoOf = intIn(url.searchParams.get('photo'), 1, Number.MAX_SAFE_INTEGER);
  if (photoOf) {
    const r = await reportById(env, photoOf);
    if (!r.ok) return dbFailure(r);
    const p = r.value?.line?.photo;
    const store = env as ReportEnv;
    const bytes = p && r.value ? (await store.REPORT_PHOTOS?.get(r.value.room_code, p.id)) ?? (await store.ROOM_PHOTOS?.get(r.value.room_code, p.id)) : null;
    if (!bytes) return adminJson({ configured: true, photo: null });
    let s = '';
    for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return adminJson({ configured: true, photo: `data:image/jpeg;base64,${btoa(s)}` });
  }
  const closed = url.searchParams.get('status') === 'closed';
  const [rows, open, bans] = await Promise.all([
    db.select<ReportRow>(env, 'room_reports', q().eq('status', closed ? 'closed' : 'open').order('at', 'desc').limit(200)),
    db.count(env, 'room_reports', q().eq('status', 'open')),
    db.select<BanRow>(env, 'room_bans', q().order('at', 'desc').limit(500)),
  ]);
  const failed = firstFailure(rows, bans);
  if (failed) return dbFailure(failed);
  if (!rows.ok || !bans.ok) return adminJson({ configured: true, error: 'db_unavailable' }, 502);
  const [people, live] = await Promise.all([
    accountsOf(env, [...rows.rows.flatMap((r) => [r.about_account, r.by_account]), ...bans.rows.map((b) => b.account_id)]),
    rows.rows.length ? db.select<{ code: string }>(env, 'rooms', q().in('code', [...new Set(rows.rows.map((r) => r.room_code))]).select('code').limit(200)) : Promise.resolve({ ok: true as const, rows: [] as Array<{ code: string }> }),
  ]);
  const liveCodes = new Set(live.ok ? live.rows.map((x) => x.code) : []);
  // How many people reported the same person in the same room.
  const same = new Map<string, Set<string>>();
  const about = (r: ReportRow): string => `${r.room_code}:${r.about_member}`;
  for (const r of rows.rows) same.set(about(r), (same.get(about(r)) ?? new Set()).add(r.by_member));
  const user = (id: string | null) => (id ? people.get(id) ?? null : null);
  return adminJson({
    configured: true,
    open: open.ok ? open.value : null,
    reports: rows.rows.map((r) => ({
      id: r.id, at: r.at, room: r.room_code, isPublic: r.room_public, host: r.host_name, reason: r.reason,
      line: r.line ? { text: r.line.text ?? null, at: r.line.at ?? null, photo: !!r.line.photo } : null,
      about: { name: r.about_name, user: user(r.about_account), reports: same.get(about(r))?.size ?? 1 },
      by: user(r.by_account), status: r.status, outcome: r.outcome, closedAt: r.closed_at, closedBy: r.closed_by, live: liveCodes.has(r.room_code),
    })),
    bans: await Promise.all(bans.rows.filter((b) => !b.until || Date.parse(b.until) > Date.now()).map(async (b) => ({ id: await keyOf(b.member_id), name: b.name, user: user(b.account_id), reason: b.reason, at: b.at, until: b.until, by: b.by_admin }))),
  });
});

/** The reported line leaves the room, and the person with it. */
async function clearRoom(env: ReportEnv, r: ReportRow, ban: boolean): Promise<boolean> {
  const room = await db.one<{ messages: Array<{ id?: string; m?: string; photo?: { id: string } }> | null; jam: Record<string, unknown> | null }>(env, 'rooms', q().eq('code', r.room_code).select('messages,jam'));
  if (!room.ok) return false;
  if (!room.value) return true;
  // The room's own host, banned: their room ends.
  if (ban && room.value.jam?.host === (await memberHandle(r.room_code, r.about_member))) {
    const gone = await db.remove(env, 'rooms', q().eq('code', r.room_code));
    if (gone.ok) await env.ROOM_PHOTOS?.end(r.room_code);
    return gone.ok;
  }
  const all = Array.isArray(room.value.messages) ? room.value.messages : [];
  // A ban takes everything they said; a removal takes what was reported.
  const goes = (m: { id?: string; m?: string }): boolean => (ban ? m.m === r.about_member : false) || (!!r.line?.id && m.id === r.line.id);
  const jam = room.value.jam ?? {};
  const removed = [...new Set([...(Array.isArray(jam.removed) ? (jam.removed as string[]) : []), r.about_member])].slice(-100);
  const w = await db.update(env, 'rooms', q().eq('code', r.room_code), { messages: all.filter((m) => !goes(m)), jam: { ...jam, removed } });
  if (!w.ok) return false;
  for (const m of all) if (goes(m) && m.photo) await env.ROOM_PHOTOS?.remove(r.room_code, m.photo.id);
  await db.remove(env, 'room_members', q().eq('room_code', r.room_code).eq('member_id', r.about_member));
  return true;
}

export const onRequestPost = adminPost(async ({ env, body, me, audit }) => {
  const action = body.action;
  if (action === 'unban') {
    const bans = await db.select<BanRow>(env, 'room_bans', q().limit(5000));
    if (!bans.ok) return dbFailure(bans);
    for (const b of bans.rows) {
      if ((await keyOf(b.member_id)) !== body.id) continue;
      const r = await db.remove(env, 'room_bans', q().eq('member_id', b.member_id));
      if (!r.ok) return dbFailure(r);
      forgetBans();
      await audit({ action: 'room-unban', summary: `let ${b.name ?? 'someone'} back into rooms`, target: b.account_id ?? undefined });
      return adminJson({ ok: true });
    }
    return adminJson({ error: 'not_found' }, 404);
  }
  if (action !== 'dismiss' && action !== 'remove' && action !== 'ban') return badRequest('unknown_action');
  const id = intIn(body.id, 1, Number.MAX_SAFE_INTEGER);
  if (!id) return badRequest();
  const found = await reportById(env, id);
  if (!found.ok) return dbFailure(found);
  const r = found.value;
  if (!r) return adminJson({ error: 'not_found' }, 404);
  const files = env as ReportEnv;
  const who = r.about_name ?? 'someone';
  if (action === 'ban') {
    const days = intIn(body.days, 1, 3650);
    const w = await db.upsert(env, 'room_bans', { member_id: r.about_member, name: r.about_name, account_id: r.about_account, reason: r.reason, at: new Date().toISOString(), until: days ? new Date(Date.now() + days * 86_400_000).toISOString() : null, by_admin: me.email }, 'member_id');
    if (!w.ok) return dbFailure(w);
    forgetBans();
  }
  if (action !== 'dismiss' && !(await clearRoom(files, r, action === 'ban'))) return adminJson({ configured: true, error: 'db_unavailable' }, 502);
  const outcome = action === 'dismiss' ? 'dismissed' : action === 'ban' ? 'banned' : 'removed';
  const closed = await db.update<ReportRow>(env, 'room_reports', q().eq('status', 'open').eq('room_code', r.room_code).eq('about_member', r.about_member), { status: 'closed', outcome, closed_at: new Date().toISOString(), closed_by: me.email }, { returning: true });
  if (!closed.ok) return dbFailure(closed);
  for (const c of closed.rows) if (c.line?.photo) await files.REPORT_PHOTOS?.remove(c.room_code, c.line.photo.id);
  await audit({ action: `room-report-${outcome}`, summary: outcome === 'dismissed' ? `closed a report about ${who} in room ${r.room_code}` : outcome === 'banned' ? `banned ${who} from rooms` : `removed ${who} from room ${r.room_code}`, target: r.about_account ?? r.room_code });
  return adminJson({ ok: true, closed: closed.rows.length });
});
