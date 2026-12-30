import type { Song } from '@/types';
import { bestImage, derivedVariants, FALLBACK_ART } from '@/utils/images';
import { initialOf } from '@/features/stats/artwork';
import type { RecapSong } from './recap';

export interface CoverCard {
  key: string;
  /** Null shows `initial` instead. */
  src: string | null;
  initial: string;
}

/** The columns of covers use at most this many pictures, and at least COVERS_MIN tiles. */
export const COVERS_MAX = 20;
export const COVERS_MIN = 12;
/** Covers in the columns are drawn at up to 180px, so this is sharp enough (about 15 KB each). */
const TILE_PX = 250;

/** A song's cover at `px` or a little more, or null when the catalogue has none. */
export function coverOf(song: Song, px: number): string | null {
  const art = bestImage(derivedVariants(song.images), px);
  return art && art !== FALLBACK_ART ? art : null;
}

/**
 * The covers of the year's most played songs, each picture once (songs off one
 * album share it). A short year goes round again until the columns are full.
 */
export function recapCovers(topSongs: readonly RecapSong[]): CoverCard[] {
  const seen = new Set<string>();
  const unique: Array<Omit<CoverCard, 'key'>> = [];
  for (const { song } of topSongs) {
    const src = coverOf(song, TILE_PX);
    const id = src ?? song.id;
    if (seen.has(id)) continue;
    seen.add(id);
    unique.push({ src, initial: initialOf(song.title) });
    if (unique.length === COVERS_MAX) break;
  }
  if (!unique.length) return [];
  return Array.from({ length: Math.max(COVERS_MIN, unique.length) }, (_, i) => ({ ...unique[i % unique.length], key: String(i) }));
}
