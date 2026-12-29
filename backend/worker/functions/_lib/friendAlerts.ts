/**
 * Notifications about friends (schema 37), each a `friend_alerts` row:
 *
 *   rooms      a friend (you follow each other) opened a room they share with friends
 *   playlists  someone added songs to a playlist you share; five minutes of adding is one notification
 *   followers  someone started following you
 *   parties    a party you said yes to has opened; and, for its host, that it starts soon
 *
 * Each person switches a kind off for themselves (accounts.alerts_off, in the
 * app's Settings), and the owner all of them (Notification Rules › Friends).
 * They are news between two people, so the owner's "one notification every few
 * hours" does not count them. In quiet hours a room is not announced (it will
 * be over by morning), playlists and followers wait, and a party still opens:
 * its guests asked for that.
 *
 * `friend_alert_add` makes a row once per key; the friend-alerts job (every 5
 * minutes) sends what is due, and what cannot wait is sent at once.
 */
import { db, q, since, type DbEnv } from './db';
import { fanOut, kindAllowed, pushRules, quietNow, type DeviceRow, type PushEnv } from './pushSend';

export const FRIEND_KINDS = ['rooms', 'playlists', 'followers', 'parties'] as const;
export type FriendKind = (typeof FRIEND_KINDS)[number];
export const isFriendKind = (v: unknown): v is FriendKind => (FRIEND_KINDS as readonly unknown[]).includes(v);

interface AlertRow { id: number; account_id: string; kind: FriendKind; data: Record<string, unknown>; due_at: string }
/** News this old is not news: marked sent, and not sent. */
const STALE_MS: Record<FriendKind, number> = { rooms: 10 * 60_000, parties: 30 * 60_000, playlists: 24 * 3_600_000, followers: 24 * 3_600_000 };
const PER_RUN = 200;

const text = (v: unknown, max = 60): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** What a row says (pure). */
export function messageOf(kind: FriendKind, d: Record<string, unknown>): { title: string; body: string; link: string } {
  const by = text(d.by, 40) || 'Someone';
  if (kind === 'rooms') return { title: `${by} started a room`, body: 'Tap to listen together.', link: `/together?code=${encodeURIComponent(text(d.code, 8))}` };
  if (kind === 'followers') return { title: `${by} started following you`, body: 'Tap to see their profile.', link: d.handle ? `/u/${encodeURIComponent(text(d.handle, 20))}` : '/' };
  if (kind === 'playlists') {
    const n = typeof d.count === 'number' && d.count > 1 ? d.count : 1;
    return { title: `${by} added ${n === 1 ? 'a song' : `${n} songs`} to ${text(d.name, 80) || 'your playlist'}`, body: 'Tap to listen.', link: `/p/${encodeURIComponent(text(d.id, 12))}` };
  }
  const title = text(d.title) || 'Your party';
  if (d.soon) return { title: `${title} starts soon`, body: 'Tap to open the room for your guests.', link: `/party/${encodeURIComponent(text(d.id, 12))}` };
  return { title: `${title} has started`, body: `${by} opened the room. Tap to join.`, link: `/party/${encodeURIComponent(text(d.id, 12))}` };
}

export interface FriendAlert { account: string; kind: FriendKind; key: string; data: Record<string, unknown>; waitMinutes?: number }

/** Note some alerts, and send at once the ones that cannot wait. Best effort: never throws. */
export async function alertFriends(env: PushEnv & DbEnv, alerts: FriendAlert[]): Promise<void> {
  try {
    let now = false;
    for (const a of alerts) {
      const r = await db.rpc<boolean>(env, 'friend_alert_add', { p_account: a.account, p_kind: a.kind, p_key: a.key, p_data: a.data, p_wait_minutes: a.waitMinutes ?? 0 });
      if (r.ok && r.value === true && !a.waitMinutes) now = true;
    }
    if (now) await sendFriendAlerts(env);
  } catch (e) {
    console.warn(`[friend-alerts] ${String(e).slice(0, 200)}`);
  }
}

export interface FriendAlertRun { due: number; sent: number; off: number; stale: number; noDevice: number; waiting: number }

