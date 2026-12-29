/**
 * What the /api/auth and /api/account routes share: the CORS answer (the
 * Android shell may run on its own origin), JSON replies, the `accounts` row
 * and what the app is told about the signed-in listener.
 */
import { db, q, type DbEnv, type Value } from './db';
import { areaOf, type AreaEnv } from './area';
import { appVersionOf, edgeGeo, platformOf } from './edge';

export const CORS: Record<string, string> = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'content-type, authorization, x-vinax-device, x-vinax-platform, x-vinax-version',
};

export const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...CORS } });

/** One `accounts` row. */
export interface AccountRow {
  id: string;
  email: string | null;
  email_verified: boolean;
  name: string | null;
  picture: string | null;
  listener_id: string | null;
  platform: string | null;
  app_version: string | null;
  country: string | null;
  region: string | null;
  city: string | null;
  created_at: string;
  last_seen: string;
  /** Console rebuild: set when the owner blocked this person in the console. */
  blocked_at?: string | null;
  /** Schema 37 — sessions made before this are over ("Sign out everywhere"). */
  sessions_from?: string | null;
}

/** The account row for a Google subject: null when none, a failure when the read broke. */
export function accountOf(env: DbEnv, sub: string): Promise<Value<AccountRow | null>> {
  return db.one<AccountRow>(env, 'accounts', q().eq('id', sub));
}

/**
 * V2 — mark a device as this account's. One account may have several devices
 * (a phone, a laptop, a second browser); each device row carries the account
 * it belongs to, and the console's directory shows one row per account. The
 * row is created when the device has not reported usage yet, so the link is
 * there the moment it does. Best effort: a failed write only costs the merge.
 */
export async function linkDevice(env: DbEnv, listenerId: string | null, accountId: string): Promise<boolean> {
  if (!listenerId || !accountId) return false;
  const r = await db.upsert(env, 'listeners', { id: listenerId, account_id: accountId }, 'id');
  return r.ok;
}

/** The handle on a linked device row, or null. */
export async function handleOf(env: DbEnv, listenerId: string | null): Promise<string | null> {
  if (!listenerId) return null;
  const r = await db.one<{ handle: string | null }>(env, 'listeners', q().eq('id', listenerId).select('handle'));
  return r.ok ? r.value?.handle ?? null : null;
}

/**
 * The coarse sign-in facts every account row carries: the edge's geo (never
 * the IP), the platform and the app build (body fields or the app headers).
 */
export function accountFacts(request: Request, body: Record<string, unknown> = {}): Pick<AccountRow, 'platform' | 'app_version' | 'country' | 'region' | 'city'> {
  const geo = edgeGeo(request);
  return { platform: platformOf(body.platform, request), app_version: appVersionOf(body.appVersion, request), country: geo.country, region: geo.region, city: geo.city };
}

/**
 * Schema 36 — the account's area (_lib/area.ts), stored on its own: a database
 * without the column yet must not cost the sign-in. Never throws.
 */
export async function noteArea(env: DbEnv & AreaEnv, account: string, request: Request, waitUntil?: (p: Promise<unknown>) => void): Promise<string | null> {
  const area = await areaOf(env, request, waitUntil).catch(() => undefined);
  if (area === undefined) return null;
  const write = db.update(env, 'accounts', q().eq('id', account), { area });
  if (waitUntil) waitUntil(write);
  else await write;
  return area;
}

/** What the app is told about the signed-in listener. */
export const publicUser = (r: { email: string | null; name: string | null; picture: string | null }, username: string | null) => ({
  name: r.name,
  email: r.email,
  picture: r.picture,
  username,
});
