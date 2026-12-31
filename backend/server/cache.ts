/**
 * The shared answer cache behind worker/functions/_lib/cache.ts: Redis when
 * REDIS_URL is set (server/deploy/setup-redis.sh puts one on this machine), so
 * every server process shares one copy and a restart keeps it; otherwise, and
 * whenever Redis does not answer, this process's own memory.
 *
 * A cache must never make anything slower or break it: Redis gets 250 ms, is
 * not waited for while it reconnects, and no error leaves this file.
 */
import { createClient } from '@redis/client';
import type { AnswerCache } from '../worker/functions/_lib/cache';

const REDIS_MS = 250;
const MEMORY_BYTES = 24 * 1024 * 1024;

export interface ServerCache extends AnswerCache {
  /** Which one answers right now (shown on /__health). */
  kind(): 'redis' | 'memory';
  close(): void;
}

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

export function serverCache(redisUrl: string | undefined, memory: AnswerCache = memoryCache()): ServerCache {
  const url = redisUrl?.trim();
  if (!url) return { ...memory, kind: () => 'memory', close: () => undefined };

  const redis = createClient({
    url,
    keyPrefix: 'vinax:',
    disableOfflineQueue: true,
    socket: { connectTimeout: 2000, reconnectStrategy: (tries) => Math.min(500 * 2 ** Math.min(tries, 6), 30_000) },
    commandOptions: { timeout: REDIS_MS, rejectInFlight: true },
  });
  // Said once per outage, not once per attempt.
  let down = false;
  redis.on('error', (e: Error) => {
    if (!down) console.warn(`[cache] Redis is not answering (${e.message || e.name}); this process's memory is used`);
    down = true;
  });
  redis.on('ready', () => {
    console.log('[cache] Redis connected');
    down = false;
  });
  void redis.connect().catch(() => undefined);

  return {
    async get(key) {
      if (redis.isReady) {
        try {
          return await redis.get(key);
        } catch { /* memory answers */ }
      }
      return memory.get(key);
    },
    async set(key, value, ttlSec) {
      if (redis.isReady) {
        try {
          await redis.set(key, value, { expiration: { type: 'EX', value: ttlSec } });
          return;
        } catch { /* kept in memory */ }
      }
      await memory.set(key, value, ttlSec);
    },
    kind: () => (redis.isReady ? 'redis' : 'memory'),
    close: () => redis.destroy(),
  };
}