/** Send every alert whose time has come. */
export async function sendFriendAlerts(env: PushEnv & DbEnv, now = Date.now()): Promise<FriendAlertRun> {
  const out: FriendAlertRun = { due: 0, sent: 0, off: 0, stale: 0, noDevice: 0, waiting: 0 };
  const due = await db.select<AlertRow>(env, 'friend_alerts', q().is('sent_at', 'null').lte('due_at', new Date(now).toISOString()).select('id,account_id,kind,data,due_at').order('due_at', 'asc').limit(PER_RUN));
  if (!due.ok) throw new Error(`friend_alerts unreadable (${due.error})`);
  if (!due.rows.length) return out;
  out.due = due.rows.length;
  const rules = await pushRules(env);
  const quiet = quietNow(rules, now).quiet;
  const allowed = kindAllowed(rules, 'friends');
  const ids = [...new Set(due.rows.map((r) => r.account_id))];
  const [people, devices] = await Promise.all([
    db.select<{ id: string; alerts_off: string[] | null }>(env, 'accounts', q().in('id', ids).select('id,alerts_off')),
    db.select<DeviceRow>(env, 'push_devices', q().eq('active', 'true').in('account_id', ids).select('id,channel,target,p256dh,auth,account_id,last_pushed_at').limit(5000)),
  ]);
  if (!people.ok || !devices.ok) throw new Error('people or devices unreadable');
  const offOf = new Map(people.rows.map((p) => [p.id, new Set(p.alerts_off ?? [])]));
  for (const row of due.rows) {
    if (quiet && (row.kind === 'playlists' || row.kind === 'followers')) { out.waiting += 1; continue; }
    // Claimed first: two runs at once never send it twice.
    const claim = await db.update<{ id: number }>(env, 'friend_alerts', q().eq('id', row.id).is('sent_at', 'null'), { sent_at: new Date(now).toISOString() }, { returning: true });
    if (!claim.ok || !claim.rows.length) continue;
    if (!allowed || offOf.get(row.account_id)?.has(row.kind)) { out.off += 1; continue; }
    if ((quiet && row.kind === 'rooms') || now - Date.parse(row.due_at) > STALE_MS[row.kind]) { out.stale += 1; continue; }
    const mine = devices.rows.filter((d) => d.account_id === row.account_id);
    if (!mine.length) { out.noDevice += 1; continue; }
    await fanOut(env, mine, messageOf(row.kind, row.data ?? {}), { countTowardCap: false });
    out.sent += 1;
  }
  return out;
}

/** Tell a host whose party starts within the next quarter of an hour. */
export async function remindHosts(env: PushEnv & DbEnv, now = Date.now()): Promise<number> {
  const r = await db.select<{ id: string; account_id: string; title: string }>(
    env, 'parties', q().is('opened_at', 'null').is('cancelled_at', 'null').is('reminded_at', 'null').lte('starts_at', new Date(now + 15 * 60_000).toISOString()).gte('starts_at', since(60 * 60_000, now)).select('id,account_id,title').limit(100),
  );
  if (!r.ok) throw new Error(`parties unreadable (${r.error})`);
  let n = 0;
  for (const p of r.rows) {
    const claim = await db.update<{ id: string }>(env, 'parties', q().eq('id', p.id).is('reminded_at', 'null'), { reminded_at: new Date(now).toISOString() }, { returning: true });
    if (!claim.ok || !claim.rows.length) continue;
    await alertFriends(env, [{ account: p.account_id, kind: 'parties', key: `party:${p.id}:soon`, data: { soon: true, id: p.id, title: p.title } }]);
    n += 1;
  }
  return n;
}

/** People who follow this person and whom they follow back: whoever may join their room (social.ts jamFor). */
export async function friendsOf(env: DbEnv, account: string): Promise<string[]> {
  const [mine, back] = await Promise.all([
    db.select<{ followee_id: string }>(env, 'follows', q().eq('follower_id', account).select('followee_id').limit(500)),
    db.select<{ follower_id: string }>(env, 'follows', q().eq('followee_id', account).select('follower_id').limit(5000)),
  ]);
  if (!mine.ok || !back.ok) return [];
  const followers = new Set(back.rows.map((r) => r.follower_id));
  return mine.rows.map((r) => r.followee_id).filter((id) => followers.has(id));
}
