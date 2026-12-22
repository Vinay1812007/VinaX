import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Album, ImageVariant, Playlist, Song } from '@/types';
import { KEYS } from '@/constants/storage-keys';
import { createDedupedStorage } from '@/services/storage/local';
import type { DownloadFailure } from '@/services/downloads';

/** Which Capacitor directory holds a saved file. Legacy items (no tag) live
 *  in the internal data directory. */
export type DownloadDir = 'DATA' | 'EXTERNAL';

export interface DownloadItem {
  song: Song;
  path?: string;
  /**
   * v5.7.3 — absolute file URI resolved once at save time. Persisting it lets
   * the app register a playable file-bridge URL for every download
   * synchronously at boot — before any filesystem call — so an offline launch
   * can play a saved song in its very first seconds.
   */
  uri?: string;
  dir?: DownloadDir;
  /** Real size of the file; absent on songs Android saved before 1.38. */
  bytes?: number;
  addedAt: number;
  /** 1.38 — here only because a downloaded list holds it: it goes when the last such list does. */
  byList?: boolean;
}

/** 1.38 — a playlist, album or Liked songs kept on the device. */
export interface DownloadList {
  /** `liked`, `collection:<id>`, `album:<id>` or `playlist:<id>`. */
  key: string;
  title: string;
  /** The page that shows it. */
  path: string;
  images: ImageVariant[];
  /** Song ids, in the list's order. */
  ids: string[];
  /** Songs of the list that cannot be saved (gone from the catalogue) or that the listener took off the device. */
  without: string[];
  addedAt: number;
  /** A catalogue page as it was, without its songs, so it opens with no connection. */
  page?: Omit<Album, 'songs'> | Omit<Playlist, 'songs'>;
}

export interface PendingDownload {
  song: Song;
  /** Asked for by itself, so it stays when a list that also holds it goes. */
  single?: boolean;
}

/** Why the queue stands still. */
export type DownloadHold = 'offline' | 'wifi' | 'storage';

interface DownloadsState {
  items: Record<string, DownloadItem>;
  lists: Record<string, DownloadList>;
  /** Waiting or being fetched, in order. Saved, so closing the app only pauses it. */
  pending: PendingDownload[];
  downloading: Record<string, boolean>;
  /** Gave up on these for now, this session. */
  failed: Record<string, DownloadFailure>;
  hold: DownloadHold | null;
  add(song: Song, path?: string, uri?: string, dir?: DownloadDir, bytes?: number): void;
  setUri(id: string, uri: string): void;
  remove(id: string): void;
  setDownloading(id: string, v: boolean): void;
}

/** What a saved song needs with no connection: the credits (a third of its size) can be looked up again. */
function slim(song: Song): Song {
  if (!song.credits && !song.copyright) return song;
  const copy = { ...song };
  delete copy.credits;
  delete copy.copyright;
  return copy;
}

export const useDownloadsStore = create<DownloadsState>()(
  persist(
    (set, get) => ({
      items: {},
      lists: {},
      pending: [],
      downloading: {},
      failed: {},
      hold: null,
      add: (song, path, uri, dir, bytes) =>
        set({ items: { ...get().items, [song.id]: { song: slim(song), path, uri, dir, ...(bytes ? { bytes } : {}), addedAt: Date.now() } } }),
      setUri: (id, uri) => {
        const cur = get().items[id];
        if (!cur) return;
        set({ items: { ...get().items, [id]: { ...cur, uri } } });
      },
      remove: (id) => {
        const items = { ...get().items };
        delete items[id];
        set({ items });
      },
      setDownloading: (id, v) => {
        const d = { ...get().downloading };
        if (v) d[id] = true;
        else delete d[id];
        set({ downloading: d });
      },
    }),
    {
      name: KEYS.downloads,
      // Skips the write when only the progress moved.
      storage: createDedupedStorage<Pick<DownloadsState, 'items' | 'lists' | 'pending'>>(),
      partialize: (s) => ({ items: s.items, lists: s.lists, pending: s.pending }),
    },
  ),
);

/** Saved on this device, so it plays with no connection. */
export const isSaved = (id: string): boolean => !!useDownloadsStore.getState().items[id];
