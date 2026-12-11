/**
 * GET /api/admin/overview?days=1..90
 *   → { configured, schema, days, kpis, timeline, platforms, versions, attention, database, partial, checkedAt }
 *
 * The Dashboard. Console rebuild: every people number counts Google signed-in
 * users only (stats_overview / stats_timeline / stats_platforms). `days`
 * sets the timeline length (default 14). `attention` is a list of plain
 * alerts: { id, level: bad|warn|info, text, action, page, tab?, params? },
 * where `page` is a console page id of today (`#/<page>?<params>`), not an
 * old address. With the request meter set up (_lib/cfAnalytics.ts), it also
 * warns when today's Worker requests pass 80% of the daily allowance.
 *
 * One slow piece does not blank the page: the answer is 200 with every piece
 * that loaded, and `partial` names the ones that did not ('kpis', 'timeline',
 * 'platforms', 'schema'); their fields are then empty ({} or []), and the
 * console says so on the cards they feed. Only when none of the three data
 * pieces loaded is the answer the failure it always was (502 / 503).
 *
 * `database` (schema 30, db_size()) is { bytes, allowanceBytes, readOnly } or
 * null when unknown: the Dashboard warns from 80% of the plan's size
 * allowance, and when the database accepts reads only.
 */
import { adminJson, dbFailure } from '../../_lib/admin';
import { adminGet } from '../../_lib/adminRoute';
import { db, q, databaseSizeOf, DB_SIZE_WARN_SHARE, type DatabaseSize, type DbFail } from '../../_lib/db';
import { intIn } from '../../_lib/edge';
import { analyticsConfigured, readRequestUsage, REQUESTS_BAD_SHARE, REQUESTS_WARN_SHARE, type CfAnalyticsEnv } from '../../_lib/cfAnalytics';
import { SCHEMA_WANTED } from './session';

interface Kpis {
  activeNow?: number; playingNow?: number; users?: number; listeners?: number; accounts?: number; newListeners24h?: number;
  newAccounts7d?: number; newAccountsPrev7d?: number; playsToday?: number; playsYesterday?: number; plays24h?: number; plays7d?: number;
  errors24h?: number; errorsPrev24h?: number; dau?: number; wau?: number; mau?: number; feedbackNew?: number;
  pushDevices?: number; pushPeople?: number; roomsActive?: number;
}
export interface Attention { id: string; level: 'bad' | 'warn' | 'info'; text: string; action: string; page: string; tab?: string; params?: Record<string, string> }
interface MetaRow { key: string; value: { version?: number; appliedAt?: string } }
/** The pieces of the answer that can fail on their own. */
export type Piece = 'kpis' | 'timeline' | 'platforms' | 'schema';

const n = (v: unknown): number => Number(v) || 0;
const plural = (x: number, one: string, many = `${one}s`): string => `${x.toLocaleString('en-IN')} ${x === 1 ? one : many}`;
const mb = (bytes: number): string => `${Math.round(bytes / (1024 * 1024)).toLocaleString('en-IN')} MB`;

/** The Dashboard waits at most this long for Cloudflare (the answer is cached ten minutes). */
const METER_WAIT_MS = 4_000;
/** …and this long for the database's size, which reads no table. */
const SIZE_WAIT_MS = 4_000;

/**
 * What the owner should look at, most urgent first. Exported for tests.
 * `k` null = the key numbers did not load (nothing is said about them);
 * `schema` null = the database has no schema yet, undefined = not known.
 */
