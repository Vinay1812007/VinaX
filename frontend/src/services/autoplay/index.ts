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
import { getSessionIntent } from '@/services/personalization/sessionIntent';
import { drawAnchors, readSitting, sittingEnergy, type SittingSong } from './sitting';
import { artistRecord, leadOf, mix, type MixOptions, type MixPlan } from './mixer';
import { matchesStyle } from '@/services/recommendation/style';
import { Respellings } from './alike';
import { loadProfile } from '@/services/personalization/storage';
import type { CandidateSource } from '@/services/recommendation/types';

/**
 * Autoplay: when the album, playlist or song the listener played runs out,
 * the music goes on with songs chosen for THEM.
 *
 * 1.28 — the queue builder. Before this, songs were added ten at a time once
 * two were left, grown from the last five songs whatever the listener had
 * done with them, and every batch forgot the one before it. Measured on the
 * live catalogue with a simulated listener (eval/live/), three songs in ten
 * were by an artist heard within the last four. Now:
 *
 *  1. the sitting (./sitting.ts): every song played in this sitting has a
 *     say, weighted by how it went; up to three of them become the anchors
 *     the next stretch grows from, the newest one always among them;
 *  2. a taste plan per anchor (services/recommendation/engine.ts
 *     `planNextSongs`): a wide pool gathered by a different road each time
 *     (walk.ts), the rules (hidden songs and artists, muted languages, Kid
 *     mode, nothing just played or queued) and a score against the
 *     listener's taste;
 *  3. the mixer (./mixer.ts): one running order out of the plans, with each
 *     artist's turns counted across everything heard and waiting;
 *  4. the queue keeps listening: a song left early takes the waiting songs by
 *     that artist with it, and two in a row throw the rest of the stretch
 *     away (store/queueRules.ts `afterSkip`); a like re-plans what is
 *     waiting around the liked song (store/playerStore.ts).
 *
 * There is always a good stretch waiting (REFILL_BELOW, AUTOPLAY_BATCH), so
 * the Queue page shows where the music is going and a plan never has to
 * hurry.
 *
 * It never stops for want of songs. If the plans come back short (offline
 * catalogue, a very thin pool), the ladder below fills in: the Worker's
 * "songs like these" route, the catalogue's own suggestions, the lead
 * artist's songs, popular songs in the seed's language, filtered in steps,
 * taking the first step that finds enough. Hidden songs, muted languages and
 * explicit songs under Kid mode are never picked, at any step. Each song
 * once, by identity. Podcast episodes are not seeds and never get Autoplay.
 *
 * 1.44 — a pick never decides what the listener wants. Autoplay's own songs
 * used to count as the listener's choices, so one stray pick could turn the
 * whole queue: a single Hanuman Chalisa made a love-song sitting devotional,
 * one Telugu batch from the ladder made a Tamil sitting Telugu. Only the
 * songs the listener put there (`BuildOptions.auto` says which they did not)
 * set the style (`styleStarters`) and say what belongs (`belongsTo`).
 *
 * Loaded on demand by the player store: it is not part of the first load.
 */

/** How many songs one top-up adds. */
export const AUTOPLAY_BATCH = 12;
/** Starting points per stretch. */
export const ANCHORS = 3;
/**
 * First choice: nothing from this many recent plays, which is everything the
 * history keeps. It was 50 until 1.35: somebody who plays fifty songs a day
 * heard yesterday's again today.
 */
export const RECENT_PLAYS = 150;
/** Second choice: nothing from this many. */
export const MID_RECENT = 50;
/**
 * Of a stretch, how many songs the listener has EVER heard here before
 * (the lifetime heard-set) may come back, per discovery mode. The rest are
 * new to them, as long as there are enough new ones.
 */
export const HEARD_SHARE = { familiar: 0.6, balanced: 0.25, discover: 0.1 } as const;
/** Last choice: nothing from this many. */
export const SHORT_RECENT = 10;
/** 1.44 — a stretch this long may end early instead of circling one artist (`MixOptions.enough`). */
export const SHORT_STRETCH = 5;
/** Enough songs to stop widening. */
const ENOUGH = 3;
/** Each taste plan is asked for this many, so the mixer has songs to choose from. */
const PLAN_ASK = 36;
/** Songs by one lead artist in a plan: three plans share a few favourites, and the mixer needs others to put between them. */
const PLAN_ARTIST_CAP = 3;
/** The taste plans' own budget inside the player's deadline: the rest is kept for the ladder. */
export const PLAN_DEADLINE_MS = 5_000;
/**
 * 1.45 — listening ahead (services/sound): of the songs the mixer likes best,
 * this many are measured before the final order is made, within this long.
 * The mixer then hears them: no lullaby after a dance song.
 */
