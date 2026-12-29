/**
 * 1.38 — the download queue, and playlists, albums and Liked songs kept on the
 * device. Loaded when something is downloaded, or at boot when something is.
 *
 * - What is asked for is written down first (downloadsStore `pending`), then
 *   fetched, a few songs at a time. Closing the app, losing the connection or
 *   a reload pauses it; it carries on by itself.
 * - A song leaves the queue when it is saved, or when the catalogue has no
 *   file for it. Anything else (a stall, a dropped connection) is tried again.
 * - A downloaded playlist stays downloaded: songs added to it later are
 *   fetched, songs taken out leave the device, unless another downloaded list
 *   holds them or they were downloaded by themselves.
 */
import type { Album, ImageVariant, Playlist, Song } from '@/types';
import { useDownloadsStore, type DownloadHold, type DownloadList, type PendingDownload } from '@/store/downloadsStore';
import { useLibraryStore } from '@/store/libraryStore';
import { useSettingsStore } from '@/store/settingsStore';
import { checkConnection, isOnline, subscribeNetwork } from '@/services/network';
import { toast } from '@/store/toastStore';
import { downloadFailureMessage, downloadSong, lastDownloadFailure, removeDownload, type DownloadFailure } from './index';
import { pruneArt, saveArt } from './art';

/** Songs fetched at the same time. */
export const PARALLEL = 3;
/** Waits before a stalled or failed song is tried again; after the last one it rests until Retry or the next start. */
export const RETRY_MS = [4_000, 20_000];

const store = useDownloadsStore;
const active = new Set<string>();
const tries = new Map<string, number>();
const resting = new Set<string>();
const waiters = new Map<string, ((r: SongResult) => void)[]>();

export type SongResult = 'saved' | 'waiting' | DownloadFailure;

/** On mobile data, as far as the device says (Android does; most browsers do not). */
function onMobileData(): boolean {
  const c = (navigator as { connection?: { type?: string } }).connection;
  return c?.type === 'cellular';
}

function holdNow(): DownloadHold | null {
  if (!isOnline()) return 'offline';
  if (useSettingsStore.getState().downloadWifiOnly && onMobileData()) return 'wifi';
  return null;
}

function setHold(hold: DownloadHold | null): void {
  if (store.getState().hold !== hold) store.setState({ hold });
}

function answer(id: string, result: SongResult): void {
  waiters.get(id)?.forEach((cb) => cb(result));
  waiters.delete(id);
}

const inQueue = (id: string): PendingDownload | undefined => store.getState().pending.find((p) => p.song.id === id);
const leaveQueue = (id: string): void => store.setState((s) => ({ pending: s.pending.filter((p) => p.song.id !== id) }));

/** Start as many waiting songs as there is room for. */
function pump(): void {
  // A full device stays held until the listener makes room and presses Retry.
  if (store.getState().hold === 'storage') return;
  const hold = holdNow();
  const { pending, failed } = store.getState();
  setHold(pending.length ? hold : null);
  if (hold) {
    pending.forEach((p) => answer(p.song.id, 'waiting'));
    return;
  }
  for (const p of pending) {
    if (active.size >= PARALLEL) return;
    const { id } = p.song;
    if (active.has(id) || resting.has(id) || failed[id]) continue;
    active.add(id);
    void fetchOne(p.song).finally(() => {
      active.delete(id);
      pump();
    });
  }
}

