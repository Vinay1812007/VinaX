import type { Song } from '@/types';
import { energyOfSong } from '@/services/personalization/session';

/**
 * 1.28 — the mixer: one running order from several starting points.
 *
 * Each anchor (./sitting.ts) brings its own ranked list from the taste
 * engine. The mixer picks the next song one at a time, the way a good DJ
 * does: is it wanted (high on its list, or on more than one), does it follow
 * on from the song before it (energy, language, the size of the hit), and
 * has this artist had enough turns? The last one is asked of everything the
 * listener has heard or is about to hear, not only of this batch, because a
 * rule that forgets every ten songs lets the same three singers come round
 * every ten songs.
 */

export interface MixPlan {
  /** Best first. */
  songs: readonly Song[];
  /** The anchor's pull, 1 for the leading one. */
  weight: number;
}

export interface MixOptions {
  limit: number;
  /** Everything already played or waiting, oldest first: spacing is measured against its end. */
  before: readonly Song[];
  /** Lead artists the listener pushed away this sitting (lower case): the more, the later they come, and 2 is never. */
  skipped?: ReadonlyMap<string, number>;
  /** How an artist's songs have gone over with this listener, −1 (always skipped) … 1 (always finished); 0 = nothing known. */
  record?: (lead: string) => number;
  /** An artist the listener is playing on purpose (an artist page, their radio): no limit on turns, only on neighbours. */
  focus?: string | null;
  rand: () => number;
}

/** The same lead artist waits at least this many other songs. */
export const ARTIST_GAP = 6;
/** Turns one lead artist gets in any WINDOW songs. */
export const ARTIST_TURNS = 2;
export const WINDOW = 20;

/** What each consideration is worth. A song at the top of the leading list scores 1. */
export const WORTH = { agreement: 0.25, energy: 0.35, language: 0.3, reach: 0.12, heardArtist: 0.12, skippedArtist: 0.5, record: 0.45, luck: 0.08 } as const;

export const leadOf = (s: Song): string => (s.artists?.[0]?.name ?? s.subtitle?.split(',')[0] ?? '').trim().toLowerCase();

/**
 * How each lead artist has gone over, from the listening history: finished
 * plays against early skips, pulled towards "don't know" while there are only
 * a few of them, so one skip is a hint and five are an opinion.
 */
export function artistRecord(history: readonly { song: Song; completed?: boolean; skipped?: boolean }[], liked: readonly Song[]): (lead: string) => number {
  const by = new Map<string, { yes: number; no: number }>();
  const row = (s: Song) => {
    const k = leadOf(s);
    let r = by.get(k);
    if (!r) by.set(k, (r = { yes: 0, no: 0 }));
    return r;
  };
  for (const e of history) {
    if (e.skipped) row(e.song).no += 1;
    else if (e.completed) row(e.song).yes += 1;
  }
  for (const s of liked) row(s).yes += 2;
  return (lead) => {
    const r = by.get(lead);
    return r ? (r.yes - r.no) / (r.yes + r.no + 1) : 0;
  };
}

const known = (l: string | null | undefined): l is string => !!l && l !== 'unknown';
/** A hit's size on a log scale: 1 thousand plays ≈ 3, 100 million ≈ 8. */
const reach = (s: Song): number | null => (s.playCount && s.playCount > 0 ? Math.log10(s.playCount) : null);

interface Entry {
  song: Song;
  want: number;
  lead: string;
}

/** Every plan's songs as one pool. Being near the top of a heavier list, or on two lists, makes a song more wanted. */
function pool(plans: readonly MixPlan[]): Entry[] {
  const by = new Map<string, Entry>();
  const top = Math.max(1e-6, ...plans.map((p) => p.weight));
  for (const p of plans) {
    const share = 0.55 + 0.45 * (p.weight / top);
    p.songs.forEach((song, i) => {
      const want = share * (1 - (0.6 * i) / Math.max(12, p.songs.length));
      const hit = by.get(song.id);
      if (hit) hit.want = Math.max(hit.want, want) + WORTH.agreement;
      else by.set(song.id, { song, want, lead: leadOf(song) });
    });
  }
  return [...by.values()];
}

/** The running order: at most `limit` songs, possibly fewer only when the plans hold fewer. */
export function mix(plans: readonly MixPlan[], o: MixOptions): Song[] {
  const left = pool(plans);
  const order: Song[] = [...o.before].slice(-WINDOW * 2);
  const start = order.length;
  const focus = o.focus?.trim().toLowerCase() || null;

  const turns = (lead: string, n: number): number => (lead ? order.slice(-n).filter((s) => leadOf(s) === lead).length : 0);
  /** 0 = everything holds; each step lets go of the least important rule still holding. */
  const allowed = (e: Entry, step: number): boolean => {
    if (!e.lead) return true;
    if (step < 4 && turns(e.lead, 1)) return false;
    if (e.lead === focus) return true;
    if (step < 3 && (o.skipped?.get(e.lead) ?? 0) >= 2) return false;
    if (step < 2 && turns(e.lead, ARTIST_GAP)) return false;
    return step >= 1 || turns(e.lead, WINDOW) < ARTIST_TURNS;
  };
  const score = (e: Entry): number => {
    const prev = order[order.length - 1];
    let v = e.want + o.rand() * WORTH.luck;
    v -= WORTH.skippedArtist * (o.skipped?.get(e.lead) ?? 0);
    v += WORTH.record * (o.record?.(e.lead) ?? 0);
    if (e.lead !== focus) v -= WORTH.heardArtist * turns(e.lead, WINDOW * 2);
    if (!prev) return v;
    v -= WORTH.energy * Math.abs(energyOfSong(prev) - energyOfSong(e.song));
    if (known(prev.language) && known(e.song.language) && prev.language !== e.song.language) v -= WORTH.language;
    const a = reach(prev);
    const b = reach(e.song);
    // A huge hit, then a song nobody has played, then a huge hit is whiplash; a step or two is not.
    if (a !== null && b !== null) v -= WORTH.reach * Math.max(0, Math.abs(a - b) - 1.5);
    return v;
  };

  while (order.length - start < o.limit && left.length) {
    let best = -1;
    for (let step = 0; best < 0 && step <= 4; step += 1) {
      let top = -Infinity;
      left.forEach((e, i) => {
        if (!allowed(e, step)) return;
        const v = score(e);
        if (v > top) {
          top = v;
          best = i;
        }
      });
    }
    if (best < 0) break;
    order.push(left.splice(best, 1)[0].song);
  }
  return order.slice(start);
}