export const LISTEN_TO = 18;
export const LISTEN_MS = 2_200;
/** When the listener is already waiting at the end of the queue. */
export const PLAN_URGENT_DEADLINE_MS = 2_600;
/**
 * How freely the ranking is sampled, per discovery mode, in score units (see
 * `sampleScores` in services/recommendation/scoring.ts). Familiar keeps close
 * to the best fit; Discover lets more of the pool through.
 */
export const TEMPERATURE = { familiar: 0.03, balanced: 0.05, discover: 0.08 } as const;

/** Can this song be an Autoplay pick right now? Read at call time, so a song hidden mid-request never gets in. */
function allowedForAutoplay(song: Song): boolean {
  if (!isValidSong(song) || isEpisode(song)) return false;
  const settings = useSettingsStore.getState();
  if (settings.kidMode && song.explicit) return false;
  if (song.language && settings.mutedLanguages.includes(song.language)) return false;
  return !isSongBlocked(song, useLibraryStore.getState());
}

/** The sitting so far, newest first: the songs up to `index`, with how each one went. */
export function sittingSoFar(queue: readonly Song[], index: number, chosen: readonly Song[] = []): SittingSong[] {
  const outcome = new Map<string, 'finished' | 'skipped' | 'partial' | null>();
  for (const e of useHistoryStore.getState().entries.slice(0, 80)) {
    if (!outcome.has(e.song.id)) outcome.set(e.song.id, e.skipped ? 'skipped' : e.completed ? 'finished' : 'partial');
  }
  // A song left in its first seconds is not in the history's verdicts yet; the sitting knows.
  for (const id of getSessionIntent().skippedSongIds) outcome.set(id, 'skipped');
  const library = useLibraryStore.getState();
  return readSitting({ played: queue.slice(0, index + 1), chosen, isLiked: (id) => library.isFavorite(id), outcomeOf: (id) => outcome.get(id) ?? null });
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
  opts: { recent?: number; avoid?: readonly Song[] } = {},
): Song[] {
  const avoid = opts.avoid ?? queue;
  const ids = new Set(avoid.map((s) => s.id));
  const keys = new Set(avoid.map(songKey));
  const titles = new Set(avoid.map(baseTitle).filter(Boolean));
  const respelt = new Respellings();
  avoid.forEach((s) => respelt.add(s));
  for (const e of useHistoryStore.getState().entries.slice(0, opts.recent ?? RECENT_PLAYS)) {
    ids.add(e.song.id);
    keys.add(songKey(e.song));
    respelt.add(e.song);
    const t = baseTitle(e.song);
    if (t) titles.add(t);
  }
  const out: Song[] = [];
  for (const s of candidates) {
    if (out.length >= limit) break;
    if (!allowedForAutoplay(s) || ids.has(s.id)) continue;
    const key = songKey(s);
    const title = baseTitle(s);
    if (keys.has(key) || (title && titles.has(title)) || respelt.has(s)) continue;
    ids.add(s.id);
    keys.add(key);
    if (title) titles.add(title);
    respelt.add(s);
    out.push(s);
  }
  return out;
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
  const mid = pickAutoplay(candidates, queue, AUTOPLAY_BATCH, { recent: MID_RECENT });
  if (mid.length >= ENOUGH) return mid;
  const short = pickAutoplay(candidates, queue, AUTOPLAY_BATCH, { recent: SHORT_RECENT });
  if (short.length >= ENOUGH) return short;
  return pickAutoplay(candidates, queue, AUTOPLAY_BATCH, { recent: 0, avoid: queue.slice(-SHORT_RECENT) });
}

/**
 * New songs first: keep every song never heard here, and of the heard ones
 * only the best few (`share` of a stretch), across all the plans together.
 * With too few new songs to fill a stretch, nothing is held back.
 */
