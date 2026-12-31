/**
 * The answer cache behind worker/functions/_lib/cache.ts: this process's own
 * memory. With several server processes (balancer.ts) each keeps its own.
 */
import type { AnswerCache } from '../worker/functions/_lib/cache';

const MEMORY_BYTES = 24 * 1024 * 1024;

/** The newest-used answers, up to `maxBytes` of text (two bytes a character). */
export function memoryCache(maxBytes = MEMORY_BYTES, now: () => number = Date.now): AnswerCache {
  const map = new Map<string, { value: string; until: number }>();
  let bytes = 0;
  const sizeOf = (key: string, value: string): number => (key.length + value.length) * 2;
  const drop = (key: string): void => {
    const e = map.get(key);
    if (!e) return;
    bytes -= sizeOf(key, e.value);
    map.delete(key);
  };
  return {
    async get(key) {
      const e = map.get(key);
      if (!e) return null;
      if (e.until <= now()) {
        drop(key);
        return null;
      }
      // Used just now: last to go.
      map.delete(key);
      map.set(key, e);
      return e.value;
    },
    async set(key, value, ttlSec) {
      drop(key);
      if (sizeOf(key, value) > maxBytes) return;
      map.set(key, { value, until: now() + ttlSec * 1000 });
      bytes += sizeOf(key, value);
      for (const oldest of map.keys()) {
        if (bytes <= maxBytes) break;
        drop(oldest);
      }
    },
  };
}
