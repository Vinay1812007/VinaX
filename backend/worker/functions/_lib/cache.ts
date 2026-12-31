/**
 * The shared answer cache (binding CACHE, server/cache.ts: Redis, or this
 * process's memory without one). Used for catalogue answers, which are public
 * and the same for everybody: never put anything about a person in it.
 *
 * An answer is kept past its freshness: while the source is down, an older
 * answer is better than none ("stale").
 */
export interface AnswerCache {
  /** Never rejects; null when it is not there (or the cache is not). */
  get(key: string): Promise<string | null>;
  /** Never rejects. */
  set(key: string, value: string, ttlSec: number): Promise<void>;
}

interface Kept { until: number; cacheControl: string; source: string | null; body: string }

/** How long an answer stays usable for when the source is down. */
export const STALE_SEC = 6 * 3600;
/** Bigger answers are passed on, not kept. */
const MAX_BODY = 512 * 1024;

const inFlight = new Map<string, Promise<Response>>();

/** Seconds a shared cache may keep an answer (`s-maxage`); 0 = not at all. */
export function sharedSeconds(res: Response): number {
  const cc = res.headers.get('cache-control') ?? '';
  if (res.status !== 200 || /no-store|private/i.test(cc)) return 0;
  return Number(/s-maxage=(\d+)/i.exec(cc)?.[1] ?? 0);
}

const answerOf = (k: Kept, state: 'hit' | 'stale'): Response =>
  new Response(k.body, {
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': state === 'hit' ? k.cacheControl : 'public, max-age=30',
      'access-control-allow-origin': '*',
      ...(k.source ? { 'x-vinax-source': k.source } : {}),
      'x-vinax-cache': state,
    },
  });

/**
 * `make`'s JSON answer through the cache: a fresh copy, or a new answer (one
 * at a time per key, however many ask), or, when that fails, the old copy.
 * `secondsFor` may shorten how long an answer counts as fresh.
 */
export async function cachedJson(cache: AnswerCache | undefined, key: string, make: () => Promise<Response>, secondsFor?: (res: Response, seconds: number) => Promise<number>, now: () => number = Date.now): Promise<Response> {
  if (!cache) return make();
  let kept: Kept | null = null;
  try {
    kept = JSON.parse((await cache.get(key)) ?? 'null') as Kept | null;
  } catch { /* unreadable: made again */ }
  if (kept && kept.until > now()) return answerOf(kept, 'hit');

  let running = inFlight.get(key);
  if (!running) {
    running = (async () => {
      const res = await make();
      let seconds = sharedSeconds(res);
      if (!seconds) return res;
      if (secondsFor) seconds = await secondsFor(res, seconds);
      const body = await res.clone().text();
      if (seconds > 0 && body.length <= MAX_BODY) {
        const value: Kept = { until: now() + seconds * 1000, cacheControl: res.headers.get('cache-control') ?? '', source: res.headers.get('x-vinax-source'), body };
        await cache.set(key, JSON.stringify(value), seconds + STALE_SEC);
      }
      return res;
    })().finally(() => inFlight.delete(key));
    inFlight.set(key, running);
  }
  const res = (await running).clone();
  return res.status >= 500 && kept ? answerOf(kept, 'stale') : res;
}
