import { getAlbum, getArtist, getArtistTopSongs, getSong, getSongSuggestions, searchSongsPage } from '@/services/api';
import { isBlockedSong } from '@/services/content/blocklist';
import { normalizeIdentityText } from './identityCore';
import { isJunkTrack } from './quality';
import { topArtists, topLanguages } from '@/services/personalization/profile';
import { trendingSeed } from '@/constants/seeds';
import { LANGUAGES } from '@/constants/languages';
import { kidModeOn } from '@/services/kidMode';
import { mergeCandidates, type Candidate, type CandidateSource, type RecommendationContext } from './types';
import { buildSongProfile, softMutedArtist } from './profiles';
import type { ArtistRef, Song } from '@/types';
import { isSongBlocked, useLibraryStore } from '@/store/libraryStore';
import { provenPicks } from './recMemory';
import { styleQueries } from './style';
import { artistDeep, bankCandidates, bankedCandidates, eraSearch, eraSongs, lovedSeeds, secondStep, similarAlbumSongs, walkRng } from './walk';

const REDISCOVERY_AGE_MS = 14 * 86_400_000;

/**
 * 9.1.0 — how deep into a catalogue search the broad sources rotate. The salt
 * picks the page, so consecutive gathers read different pages rather than the
 * same first one. Raised from 3-4 to 6: the catalogue answers these phrasings
 * well past page 4, and the measured cost of staying shallow was that every
 * stretch drew from the same ~20 results per query.
 */
export const BROAD_PAGES = 6;

/** 1.4 — pages each widened Never repeat source reads (see `RecommendationContext.widen`). */
export const WIDEN_PAGES = 3;

/** 7.2.0 — at most this many catalogue requests in flight per gather. */
export const CANDIDATE_FETCH_CONCURRENCY = 6;
/**
 * 9.1.0 — a gather is STALLED when, after the soft deadline, every required
 * source has answered and no task has settled for this long. A stalled gather
 * finishes with what it has instead of waiting the whole hard deadline: with
 * a small catalogue the pool can never reach `minPool`, so one source that
 * never settles used to cost ~7.3 s of the 8 s budget (and ~2.8 s of the
 * urgent 3.5 s) while the listener sat at the end of the queue. Everything
 * that is still going to answer keeps the gather alive by settling.
 */
export const GATHER_STALL_MS = 900;
/** 7.2.0 — a provider response is reused for 3 minutes; at most 60 are kept (oldest dropped first). */
const CACHE_TTL_MS = 3 * 60_000;
const CACHE_CAP = 60;
/** Cold start, after the profile, pinned languages and liked songs have all come up empty. */
const DEFAULT_LANGUAGES = ['hindi', 'english', 'tamil', 'telugu'];
/** 8.2.0 — an artist's collaborators are re-read at most every 30 minutes; at most 50 artists are kept. */
const COLLAB_TTL_MS = 30 * 60_000;
const COLLAB_CAP = 50;
/** 8.2.0 — collaborators a related-artist gather reads, and songs taken from each. */
const RELATED_ARTISTS = 2;
const SONGS_PER_RELATED_ARTIST = 6;
/** 8.2.0 — the catalogue word for a seed's mood, when its genre is unknown. */
const MOOD_QUERY: Record<string, string> = { romantic: 'romantic', energetic: 'party', chill: 'chill', melancholy: 'sad', devotional: 'devotional' };

/**
 * 9.1.0 — verified chart / editorial entries resolved to catalogue songs, so a
 * trending song can ENTER the pool. Each entry already carries the catalogue id
 * the server matched it to, so one `getSong` per entry is exact — no search,
 * no chance of resolving to a different song.
 *
 * Bounded on purpose: at most TREND_RESOLVE entries per gather, salt-rotated so
 * consecutive stretches reach different parts of the chart, and cached for
 * TREND_SONG_TTL_MS so a stretch every few minutes costs nothing. Everything
 * runs inside the gather's own deadline and concurrency bound, and a failed
 * lookup drops that entry only.
 */
export const TREND_RESOLVE = 6;
const TREND_SONG_TTL_MS = 30 * 60_000;
const TREND_SONG_CAP = 120;
const trendSongs = new Map<string, { at: number; song: Song | null }>();

/**
 * Resolve evidence-backed entries (verified chart entries) to catalogue songs
 * by their catalogue id. One `getSong` per
 * entry is EXACT — no search, so there is no chance of quietly resolving to a
 * different song than the evidence named.
 */
