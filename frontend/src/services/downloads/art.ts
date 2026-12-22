/**
 * 1.38 — covers of downloaded songs, so they show with no connection. One
 * picture per cover (the 500 px one) goes into the downloads' own bucket, and
 * public/sw.js answers any size of it while the device is offline. Online
 * nothing changes: covers load from the network as always.
 */
import type { ImageVariant } from '@/types';
import { bestImage } from '@/utils/images';
import { useDownloadsStore } from '@/store/downloadsStore';
import { AUDIO_CACHE } from './index';
import { savableUrl } from './hosts';

/** The cache address of a cover, the same for each of its sizes. public/sw.js builds it the same way. */
export function artKey(url: string): string | null {
  try {
    const u = new URL(url);
    return `/offline-art/${u.hostname}${u.pathname.replace(/\d+x\d+/g, 'any')}`;
  } catch {
    return null;
  }
}

const coverOf = (images: ImageVariant[]): string => (bestImage(images, 500) ?? '').replace(/^http:/, 'https:');

/** Keep a cover on the device. Best effort: a song without its cover still plays. */
export async function saveArt(images: ImageVariant[]): Promise<void> {
  const url = coverOf(images);
  const key = savableUrl(url) ? artKey(url) : null;
  if (!key || typeof caches === 'undefined') return;
  try {
    const cache = await caches.open(AUDIO_CACHE);
    if (await cache.match(key)) return;
    const res = await fetch(url, { mode: 'cors', credentials: 'omit' });
    if (!res.ok || !(res.headers.get('content-type') ?? '').startsWith('image/')) return;
    await cache.put(key, new Response(await res.blob(), { headers: { 'content-type': res.headers.get('content-type')! } }));
  } catch {
    /* no cover offline, nothing worse */
  }
}

/** Drop the covers nothing on the device uses any more. */
export async function pruneArt(): Promise<void> {
  if (typeof caches === 'undefined') return;
  try {
    const { items, lists } = useDownloadsStore.getState();
    const used = new Set([...Object.values(items).map((i) => i.song.images), ...Object.values(lists).map((l) => l.images)].map((i) => artKey(coverOf(i))));
    const cache = await caches.open(AUDIO_CACHE);
    for (const req of await cache.keys()) {
      const path = new URL(req.url).pathname;
      if (path.startsWith('/offline-art/') && !used.has(path)) await cache.delete(req);
    }
  } catch {
    /* storage blocked */
  }
}
