import type { HeroCard } from '@/components/ui/scroll-morph-hero';
import { bestImage, derivedVariants, FALLBACK_ART } from '@/utils/images';
import { initialOf } from '@/features/stats/artwork';
import type { RecapSong } from './recap';

/** The ring holds this many covers: enough to close, few enough to see. */
export const RING_MAX = 20;
export const RING_MIN = 12;
/** Covers are drawn at up to 112px, so this is sharp on a phone (about 15 KB each). */
const COVER_PX = 250;

/**
 * The covers that open the recap: the year's most played songs, each picture
 * once (songs off one album share it). A short year goes round again until the
 * ring closes.
 */
export function recapCovers(topSongs: readonly RecapSong[]): HeroCard[] {
  const seen = new Set<string>();
  const unique: Array<Omit<HeroCard, 'key'>> = [];
  for (const { song, plays } of topSongs) {
    const art = bestImage(derivedVariants(song.images), COVER_PX);
    const src = art && art !== FALLBACK_ART ? art : null;
    const id = src ?? song.id;
    if (seen.has(id)) continue;
    seen.add(id);
    unique.push({ src, initial: initialOf(song.title), title: song.title, detail: `${plays.toLocaleString()} ${plays === 1 ? 'play' : 'plays'}` });
    if (unique.length === RING_MAX) break;
  }
  if (!unique.length) return [];
  return Array.from({ length: Math.max(RING_MIN, unique.length) }, (_, i) => ({ ...unique[i % unique.length], key: String(i) }));
}
