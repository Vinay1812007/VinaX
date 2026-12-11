import { getAlbum, getArtistTopSongs, getSimilarAlbums, getSongSuggestions, searchSongsPage } from '@/services/api';
import type { Song } from '@/types';
import type { Candidate, RecommendationContext } from './types';

/**
 * 1.27 — the taste walk: where new songs come from.
 *
 * Why this exists. The catalogue answers "songs like this one" with the SAME
 * sixteen songs on every call (checked on the live catalogue, 2026-12-11),
 * and an artist's radio with the same seventeen. A queue that only reads
 * those lists circles one small neighbourhood: the songs after a favourite
 * today are the songs after it tomorrow. The same catalogue reaches thousands
 * of other songs one step further out; nothing went there.
 *
 * The walk goes there, by a different road each time:
 *
 *  - the second step: songs like a few of the songs that are like the seed,
 *    the few drawn anew for every plan (two steps out reaches ~65 songs from
 *    6 of the 16, where one step is always the same 16);
 *  - an artist's deeper catalogue: a random page, by popularity or by date,
 *    instead of the top ten every time;
 *  - albums the catalogue lists beside the seed's album;
 *  - the seed's language in the years around the seed, from a random page of
 *    a search that runs to thousands of songs;
 *  - songs like the ones this listener loves (a favourite, a song they keep
 *    finishing), the loved song drawn anew for every plan.
 *
 * Nothing here decides what plays: these only widen the pool. The scorer
 * (./scoring.ts) ranks it against the listener's taste, the rules
 * (./filters.ts, ./validation.ts) hold as before, and ./arms.ts learns which
 * of these roads this listener's ears follow.
 *
 * Every draw comes from a generator seeded by the plan's salt, so one plan is
 * repeatable and two plans differ.
 */

/** Songs like these many first-step songs are read for the second step. */
export const SECOND_STEP_PICKS = 3;
/** The furthest page of an artist's catalogue the deep source reads (ten songs a page). */
export const ARTIST_DEEP_PAGES = 4;
/** The furthest page of the years search. */
export const ERA_PAGES = 8;
/** How many similar albums are opened per plan. */
const SIMILAR_ALBUMS = 2;
const SONGS_PER_ALBUM = 8;

/** A catalogue answer for "songs like <id>" is the same every time: keep it ten minutes. */
const SUGGEST_TTL_MS = 10 * 60_000;
const SUGGEST_CAP = 120;
const suggestMemo = new Map<string, { at: number; songs: Promise<Song[]> }>();

