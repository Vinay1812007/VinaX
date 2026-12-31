/**
 * Circuit breaker: a service that is down is left alone for a moment, so its
 * callers get their answer at once (a saved copy, a retry later, an honest
 * "unavailable") instead of each waiting out the full deadline.
 *
 *   closed     calls go through
 *   open       after `failures` in a row: every call is refused for `openMs`
 *   half-open  then ONE call is let through; its result closes or opens it again
 *
 * Only failures that say "the service is down" belong here (no connection, a
 * deadline, 502/503/504), never an answer about the request itself. Two rules
 * keep one bad moment from looking like an outage:
 *   - calls that failed together count once (a console page asks ten things at
 *     a time), and so does a burst of quick refusals: a blip is not an outage;
 *   - a failure is ignored when any other call succeeded after it began: one
 *     slow query among fast ones is a slow query.
 */
export interface Breaker {
  /** May a call go out now? Claims the single trial call when half-open. */
  allows(): boolean;
  succeeded(): void;
  /** `startedAt`: when the failed call began. */
  failed(startedAt: number): void;
  readonly state: 'closed' | 'open' | 'half-open';
}

export interface BreakerOptions { failures?: number; openMs?: number; now?: () => number }

/** A trial call that never reported back stops counting after this long. */
const TRIAL_MS = 30_000;
/** A failure counts when its call began at least this long after the last counted failure. */
const APART_MS = 500;

export function createBreaker(name: string, { failures = 3, openMs = 10_000, now = Date.now }: BreakerOptions = {}): Breaker {
  let inARow = 0;
  let openUntil = 0;
  let trialAt = 0;
  let lastSuccess = -Infinity;
  let lastFailure = -Infinity;
  return {
    allows() {
      if (!openUntil) return true;
      const t = now();
      if (t < openUntil || (trialAt && t - trialAt < TRIAL_MS)) return false;
      trialAt = t;
      return true;
    },
    succeeded() {
      if (openUntil) console.log(`[breaker] ${name}: answering again`);
      inARow = 0;
      openUntil = 0;
      trialAt = 0;
      lastSuccess = now();
      lastFailure = -Infinity;
    },
    failed(startedAt) {
      if (lastSuccess >= startedAt) return;
      const wasTrial = trialAt > 0;
      if (!wasTrial && startedAt < lastFailure + APART_MS) return;
      lastFailure = now();
      inARow += 1;
      trialAt = 0;
      if (!wasTrial && inARow < failures) return;
      if (!openUntil) console.warn(`[breaker] ${name}: ${inARow} failures in a row, resting it for ${openMs / 1000} s at a time`);
      openUntil = now() + openMs;
    },
    get state() {
      if (!openUntil) return 'closed';
      return now() < openUntil ? 'open' : 'half-open';
    },
  };
}

const breakers = new Map<string, Breaker>();

/** The breaker of one service, shared by everything in this process that calls it. */
export function breakerFor(name: string, options?: BreakerOptions): Breaker {
  let b = breakers.get(name);
  if (!b) breakers.set(name, (b = createBreaker(name, options)));
  return b;
}

/** Tests only. */
export function resetBreakers(): void {
  breakers.clear();
}

/** A status that means the service itself is not answering. */
export const isDownStatus = (status: number): boolean => status === 502 || status === 503 || status === 504;
