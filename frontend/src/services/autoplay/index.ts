import type { Song } from '@/types';
import { recommendFromSeeds } from '@/services/recs/similar';
import { trendingSeed } from '@/constants/seeds';
import { getArtistTopSongs, getSongSuggestions, searchSongs } from '@/services/api/saavn';
import { songKey } from '@/services/recommendation/songKey';
import { isValidSong } from '@/store/playerGuards';
import { isSongBlocked, useLibraryStore } from '@/store/libraryStore';
import { useHistoryStore } from '@/store/historyStore';
import { useSettingsStore } from '@/store/settingsStore';
import { isEpisode } from '@/features/podcasts/episode';
import type { CandidateSource } from '@/services/recommendation/types';

/**
 * Autoplay: when the album, playlist or song the listener played runs out,
 * the music goes on with songs chosen for THEM.
 *
 * 1.27 — the taste plan. Until now Autoplay read the catalogue's "songs like
 * this" list and played it top to bottom. That list is the same sixteen songs
 * on every call, and it knows nothing about the listener, so the songs after
 * a favourite were the same every day and a listener who skips every remix
 * still got remixes. Now the next songs come from the on-device engine
 * (services/recommendation/engine.ts `planNextSongs`):
 *
 *  1. a wide pool, gathered by a different road each time (the taste walk,
 *     services/recommendation/walk.ts) plus everything earlier plans of this
 *     session found and did not use;
 *  2. the rules (hidden songs and artists, muted languages, Kid mode, the
 *     listener's languages, nothing just played or queued);
 *  3. a score against the listener's taste: the artists, languages and kinds
 *     of song they finish and like, what this sitting is asking for, what was
 *     played or shown lately, and which sources' picks they usually hear
 *     through (services/recommendation/arms.ts);
 *  4. a sampled order, so close scores trade places from plan to plan;
 *  5. a sequence: energy that flows, one artist never twice in a row.
 *
 * Seeds are the last few songs played; a song the listener skipped this
 * sitting is never the seed. Podcast episodes are not seeds and never get
 * Autoplay.
 *
 * It never stops for want of songs. If the plan comes back short (offline
 * catalogue, a very thin pool), the 1.20.1 ladder below fills in: the
 * Worker's "songs like these" route, the catalogue's own suggestions for each
 * of the first seeds, the lead artist's songs, popular songs in the seed's
 * language, filtered in steps, taking the first step that finds enough.
 * Hidden songs, muted languages and explicit songs under Kid mode are never
 * picked, at any step. Each song once, by identity.
 *
 * Loaded on demand by the player store: it is not part of the first load.
 */

/** How many songs one Autoplay top-up adds. */
export const AUTOPLAY_BATCH = 10;
/** How many seed songs are sent. */
export const AUTOPLAY_SEEDS = 5;
/** First choice: nothing from this many recent plays. */
export const RECENT_PLAYS = 50;
/** Second choice: nothing from this many. */
export const SHORT_RECENT = 10;
/** Enough songs to stop widening. */
const ENOUGH = 3;
/** The taste plan is asked for this many, so the artist cap has songs to choose from. */
const PLAN_ASK = 16;
/** At most this many songs by one lead artist in a batch, while others can fill it. */
export const BATCH_ARTIST_CAP = 2;
/** The taste plan's own budget inside the player's deadline: the rest is kept for the ladder. */
export const PLAN_DEADLINE_MS = 5_000;
/** When the listener is already waiting at the end of the queue. */
export const PLAN_URGENT_DEADLINE_MS = 2_600;
/**
 * How freely the ranking is sampled, per discovery mode, in score units (see
 * `sampleScores` in services/recommendation/scoring.ts). Familiar keeps close
 * to the best fit; Discover lets more of the pool through.
 */
export const TEMPERATURE = { familiar: 0.03, balanced: 0.05, discover: 0.08 } as const;

/** Can this song be an Autoplay pick right now? Read at call time, so a song hidden mid-request never gets in. */
export function allowedForAutoplay(song: Song): boolean {
  if (!isValidSong(song) || isEpisode(song)) return false;
  const settings = useSettingsStore.getState();
  if (settings.kidMode && song.explicit) return false;
  if (song.language && settings.mutedLanguages.includes(song.language)) return false;
  return !isSongBlocked(song, useLibraryStore.getState());
}

/** The seeds: the playing song and the songs played just before it, newest first, no episodes. */
export function autoplaySeeds(queue: readonly Song[], index: number): Song[] {
  const out: Song[] = [];
  const seen = new Set<string>();
  for (let i = Math.min(index, queue.length - 1); i >= 0 && out.length < AUTOPLAY_SEEDS; i -= 1) {
    const s = queue[i];
    if (!s || isEpisode(s) || seen.has(s.id)) continue;
    seen.add(s.id);
    out.push(s);
  }
  return out;
}

/**
 * Keep the songs Autoplay may add, in order, each once. `recent`: how many of
 * the latest plays to leave out (0 = none). `avoid`: queue entries to leave
 * out (by default the whole queue).
 */