export function mostlyNew(plans: readonly MixPlan[], heard: (s: Song) => boolean, share: number, need = AUTOPLAY_BATCH): MixPlan[] {
  const fresh = new Set(plans.flatMap((p) => p.songs.filter((s) => !heard(s)).map(songKey)));
  let left = Math.max(Math.round(need * share), need - fresh.size);
  const kept = new Set<string>();
  // Best first on every list in turn, so no one starting point takes all the room.
  const longest = Math.max(0, ...plans.map((p) => p.songs.length));
  for (let i = 0; i < longest && left > 0; i += 1) {
    for (const p of plans) {
      const s = p.songs[i];
      if (!s || left <= 0) continue;
      const k = songKey(s);
      if (fresh.has(k) || kept.has(k)) continue;
      kept.add(k);
      left -= 1;
    }
  }
  return plans.map((p) => ({ ...p, songs: p.songs.filter((s) => fresh.has(songKey(s)) || kept.has(songKey(s))) }));
}

/**
 * 1.44 — the songs of this sitting the listener chose: the list they pressed
 * play on, what they queued themselves, and any Autoplay pick they liked.
 * Undefined when the caller does not say which songs were Autoplay's.
 */
export function listenersOwn(queue: readonly Song[], opts: Pick<BuildOptions, 'auto' | 'chosen'>): Song[] | undefined {
  const { auto } = opts;
  if (!auto) return undefined;
  const library = useLibraryStore.getState();
  return [...(opts.chosen ?? []), ...queue.filter((s) => !auto.has(s.id) || library.isFavorite(s.id))];
}

/** A language has to be this much of what somebody plays before it counts as theirs without being picked in Settings. */
export const OWN_LANGUAGE_SHARE = 0.2;

/** The languages this sitting may play: those of the listener's own songs, the ones they picked, the ones they mostly play. Null = any. */
export function listenerLanguages(own: readonly Song[] | undefined): Set<string> | null {
  if (!own) return null;
  const real = (l: string | null | undefined): l is string => !!l && l !== 'unknown';
  const out = new Set(own.map((s) => s.language).filter(real));
  // Nothing they chose says a language: there is nothing to keep to.
  if (!out.size) return null;
  for (const l of useSettingsStore.getState().pinnedLanguages) out.add(l);
  const scores = Object.entries(loadProfile().languages).filter(([l, a]) => real(l) && a.score > 0);
  const total = scores.reduce((sum, [, a]) => sum + a.score, 0);
  for (const [l, a] of scores) if (a.score >= total * OWN_LANGUAGE_SHARE) out.add(l);
  return out;
}

/**
 * 1.44 — what belongs in this sitting: the listener's languages, and no
 * devotional songs unless one of theirs is (nobody wants a chalisa in the
 * middle of a love-song sitting, and one brings the next). Everything
 * belongs when the caller does not say which songs were Autoplay's.
 */
export function belongsTo(own: readonly Song[] | undefined): (s: Song) => boolean {
  const languages = listenerLanguages(own);
  const noPrayers = !!own?.length && !own.some((s) => matchesStyle(s, 'devotional'));
  return (s) => (!languages || !s.language || s.language === 'unknown' || languages.has(s.language)) && !(noPrayers && matchesStyle(s, 'devotional'));
}
type Belongs = (s: Song) => boolean;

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

/** Lead artists pushed away this sitting: 1 for a skip, 2 (never) from two skips or a "Not interested". */
function pushedAway(pull: Readonly<Record<string, number>> | undefined): Map<string, number> {
  const out = new Map<string, number>();
  for (const [artist, v] of Object.entries(pull ?? {})) if (v <= -0.2) out.set(artist, v <= -0.55 ? 2 : 1);
  return out;
}

/** The artist the listener is playing on purpose: most of the songs they chose themselves are theirs. */
function focusArtist(sitting: readonly SittingSong[], chosen: readonly Song[]): string | null {
  if (chosen.length < 3) return null;
  const lead = sitting[0] ? leadOf(sitting[0].song) : '';
  return lead && chosen.filter((s) => leadOf(s) === lead).length >= chosen.length * 0.7 ? lead : null;
}

/**
 * A taste plan per anchor, mixed into one running order, through Autoplay's
 * own last check. Empty when the engine could not plan in time.
 */
