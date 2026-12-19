import type { HistoryEntry, Song } from '@/types';
import { languageLabel } from '@/constants/languages';
import { creditedSeconds } from '@/features/stats/listening';
import { yearBounds } from './season';

/**
 * VinaX Recap — a year of listening in numbers. Pure and rule-based: every
 * figure and the listener type are plain counts over the plays the device
 * holds (History merged with the play log, features/stats/playLog.ts). No
 * AI, no server call. Times are the device's local time.
 *
 * Minutes follow the shared listening rule (features/stats/listening.ts):
 * measured playback when the player clocked it, otherwise an estimate, and
 * `estimated` says so.
 */

export type DaypartId = 'late' | 'morning' | 'afternoon' | 'evening' | 'night';
/** Hours [from, to) of each part of the day. */
export const DAYPARTS: ReadonlyArray<{ id: DaypartId; label: string; from: number; to: number }> = [
  { id: 'late', label: 'Late night', from: 0, to: 5 },
  { id: 'morning', label: 'Morning', from: 5, to: 12 },
  { id: 'afternoon', label: 'Afternoon', from: 12, to: 17 },
  { id: 'evening', label: 'Evening', from: 17, to: 21 },
  { id: 'night', label: 'Night', from: 21, to: 24 },
];

export function daypartOf(hour: number): DaypartId {
  return (DAYPARTS.find((d) => hour >= d.from && hour < d.to) ?? DAYPARTS[0]).id;
}

export interface RecapSong {
  song: Song;
  plays: number;
}
export interface RecapArtist {
  name: string;
  plays: number;
  image: string | null;
}
/** 1.35.9 — an album of the year (YouTube Music Recap has these): its plays across all its songs. */
export interface RecapAlbum {
  id: string;
  name: string;
  /** Who it is by: the most played song's artists. */
  by: string;
  plays: number;
  /** A song from it, for its cover. */
  song: Song;
}
export interface RecapLanguage {
  id: string;
  label: string;
  plays: number;
  /** Share of the plays whose language is known, 0–100. */
  pct: number;
}
export interface RecapDay {
  /** Local midnight of that day. */
  ts: number;
  plays: number;
  minutes: number;
}
export interface ListenerType {
  id: 'devotee' | 'replayer' | 'night-owl' | 'early-bird' | 'polyglot' | 'explorer' | 'everyday' | 'all-rounder';
  title: string;
  /** Why, in numbers. */
  line: string;
}

export interface YearRecap {
  year: number;
  plays: number;
  minutes: number;
  /** Some plays' minutes were estimated from track lengths. */
  estimated: boolean;
  /** Most played first; ties go to the song reached first in the year. */
  topSongs: RecapSong[];
  topArtists: RecapArtist[];
  /** Up to five, most played first; songs whose album is the song itself (singles) count too. */
  topAlbums: RecapAlbum[];
  languages: RecapLanguage[];
  /** Plays per month, January first. */
  months: number[];
  /** 0–11, or null without plays. */
  topMonth: number | null;
  busiestDay: RecapDay | null;
  /** Most days in a row with at least one play. */
  streak: { days: number; from: number; to: number } | null;
  firstSong: { song: Song; ts: number } | null;
  uniqueSongs: number;
  uniqueArtists: number;
  activeDays: number;
  /** Plays per hour of the day, 0–23. */
  hours: number[];
  daypart: { id: DaypartId; label: string; pct: number } | null;
  listenerType: ListenerType;
  /** The earliest play counted (the record may not reach back to 1 January). */
  firstPlayTs: number | null;
}

const UNKNOWN_LANGUAGES = new Set(['', 'unknown', 'other', 'null']);
const MAX_ARTISTS_PER_SONG = 3;
const DAY_MS = 86_400_000;

/** The artists a play counts for: the credited ones (up to three), else the subtitle's names. */
export function artistsOf(song: Song): Array<{ name: string; image: string | null }> {
  const out: Array<{ name: string; image: string | null }> = [];
  const seen = new Set<string>();
  const add = (name: string | undefined, image?: string | null) => {
    const n = (name ?? '').trim();
    if (!n || seen.has(n.toLowerCase()) || out.length >= MAX_ARTISTS_PER_SONG) return;
    seen.add(n.toLowerCase());
    out.push({ name: n, image: image || null });
  };
  for (const a of song.artists ?? []) add(a?.name, a?.image);
  if (!out.length) for (const n of (song.subtitle ?? '').split(',')) add(n);
  return out;
}

