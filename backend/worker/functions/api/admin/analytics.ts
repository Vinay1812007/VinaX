/**
 * GET  /api/admin/analytics?view=music|rising|geo|engagement|listening|retention|funnel|skips|errors|devices|problems|features&days=
 *        → { configured, days, view, data }
 * POST /api/admin/analytics { action: 'clear_errors' }   (owner only)
 *
 * Song Stats. Since schema 10 every view counts signed-in users only (plays,
 * people), except `funnel` (aggregate sign-up journey) and `errors`.
 *   music / rising → { songs [{ id, title, artist, image, plays, listeners, prev_plays }], artists, languages, rising }
 *   geo            → { countries, regions, cities }
 *   engagement     → { byKind, byPlatform, hourly, perUser, segments, total, timeline, platforms, versions,
 *                      listening (schema 14: stats_listening, null on an older database) }
 *   listening      → { since, total, people, perPerson, perPersonDay, hourly { cells, byHour, peak },
 *                      timeline [{ day, seconds, people }], buckets }   (seconds; schema 14)
 *   retention      → [{ week, size, d1, d7, d30, d1Of, d7Of, d30Of }]   (d*Of from schema 14:
 *                      people whose window is over; cohorts are sign-in weeks)
 *   funnel         → [{ id, label, listeners }] (4 steps)
 *   skips          → [{ id, title, artist, image, plays, skips, rate }]
 *   devices        → { days, devices, display: { app, installed, tab, unknown }, brands, models,
 *                      android, ios, browsers, androidKnown, androidAll, modelKnown }   (schema 16)
 *   features       → { days, since, active, features [{ feature, people, before, uses }], timeline [{ day, counts }] }   (schema 37)
 *   problems       → { playbackErrors, failedPlays, songsFailing, lyricMisses, songsNoLyrics,
 *                      playback [{ id, title, artist, image, errors, failed, people, lastSeen, blocked }],
 *                      lyrics [{ id, title, artist, image, misses, people, lastSeen, blocked }] }
 *                      wrong [{ id, title, artist, reports, people, reasons, lastSeen }]  (listeners' "Wrong lyrics" reports)
 *                      Songs With Problems (schema 24: stats_song_problems; every device counts)
 */
import { adminJson, badRequest, dbFailure } from '../../_lib/admin';
import { adminGet, adminPost } from '../../_lib/adminRoute';
import { db, q, since } from '../../_lib/db';
import { daysParam } from '../../_lib/edge';

interface LyricReport { message: string | null; listener_id: string | null; at: string }
export interface WrongLyrics { id: string; title: string; artist: string; reports: number; people: number; reasons: Record<string, number>; lastSeen: string }

/** The app's lyric reports (services/feedback.ts reportLyrics), counted per song: most reported first. Rows arrive newest first. */
export function groupLyricReports(rows: LyricReport[]): WrongLyrics[] {
  const bySong = new Map<string, WrongLyrics & { who: Set<string> }>();
  for (const r of rows) {
    const m = /^Lyrics: ([^·]{1,40}) · (.*) — (.*) \[([\w-]{1,64})\]$/s.exec(r.message ?? '');
    if (!m) continue;
    const [, reason, title, artist, id] = m;
    const had = bySong.get(id) ?? { id, title, artist, reports: 0, people: 0, reasons: {}, lastSeen: r.at, who: new Set<string>() };
    had.reports += 1;
    had.reasons[reason] = (had.reasons[reason] ?? 0) + 1;
    if (r.listener_id) had.who.add(r.listener_id);
    bySong.set(id, had);
  }
  return [...bySong.values()].map(({ who, ...x }) => ({ ...x, people: Math.max(1, who.size) })).sort((a, b) => b.reports - a.reports || (a.lastSeen < b.lastSeen ? 1 : -1)).slice(0, 100);
}

