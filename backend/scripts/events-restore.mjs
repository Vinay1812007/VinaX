#!/usr/bin/env node
/**
 * VinaX database · read archived usage events back as CSV
 *
 * On the server (README, "Databases"):
 *   sudo -u vinax node events-restore.mjs 2026-12-01 > events-2026-12-01.csv
 *
 * Writes the raw rows of one India day, as `events` had them, from the archive
 * (ARCHIVE_DB, default /opt/vinax-api/data/archive.db). Changes nothing. To put
 * a day back into a database:
 *
 *   delete from events_old where kind <> 'error'
 *     and at >= timestamptz '2026-12-01 00:00+05:30' and at < timestamptz '2026-12-02 00:00+05:30';
 *   \copy events (id,at,listener_id,kind,song_id,song_title,song_artist,song_image,language,platform,app_version,country,region,city,error_kind,message,meta,verified) from 'events-2026-12-01.csv' csv
 *
 * Error reports are not archived: events_old has every one of them.
 */
import { DatabaseSync } from 'node:sqlite';

const day = process.argv[2] ?? '';
if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) {
  console.error('usage: node events-restore.mjs YYYY-MM-DD');
  process.exit(2);
}
const archive = new DatabaseSync(process.env.ARCHIVE_DB ?? '/opt/vinax-api/data/archive.db', { readOnly: true });
const query = (sql, params) => archive.prepare(sql).all(...params);

const csv = (v) => (v === null || v === undefined ? '' : `"${String(v).replace(/"/g, '""')}"`);
const midnight = Date.parse(`${day}T00:00:00+05:30`);
let after = '';
let total = 0;
for (;;) {
  // A few devices at a time: one device's day can be close to 1 MB.
  const ids = query('SELECT DISTINCT listener_id FROM event_archive WHERE day = ? AND listener_id > ? ORDER BY listener_id LIMIT 20', [day, after]).map((r) => r.listener_id);
  if (!ids.length) break;
  const parts = query(`SELECT listener_id, part, data FROM event_archive WHERE day = ? AND listener_id IN (${ids.map(() => '?').join(', ')}) ORDER BY listener_id, part`, [day, ...ids]);
  let songs = [];
  let places = [];
  for (const p of parts) {
    const data = JSON.parse(p.data);
    if (p.part === 0) ({ songs, places } = data);
    for (const [id, ms, kind, song, place, verified, errorKind, message, meta] of data.rows) {
      const s = song === null ? [] : songs[song] ?? [];
      const w = places[place] ?? [];
      console.log([id, new Date(midnight + ms).toISOString(), p.listener_id === '-' ? null : p.listener_id, kind, s[0], s[1], s[2], s[3], s[4], w[0], w[1], w[2], w[3], w[4], errorKind, message, meta === null ? null : JSON.stringify(meta), verified].map(csv).join(','));
      total += 1;
    }
  }
  after = ids[ids.length - 1];
}
console.error(`${total} events of ${day}`);
