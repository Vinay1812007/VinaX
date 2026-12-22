/**
 * Builds the Daily Song puzzle's song lists (src/features/daily/pool/<language>.json)
 * from the live catalogue: the most played songs of each language, one entry
 * per recording, at most three from a film, in a shuffled order. Day n plays entry n.
 *
 *   node scripts/daily-pool.mjs telugu hindi …      (needs ffmpeg, to find where each song starts to sound)
 *
 * The order IS the calendar, so a list that is already live is only ever added
 * to (no years: the catalogue's are often the year of a re-upload): a rerun keeps its entries where they are and appends new songs.
 */
/* global URL, fetch */
import { execFile } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const API = 'https://www.vinaxmusic.online/api/cat';
const OUT = new URL('../src/features/daily/pool/', import.meta.url);
const SIZE = 365;
const QUERIES = ['hits', 'superhits', 'top songs', 'love songs', 'melody', 'romantic', 'dance hits', 'party', '1990s', '2000s', '2010s', 'hits 2015', 'hits 2018', 'hits 2020', 'hits 2022', 'hits 2023', 'hits 2024', 'hits 2025', 'best of', 'viral hits', 'evergreen'];
const OTHER_CUT = /\b(remix|reprise|mix|unplugged|slowed|reverb|lofi|lo-fi|live|acoustic|cover|karaoke|instrumental|edit|extended|female|male|duet|8d|flip|mashup|medley|jukebox|theme|bgm|version|teaser|trailer|dialogue|sad|recreated|revisited|reloaded)\b/i;
const COMPILATION = /\b(hits?|best|love songs?|songs|collection|world music|special|top|jukebox|playlist|melod(y|ies)|romantic|evergreen|vol(ume)?|festival|celebrat|trending|superhit|mix|birthday|the year|20\d\d)\b/i;

const get = async (path) => {
  for (let i = 0; i < 3; i += 1) {
    try {
      const r = await fetch(API + path);
      if (r.ok) return (await r.json()).data;
    } catch {
      /* once more */
    }
  }
  return null;
};
async function each(items, n, fn) {
  const todo = [...items];
  await Promise.all(Array.from({ length: n }, async () => { while (todo.length) await fn(todo.shift()); }));
}
const decode = (s) => (s ?? '').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&#0?39;/g, "'").trim();
const clean = (s) => decode(s).replace(/\s*[([].*$/, '').replace(/\s+[-–—]\s+.*$/, '').trim();
const fold = (s) => s.normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const filmOf = (s) => {
  const from = /\(\s*from\s+"?([^")]+)/i.exec(decode(s.name))?.[1];
  const album = decode(s.album?.name).replace(/\s*[([].*$/, '').trim();
  return (from ?? (COMPILATION.test(album) ? '' : album)).replace(/\s*[([].*$/, '').replace(/\s+[-–]\s+(telugu|hindi|tamil|kannada|malayalam)$/i, '').trim();
};

/** Seconds of silence before a song starts to sound; null when the file cannot be read. */
const leadIn = (url) => new Promise((resolve) => {
  execFile('ffmpeg', ['-hide_banner', '-nostats', '-t', '20', '-i', url, '-af', 'silencedetect=noise=-38dB:d=0.3', '-f', 'null', '-'], { timeout: 25_000 }, (err, _out, log) => {
    if (err) return resolve(null);
    const start = Number(/silence_start: (-?[\d.]+)/.exec(log)?.[1] ?? 99);
    const end = /silence_end: ([\d.]+)/.exec(log)?.[1];
    if (start > 0.2) return resolve(0);
    return resolve(end ? Math.floor(Number(end) * 10) / 10 : null);
  });
});

async function build(language) {
  const lists = new Map();
  await each(QUERIES, 4, async (q) => {
    const d = await get(`/search/playlists?query=${encodeURIComponent(`${language} ${q}`)}&limit=8`);
    for (const p of d?.results ?? []) if (p.language === language) lists.set(p.id, p);
  });
  const found = new Map();
  await each([...lists.keys()], 6, async (id) => {
    const d = await get(`/playlists?id=${id}&limit=100`);
    for (const s of d?.songs ?? []) {
      const title = clean(s.name);
      if (s.language !== language || s.explicitContent || !s.playCount || !s.downloadUrl?.length) continue;
      if (s.duration < 120 || s.duration > 540 || title.length < 2 || OTHER_CUT.test(decode(s.name))) continue;
      const film = filmOf(s);
      const key = fold(title);
      const had = found.get(key);
      // The same recording sits under many ids: the most played one, with a film name from whichever has it.
      if (had && had.plays >= s.playCount) { if (!had.film && film) had.film = film; continue; }
      found.set(key, { id: s.id, title, film: film || had?.film || '', artists: [...new Set(s.artists.primary.map((a) => decode(a.name)))].slice(0, 5), plays: s.playCount, url: s.downloadUrl.find((u) => u.quality === '96kbps')?.url ?? s.downloadUrl[0].url });
    }
  });
  const old = await readFile(new URL(`${language}.json`, OUT), 'utf8').then(JSON.parse, () => []);
  const taken = new Set(old.map((e) => fold(e[1])));
  const perFilm = new Map();
  const picked = [];
  for (const s of [...found.values()].sort((a, b) => b.plays - a.plays)) {
    if (picked.length + old.length >= SIZE) break;
    const film = fold(s.film);
    if (taken.has(fold(s.title)) || (film && (perFilm.get(film) ?? 0) >= 3)) continue;
    picked.push(s);
    if (film) perFilm.set(film, (perFilm.get(film) ?? 0) + 1);
  }
  const alive = [];
  await each(picked, 6, async (s) => {
    const start = await leadIn(s.url.replace(/^http:/, 'https:'));
    if (start !== null) alive.push({ ...s, start });
  });
  for (let i = alive.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [alive[i], alive[j]] = [alive[j], alive[i]];
  }
  const rows = [...old, ...alive.map((s) => [s.id, s.title, s.film, s.artists, s.start])];
  await mkdir(OUT, { recursive: true });
  await writeFile(new URL(`${language}.json`, OUT), `[\n${rows.map((r) => JSON.stringify(r)).join(',\n')}\n]\n`);
  console.log(language, 'playlists', lists.size, 'songs', found.size, 'picked', picked.length, 'alive', alive.length, 'least played', picked.at(-1)?.plays, 'late starts', alive.filter((s) => s.start > 1).length);
}

for (const language of process.argv.slice(2)) await build(language);
