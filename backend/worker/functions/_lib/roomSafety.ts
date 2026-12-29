/**
 * Keeping Listen Together rooms safe (schema 37): the people kept out of
 * every room, and the reports people make about someone in a room.
 *
 * A room knows a person by the id their app gives it, so that is what a ban
 * is on. When that device is signed in, the ban also names the account, and
 * every other device of the account is refused too.
 */
import { db, q, type DbEnv } from './db';
import { resolveIdentity, type IdentityEnv } from './identity';
import type { RoomPhotos } from './roomPhotos';

export const REPORT_REASONS = ['photo', 'abuse', 'spam', 'other'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
/** Copies of reported photos, kept until the report is closed (at most 7 days). */
export type ReportEnv = DbEnv & IdentityEnv & { ROOM_PHOTOS?: RoomPhotos; REPORT_PHOTOS?: RoomPhotos };

interface Bans { members: Set<string>; accounts: Set<string> }
const MEMO_MS = 60_000;
let memo: { at: number; bans: Bans } | null = null;
/** Forget what is remembered (an admin just changed a ban; tests). */
export function forgetBans(): void {
  memo = null;
}

async function readBans(env: DbEnv, now: number): Promise<Bans> {
  if (memo && now - memo.at < MEMO_MS) return memo.bans;
  const r = await db.select<{ member_id: string; account_id: string | null; until: string | null }>(env, 'room_bans', q().select('member_id,account_id,until').limit(5000));
  // Unreadable (an outage, or a database without the table yet): nobody is refused, and that is remembered too.
  const live = r.ok ? r.rows.filter((x) => !x.until || Date.parse(x.until) > now) : [];
  const bans = { members: new Set(live.map((x) => x.member_id)), accounts: new Set(live.map((x) => x.account_id).filter((x): x is string => !!x)) };
  memo = { at: now, bans };
  return bans;
}

/** The account the device behind a room's member id is signed in to, or null. */
export async function accountOfMember(env: DbEnv & IdentityEnv, memberId: string): Promise<string | null> {
  const id = await resolveIdentity(env, { deviceId: memberId }).catch(() => null);
  if (!id || id.source !== 'install') return null;
  const r = await db.one<{ account_id: string | null }>(env, 'listeners', q().eq('id', id.id).select('account_id'));
  return r.ok ? r.value?.account_id ?? null : null;
}

export async function isBanned(env: DbEnv & IdentityEnv, memberId: string | null, now = Date.now()): Promise<boolean> {
  if (!memberId) return false;
  const bans = await readBans(env, now);
  if (bans.members.has(memberId)) return true;
  if (!bans.accounts.size) return false;
  const account = await accountOfMember(env, memberId);
  if (!account || !bans.accounts.has(account)) return false;
  bans.members.add(memberId);
  return true;
}
