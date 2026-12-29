import type { Song } from '@/types';
import { isEpisode } from '@/features/podcasts/episode';
import { soundOf } from '@/services/sound/store';

/**
 * 1.28 — reading the whole sitting.
 *
 * What plays next used to follow "the last five songs", whatever happened to
 * them. Now every song of this sitting has a say, and how much of one depends
 * on how it went: a liked song pulls hardest, a finished one counts in full,
 * one left half-way counts a little, one skipped early not at all. Newer
 * songs count more than older ones, fading gently rather than falling off a
 * cliff after the fifth.
 */

export interface SittingSong {
  song: Song;
  /** How much this song may steer what comes next (0 = not at all). */
  pull: number;
}

/** What a play's outcome is worth as a starting point for more songs. */
export const PULL = { liked: 1.8, finished: 1, playing: 1, chosen: 0.5, partial: 0.45, skipped: 0 } as const;
/** Each song further back counts for this share of the one after it. */
export const FADE = 0.9;
/** Songs further back than this have faded to nothing worth asking about. */
const READ_BACK = 40;

export interface SittingInput {
  /** The queue up to and including the song playing. */
  played: readonly Song[];
  isLiked: (id: string) => boolean;
  /** The list the listener pressed play on: choosing a song says something before it has played. */
  chosen?: readonly Song[];
  /** The newest history entry per song; null when it has not played. */
  outcomeOf: (id: string) => 'finished' | 'skipped' | 'partial' | null;
}

/** The sitting's songs, newest first, each once, with the pull each has earned. Episodes say nothing about music. */
export function readSitting(i: SittingInput): SittingSong[] {
  const out: SittingSong[] = [];
  const seen = new Set<string>();
  const last = i.played.length - 1;
  for (let at = last; at >= 0 && last - at < READ_BACK; at -= 1) {
    const song = i.played[at];
    if (!song || seen.has(song.id) || isEpisode(song)) continue;
    seen.add(song.id);
    const how = i.outcomeOf(song.id);
    const base = how === 'skipped' ? PULL.skipped : i.isLiked(song.id) ? PULL.liked : how === 'finished' ? PULL.finished : at === last ? PULL.playing : how === null ? PULL.chosen : PULL.partial;
    out.push({ song, pull: base * FADE ** (last - at) });
  }
  for (const song of i.chosen?.slice(0, READ_BACK) ?? []) {
    if (seen.has(song.id) || isEpisode(song)) continue;
    seen.add(song.id);
    out.push({ song, pull: i.isLiked(song.id) ? PULL.finished : PULL.chosen });
  }
  return out;
}

/**
 * 1.45 — how lively the sitting is: the measured energy of its songs, each
 * weighted by its pull, so a skipped song says nothing and a liked one says
 * most. Null until one of them has been measured. (Giving the listener's own
 * songs half the say, or this twice the weight in the mixer, changed nothing
 * over 4,200 simulated songs.)
 */
export function sittingEnergy(sitting: readonly SittingSong[]): number | null {
  let sum = 0;
  let weight = 0;
  for (const { song, pull } of sitting) {
    const sound = soundOf(song.id);
    if (!sound || pull <= 0) continue;
    sum += sound.energy * pull;
    weight += pull;
  }
  return weight > 0 ? sum / weight : null;
}

/**
 * The songs the next stretch grows from. The newest song that was not
 * skipped always leads (music should follow on from what is playing); the
 * others are drawn by pull, so a song liked an hour ago still comes back as
 * a starting point now and then. Two anchors never share a lead artist while
 * another is available: that is what kept a queue circling three singers.
 */
export function drawAnchors(sitting: readonly SittingSong[], n: number, rand: () => number, leadOf: (s: Song) => string): SittingSong[] {
  const usable = sitting.filter((s) => s.pull > 0);
  const first = usable[0] ?? sitting[0];
  if (!first) return [];
  const out = [first];
  let pool = usable.filter((s) => s !== first);
  while (out.length < n && pool.length) {
    const leads = new Set(out.map((s) => leadOf(s.song)));
    const others = pool.filter((s) => !leads.has(leadOf(s.song)));
    const from = others.length ? others : pool;
    let roll = rand() * from.reduce((sum, s) => sum + s.pull, 0);
    const pick = from.find((s) => (roll -= s.pull) <= 0) ?? from[from.length - 1];
    out.push(pick);
    pool = pool.filter((s) => s !== pick);
  }
  return out;
}