async function fetchOne(song: Song): Promise<void> {
  const { id } = song;
  const ok = await downloadSong(song).catch(() => false);
  const entry = inQueue(id);
  if (ok) {
    tries.delete(id);
    answer(id, 'saved');
    if (!entry) {
      // Taken back while it was being fetched.
      if (!wanted(id)) await removeDownload(id);
      return;
    }
    store.setState((s) => ({
      pending: s.pending.filter((p) => p.song.id !== id),
      items: s.items[id] && !entry.single ? { ...s.items, [id]: { ...s.items[id], byList: true } } : s.items,
    }));
    await saveArt(song.images);
    return;
  }
  if (!entry) return;
  const why = lastDownloadFailure(id) ?? 'unknown';
  if (why === 'unavailable' || why === 'blocked') {
    // Nothing to fetch: the list is complete without it.
    leaveQueue(id);
    store.setState((s) => ({
      lists: Object.fromEntries(Object.entries(s.lists).map(([k, l]) => [k, l.ids.includes(id) && !l.without.includes(id) ? { ...l, without: [...l.without, id] } : l])),
    }));
    answer(id, why);
    return;
  }
  if (why === 'storage') {
    if (store.getState().hold !== 'storage') toast(downloadFailureMessage('storage'));
    setHold('storage');
    answer(id, why);
    return;
  }
  // The connection is the usual reason: ask, so the queue waits instead of failing song after song.
  if (!(await checkConnection())) return;
  const n = tries.get(id) ?? 0;
  tries.set(id, n + 1);
  if (n >= RETRY_MS.length) {
    store.setState((s) => ({ failed: { ...s.failed, [id]: why } }));
    answer(id, why);
    return;
  }
  resting.add(id);
  setTimeout(() => {
    resting.delete(id);
    pump();
  }, RETRY_MS[n]);
}

const wanted = (id: string): boolean => Object.values(store.getState().lists).some((l) => l.ids.includes(id) && !l.without.includes(id));

/** Put songs in the queue, each once; those already saved are left alone. */
function enqueue(songs: readonly Song[], single = false): void {
  store.setState((s) => {
    const waiting = new Map(s.pending.map((p) => [p.song.id, p]));
    const failed = { ...s.failed };
    for (const song of songs) {
      if (s.items[song.id]) continue;
      delete failed[song.id];
      tries.delete(song.id);
      const had = waiting.get(song.id);
      if (!had) waiting.set(song.id, single ? { song, single } : { song });
      else if (single && !had.single) waiting.set(song.id, { ...had, single });
    }
    return { pending: [...waiting.values()], failed };
  });
  pump();
}

/** Download one song. Answers when it is saved, cannot be, or has to wait for a connection. */
export function queueSong(song: Song): Promise<SongResult> {
  startDownloadQueue();
  const { items } = store.getState();
  if (items[song.id]) return Promise.resolve('saved');
  const result = new Promise<SongResult>((resolve) => waiters.set(song.id, [...(waiters.get(song.id) ?? []), resolve]));
  if (store.getState().hold === 'storage') store.setState({ hold: null });
  enqueue([song], true);
  return result;
}

/** Download several songs, each by itself (not as a list that is kept). How many were not on the device yet. */
export function queueSongs(songs: readonly Song[]): number {
  startDownloadQueue();
  const missing = songs.filter((s) => !store.getState().items[s.id]);
  if (store.getState().hold === 'storage') store.setState({ hold: null });
  enqueue(missing, true);
  return missing.length;
}

/** Take one song off the device, or out of the queue. A downloaded list that holds it does not fetch it again. */
export async function dropSong(id: string): Promise<void> {
  leaveQueue(id);
  answer(id, 'unknown');
  store.setState((s) => ({
    lists: Object.fromEntries(Object.entries(s.lists).map(([k, l]) => [k, l.ids.includes(id) && !l.without.includes(id) ? { ...l, without: [...l.without, id] } : l])),
  }));
  await removeDownload(id);
  void pruneArt();
}

export interface ListToKeep {
  key: string;
  title: string;
  path: string;
  images: ImageVariant[];
  songs: readonly Song[];
  page?: Album | Playlist;
}

const withoutSongs = (page: Album | Playlist): DownloadList['page'] => {
  const copy: Partial<Album> | Partial<Playlist> = { ...page };
  delete copy.songs;
  return copy as DownloadList['page'];
};

/** Download a playlist or an album, and keep it downloaded. Asking again retries what is missing. */
export function downloadList(list: ListToKeep): void {
  startDownloadQueue();
  const { key, title, path, images, songs, page } = list;
  store.setState((s) => ({
    hold: null,
    lists: {
      ...s.lists,
      [key]: { key, title, path, images, ids: [...new Set(songs.map((x) => x.id))], without: [], addedAt: s.lists[key]?.addedAt ?? Date.now(), ...(page ? { page: withoutSongs(page) } : {}) },
    },
  }));
  void saveArt(images);
  enqueue(songs);
}

