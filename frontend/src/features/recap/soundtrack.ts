import type { Song } from '@/types';
import type { YearRecap } from './recap';

/**
 * Which of the listener's own songs plays behind each screen: the first song
 * of the year on "first song", number one while they guess it, a song of the
 * top artist on theirs, and so on. A screen with no song of its own keeps the
 * one before it playing, so the music changes when there is a reason to.
 */
export type ScreenId =
  | 'intro' | 'minutes' | 'first' | 'guess' | 'topsong' | 'songs' | 'race' | 'artist'
  | 'albums' | 'era' | 'languages' | 'months' | 'habits' | 'type' | 'summary';

export function soundtrack(r: YearRecap, screens: readonly ScreenId[]): Array<Song | null> {
  const used = new Set<string>();
  const top = r.topSongs.map((t) => t.song);
  const one = top[0] ?? null;
  // Number one is kept back for its own screens.
  if (one) used.add(one.id);
  const fresh = (...picks: Array<Song | null | undefined>): Song | null => {
    const hit = [...picks, ...top].find((s): s is Song => !!s && !used.has(s.id)) ?? null;
    if (hit) used.add(hit.id);
    return hit;
  };
  const lead = r.topArtists[0];
  const by = (name: string | undefined) => (s: Song): boolean => !!name && !!s.artists?.some((a) => a.name.trim().toLowerCase() === name.toLowerCase());
  const inLanguage = (id: string | undefined) => (s: Song): boolean => !!id && (s.language ?? '').trim().toLowerCase() === id;
  const free = (test: (s: Song) => boolean): Song | undefined => top.find((s) => !used.has(s.id) && test(s));

  let playing: Song | null = null;
  return screens.map((id) => {
    let next: Song | null = null;
    switch (id) {
      case 'intro': next = fresh(); break;
      case 'first': next = r.firstSong?.song ?? null; break;
      case 'guess':
      case 'topsong':
      case 'summary': next = one; break;
      case 'songs': next = fresh(); break;
      case 'race': next = fresh(free(by(lead?.name)), lead?.song); break;
      case 'albums': next = fresh(r.topAlbums[0]?.song); break;
      case 'languages': next = fresh(free(inLanguage(r.languages[0]?.id))); break;
      case 'months': next = r.monthSong; break;
      case 'type': next = fresh(); break;
      default: break;
    }
    if (next) used.add(next.id);
    playing = next ?? playing ?? one;
    return playing;
  });
}

/** Seconds into the song: past the instrumental opening, where most film songs reach the tune people know. */
export function clipStart(duration: number): number {
  return Number.isFinite(duration) && duration > 60 ? Math.min(50, duration * 0.18) : 0;
}