export function pickAutoplay(
  candidates: readonly Song[],
  queue: readonly Song[],
  limit = AUTOPLAY_BATCH,
  opts: { recent?: number; avoid?: readonly Song[]; perArtist?: number } = {},
): Song[] {
  const avoid = opts.avoid ?? queue;
  const ids = new Set(avoid.map((s) => s.id));
  const keys = new Set(avoid.map(songKey));
  const titles = new Set(avoid.map(baseTitle).filter(Boolean));
  for (const e of useHistoryStore.getState().entries.slice(0, opts.recent ?? RECENT_PLAYS)) {
    ids.add(e.song.id);
    keys.add(songKey(e.song));
    const t = baseTitle(e.song);
    if (t) titles.add(t);
  }
  const out: Song[] = [];
  // 1.27 — `perArtist`: at most this many songs by one lead artist, while the
  // list can be filled without them; the held-back songs fill what is left.
  const held: Song[] = [];
  const byArtist = new Map<string, number>();
  for (const s of candidates) {
    if (out.length >= limit) break;
    if (!allowedForAutoplay(s) || ids.has(s.id)) continue;
    const key = songKey(s);
    const title = baseTitle(s);
    if (keys.has(key) || (title && titles.has(title))) continue;
    ids.add(s.id);
    keys.add(key);
    if (title) titles.add(title);
    const artist = (s.artists?.[0]?.name ?? '').trim().toLowerCase();
    if (opts.perArtist && artist) {
      const n = byArtist.get(artist) ?? 0;
      if (n >= opts.perArtist) {
        held.push(s);
        continue;
      }
      byArtist.set(artist, n + 1);
    }
    out.push(s);
  }
  return out.length < limit ? [...out, ...held.slice(0, limit - out.length)] : out;
}

/**
 * 1.20.1 — the song's name without what is in brackets ("Yeshanagula (From
 * \"The Paradise\") (Telugu)" → "yeshanagula"): two versions of one song are
 * one pick.
 */
export function baseTitle(song: Pick<Song, 'title'>): string {
  return (song.title || '').toLowerCase().replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').replace(/\s+/g, ' ').trim();
}

/** The filter steps, strictest first. The last one only keeps what is still waiting in the queue out. */
function pickWidening(candidates: readonly Song[], queue: readonly Song[]): Song[] {
  const strict = pickAutoplay(candidates, queue, AUTOPLAY_BATCH, { recent: RECENT_PLAYS });
  if (strict.length >= ENOUGH) return strict;
  const short = pickAutoplay(candidates, queue, AUTOPLAY_BATCH, { recent: SHORT_RECENT });
  if (short.length >= ENOUGH) return short;
  return pickAutoplay(candidates, queue, AUTOPLAY_BATCH, { recent: 0, avoid: queue.slice(-SHORT_RECENT) });
}

const none = (): Song[] => [];

/** Counts this session's plans: each one walks a different way. */
let plans = 0;
/** The sources behind each taste pick still waiting or playing, for the per-source record. */
const sourcesById = new Map<string, CandidateSource[]>();
const judged = new Set<string>();
let learning = false;

/** Tests: forget the session's plans and pending picks. */
export function resetAutoplay(): void {
  plans = 0;
  sourcesById.clear();
  judged.clear();
}

/** Once per session: when a taste pick ends, its sources share the verdict (heard through or liked / skipped early). */
function learnFromOutcomes(): void {
  if (learning) return;
  learning = true;
  void Promise.all([import('@/services/playback/session'), import('@/services/recommendation/transitionTracker'), import('@/services/recommendation/arms')]).then(([session, tracker, arms]) => {
    session.onPlaybackEvent((e) => {
      if (e.kind !== 'end' || !e.auto || judged.has(e.run.id)) return;
      const sources = sourcesById.get(e.song.id);
      if (!sources) return;
      const outcome = tracker.autoOutcomeFor(e.heardSec, e.durationSec, e.reason, useLibraryStore.getState().isFavorite(e.song.id));
      if (!outcome) return;
      judged.add(e.run.id);
      if (judged.size > 300) judged.delete(judged.values().next().value as string);
      arms.recordArmOutcome(sources, outcome);
    });
  }).catch(() => {
    learning = false;
  });
}

/**
 * The taste plan: the engine's order for what follows `queue[index]`, through
 * Autoplay's own last check. Empty when the engine could not plan in time.
 */