async function tastePlan(queue: readonly Song[], sitting: readonly SittingSong[], signal: AbortSignal | undefined, opts: BuildOptions, own: Song[] | undefined, belongs: Belongs): Promise<Song[]> {
  const [{ planNextSongs }, { getRecommendationContext }, { armLifts }, { walkRng }, heardSet] = await Promise.all([
    import('@/services/recommendation/engine'),
    import('@/services/recommendation/context'),
    import('@/services/recommendation/arms'),
    import('@/services/recommendation/walk'),
    import('@/services/recommendation/heardSet').then(async (m) => { await m.initHeardSet().catch(() => undefined); return m; }),
  ]);
  if (signal?.aborted) return [];
  plans += 1;
  const rand = walkRng(plans * 7919 + Math.floor(Math.random() * 1_000_003));
  const anchors = drawAnchors(sitting, opts.urgent ? 2 : ANCHORS, rand, leadOf);
  const recent = useHistoryStore.getState().entries.slice(0, RECENT_PLAYS).map((e) => e.song);
  const avoid = [...queue, ...recent, ...(opts.removed ?? [])];
  const excludeIds = [...new Set(avoid.map((s) => s.id))];
  const excludeKeys = [...new Set(avoid.map(songKey))];
  const focus = focusArtist(sitting, opts.chosen ?? []);
  // The songs behind this stretch are measured while the plans are made.
  const { listenAhead } = await import('@/services/sound/listen');
  const heardSitting = listenAhead([...anchors.map((a) => a.song), ...sitting.slice(0, 6).filter((s) => s.pull > 0).map((s) => s.song)], PLAN_DEADLINE_MS, signal);
  const made = await Promise.all(anchors.map(async (anchor, i) => {
    const base = getRecommendationContext(anchor.song, 'next');
    const salt = base.salt + Math.floor(rand() * 1_000_003);
    const ctx = { ...base, ...(own ? { styleStarters: own } : {}), salt, walk: true, armLift: armLifts(walkRng(salt)), temperature: TEMPERATURE[base.discoveryMode ?? 'balanced'] };
    const plan = await planNextSongs(anchor.song, ctx, {
      limit: PLAN_ASK,
      ...(focus ? {} : { artistCap: PLAN_ARTIST_CAP }),
      excludeIds,
      excludeKeys,
      signal,
      // Only the leading plan has to follow the song at the end of the queue; the mixer joins the others on.
      previous: i === 0 ? queue[queue.length - 1] ?? null : null,
      deadlineMs: opts.urgent ? PLAN_URGENT_DEADLINE_MS : PLAN_DEADLINE_MS,
    }).catch(() => null);
    return { plan, ctx, weight: anchor.pull };
  }));
  if (signal?.aborted) return [];
  const ready = made.filter((m): m is typeof m & { plan: NonNullable<typeof m.plan> } => !!m.plan?.songs.length);
  if (!ready.length) return [];
  const lists: MixPlan[] = ready.map(({ plan, weight }) => ({ weight, songs: pickAutoplay(plan.songs.filter(belongs), queue, PLAN_ASK, { recent: RECENT_PLAYS }) }));
  const pool = mostlyNew(lists, heardSet.hasHeard, HEARD_SHARE[ready[0].ctx.discoveryMode ?? 'balanced']);
  const rules: MixOptions = {
    limit: AUTOPLAY_BATCH * 2,
    enough: SHORT_STRETCH,
    before: queue,
    skipped: pushedAway(ready[0].ctx.sessionIntent?.artistPull),
    record: artistRecord(useHistoryStore.getState().entries, useLibraryStore.getState().favorites),
    focus,
    rand,
  };
  // A first order says which songs are worth measuring; the final one is made knowing how they sound.
  // Somebody already waiting gets the first order, and the measuring serves the next stretch.
  const likely = listenAhead(mix(pool, { ...rules, limit: LISTEN_TO, energy: sittingEnergy(sitting) }), LISTEN_MS, signal);
  if (!opts.urgent) await Promise.all([likely, heardSitting]);
  if (signal?.aborted) return [];
  const mixed = mix(pool, { ...rules, energy: sittingEnergy(sitting) });
  // Two plans can hold two versions of one song: the last check keeps the first.
  const songs = pickAutoplay(mixed, queue, AUTOPLAY_BATCH, { recent: RECENT_PLAYS });
  if (!songs.length) return [];
  // Reasons ("Why this song?"), the seed memory and the exposure ledger learn only what actually went in.
  const owned = new Set<string>();
  for (const { plan } of ready) {
    const inPlan = new Set(plan.songs.map((s) => s.id));
    const mine = songs.filter((s) => inPlan.has(s.id) && !owned.has(s.id));
    mine.forEach((s) => owned.add(s.id));
    if (mine.length) plan.commit(mine);
    for (const s of mine) {
      const sources = plan.sources?.get(s.id);
      if (sources?.length) sourcesById.set(s.id, sources);
    }
  }
  while (sourcesById.size > 400) sourcesById.delete(sourcesById.keys().next().value!);
  learnFromOutcomes();
  return songs;
}