/** The list changed (a song added, one taken out): bring the device in line. */
export function syncList(list: ListToKeep): void {
  const had = store.getState().lists[list.key];
  // An empty list is more often a sign-out or a page that did not load than a wish to delete everything.
  if (!had || !list.songs.length) return;
  const ids = [...new Set(list.songs.map((s) => s.id))];
  const same = ids.length === had.ids.length && ids.every((id, i) => id === had.ids[i]);
  if (same && had.title === list.title) return;
  const before = new Set(had.ids);
  const now = new Set(ids);
  store.setState((s) => ({
    lists: { ...s.lists, [list.key]: { ...had, title: list.title, path: list.path, images: list.images.length ? list.images : had.images, ids, without: had.without.filter((id) => now.has(id)), ...(list.page ? { page: withoutSongs(list.page) } : {}) } },
  }));
  const added = list.songs.filter((s) => !before.has(s.id));
  if (added.length) enqueue(added);
  void release(had.ids.filter((id) => !now.has(id)));
}

/** Songs a list let go of: off the device, unless something else keeps them. */
async function release(ids: readonly string[]): Promise<void> {
  const going = ids.filter((id) => !wanted(id));
  if (!going.length) return;
  const gone = new Set(going);
  store.setState((s) => ({ pending: s.pending.filter((p) => p.single || !gone.has(p.song.id)) }));
  for (const id of going) if (store.getState().items[id]?.byList) await removeDownload(id);
  void pruneArt();
}

/** Remove a downloaded list from the device. */
export async function removeList(key: string): Promise<void> {
  const list = store.getState().lists[key];
  if (!list) return;
  store.setState((s) => ({ lists: Object.fromEntries(Object.entries(s.lists).filter(([k]) => k !== key)) }));
  await release(list.ids);
}

/** Everything off the device, the queue too. */
export async function removeEverything(): Promise<void> {
  store.setState({ lists: {}, pending: [], failed: {}, hold: null });
  for (const id of Object.keys(store.getState().items)) await removeDownload(id);
  void pruneArt();
}

/** Try what gave up once more. */
export function retryDownloads(): void {
  tries.clear();
  store.setState({ failed: {}, hold: null });
  startDownloadQueue();
  pump();
}

/** The listener's own lists follow the library. */
function followLibrary(): void {
  const { collections, favorites, trash } = useLibraryStore.getState();
  for (const list of Object.values(store.getState().lists)) {
    if (list.key === 'liked') syncList({ ...list, songs: favorites, page: undefined });
    else if (list.key.startsWith('collection:')) {
      const id = list.key.slice('collection:'.length);
      const c = collections.find((x) => x.id === id);
      if (c) syncList({ ...list, title: c.name, songs: c.songs, page: undefined });
      // Deleted for good, not waiting in Recently deleted (and not a library that is empty for the moment).
      else if (collections.length && !trash.some((t) => t.collection.id === id)) void removeList(list.key);
    }
  }
}

/** Something new is waiting. */
export function wakeDownloads(): void {
  startDownloadQueue();
  pump();
}

let started = false;
/** Pick up where the last session stopped, and keep going. Safe to call again. */
export function startDownloadQueue(): void {
  if (started) return;
  started = true;
  subscribeNetwork(pump);
  (navigator as { connection?: EventTarget }).connection?.addEventListener?.('change', pump);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') pump();
  });
  useSettingsStore.subscribe((now, before) => {
    if (now.downloadWifiOnly !== before.downloadWifiOnly) pump();
  });
  let settle: ReturnType<typeof setTimeout> | undefined;
  useLibraryStore.subscribe((now, before) => {
    if (now.collections === before.collections && now.favorites === before.favorites) return;
    clearTimeout(settle);
    settle = setTimeout(followLibrary, 1_500);
  });
  followLibrary();
  pump();
  void backfillArt();
}

/** Songs saved before 1.38 have no cover on the device yet. */
async function backfillArt(): Promise<void> {
  for (const item of Object.values(store.getState().items)) {
    if (!isOnline() || holdNow()) return;
    await saveArt(item.song.images);
  }
}
