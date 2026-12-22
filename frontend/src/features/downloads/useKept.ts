import { useMemo } from 'react';
import { useDownloadsStore } from '@/store/downloadsStore';
import type { Album, Playlist, Song } from '@/types';

/** A downloaded catalogue page put back together from the device (null when it is not downloaded). */
function useKept(key: string | null): { page: Record<string, unknown>; songs: Song[] } | null {
  const list = useDownloadsStore((s) => (key ? s.lists[key] : undefined));
  const items = useDownloadsStore((s) => s.items);
  return useMemo(() => {
    if (!list?.page) return null;
    return { page: list.page as unknown as Record<string, unknown>, songs: list.ids.map((id) => items[id]?.song).filter((s): s is Song => !!s) };
  }, [list, items]);
}

export function useKeptAlbum(id: string | undefined): Album | undefined {
  const kept = useKept(id ? `album:${id}` : null);
  return useMemo(() => (kept ? ({ ...kept.page, songs: kept.songs } as unknown as Album) : undefined), [kept]);
}

export function useKeptPlaylist(id: string | undefined): Playlist | undefined {
  const kept = useKept(id ? `playlist:${id}` : null);
  return useMemo(() => (kept ? ({ ...kept.page, songs: kept.songs } as unknown as Playlist) : undefined), [kept]);
}
