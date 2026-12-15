/**
 * The data a detail page asks for first, fetched ahead with its chunk
 * (router/preload.ts) when a tile is hovered, focused or first touched. With
 * both in, the page renders its header in the same moment the tile leaves,
 * and the tile's cover can grow into it (utils/sharedArt.ts). The same query
 * keys the pages use (features/albums/useAlbum.ts and friends), so they read
 * the cache. Loaded on demand: none of it is first-load code.
 */
import { queryClient } from '@/services/queryClient';
import { extractId, extractSongId } from '@/utils/slug';

export async function prefetchDetail(to: string): Promise<void> {
  const [, kind, raw] = to.split('?')[0].split('/');
  const api = await import('@/services/api');
  if (kind === 'album') {
    const id = extractId(raw);
    if (id) await queryClient.prefetchQuery({ queryKey: ['album', id], queryFn: () => api.getAlbum(id) });
  } else if (kind === 'playlist') {
    const id = extractId(raw);
    if (id) await queryClient.prefetchQuery({ queryKey: ['playlist', id], queryFn: () => api.getPlaylist(id) });
  } else if (kind === 'artist') {
    const id = extractId(raw);
    if (id) await queryClient.prefetchQuery({ queryKey: ['artist', id], queryFn: () => api.getArtist(id) });
  } else if (kind === 'song') {
    const id = extractSongId(raw);
    if (id) await queryClient.prefetchQuery({ queryKey: ['song', id], queryFn: () => api.getSong(id) });
  }
}