async function resolveByCatalogId(
  items: readonly { catalogId: string; language: string | null }[],
  language: string | null,
  signal: AbortSignal,
  salt: number,
  now: () => number,
  take: number,
): Promise<Song[]> {
  // A chart entry in a language the stretch cannot use is not a candidate.
  const eligible = items.filter((i) => !language || !i.language || i.language.toLowerCase() === language);
  const picks = rotate([...eligible], salt, take);
  const out: Song[] = [];
  for (const item of picks) {
    if (signal.aborted) break;
    const hit = trendSongs.get(item.catalogId);
    if (hit && now() - hit.at < TREND_SONG_TTL_MS) {
      if (hit.song) out.push(hit.song);
      continue;
    }
    // A chart entry the catalogue will not serve is simply dropped (and the
    // miss is cached, so one run does not retry it for every stretch).
    const song = await getSong(item.catalogId).then((x) => x ?? null).catch(() => null);
    trendSongs.delete(item.catalogId);
    trendSongs.set(item.catalogId, { at: now(), song });
    if (trendSongs.size > TREND_SONG_CAP) trendSongs.delete(trendSongs.keys().next().value!);
    if (song) out.push(song);
  }
  return out;
}

const effectiveMode = (ctx: RecommendationContext): 'familiar' | 'balanced' | 'discover' => ctx.discoveryMode ?? (ctx.explore ? 'discover' : 'balanced');

/** Take n items from a list starting at a salt-rotated offset (wraps around). */
function rotate<T>(arr: T[], salt: number, n: number): T[] {
  if (arr.length <= n) return arr;
  const start = Math.abs(salt) % arr.length;
  const out: T[] = [];
  for (let i = 0; i < n; i++) out.push(arr[(start + i) % arr.length]);
  return out;
}

export interface GatherReport {
  /** Sources that answered (or failed) in time, as `source:detail`. */
  settled: string[];
  /** Sources the gather stopped waiting for; their requests were cancelled where the API allows it. */
  abandoned: string[];
  ms: number;
}

export interface GatherOptions {
  /** Cancels the gather: it resolves at once with what has settled. */
  signal?: AbortSignal;
  /** From here on, resolve as soon as the pool has `minPool` songs and every required source (the seed's suggestions, the intent search) has answered. Default 2 500. */
  softDeadlineMs?: number;
  /** Resolve with whatever has settled and cancel the rest. Default 8 000. */
  hardDeadlineMs?: number;
  /** A useful pool, in distinct songs (fetched plus local). Default 60. */
  minPool?: number;
  /** Clock for the response cache, soft mutes and the report. Default `Date.now`. */
  now?: () => number;
  onReport?: (r: GatherReport) => void;
}

interface Task {
  label: string;
  source: CandidateSource;
  seedTitle?: string;
  required: boolean;
  /** Endpoint + query + page: identical keys share one request (at the largest limit asked for). */
  key: string;
  limit: number;
  fetch: (limit: number, signal: AbortSignal) => Promise<Song[]>;
  /** 1.44 — of the answer, the songs this source may offer (see `creditedTo`). Not part of `key`: the answer itself is shared. */
  keep?: (song: Song) => boolean;
}

const nameKey = (name: string | null | undefined): string => normalizeIdentityText(name ?? '').replace(/[^\p{L}\p{N}\p{M}]+/gu, '');

/**
 * 1.44 — is this song by that artist? The catalogue has no "songs by" search:
 * the name goes in as words, and it answers with whatever sounds like them.
 * "Amir Ameer" brings back "Umer Umer", "Bali Umer" and "UMER", each of which
 * then scored as a song by an artist the listener loves. Its artist pages
 * fill up with strangers the same way once the artist's own songs run out.
 */
export function creditedTo(song: Song, artist: { id?: string | null; name?: string | null }): boolean {
  const name = nameKey(artist.name);
  return [...(song.artists ?? []), ...(song.credits ?? [])].some((a) => (!!artist.id && a?.id === artist.id) || (!!name && nameKey(a?.name) === name));
}

const cache = new Map<string, { at: number; limit: number; songs: Song[] }>();
const collaborators = new Map<string, { at: number; refs: ArtistRef[] }>();

/** Tests: forget every cached provider response. */
export function resetCandidateCache(): void {
  cache.clear();
  collaborators.clear();
  trendSongs.clear();
}

/** 8.2.0 — does the song carry a stream URL? */
const streams = (song: Song): boolean => Array.isArray(song.audio) && song.audio.some((a) => !!a?.url);