async function tastePlan(queue: readonly Song[], seeds: readonly Song[], signal: AbortSignal | undefined, urgent: boolean): Promise<Song[]> {
  const [{ planNextSongs }, { getRecommendationContext }, { armLifts }, { walkRng }] = await Promise.all([
    import('@/services/recommendation/engine'),
    import('@/services/recommendation/context'),
    import('@/services/recommendation/arms'),
    import('@/services/recommendation/walk'),
  ]);
  if (signal?.aborted) return [];
  // A song the listener skipped this sitting says what they do NOT want next.
  const first = getRecommendationContext(seeds[0], 'next');
  const skipped = first.sessionIntent?.skippedSongIds;
  const seed = seeds.find((s) => !skipped?.has(s.id)) ?? seeds[0];
  const base = seed === seeds[0] ? first : getRecommendationContext(seed, 'next');
  plans += 1;
  const salt = base.salt + plans * 7919 + Math.floor(Math.random() * 7919);
  const ctx = { ...base, salt, walk: true, armLift: armLifts(walkRng(salt)), temperature: TEMPERATURE[base.discoveryMode ?? 'balanced'] };
  const recent = useHistoryStore.getState().entries.slice(0, RECENT_PLAYS).map((e) => e.song);
  const avoid = [...queue, ...recent];
  const plan = await planNextSongs(seed, ctx, {
    limit: PLAN_ASK,
    excludeIds: [...new Set(avoid.map((s) => s.id))],
    excludeKeys: [...new Set(avoid.map(songKey))],
    signal,
    previous: queue[queue.length - 1] ?? null,
    deadlineMs: urgent ? PLAN_URGENT_DEADLINE_MS : PLAN_DEADLINE_MS,
  });
  if (signal?.aborted) return [];
  const songs = pickAutoplay(plan.songs, queue, AUTOPLAY_BATCH, { recent: RECENT_PLAYS, perArtist: BATCH_ARTIST_CAP });
  if (!songs.length) return [];
  // Reasons ("Why this song?"), the seed memory and the exposure ledger learn only what actually went in.
  plan.commit(songs);
  for (const s of songs) {
    const sources = plan.sources?.get(s.id);
    if (sources?.length) sourcesById.set(s.id, sources);
  }
  while (sourcesById.size > 400) sourcesById.delete(sourcesById.keys().next().value!);
  learnFromOutcomes();
  return songs;
}

/** The 1.20.1 ladder: catalogue lists, widened step by step until enough songs are found. */
export async function catalogueLadder(queue: readonly Song[], seeds: readonly Song[], signal?: AbortSignal): Promise<Song[]> {
  const exclude = [...new Set([...queue.map((s) => s.id), ...useHistoryStore.getState().entries.slice(0, RECENT_PLAYS).map((e) => e.song.id)])];
  const ask = AUTOPLAY_BATCH * 2;
  const pool: Song[] = [];
  // Every source is tried for songs not heard lately before any recent song is let back in.
  const fresh = (songs: readonly Song[]): boolean => {
    pool.push(...songs);
    return pickAutoplay(pool, queue, AUTOPLAY_BATCH, { recent: RECENT_PLAYS }).length >= ENOUGH;
  };
  const done = (): Song[] => (signal?.aborted ? [] : pickWidening(pool, queue));

  // 1. The Worker's ranked "songs like these".
  if (fresh(await recommendFromSeeds([...seeds], { limit: ask, exclude, signal }).catch(none)) || signal?.aborted) return done();
  // 2. The catalogue's suggestions for the first three seeds.
  const suggested = await Promise.all(seeds.slice(0, 3).map((s) => getSongSuggestions(s.id, ask, { signal, priority: 'background' }).catch(none)));
  if (fresh(suggested.flat()) || signal?.aborted) return done();
  // 3. The lead artist's songs.
  const artistId = seeds.map((s) => s.artists?.[0]?.id).find(Boolean);
  if (artistId && (fresh(await getArtistTopSongs(artistId, 0).catch(none)) || signal?.aborted)) return done();
  // 4. Popular songs in the seed's language.
  const language = seeds.map((s) => s.language).find((l) => l && l !== 'unknown');
  if (language) fresh(await searchSongs(trendingSeed(language, queue.length), ask, { signal, priority: 'background' }).catch(none));
  return done();
}

/**
 * The next Autoplay songs after `queue[index]`. Never throws; an empty list
 * only when neither the engine nor the catalogue answered anything at all.
 * `urgent`: the listener is already at the end of the queue, so the plan and
 * the ladder run side by side and whichever has enough first is used.
 */
export async function findAutoplaySongs(queue: readonly Song[], index: number, signal?: AbortSignal, opts: { urgent?: boolean } = {}): Promise<Song[]> {
  const seeds = autoplaySeeds(queue, index);
  if (!seeds.length) return [];
  const planned = tastePlan(queue, seeds, signal, !!opts.urgent).catch(none);
  if (opts.urgent) {
    const ladder = catalogueLadder(queue, seeds, signal).catch(none);
    const tasted = await planned;
    if (tasted.length >= ENOUGH || signal?.aborted) return tasted;
    return pickAutoplay([...tasted, ...(await ladder)], queue, AUTOPLAY_BATCH, { recent: 0, avoid: queue.slice(-SHORT_RECENT) });
  }
  const tasted = await planned;
  if (tasted.length >= ENOUGH || signal?.aborted) return tasted;
  // The plan came back short: the ladder fills the rest, the plan's songs first.
  const ladder = await catalogueLadder(queue, seeds, signal).catch(none);
  if (signal?.aborted) return [];
  return pickAutoplay([...tasted, ...ladder], queue, AUTOPLAY_BATCH, { recent: 0, avoid: queue.slice(-SHORT_RECENT) });
}