export interface BuildOptions {
  /** The listener is already at the end of the queue: plan fast, with the ladder running beside it. */
  urgent?: boolean;
  /** Songs the listener chose themselves (the list they pressed play on), to tell an artist session from a mix. */
  chosen?: readonly Song[];
  /** 1.44 — ids of the queue's songs Autoplay put there: they do not say what the listener wants. */
  auto?: ReadonlySet<string>;
  /** Autoplay songs the listener took out of the queue this sitting: never picked again. */
  removed?: readonly Song[];
}

/** Calls back when the listener likes a song while this is loaded; returns the unsubscribe. */
export function onLike(cb: (song: Song) => void): () => void {
  return useLibraryStore.subscribe((now, before) => {
    if (now.favorites === before.favorites || now.favorites.length !== before.favorites.length + 1) return;
    const had = new Set(before.favorites.map((s) => s.id));
    const added = now.favorites.find((s) => !had.has(s.id));
    if (added) cb(added);
  });
}

/** The 1.20.1 ladder: catalogue lists, widened step by step until enough songs are found. */
async function catalogueLadder(queue: readonly Song[], seeds: readonly Song[], belongs: Belongs, signal?: AbortSignal): Promise<Song[]> {
  const exclude = [...new Set([...queue.map((s) => s.id), ...useHistoryStore.getState().entries.slice(0, RECENT_PLAYS).map((e) => e.song.id)])];
  const ask = AUTOPLAY_BATCH * 2;
  const pool: Song[] = [];
  // Every source is tried for songs not heard lately before any recent song is let back in.
  // 1.44 — and every source for songs that belong in the sitting before any that do not.
  const own = (): Song[] => pool.filter(belongs);
  const fresh = (songs: readonly Song[]): boolean => {
    pool.push(...songs);
    return pickAutoplay(own(), queue, AUTOPLAY_BATCH, { recent: RECENT_PLAYS }).length >= ENOUGH;
  };
  const done = (): Song[] => {
    if (signal?.aborted) return [];
    const picked = pickWidening(own(), queue);
    return picked.length ? picked : pickWidening(pool, queue);
  };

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
export async function findAutoplaySongs(queue: readonly Song[], index: number, signal?: AbortSignal, opts: BuildOptions = {}): Promise<Song[]> {
  const own = listenersOwn(queue, opts);
  const belongs = belongsTo(own);
  const whole = sittingSoFar(queue, index, opts.chosen);
  if (!whole.length) return [];
  // A song that strayed into the sitting is not a place to grow from.
  const fitting = whole.filter((s) => belongs(s.song));
  const sitting = fitting.length ? fitting : whole;
  // The ladder asks about the same songs, best pull first; after a run of skips, the newest song is all there is.
  const liked = [...sitting].sort((a, b) => b.pull - a.pull).filter((s) => s.pull > 0).slice(0, ANCHORS).map((s) => s.song);
  const seeds = liked.length ? liked : [sitting[0].song];
  const avoid = [...queue.slice(-SHORT_RECENT), ...(opts.removed ?? [])];
  const planned = tastePlan(queue, sitting, signal, opts, own, belongs).catch(none);
  if (opts.urgent) {
    const ladder = catalogueLadder(queue, seeds, belongs, signal).catch(none);
    const tasted = await planned;
    if (tasted.length >= ENOUGH || signal?.aborted) return tasted;
    return pickAutoplay([...tasted, ...(await ladder)], queue, AUTOPLAY_BATCH, { recent: 0, avoid });
  }
  const tasted = await planned;
  if (tasted.length >= ENOUGH || signal?.aborted) return tasted;
  // The plans came back short: the ladder fills the rest, the plans' songs first.
  const ladder = await catalogueLadder(queue, seeds, belongs, signal).catch(none);
  if (signal?.aborted) return [];
  return pickAutoplay([...tasted, ...ladder], queue, AUTOPLAY_BATCH, { recent: 0, avoid });
}
