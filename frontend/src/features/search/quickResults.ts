/**
 * Search-as-you-type previews ("quick hits"). v5.19.0 fetched six songs per
 * settled keystroke; 10.1 asks the catalogue's combined search once and keeps
 * songs, artists and albums — the same call the results page makes for the
 * same words, so the request layer's in-flight sharing (services/api/client)
 * turns the typeahead and the All tab into ONE network call.
 *
 * Memoised in a small module cache so backspacing through a query never
 * refetches. Keys are the page's normalised query (trimmed, case- and
 * whitespace-folded), which keeps "arijit" and "arijit " on one entry.
 */
import type { Album, Artist, Playlist, SearchGroup, SearchResults, Song } from '@/types';
import { searchAll } from '@/services/api/saavn';
import { useSettingsStore } from '@/store/settingsStore';
import { rerankSongs } from './rerank';

export const QUICK_LIMIT = 6;
export const QUICK_ARTISTS = 3;
export const QUICK_ALBUMS = 3;
export const QUICK_PLAYLISTS = 3;
export const QUICK_CACHE_MAX = 50;
export const QUICK_TTL_MS = 5 * 60_000;

/** The catalogue's top result, as JioSaavn's "Top result" card shows it. */
export type TopHit =
  | { kind: 'song'; song: Song }
  | { kind: 'album'; album: Album }
  | { kind: 'artist'; artist: Artist }
  | { kind: 'playlist'; playlist: Playlist };

export interface QuickHits {
  songs: Song[];
  artists: Artist[];
  albums: Album[];
  playlists?: Playlist[];
  top?: TopHit | null;
  /** The catalogue's order of the groups for this query, best first. */
  order?: SearchGroup[];
}

export const NO_HITS: QuickHits = { songs: [], artists: [], albums: [], playlists: [], top: null };

/** The full item the catalogue named as its top result, found in the returned groups. */
export function topHit(res: Pick<SearchResults, 'songs' | 'albums' | 'artists' | 'playlists' | 'top'>): TopHit | null {
  const t = res.top;
  if (!t) return null;
  if (t.group === 'songs') { const song = res.songs.find((x) => x.id === t.id); return song ? { kind: 'song', song } : null; }
  if (t.group === 'albums') { const album = res.albums.find((x) => x.id === t.id); return album ? { kind: 'album', album } : null; }
  if (t.group === 'artists') { const artist = res.artists.find((x) => x.id === t.id); return artist ? { kind: 'artist', artist } : null; }
  const playlist = (res.playlists ?? []).find((x) => x.id === t.id);
  return playlist ? { kind: 'playlist', playlist } : null;
}

const cache = new Map<string, { at: number; hits: QuickHits }>();

function trim(hits: Partial<QuickHits>): QuickHits {
  return {
    songs: (hits.songs ?? []).slice(0, QUICK_LIMIT),
    artists: (hits.artists ?? []).slice(0, QUICK_ARTISTS),
    albums: (hits.albums ?? []).slice(0, QUICK_ALBUMS),
    playlists: (hits.playlists ?? []).slice(0, QUICK_PLAYLISTS),
    top: hits.top ?? null,
    ...(hits.order ? { order: hits.order } : {}),
  };
}

/** Cached preview for `key`, or null when absent/expired. */
export function getCachedQuick(key: string, now = Date.now()): QuickHits | null {
  const hit = cache.get(key);
  if (!hit) return null;
  if (now - hit.at > QUICK_TTL_MS) {
    cache.delete(key);
    return null;
  }
  // Touch: re-insert so the eviction below is least-recently-used.
  cache.delete(key);
  cache.set(key, hit);
  return hit.hits;
}

/** Remember a preview (also used to seed from a settled full search). */
export function putCachedQuick(key: string, hits: Partial<QuickHits>, now = Date.now()): void {
  if (!key) return;
  cache.delete(key);
  cache.set(key, { at: now, hits: trim(hits) });
  while (cache.size > QUICK_CACHE_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

/** Test hook. */
export function clearQuickCache(): void {
  cache.clear();
}

export function quickCacheSize(): number {
  return cache.size;
}

type SearchFn = (q: string, opts?: { signal?: AbortSignal; priority?: 'interactive' }) => Promise<SearchResults>;

/**
 * Fetch (or serve from cache) the quick hits for `key`. Interactive
 * allotment: the best endpoint, hedged to the next one if it dawdles. An
 * aborted request rejects and is never cached, so a cancelled keystroke
 * leaves no trace.
 */
export async function fetchQuickResults(
  key: string,
  signal?: AbortSignal,
  search: SearchFn = searchAll,
): Promise<QuickHits> {
  const cached = getCachedQuick(key);
  if (cached) return cached;
  const res = await search(key, { signal, priority: 'interactive' });
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  const hits = trim({
    ...res,
    songs: rerankSongs(res.songs ?? [], key, useSettingsStore.getState().pinnedLanguages),
    top: topHit(res),
  });
  putCachedQuick(key, hits);
  return hits;
}