export function attentionFor(
  k: Kpis | null,
  schema: { version: number | null } | null | undefined,
  requests: { used: number; allowance: number } | null = null,
  database: DatabaseSize | null = null,
): Attention[] {
  const out: Attention[] = [];
  if (schema === null) out.push({ id: 'schema-missing', level: 'bad', text: 'The database has not been set up yet. Nothing can be saved until it is.', action: 'Set up', page: 'db-maintenance' });
  else if (schema && (schema.version ?? 0) < SCHEMA_WANTED) out.push({ id: 'schema-old', level: 'warn', text: 'The database needs a one-time update. Until then some numbers may be off.', action: 'How to update', page: 'db-maintenance' });
  if (database?.readOnly) out.push({ id: 'database-read-only', level: 'bad', text: 'The database only accepts reads right now. Nothing new is being saved (plays, sign-ins, settings) until it accepts writes again.', action: 'See the database', page: 'db-tables' });
  if (database && database.allowanceBytes > 0 && database.bytes / database.allowanceBytes >= DB_SIZE_WARN_SHARE) {
    const share = database.bytes / database.allowanceBytes;
    const pct = Math.floor(share * 100);
    const over = share >= 1;
    out.push({
      id: 'database-size', level: over ? 'bad' : 'warn',
      text: over
        ? `The database is over its size allowance: ${mb(database.bytes)} of ${mb(database.allowanceBytes)}. The host can stop saving new data until it is smaller.`
        : `The database is ${pct}% full: ${mb(database.bytes)} of ${mb(database.allowanceBytes)}.`,
      action: 'See sizes', page: 'db-tables',
    });
  }
  if (requests && requests.allowance > 0 && requests.used / requests.allowance >= REQUESTS_WARN_SHARE) {
    const share = requests.used / requests.allowance;
    const pct = Math.floor(share * 100);
    out.push({ id: 'requests', level: share >= REQUESTS_BAD_SHARE ? 'bad' : 'warn', text: `${pct}% of today's ${requests.allowance.toLocaleString('en-IN')} server requests are used. At 100% the app stops working until 05:30 India time.`, action: 'See requests', page: 'server-checks' });
  }
  if (!k) return out;
  const errors = n(k.errors24h);
  if (errors > 0) {
    const rising = errors >= 10 && errors > 2 * n(k.errorsPrev24h);
    out.push({ id: 'errors', level: errors > 20 || rising ? 'bad' : 'warn', text: `${plural(errors, 'app error')} in the last 24 hours${rising ? ' — more than double the day before' : ''}.`, action: 'View errors', page: 'app-errors' });
  }
  if (n(k.feedbackNew) > 0) out.push({ id: 'feedback', level: 'warn', text: `${plural(n(k.feedbackNew), 'new feedback message')} waiting to be read.`, action: 'Read feedback', page: 'feedback', params: { status: 'new' } });
  if (n(k.pushDevices) === 0) out.push({ id: 'push', level: 'warn', text: 'No phones are set up for notifications yet.', action: 'Set up', page: 'notification-setup' });
  if (n(k.roomsActive) > 0) out.push({ id: 'rooms', level: 'info', text: `${plural(n(k.roomsActive), 'Listen Together room')} open right now.`, action: 'See rooms', page: 'listen-together' });
  return out;
}

export const onRequestGet = adminGet(async ({ env, url }) => {
  const days = intIn(url.searchParams.get('days'), 1, 90) ?? 14;
  const [kpis, timeline, platforms, meta, size, meter] = await Promise.all([
    db.rpc<Kpis>(env, 'stats_overview'),
    db.rpc<unknown[]>(env, 'stats_timeline', { p_days: days }),
    db.rpc<{ platforms: unknown[]; versions: unknown[] }>(env, 'stats_platforms'),
    db.select<MetaRow>(env, 'meta', q().eq('key', 'schema').select('key,value').limit(1)),
    // Neither of these ever fails the Dashboard: no answer is simply no item.
    db.rpc<unknown>(env, 'db_size', {}, { timeoutMs: SIZE_WAIT_MS }),
    analyticsConfigured(env) ? readRequestUsage(env as CfAnalyticsEnv, Date.now(), { timeoutMs: METER_WAIT_MS }) : Promise.resolve(null),
  ]);
  // Nothing to show at all: the failure the console already explains
  // (not set up, key refused, database update needed, could not load).
  if (!kpis.ok && !timeline.ok && !platforms.ok) return dbFailure(kpis);

  const failed: Array<[Piece, DbFail]> = [];
  if (!kpis.ok) failed.push(['kpis', kpis]);
  if (!timeline.ok) failed.push(['timeline', timeline]);
  if (!platforms.ok) failed.push(['platforms', platforms]);
  if (!meta.ok) failed.push(['schema', meta]);
  for (const [piece, f] of failed) console.warn(`[admin/overview] ${piece} did not load: ${f.error}${f.detail ? ` (${f.detail})` : ''}`);

  // A failed meta read leaves the schema unknown (undefined), which is not "no schema" (null).
  const schema = !meta.ok ? undefined : meta.rows[0]?.value ? { version: meta.rows[0].value.version ?? null, appliedAt: meta.rows[0].value.appliedAt ?? null } : null;
  const k = kpis.ok ? (kpis.value ?? {}) : null;
  const database = size.ok ? databaseSizeOf(size.value) : null;
  return adminJson({
    configured: true,
    schema: schema ?? null,
    days,
    kpis: k ?? {},
    timeline: timeline.ok && Array.isArray(timeline.value) ? timeline.value : [],
    platforms: platforms.ok && Array.isArray(platforms.value?.platforms) ? platforms.value.platforms : [],
    versions: platforms.ok && Array.isArray(platforms.value?.versions) ? platforms.value.versions : [],
    attention: attentionFor(k, schema, meter && meter.ok ? { used: meter.usage.requests, allowance: meter.usage.allowance } : null, database),
    database,
    partial: failed.map(([piece]) => piece),
    checkedAt: new Date().toISOString(),
  });
});