function languageOf(song: Song): string | null {
  const l = (song.language ?? '').trim().toLowerCase();
  return UNKNOWN_LANGUAGES.has(l) ? null : l;
}

function labelFor(id: string): string {
  const known = languageLabel(id);
  return known === 'Other' ? id[0].toUpperCase() + id.slice(1) : known;
}

const dayStart = (ts: number): number => {
  const d = new Date(ts);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};

const pct = (part: number, whole: number): number => (whole > 0 ? Math.round((part / whole) * 100) : 0);

/** The first rule that fits, in this order. Thresholds are part of the product; the tests pin them. */
export function listenerTypeFor(r: Omit<YearRecap, 'listenerType'>): ListenerType {
  const topArtist = r.topArtists[0];
  const topSong = r.topSongs[0];
  const lateShare = pct(r.hours.slice(21).reduce((a, b) => a + b, 0) + r.hours.slice(0, 5).reduce((a, b) => a + b, 0), r.plays);
  const morningShare = pct(r.hours.slice(5, 12).reduce((a, b) => a + b, 0), r.plays);
  const mainLanguages = r.languages.filter((l) => l.pct >= 10).length;
  if (topArtist && r.plays >= 30 && topArtist.plays / r.plays >= 0.3) {
    return { id: 'devotee', title: 'The Devotee', line: `${pct(topArtist.plays, r.plays)}% of your plays were ${topArtist.name}.` };
  }
  if (topSong && topSong.plays >= 10 && r.uniqueSongs / r.plays <= 0.35) {
    return { id: 'replayer', title: 'The Replayer', line: `You came back to “${topSong.song.title}” ${topSong.plays} times.` };
  }
  if (lateShare >= 40) return { id: 'night-owl', title: 'The Night Owl', line: `${lateShare}% of your plays came after 9 pm.` };
  if (morningShare >= 40) return { id: 'early-bird', title: 'The Early Bird', line: `${morningShare}% of your plays came before noon.` };
  if (mainLanguages >= 3) return { id: 'polyglot', title: 'The Polyglot', line: `You listened in ${r.languages.length} languages, ${mainLanguages} of them often.` };
  if (r.uniqueSongs / r.plays >= 0.7 && r.uniqueArtists / r.plays >= 0.45) {
    return { id: 'explorer', title: 'The Explorer', line: `${r.uniqueSongs} different songs from ${r.uniqueArtists} artists.` };
  }
  if ((r.streak?.days ?? 0) >= 14 || r.activeDays >= 100) {
    return { id: 'everyday', title: 'The Everyday Listener', line: `Music on ${r.activeDays} days, ${r.streak?.days ?? 1} of them in a row.` };
  }
  return { id: 'all-rounder', title: 'The All-Rounder', line: `A bit of everything, across ${r.activeDays} ${r.activeDays === 1 ? 'day' : 'days'}.` };
}