/**
 * 8.2.0 — the artists related to `artistId`: the catalogue's own "similar
 * artists" when its artist page carries them, then everyone else credited on
 * its most popular songs, most often first (how the artist page lists
 * related artists). Cached per artist for COLLAB_TTL_MS.
 */
async function collaboratorsOf(artistId: string, now: () => number): Promise<ArtistRef[]> {
  const hit = collaborators.get(artistId);
  if (hit && now() - hit.at < COLLAB_TTL_MS) return hit.refs;
  let similar: ArtistRef[] = [];
  let songs: Song[] | null = null;
  try {
    const artist = await getArtist(artistId);
    similar = (artist?.similarArtists ?? []).filter((a) => a?.id && a.id !== artistId);
    if (artist?.topSongs?.length) songs = artist.topSongs;
  } catch {
    /* the songs-only route below still answers */
  }
  if (!songs) songs = await getArtistTopSongs(artistId, 0);
  const count = new Map<string, { ref: ArtistRef; n: number }>();
  for (const song of songs ?? []) {
    for (const a of Array.isArray(song?.artists) ? song.artists : []) {
      if (!a?.id || a.id === artistId) continue;
      const c = count.get(a.id);
      if (c) c.n += 1;
      else count.set(a.id, { ref: a, n: 1 });
    }
  }
  const credited = [...count.values()].sort((x, y) => y.n - x.n).map((x) => x.ref);
  const refs = [...similar, ...credited.filter((a) => !similar.some((s) => s.id === a.id))].slice(0, 12);
  collaborators.delete(artistId);
  collaborators.set(artistId, { at: now(), refs });
  if (collaborators.size > COLLAB_CAP) collaborators.delete(collaborators.keys().next().value!);
  return refs;
}

/**
 * 8.2.0 — the related-artist source: popular songs by the artists featured
 * on the seed, then by the lead artist's most frequent collaborators
 * (salt-rotated among the first four): the catalogue's similar artists
 * when it lists them, co-credits otherwise. The requests run one after another
 * inside the task's single concurrency slot and stop once the gather is over.
 */
async function relatedArtistSongs(seed: Song, limit: number, signal: AbortSignal, salt: number, now: () => number, deep = false): Promise<Song[]> {
  const lead = seed.artists?.[0];
  if (!lead?.id) return [];
  // 1.4 — a widened Never repeat gather skips the artists the usual pass reads
  // and goes further down the related list, two pages into each catalogue.
  const featured = deep ? [] : seed.artists.slice(1).filter((a) => a?.id && a.id !== lead.id);
  const collabs = await collaboratorsOf(lead.id, now);
  const seen = new Set<string>();
  const top = deep ? collabs.slice(2, 10) : collabs.slice(0, 4);
  const start = top.length ? Math.abs(salt) % top.length : 0;
  const picks = [...featured, ...top.slice(start), ...top.slice(0, start)].filter((a) => {
    if (seen.has(a.id)) return false;
    seen.add(a.id);
    return true;
  }).slice(0, deep ? RELATED_ARTISTS * 2 : RELATED_ARTISTS);
  const out: Song[] = [];
  for (const artist of picks) {
    if (signal.aborted || out.length >= limit) break;
    for (const page of deep ? [0, 1] : [0]) {
      if (signal.aborted) break;
      out.push(...((await getArtistTopSongs(artist.id, page)) ?? []).filter((s) => creditedTo(s, artist)).slice(0, deep ? SONGS_PER_RELATED_ARTIST * 2 : SONGS_PER_RELATED_ARTIST));
    }
  }
  return out.slice(0, limit);
}

/** 8.2.0 — the genre source's query: the seed's first genre not already searched, else its mood, in its language. */
function genreQuery(seed: Song, language: string): string | null {
  const p = buildSongProfile(seed);
  const searched = (seed.genre ?? '').trim().toLowerCase();
  const term = p.genres.find((g) => g && g !== searched) ?? (p.confidence.mood > 0 ? MOOD_QUERY[p.mood] : undefined);
  return term ? `${term} ${language} songs` : null;
}

async function cached(key: string, limit: number, fetch: (limit: number) => Promise<Song[]>, now: () => number): Promise<Song[]> {
  const hit = cache.get(key);
  if (hit && now() - hit.at < CACHE_TTL_MS && hit.limit >= limit) return hit.songs;
  const songs = await fetch(limit);
  if (songs.length) {
    cache.delete(key);
    cache.set(key, { at: now(), limit, songs });
    if (cache.size > CACHE_CAP) cache.delete(cache.keys().next().value!);
  }
  return songs;
}

