import { useQuery } from '@tanstack/react-query';
import type { Song } from '@/types';
import { getSongSuggestions } from '@/services/api';
import { secondStep, walkRng } from '@/services/recommendation/walk';
import { metLately, rotateFresh } from './freshRotation';

/**
 * v5.17.0 — "Because you liked X": one favourite picked deterministically from
 * a key, then the catalogue's songs around it. Nothing leaves the device
 * except the song id lookups.
 *
 * 1.27 — the key is the day AND the Home generation (features/home/homeRefresh.ts),
 * so a refresh, or a visit half an hour later, picks another favourite; the
 * shelf never changes while the listener is on Home.
 */
export function localDateKey(now = new Date()): string {
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${m}-${d}`;
}

export function pickDailyFavorite(favorites: Song[], dateKey: string): Song | null {
  if (!favorites.length) return null;
  let h = 0;
  for (const c of dateKey) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return favorites[h % favorites.length] ?? null;
}

/** How many songs the shelf shows. */
export const BECAUSE_LIKED_SIZE = 18;

/**
 * 1.27 — the shelf walks out from the liked song: its own neighbours (the
 * catalogue's "songs like this", the same sixteen every time) and the second
 * step from a few of them, drawn by `salt`. Songs the listener has not met
 * lately come first. Before, the shelf was those same sixteen, in the same
 * order, for every visit to a favourite's day.
 */
export function useBecauseYouLiked(seed: Song | null, salt = 0) {
  return useQuery({
    queryKey: ['because-liked', seed?.id ?? null, salt],
    enabled: Boolean(seed),
    staleTime: 6 * 60 * 60_000,
    queryFn: async (): Promise<Song[]> => {
      if (!seed) return [];
      const rand = walkRng(salt + 1);
      const [near, far] = await Promise.all([getSongSuggestions(seed.id, 16), secondStep(seed, rand).catch(() => [] as Song[])]);
      const pool = [...near, ...far].filter((s) => s.id !== seed.id);
      return rotateFresh(pool, salt, metLately()).slice(0, BECAUSE_LIKED_SIZE);
    },
  });
}