/** mulberry32: a small seeded generator, the same one the scorer uses. */
export function walkRng(seed: number): () => number {
  let a = (Math.floor(seed) | 0) || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** `n` distinct items of `list`, drawn without replacement. */
export function draw<T>(list: readonly T[], n: number, rand: () => number): T[] {
  const pool = [...list];
  const out: T[] = [];
  while (pool.length && out.length < n) out.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
  return out;
}

/** "Songs like <id>", shared by every source that asks in the same ten minutes. Never throws. */
export function suggestionsOf(id: string, now = Date.now()): Promise<Song[]> {
  const hit = suggestMemo.get(id);
  if (hit && now - hit.at < SUGGEST_TTL_MS) return hit.songs;
  // Not tied to one plan's signal: the answer is shared, and a later plan wants it too.
  const songs = getSongSuggestions(id, 30, { priority: 'background' }).catch(() => {
    suggestMemo.delete(id);
    return [] as Song[];
  });
  suggestMemo.delete(id);
  suggestMemo.set(id, { at: now, songs });
  if (suggestMemo.size > SUGGEST_CAP) suggestMemo.delete(suggestMemo.keys().next().value!);
  return songs;
}

/** Tests: forget the shared suggestion answers. */
export function resetWalk(): void {
  suggestMemo.clear();
  bank.clear();
}

/**
 * The second step out from `seed`: songs like SECOND_STEP_PICKS of the songs
 * that are like it, taken in turn so no one branch fills the list. The first
 * step itself is left out (the `related` source already has it).
 */
export async function secondStep(seed: Song, rand: () => number, signal?: AbortSignal): Promise<Song[]> {
  const first = await suggestionsOf(seed.id);
  if (!first.length || signal?.aborted) return [];
  const near = new Set<string>([seed.id, ...first.map((s) => s.id)]);
  const lists = await Promise.all(draw(first, SECOND_STEP_PICKS, rand).map((s) => suggestionsOf(s.id)));
  const out: Song[] = [];
  for (let i = 0; lists.some((l) => i < l.length); i += 1) {
    for (const list of lists) {
      const s = list[i];
      if (!s || near.has(s.id)) continue;
      near.add(s.id);
      out.push(s);
    }
  }
  return out;
}

/**
 * A page of an artist's catalogue the usual sources never open: by date on
 * any page, or by popularity past the first page (the top ten is what every
 * other source already returns). An empty page past the end falls back to the
 * newest songs.
 */
export async function artistDeep(artistId: string, rand: () => number, signal?: AbortSignal): Promise<Song[]> {
  const byDate = rand() < 0.5;
  const page = byDate ? Math.floor(rand() * ARTIST_DEEP_PAGES) : 1 + Math.floor(rand() * (ARTIST_DEEP_PAGES - 1));
  const songs = await getArtistTopSongs(artistId, page, byDate ? 'latest' : 'popularity').catch(() => [] as Song[]);
  if (songs.length || signal?.aborted) return songs;
  return getArtistTopSongs(artistId, 0, 'latest').catch(() => [] as Song[]);
}

/** Songs of a couple of the albums the catalogue lists beside this one. */
export async function similarAlbumSongs(albumId: string, rand: () => number, signal?: AbortSignal): Promise<Song[]> {
  const albums = await getSimilarAlbums(albumId, 12, { signal }).catch(() => []);
  if (!albums.length || signal?.aborted) return [];
  const opened = await Promise.all(
    draw(albums.filter((a) => a?.id && a.id !== albumId), SIMILAR_ALBUMS, rand).map((a) => getAlbum(a.id, { signal }).then((x) => x?.songs ?? [], () => [] as Song[])),
  );
  return opened.flatMap((songs) => draw(songs, SONGS_PER_ALBUM, rand));
}

const ERA_PHRASES = ['{l} {y} hits', '{l} songs {y}', 'best {l} songs {y}', '{l} {y} melodies'] as const;

/** A search for the seed's language in a year near the seed's, on a random page. Null without a language or a year. */
export function eraSearch(seed: Song, rand: () => number, thisYear = new Date().getFullYear()): { query: string; page: number } | null {
  const language = seed.language && seed.language !== 'unknown' ? seed.language : null;
  const year = Number(seed.year);
  if (!language || !Number.isInteger(year) || year < 1950 || year > thisYear + 1) return null;
  const y = Math.min(thisYear, year + Math.round((rand() - 0.5) * 4));
  const phrase = ERA_PHRASES[Math.floor(rand() * ERA_PHRASES.length)];
  return { query: phrase.replace('{l}', language).replace('{y}', String(y)), page: 1 + Math.floor(rand() * ERA_PAGES) };
}

/** The years search itself. */
export function eraSongs(search: { query: string; page: number }, limit: number, signal?: AbortSignal): Promise<Song[]> {
  return searchSongsPage(search.query, search.page, limit, { signal });
}

/**
 * Songs this listener loves, to walk out from: favourites and songs they
 * finished more than once, not the seed, nothing played in the last ten
 * plays (those already seed the `related` source), nothing in a muted
 * language. `n` of them, drawn anew for every plan.
 */
export function lovedSeeds(ctx: Pick<RecommendationContext, 'favorites' | 'history' | 'mutedLanguages' | 'seedSong'>, rand: () => number, n: number): Song[] {
  const lately = new Set(ctx.history.slice(0, 10).map((e) => e.song.id));
  const finishes = new Map<string, { song: Song; n: number }>();
  for (const e of ctx.history) {
    if (!e?.song?.id || !e.completed) continue;
    const row = finishes.get(e.song.id);
    if (row) row.n += 1;
    else finishes.set(e.song.id, { song: e.song, n: 1 });
  }
  const seen = new Set<string>();
  const pool: Song[] = [];
  for (const song of [...ctx.favorites.slice(0, 80), ...[...finishes.values()].filter((r) => r.n >= 2).map((r) => r.song)]) {
    if (!song?.id || seen.has(song.id) || lately.has(song.id) || song.id === ctx.seedSong?.id) continue;
    if (song.language && ctx.mutedLanguages.includes(song.language)) continue;
    seen.add(song.id);
    pool.push(song);
  }
  return draw(pool, n, rand);
}

// ---------------------------------------------------------------------------
// The session's bank: what earlier plans found and did not use.
// ---------------------------------------------------------------------------

/**
 * Every plan gathers a couple of hundred candidates and queues ten. The rest
 * used to be thrown away, so the next plan started from nothing and the pool
 * never grew past one gather. The bank keeps them for the session: the tenth
 * plan ranks everything the first nine found as well as its own gather, which
 * is what lets the scorer be choosy without repeating itself.
 *
 * In memory only (it empties when the app closes); the rules run again on
 * everything that comes out of it.
 */
export const BANK_CAP = 600;
export const BANK_TTL_MS = 3 * 60 * 60_000;
const bank = new Map<string, { at: number; candidate: Candidate }>();

/** Keep what this plan gathered. A song already banked keeps its place but takes the newer copy. */
export function bankCandidates(candidates: readonly Candidate[], now = Date.now()): void {
  for (const candidate of candidates) {
    const id = candidate.song?.id;
    if (!id) continue;
    bank.delete(id);
    bank.set(id, { at: now, candidate });
  }
  while (bank.size > BANK_CAP) bank.delete(bank.keys().next().value!);
}

/** What the bank holds, oldest first; stale rows are dropped on the way out. */
export function bankedCandidates(now = Date.now()): Candidate[] {
  const out: Candidate[] = [];
  for (const [id, row] of bank) {
    if (now - row.at > BANK_TTL_MS) bank.delete(id);
    else out.push({ ...row.candidate, banked: true });
  }
  return out;
}

export function bankSize(): number {
  return bank.size;
}