/** Run the tasks under the concurrency bound and the deadlines; `undefined` = abandoned. */
function runTasks(tasks: Task[], local: number, o: GatherOptions, now: () => number): Promise<Array<Song[] | undefined>> {
  const started = now();
  const out: Array<Song[] | undefined> = tasks.map(() => undefined);
  const groups = new Map<string, number[]>();
  tasks.forEach((t, i) => groups.set(t.key, [...(groups.get(t.key) ?? []), i]));
  const queue = [...groups.values()];
  const ctl = new AbortController();
  const ids = new Set<string>();
  let settled = 0;
  let running = 0;
  let soft = false;
  let done = false;
  let lastSettleAt = started;
  let stallTimer: ReturnType<typeof setTimeout> | undefined;
  return new Promise((resolve) => {
    const finish = (): void => {
      if (done) return;
      done = true;
      clearTimeout(softTimer);
      clearTimeout(hardTimer);
      clearTimeout(stallTimer);
      o.signal?.removeEventListener('abort', finish);
      ctl.abort();
      o.onReport?.({ settled: tasks.filter((_, i) => out[i]).map((t) => t.label), abandoned: tasks.filter((_, i) => !out[i]).map((t) => t.label), ms: now() - started });
      resolve(out);
    };
    const requiredOk = (): boolean => tasks.every((t, i) => !t.required || out[i]);
    // 9.1.0 — the stall watch (GATHER_STALL_MS): armed after the soft deadline
    // while required sources have answered, re-armed by every later settle.
    // A fast source keeps the gather alive; one that never settles cannot
    // hold a small pool (ids below minPool) to the hard deadline any more.
    const armStall = (): void => {
      if (done || !soft || settled === tasks.length || !requiredOk()) return;
      clearTimeout(stallTimer);
      const waitMs = Math.max(0, lastSettleAt + GATHER_STALL_MS - now());
      stallTimer = setTimeout(() => {
        if (!done && soft && requiredOk() && now() - lastSettleAt >= GATHER_STALL_MS) finish();
        else armStall();
      }, waitMs);
    };
    const check = (): void => {
      if (settled === tasks.length || (soft && ids.size + local >= (o.minPool ?? 60) && requiredOk())) finish();
    };
    const pump = (): void => {
      while (!done && running < CANDIDATE_FETCH_CONCURRENCY && queue.length) {
        const members = queue.shift()!;
        const task = tasks[members[0]];
        running += 1;
        cached(task.key, Math.max(...members.map((i) => tasks[i].limit)), (n) => task.fetch(n, ctl.signal), now)
          .catch(() => [] as Song[]) // a dead source shrinks the pool, nothing else
          .then((songs) => {
            running -= 1;
            if (done) return;
            for (const i of members) {
              out[i] = (tasks[i].keep ? songs.filter(tasks[i].keep!) : songs).slice(0, tasks[i].limit);
              settled += 1;
              for (const s of out[i]!) ids.add(s.id);
            }
            lastSettleAt = now();
            check();
            if (!done) armStall();
            pump();
          });
      }
    };
    const softTimer = setTimeout(() => { soft = true; check(); if (!done) armStall(); }, o.softDeadlineMs ?? 2_500);
    const hardTimer = setTimeout(finish, o.hardDeadlineMs ?? 8_000);
    if (o.signal?.aborted) return finish();
    o.signal?.addEventListener('abort', finish, { once: true });
    pump();
    check();
  });
}

/**
 * Gathers a wide candidate pool from local signals + upstream hints:
 * suggestions for recent listens/favorites, top-artist catalogs, trending
 * seeds for the user's languages, and rediscovery picks from old history.
 * Every fetch is individually fault-tolerant — a dead provider just shrinks
 * the pool, never breaks the shelf.
 *
 * 7.2.0 — bounded work: at most CANDIDATE_FETCH_CONCURRENCY requests in
 * flight, one request for identical ones, responses reused for a few
 * minutes, and no waiting on slow optional sources once the pool is useful
 * (see `GatherOptions`). A song found by several sources arrives ONCE, with
 * all of them (`mergeCandidates`).
 */