const VIEWS = ['music', 'rising', 'geo', 'engagement', 'listening', 'retention', 'funnel', 'skips', 'errors', 'devices', 'problems', 'features'] as const;
type View = (typeof VIEWS)[number];

export const onRequestGet = adminGet(async ({ env, url }) => {
  const view = url.searchParams.get('view') as View | null;
  if (!view || !VIEWS.includes(view)) return badRequest('unknown_view', { views: VIEWS });
  const days = daysParam(url, 7, 90);

  if (view === 'engagement') {
    const [eng, timeline, platforms, listening] = await Promise.all([
      db.rpc<Record<string, unknown>>(env, 'stats_engagement', { p_days: days }),
      db.rpc<unknown[]>(env, 'stats_timeline', { p_days: days }),
      db.rpc<Record<string, unknown>>(env, 'stats_platforms'),
      db.rpc<Record<string, unknown>>(env, 'stats_listening', { p_days: days }),
    ]);
    if (!eng.ok) return dbFailure(eng);
    if (!timeline.ok) return dbFailure(timeline);
    if (!platforms.ok) return dbFailure(platforms);
    // Listening time needs schema 14; on an older database the page shows plays only. Any other failure is a failure.
    if (!listening.ok && listening.code !== 'PGRST202') return dbFailure(listening);
    return adminJson({ configured: true, days, view, data: { ...(eng.value ?? {}), timeline: timeline.value ?? [], ...(platforms.value ?? {}), listening: listening.ok && listening.value && typeof listening.value === 'object' && !Array.isArray(listening.value) ? listening.value : null } });
  }

  const call: Record<Exclude<View, 'engagement'>, [string, Record<string, unknown>]> = {
    music: ['stats_music', { p_days: days, p_limit: 100 }],
    listening: ['stats_listening', { p_days: days }],
    rising: ['stats_music', { p_days: days, p_limit: 100 }],
    geo: ['stats_geo', { p_days: days }],
    retention: ['stats_retention', { p_weeks: Math.min(26, Math.max(8, Math.ceil(days / 7))) }],
    funnel: ['stats_funnel', { p_days: days }],
    skips: ['stats_skips', { p_days: days, p_min: 5 }],
    features: ['stats_features', { p_days: days }],
    errors: ['stats_errors', { p_days: days, p_limit: 100 }],
    devices: ['device_breakdown', { p_days: days }],
    problems: ['stats_song_problems', { p_days: days, p_limit: 100 }],
  };
  const [fn, args] = call[view];
  const [r, reports] = await Promise.all([
    db.rpc<unknown>(env, fn, args),
    view === 'problems' ? db.select<LyricReport>(env, 'feedback', q().ilike('message', 'Lyrics: *').gte('at', since(days * 86_400_000)).select('message,listener_id,at').order('at', 'desc').limit(1000)) : null,
  ]);
  if (!r.ok) return dbFailure(r);
  if (reports && !reports.ok) return dbFailure(reports);
  if (reports?.ok) return adminJson({ configured: true, days, view, data: { ...((r.value as Record<string, unknown> | null) ?? {}), wrong: groupLyricReports(reports.rows) } });
  return adminJson({ configured: true, days, view, data: r.value ?? (view === 'music' || view === 'rising' || view === 'geo' || view === 'errors' || view === 'listening' || view === 'devices' || view === 'problems' ? {} : []) });
});

export const onRequestPost = adminPost(async ({ env, body, audit }) => {
  if (body.action !== 'clear_errors') return badRequest('unknown_action');
  const r = await db.rpc<number>(env, 'events_clear_errors');
  if (!r.ok) return dbFailure(r);
  await audit({ action: 'errors-clear', summary: `cleared ${r.value ?? 0} app error${r.value === 1 ? '' : 's'}` });
  return adminJson({ ok: true, deleted: r.value ?? 0 });
}, { role: (b) => (b.action === 'clear_errors' ? 'owner' : 'editor') });
