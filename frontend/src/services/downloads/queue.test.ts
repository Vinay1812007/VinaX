// @vitest-environment jsdom
/** 1.38 — the download queue: it survives a lost connection and a restart, and downloaded lists follow the library. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  online: true,
  subs: [] as (() => void)[],
  why: {} as Record<string, string>,
  hangs: [] as (() => void)[],
  hang: false,
  asked: [] as string[],
  removed: [] as string[],
  toasts: [] as string[],
}));
vi.mock('@/services/network', () => ({
  isOnline: () => h.online,
  checkConnection: () => Promise.resolve(h.online),
  subscribeNetwork: (cb: () => void) => { h.subs.push(cb); return () => undefined; },
}));
vi.mock('./art', () => ({ saveArt: () => Promise.resolve(), pruneArt: () => Promise.resolve() }));
vi.mock('@/store/toastStore', () => ({ toast: (m: string) => h.toasts.push(m) }));
vi.mock('./index', async () => {
  const { useDownloadsStore } = await import('@/store/downloadsStore');
  return {
    downloadFailureMessage: (r: string) => r,
    lastDownloadFailure: (id: string) => h.why[id] ?? null,
    removeDownload: async (id: string) => { h.removed.push(id); useDownloadsStore.getState().remove(id); },
    downloadSong: async (song: { id: string }) => {
      h.asked.push(song.id);
      if (h.hang) await new Promise<void>((r) => h.hangs.push(r));
      if (h.why[song.id]) return false;
      useDownloadsStore.getState().add(song as never);
      return true;
    },
  };
});

import { makeSong } from '@/__fixtures__/songs';
import { useDownloadsStore } from '@/store/downloadsStore';
import { useLibraryStore } from '@/store/libraryStore';
import { PARALLEL, RETRY_MS, downloadList, dropSong, queueSong, removeList, retryDownloads, startDownloadQueue, syncList } from './queue';
import { listProgress } from './progress';

const songs = (...ids: string[]) => ids.map((id) => makeSong(id, { title: id }));
const list = (key: string, ...ids: string[]) => ({ key, title: key, path: `/${key}`, images: [], songs: songs(...ids) });
const st = () => useDownloadsStore.getState();
const saved = () => Object.keys(st().items).sort();
const progress = (key: string) => listProgress(st().lists[key], st().items, st().failed, st().hold);
const network = (on: boolean) => { h.online = on; h.subs.forEach((cb) => cb()); };

beforeEach(async () => {
  h.hangs.splice(0).forEach((r) => r());
  await new Promise((r) => setTimeout(r, 0));
  Object.assign(h, { online: true, why: {}, hang: false });
  h.asked.length = h.removed.length = h.toasts.length = 0;
  useDownloadsStore.setState({ items: {}, lists: {}, pending: [], downloading: {}, failed: {}, hold: null });
});

describe('download queue', () => {
  it('saves a whole list, a few songs at a time', async () => {
    h.hang = true;
    downloadList(list('album:1', 'a', 'b', 'c', 'd', 'e'));
    expect(h.asked).toHaveLength(PARALLEL);
    h.hang = false;
    h.hangs.splice(0).forEach((r) => r());
    await vi.waitFor(() => expect(saved()).toEqual(['a', 'b', 'c', 'd', 'e']));
    expect(st().pending).toEqual([]);
    expect(progress('album:1')).toMatchObject({ state: 'done', saved: 5, total: 5 });
  });

  it('waits without a connection and carries on when it is back', async () => {
    h.online = false;
    startDownloadQueue();
    downloadList(list('album:1', 'a', 'b'));
    expect(h.asked).toEqual([]);
    expect(progress('album:1').state).toBe('offline');
    expect(await queueSong(songs('z')[0])).toBe('waiting');
    network(true);
    await vi.waitFor(() => expect(saved()).toEqual(['a', 'b', 'z']));
  });

  it('writes what is waiting to storage, so closing the app loses nothing', () => {
    h.online = false;
    downloadList(list('album:1', 'a', 'b'));
    const kept = Object.values({ ...localStorage }).join('');
    expect(kept).toContain('"pending":[{"song":{');
    expect(kept).toContain('album:1');
  });

  it('is complete without a song the catalogue has no file for', async () => {
    h.why = { b: 'unavailable' };
    downloadList(list('album:1', 'a', 'b'));
    await vi.waitFor(() => expect(progress('album:1')).toMatchObject({ state: 'done', saved: 1, total: 1, missing: 1 }));
  });

  it('tries a stalled song again, then rests until it is asked to retry', async () => {
    vi.useFakeTimers();
    try {
      h.why = { a: 'timeout' };
      downloadList(list('album:1', 'a'));
      for (const ms of [0, ...RETRY_MS, 0]) await vi.advanceTimersByTimeAsync(ms);
      expect(h.asked).toHaveLength(1 + RETRY_MS.length);
      expect(progress('album:1').state).toBe('failed');
      h.why = {};
      retryDownloads();
      await vi.advanceTimersByTimeAsync(0);
      expect(progress('album:1').state).toBe('done');
    } finally {
      vi.useRealTimers();
    }
  });

  it('stops at a full device and says so once', async () => {
    h.why = { a: 'storage', b: 'storage', c: 'storage', d: 'storage' };
    downloadList(list('album:1', 'a', 'b', 'c', 'd'));
    await vi.waitFor(() => expect(st().hold).toBe('storage'));
    await new Promise((r) => setTimeout(r, 5));
    expect(h.toasts).toEqual(['storage']);
    expect(h.asked).not.toContain('d');
  });
});

describe('what stays when a list goes', () => {
  it('keeps songs downloaded on their own, before or after, and songs another list holds', async () => {
    await queueSong(songs('own')[0]);
    downloadList(list('album:1', 'own', 'both', 'only'));
    downloadList(list('playlist:2', 'both'));
    await vi.waitFor(() => expect(saved()).toEqual(['both', 'only', 'own']));
    await removeList('album:1');
    expect(saved()).toEqual(['both', 'own']);
    await removeList('playlist:2');
    expect(saved()).toEqual(['own']);
  });

  it('drops a song that was still being fetched when its list was removed', async () => {
    h.hang = true;
    downloadList(list('album:1', 'a'));
    await removeList('album:1');
    h.hangs.splice(0).forEach((r) => r());
    await vi.waitFor(() => expect(h.removed).toContain('a'));
    expect(saved()).toEqual([]);
  });

  it('does not fetch a song again that the listener took off', async () => {
    downloadList(list('album:1', 'a', 'b'));
    await vi.waitFor(() => expect(saved()).toEqual(['a', 'b']));
    await dropSong('a');
    syncList(list('album:1', 'a', 'b', 'c'));
    await vi.waitFor(() => expect(saved()).toEqual(['b', 'c']));
  });
});

describe('downloaded lists follow the library', () => {
  it('fetches an added song, removes one taken out, and ignores a list that is suddenly empty', async () => {
    const [a, b, c] = songs('a', 'b', 'c');
    startDownloadQueue();
    useLibraryStore.setState({ favorites: [a, b] });
    downloadList({ key: 'liked', title: 'Liked songs', path: '/favorites', images: [], songs: [a, b] });
    await vi.waitFor(() => expect(saved()).toEqual(['a', 'b']));
    useLibraryStore.setState({ favorites: [c, a] });
    await vi.waitFor(() => expect(saved()).toEqual(['a', 'c']), { timeout: 4000 });
    useLibraryStore.setState({ favorites: [] });
    await new Promise((r) => setTimeout(r, 1700));
    expect(saved()).toEqual(['a', 'c']);
  });
});