/** The recap of `year` from every play on record (any order). `songLimit` sizes topSongs (the page plays them). */
export function computeRecap(entries: readonly HistoryEntry[], year: number, songLimit = 25): YearRecap {
  const { from, to } = yearBounds(year);
  const plays = entries
    .filter((e) => e?.song?.id && typeof e.ts === 'number' && Number.isFinite(e.ts) && e.ts >= from && e.ts < to)
    .slice()
    .sort((a, b) => a.ts - b.ts);

  let seconds = 0;
  let measured = 0;
  const songs = new Map<string, { song: Song; plays: number; first: number; last: number }>();
  const artists = new Map<string, { name: string; plays: number; image: string | null; first: number }>();
  const albums = new Map<string, { id: string; name: string; plays: number; first: number; song: Song; songPlays: Map<string, number> }>();
  const langs = new Map<string, number>();
  const days = new Map<number, { plays: number; seconds: number }>();
  const months = Array.from({ length: 12 }, () => 0);
  const hours = Array.from({ length: 24 }, () => 0);

  plays.forEach((e, i) => {
    const c = creditedSeconds(e);
    seconds += c.seconds;
    if (c.measured) measured += 1;
    const s = songs.get(e.song.id);
    // The newest copy of a song carries the freshest artwork and fields.
    if (s) { s.plays += 1; s.song = e.song; s.last = e.ts; } else songs.set(e.song.id, { song: e.song, plays: 1, first: i, last: e.ts });
    for (const a of artistsOf(e.song)) {
      const k = a.name.toLowerCase();
      const cur = artists.get(k);
      if (cur) { cur.plays += 1; cur.image = a.image ?? cur.image; } else artists.set(k, { ...a, plays: 1, first: i });
    }
    const albumName = (e.song.album?.name ?? '').trim();
    if (albumName) {
      const k = e.song.album?.id ? `id:${e.song.album.id}` : `n:${albumName.toLowerCase()}`;
      const al = albums.get(k) ?? { id: e.song.album?.id ?? '', name: albumName, plays: 0, first: i, song: e.song, songPlays: new Map<string, number>() };
      al.plays += 1;
      const n = (al.songPlays.get(e.song.id) ?? 0) + 1;
      al.songPlays.set(e.song.id, n);
      // Its picture and name come from its most played song.
      if (n >= (al.songPlays.get(al.song.id) ?? 0)) al.song = e.song;
      albums.set(k, al);
    }
    const lang = languageOf(e.song);
    if (lang) langs.set(lang, (langs.get(lang) ?? 0) + 1);
    const d = new Date(e.ts);
    months[d.getMonth()] += 1;
    hours[d.getHours()] += 1;
    const day = dayStart(e.ts);
    const dd = days.get(day) ?? { plays: 0, seconds: 0 };
    dd.plays += 1;
    dd.seconds += c.seconds;
    days.set(day, dd);
  });

  const topSongs = [...songs.values()]
    .sort((a, b) => b.plays - a.plays || a.first - b.first)
    .slice(0, songLimit)
    .map(({ song, plays: n }) => ({ song, plays: n }));
  const topArtists = [...artists.values()]
    .sort((a, b) => b.plays - a.plays || a.first - b.first)
    .slice(0, 5)
    .map(({ name, plays: n, image }) => ({ name, plays: n, image }));
  const topAlbums = [...albums.values()]
    .sort((a, b) => b.plays - a.plays || a.first - b.first)
    .slice(0, 5)
    .map(({ id, name, plays: n, song }) => ({ id, name, plays: n, song, by: artistsOf(song).map((a) => a.name).join(', ') }));
  const knownLang = [...langs.values()].reduce((a, b) => a + b, 0);
  const languages = [...langs.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([id, n]) => ({ id, label: labelFor(id), plays: n, pct: pct(n, knownLang) }));

  let topMonth: number | null = null;
  months.forEach((n, m) => {
    if (n > 0 && (topMonth === null || n > months[topMonth])) topMonth = m;
  });

  let busiestDay: RecapDay | null = null;
  let busiestSec = 0;
  for (const [ts, d] of [...days.entries()].sort((a, b) => a[0] - b[0])) {
    if (!busiestDay || d.plays > busiestDay.plays || (d.plays === busiestDay.plays && d.seconds > busiestSec)) {
      busiestDay = { ts, plays: d.plays, minutes: Math.round(d.seconds / 60) };
      busiestSec = d.seconds;
    }
  }

  // Day numbers within the year (rounded, so a daylight-saving hour never splits a run).
  const dayNums = [...days.keys()].map((ts) => ({ ts, n: Math.round((ts - from) / DAY_MS) })).sort((a, b) => a.n - b.n);
  let streak: YearRecap['streak'] = null;
  let runStart = 0;
  for (let i = 0; i < dayNums.length; i++) {
    if (i > 0 && dayNums[i].n !== dayNums[i - 1].n + 1) runStart = i;
    const len = i - runStart + 1;
    if (!streak || len > streak.days) streak = { days: len, from: dayNums[runStart].ts, to: dayNums[i].ts };
  }

  let daypart: YearRecap['daypart'] = null;
  let daypartPlays = 0;
  for (const d of DAYPARTS) {
    const n = hours.slice(d.from, d.to).reduce((a, b) => a + b, 0);
    if (n > daypartPlays) {
      daypartPlays = n;
      daypart = { id: d.id, label: d.label, pct: pct(n, plays.length) };
    }
  }

  const base: Omit<YearRecap, 'listenerType'> = {
    year,
    plays: plays.length,
    minutes: Math.round(seconds / 60),
    estimated: plays.length > measured,
    topSongs,
    topArtists,
    topAlbums,
    languages,
    months,
    topMonth,
    busiestDay,
    streak,
    firstSong: plays.length ? { song: plays[0].song, ts: plays[0].ts } : null,
    uniqueSongs: songs.size,
    uniqueArtists: artists.size,
    activeDays: days.size,
    hours,
    daypart,
    firstPlayTs: plays.length ? plays[0].ts : null,
  };
  return { ...base, listenerType: listenerTypeFor(base) };
}