export async function gatherCandidates(ctx: RecommendationContext, opts: GatherOptions = {}): Promise<Candidate[]> {
  const now = opts.now ?? Date.now;
  const salt = Math.abs(ctx.salt);
  const tasks: Task[] = [];
  const add = (source: CandidateSource, detail: string, req: Pick<Task, 'key' | 'limit' | 'fetch' | 'keep'>, seedTitle?: string, required = false): void => {
    tasks.push({ label: `${source}:${detail}`, source, seedTitle, required, ...req });
  };
  const suggest = (id: string, limit: number): Pick<Task, 'key' | 'limit' | 'fetch'> => ({ key: `s|${id}`, limit, fetch: (n, signal) => getSongSuggestions(id, n, { signal }) });
  const search = (query: string, page: number, limit: number): Pick<Task, 'key' | 'limit' | 'fetch'> => ({ key: `q|${query}|${page}`, limit, fetch: (n, signal) => searchSongsPage(query, page, n, { signal }) });

  // Seed-first pool for autoplay/radio/playlist continuation. Keeping this
  // ahead of broad shelves makes the next song feel connected immediately,
  // while the rest of the gatherer supplies discovery and fallback options.
  if (ctx.seedSong) {
    const seed = ctx.seedSong;
    add('related', 'seed', suggest(seed.id, 30), seed.title, true);
    const artist = seed.artists[0]?.name;
    if (artist) add('favorite-artist', 'seed', { ...search(artist, 1, 20), keep: (s) => creditedTo(s, seed.artists[0]) }, artist);
    // v7.1.0 — the listener asked for something (a tune): fetch songs
    // FOR that intent, in the queue's language, instead of only re-scoring the seed's pool.
    if (ctx.intentQuery) for (const page of [1, 2 + (salt % 2)]) add('intent', `p${page}`, search(ctx.intentQuery, page, 20), ctx.intentQuery, true);
    // 8.3.0 — the listener's style (DJ remixes, folk, devotional): the
    // catalogue's own search for it, in the seed's language — two pages or
    // phrasings, rotated by the salt so the next stretch reaches other songs.
    // The first is required: in a style session it is the pool that matters.
    // (A tune for the same style asks the same query: identical requests are shared.)
    // 8.3.1 — under "Switch language" the engine names the language switched to (ctx.styleLanguage):
    // searching the seed's would fetch only songs the language lock then rejects.
    const styleLanguage = ctx.styleLanguage !== undefined ? ctx.styleLanguage : seed.language && seed.language !== 'unknown' ? seed.language : ctx.pinnedLanguages[0] ?? null;
    if (ctx.style && styleLanguage && !ctx.mutedLanguages.includes(styleLanguage)) {
      styleQueries(ctx.style, styleLanguage, salt).forEach((q, i) => add('style', `${q.query}:p${q.page}`, search(q.query, q.page, 20), q.query, i === 0));
    }
    if (seed.language && !ctx.mutedLanguages.includes(seed.language)) add('trending', 'seed', search(`${seed.language} ${seed.genre ?? ''}`.trim(), 1, 15), seed.language);
    // 8.2.0 — the seed's own album (the same film or record), artists who work
    // with the seed's artist, and one more search for its genre or mood.
    // 9.0.0 — and the same two for the song this stretch follows (the anchor),
    // when that is another song: the seed is one point of a sitting that moves.
    // Smaller limits for the anchor; identical requests are shared and cached.
    const anchor = ctx.anchorSong && ctx.anchorSong.id !== seed.id ? ctx.anchorSong : null;
    for (const [from, limit] of [[seed, 12], ...(anchor ? [[anchor, 8]] : [])] as Array<[Song, number]>) {
      if (from.album?.id) {
        const albumId = from.album.id;
        add('album', albumId, { key: `a|${albumId}`, limit, fetch: (_n, signal) => getAlbum(albumId, { signal }).then((a) => a?.songs ?? []) }, from.title);
      }
      const lead = from.artists?.[0];
      if (lead?.id) add('related-artist', lead.id, { key: `ra|${lead.id}|${salt % 3}`, limit, fetch: (n, signal) => relatedArtistSongs(from, n, signal, salt, now) }, lead.name);
    }
    const genre = !ctx.intentQuery && seed.language && seed.language !== 'unknown' && !ctx.mutedLanguages.includes(seed.language) ? genreQuery(seed, seed.language) : null;
    if (genre) add('genre', 'seed', search(genre, 1 + (salt % 2), 12), seed.title);
    // 1.4 — Never repeat, widened once (WIDEN_PAGES): more pages of the
    // related-artist and genre sources, the first place unheard songs that
    // still fit the seed are found.
    if ((ctx.widen ?? 0) >= 1) {
      for (const [from] of [[seed], ...(anchor ? [[anchor]] : [])] as Array<[Song]>) {
        const lead = from.artists?.[0];
        if (lead?.id) add('related-artist', `${lead.id}:deep`, { key: `ra|${lead.id}|deep|${salt % 3}`, limit: 40, fetch: (n, signal) => relatedArtistSongs(from, n, signal, salt, now, true) }, lead.name);
      }
      const deepGenre = genre ?? (seed.language && seed.language !== 'unknown' && !ctx.mutedLanguages.includes(seed.language) ? `${seed.language} ${seed.genre ?? 'songs'}`.trim() : null);
      if (deepGenre) for (let k = 0; k < WIDEN_PAGES; k += 1) add('genre', `deep:p${3 + k}`, search(deepGenre, 3 + k + (salt % 2), 20), seed.title);
    }
    // 8.2.0 — earlier automatic picks the listener finished or liked: songs like two of them.
    for (const pick of rotate(provenPicks({ now: now(), limit: 12 }).filter((p) => p.song.id !== seed.id), ctx.salt, 2)) add('proven', pick.song.id, suggest(pick.song.id, 10), pick.song.title);
  }

  // 1.27 — the taste walk (./walk.ts): sources that are drawn anew for every
  // plan, so the same seed does not lead to the same songs. Each task has its
  // own generator (the plan's salt and the task's number), so the draws do
  // not depend on which request answers first. The salt is in every key: a
  // new plan asks again, a retry of the same plan shares the answer.
  if (ctx.walk) {
    const rng = (n: number): (() => number) => walkRng(salt * 31 + n);
    const seed = ctx.seedSong ?? null;
    const mutedLang = (l: string | null | undefined): boolean => !!l && ctx.mutedLanguages.includes(l);
    if (seed) {
      add('second-step', seed.id, { key: `w2|${seed.id}|${salt}`, limit: 36, fetch: (_n, signal) => secondStep(seed, rng(1), signal) }, seed.title);
      seed.artists.slice(0, 2).forEach((a, i) => {
        if (a?.id) add('artist-deep', a.id, { key: `wa|${a.id}|${salt}`, limit: 12, fetch: (_n, signal) => artistDeep(a.id, rng(2 + i), signal), keep: (s) => creditedTo(s, a) }, a.name);
      });
      const albumId = seed.album?.id;
      if (albumId) add('similar-album', albumId, { key: `wsa|${albumId}|${salt}`, limit: 16, fetch: (_n, signal) => similarAlbumSongs(albumId, rng(4), signal) }, seed.album?.name);
      const era = mutedLang(seed.language) ? null : eraSearch(seed, rng(5));
      if (era) add('era', `${era.query}:p${era.page}`, { key: `q|${era.query}|${era.page}`, limit: 20, fetch: (n, signal) => eraSongs(era, n, signal) });
    }
    // Songs like the ones the listener loves: two for a seeded plan, three for Home, one of Home's walked a step further.
    const loved = lovedSeeds(ctx, rng(6), seed ? 2 : 3);
    for (const song of loved) add('loved', song.id, suggest(song.id, 16), song.title);
    if (!seed && loved[0]) {
      const from = loved[0];
      add('second-step', from.id, { key: `w2|${from.id}|${salt}`, limit: 24, fetch: (_n, signal) => secondStep(from, rng(7), signal) }, from.title);
    }
    // Home: a deeper page of two of the listener's artists (the profile keys an artist by its catalogue id when it knows one).
    if (!seed) {
      const known = topArtists(ctx.profile, 8).filter((a) => a.key && !a.key.startsWith('name:'));
      rotate(known, ctx.salt, 2).forEach((a, i) => add('artist-deep', a.key, { key: `wa|${a.key}|${salt}`, limit: 10, fetch: (_n, signal) => artistDeep(a.key, rng(8 + i), signal), keep: (s) => creditedTo(s, { id: a.key, name: a.affinity.name }) }, a.affinity.name));
    }
  }

  // 1. Related to recent listens (strongest signal).
  const recentSongs = ctx.history.slice(0, 6);
  const uniqueRecent = recentSongs.filter((e, i) => recentSongs.findIndex((x) => x.song.id === e.song.id) === i).slice(0, 3);
  for (const { song } of uniqueRecent) add('related', song.title, suggest(song.id, 12), song.title);

  // 2. Related to favorites.
  for (const fav of rotate(ctx.favorites, ctx.salt, 3)) add('related', fav.title, suggest(fav.id, 10), fav.title);

  // 2b. Favorite-album catalogs: the rest of albums you favorite songs from.
  const albums = new Map<string, string | undefined>();
  for (const f of ctx.favorites) if (f.album?.id && albums.size < 2) albums.set(f.album.id, f.album.name);
  for (const [id, name] of albums) add('favorite-album', id, { key: `a|${id}`, limit: 500, fetch: (_n, signal) => getAlbum(id, { signal }).then((a) => a?.songs ?? []) }, name);

  // 3. Favorite-artist catalogs. 7.2.0 — cold start: with no artist in the
  // profile, the artists of songs the listener liked (the onboarding picks
  // land in favourites) seed these searches.
  let artists = topArtists(ctx.profile, 8).map((a) => a.affinity.name);
  if (!artists.length) artists = [...new Set(ctx.favorites.map((f) => f.artists?.[0]?.name).filter((n): n is string => !!n))];
  // 9.1.0 — a wider page stride (BROAD_PAGES) so repeated stretches walk
  // further into each artist's catalogue instead of re-reading pages 1-3.
  for (const name of rotate(artists, ctx.salt, 3)) add('favorite-artist', name, { ...search(name, 1 + (salt % BROAD_PAGES), 10), keep: (s) => creditedTo(s, { name }) }, name);

  // 3b. 9.1.0 — verified trends as a CANDIDATE SOURCE. Before 9.1 a chart entry
  // could only add a small bonus to a song some other source happened to
  // return, so a current song the catalogue searches missed was unreachable.
  // The lock language keeps a chart entry out of a stretch that could not play
  // it anyway (the hard filter would drop it, wasting the lookup).
  // The language an evidence-backed entry has to be in to be worth a lookup:
  // one the stretch could actually play (the hard filter would drop the rest).
  const evidenceLanguage = ctx.seedSong?.language && ctx.seedSong.language !== 'unknown'
    ? ctx.seedSong.language
    : ctx.pinnedLanguages.find((l) => !ctx.mutedLanguages.includes(l)) ?? null;
  if (ctx.trendItems?.length) {
    const items = ctx.trendItems;
    add('verified-trend', `n${items.length}`, {
      key: `vt|${evidenceLanguage ?? ''}|${salt % 4}`,
      limit: TREND_RESOLVE,
      fetch: (_n, signal) => resolveByCatalogId(items, evidenceLanguage, signal, salt, now, TREND_RESOLVE),
    // The per-song source name lives in the trend signal's own label map (and in
    // the evidence store); this generic one is what the source BOOST explains.
    }, 'a verified chart');
  }

  // 4. Trending in the user's languages (also the cold-start backbone).
  // 7.2.0 — with no language signal: pinned languages, then the languages of
  // liked songs, and only then the defaults (never a muted one).
  const langs = new Set<string>([...topLanguages(ctx.profile, 2).map((l) => l.id), ...ctx.pinnedLanguages.slice(0, 3)]);
  const fill = (list: Array<string | null | undefined>): void => {
    for (const l of list) if (langs.size < 2 && l && l !== 'unknown' && !ctx.mutedLanguages.includes(l)) langs.add(l);
  };
  if (!langs.size) fill(ctx.favorites.map((f) => f.language));
  if (!langs.size) fill(DEFAULT_LANGUAGES);
  // 9.1.0 — TWO pages per language, on a wider stride. One page of one phrasing
  // is the same top-15 every time, which is how the broadest source in the
  // gather became its most repetitive one. The second page costs one request.
  for (const lang of langs) {
    if (ctx.mutedLanguages.includes(lang)) continue;
    const seedQuery = trendingSeed(lang, ctx.salt);
    const first = 1 + (salt % BROAD_PAGES);
    add('trending', `${lang}:p${first}`, search(seedQuery, first, 15));
    add('trending', `${lang}:p${first + 1}`, search(seedQuery, first + 1, 15));
  }

  // 4b. Package A4 — exploration budget (opt-in). Trending picks in languages
  // the listener has literally never played: not in the profile, not pinned,
  // never muted. Salt-rotated so different opens explore different corners.
  if (effectiveMode(ctx) === 'discover') {
    const heard = new Set(Object.keys(ctx.profile.languages));
    const unheard = LANGUAGES.map((l) => l.id).filter((id) => !heard.has(id) && !ctx.pinnedLanguages.includes(id) && !ctx.mutedLanguages.includes(id));
    for (const lang of rotate(unheard, ctx.salt, 2)) add('explore', lang, search(trendingSeed(lang, ctx.salt), 1 + (salt % 3), 10));
  }

  // 4b'. 1.4 — Never repeat, widened twice: the explore source in the
  // listener's OWN languages (the seed's, pinned and most played), on pages
  // past the ones the trending source reads. Unheard songs the listener can
  // follow, rather than the strangers Discover mode explores.
  if ((ctx.widen ?? 0) >= 2) {
    const own = [...new Set([ctx.seedSong?.language, ...ctx.pinnedLanguages, ...topLanguages(ctx.profile, 3).map((l) => l.id)])]
      .filter((l): l is string => !!l && l !== 'unknown' && !ctx.mutedLanguages.includes(l))
      .slice(0, 2);
    for (const lang of own) {
      for (let k = 0; k < WIDEN_PAGES; k += 1) add('explore', `${lang}:own:p${k}`, search(trendingSeed(lang, ctx.salt + k + 1), BROAD_PAGES + 1 + k, 20));
    }
  }

  // 4c. v7.0.0 — Familiar mode: known ground is a candidate source of its own.
  // Favourites and songs the listener finished (salt-rotated, no fetch), in
  // the seed's language when there is a seed. The recent-play guard and the
  // hard filter still keep out anything heard in the last stretch.
  const local: Candidate[] = [];
  if (effectiveMode(ctx) === 'familiar') {
    const seedLanguage = ctx.seedSong?.language && ctx.seedSong.language !== 'unknown' ? ctx.seedSong.language : null;
    const fits = (song: Song): boolean => !seedLanguage || !song.language || song.language === seedLanguage;
    const finished = ctx.history.filter((e) => e.completed && fits(e.song)).map((e) => e.song);
    for (const song of [...rotate(ctx.favorites.filter(fits), ctx.salt, 12), ...rotate(finished, ctx.salt, 10)]) local.push({ song, source: 'history' });
  }

  // 4d. 8.2.0 — a proven pick itself, once it has rested (recMemory's cooldown).
  if (ctx.seedSong) for (const pick of rotate(provenPicks({ now: now(), cooledOnly: true, limit: 12 }), ctx.salt, 4)) local.push({ song: pick.song, source: 'proven' });

  // 5. Rediscovery: completed listens older than two weeks (no fetch needed).
  const cutoff = now() - REDISCOVERY_AGE_MS;
  for (const e of ctx.history.filter((h) => h.completed && h.ts < cutoff).slice(0, 15)) local.push({ song: e.song, source: 'rediscovery' });

  const results = await runTasks(tasks, new Set(local.map((c) => c.song.id)).size, opts, now);
  const pool: Candidate[] = [];
  // Task order, not arrival order: the pool is the same however the network raced.
  // 8.2.0 — a response that carried stream URLs for some songs and none for
  // others marks those as unplayable (the hard filter decides); a response
  // with no stream URL at all is a catalogue that resolves audio at play time.
  tasks.forEach((t, i) => {
    const songs = results[i] ?? [];
    const answerStreams = songs.some(streams);
    for (const song of songs) pool.push({ song, source: t.source, seedTitle: t.seedTitle, ...(answerStreams && !streams(song) ? { unplayable: true } : {}) });
  });

  // The rules every later stage re-checks, applied at the source too: blocked
  // (hidden by the listener or on the server list), junk, a soft-muted artist
  // (Package A3) and, in kid mode (C2), explicit-flagged songs.
  const library = useLibraryStore.getState();
  const kid = kidModeOn();
  const t = now();
  // 1.27 — what earlier plans of this session found and did not use joins the
  // pool after this plan's own gather (a fresh answer wins a tie), and this
  // gather is banked for the next plan. Rules below run on all of it.
  const banked = ctx.walk ? bankedCandidates(t) : [];
  if (ctx.walk) bankCandidates(mergeCandidates(pool), t);
  return mergeCandidates([...pool, ...local, ...banked]).filter(({ song }) =>
    !isSongBlocked(song, library) && !isBlockedSong(song) && !isJunkTrack(song) && !softMutedArtist(song, ctx.profile?.softMuted, t) && !(kid && song.explicit));
}

export async function generateNextCandidates(seed: Song, ctx: RecommendationContext, opts?: GatherOptions): Promise<Candidate[]> {
  return gatherCandidates({ ...ctx, seedSong: seed, surface: ctx.surface ?? 'next' }, opts);
}
