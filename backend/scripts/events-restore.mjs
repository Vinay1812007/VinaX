#!/usr/bin/env node
/**
 * VinaX database · read archived usage events back as CSV
 *
 *   D1_URL=https://api.cloudflare.com/client/v4/accounts/<acc>/d1/database/<db> D1_TOKEN=… \
 *     node backend/scripts/events-restore.mjs 2026-12-01 > events-2026-12-01.csv
 *
 * Writes the raw rows of one India day, as `events` had them, from the archive
 * (Cloudflare D1). Changes nothing. To put a day back into a database:
 *
 *   delete from events_old where kind <> 'error'
 *     and at >= timestamptz '2026-12-01 00:00+05:30' and at < timestamptz '2026-12-02 00:00+05:30';
 *   \copy events (id,at,listener_id,kind,song_id,song_title,song_artist,song_image,language,platform,app_version,country,region,city,error_kind,message,meta,verified) from 'events-2026-12-01.csv' csv
 *
 * Error reports are not archived: events_old has every one of them.
 */
const day = process.argv[2] ?? '';
const { D1_URL, D1_TOKEN } = process.env;
if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !D1_URL || !D1_TOKEN) {
  console.error('usage: D1_URL=… D1_TOKEN=… node events-restore.mjs YYYY-MM-DD');
  process.exit(2);
}

async function query(sql, params) {
  const res = await fetch(`${D1_URL.replace(/\/+$/, '')}/query`, {
    method: 'POST', headers: { authorization: `Bearer ${D1_TOKEN}`, 'content-type': 'application/json' }, body: JSON.stringify({ sql, params }),
  });
  const body = await res.json();
  if (!body.success) throw new Error(body.errors?.[0]?.message ?? `HTTP ${res.status}`);
  return body.result[0].results;
}

const csv = (v) => (v === null || v === undefined ? '' : `"${String(v).replace(/"/g, '""')}"`);
const midnight = Date.parse(`${day}T00:00:00+05:30`);
let after = '';
let total = 0;
for (;;) {
  // A few devices at a time: one device's day can be close to 1 MB.
  const ids = (await query('SELECT DISTINCT listener_id FROM event_archive WHERE day = ? AND listener_id > ? ORDER BY listener_id LIMIT 20', [day, after])).map((r) => r.listener_id);
  if (!ids.length) break;
  const parts = await query(`SELECT listener_id, part, data FROM event_archive WHERE day = ? AND listener_id IN (${ids.map(() => '?').join(', ')}) ORDER BY listener_id, part`, [day, ...ids]);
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
