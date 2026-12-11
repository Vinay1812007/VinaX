import type { CandidateSource } from './types';

/**
 * 1.27 — which sources work for THIS listener.
 *
 * Every automatic pick comes from one or more candidate sources (songs like
 * the one playing, the next step out from those, an artist's deeper
 * catalogue, the same years in the same language…). Listeners differ: one
 * finishes everything from an artist's back catalogue and skips the wider
 * steps, another the reverse. This module keeps, per source, how often its
 * picks were heard through (a success) or skipped early (a miss), and turns
 * that into a small lift or cut for the scorer.
 *
 * It is a Thompson-sampling bandit: each source's lift is DRAWN from what is
 * known about it, so a source with little evidence still gets tried now and
 * then, and one with a lot of evidence settles near its real rate. Counts
 * fade (half-life ARM_HALF_LIFE_MS), so a change of habit is followed.
 *
 * On the device only: one small localStorage row, never sent anywhere.
 */

export const ARMS_KEY = 'vinax.recs.arms.v1';
/** The most a source's record can move its score, up or down. */
export const ARM_RANGE = 0.08;
/** Evidence fades by half in this long. */
export const ARM_HALF_LIFE_MS = 30 * 86_400_000;
/** Every source starts as if it had this many successes and misses: unknown, not bad. */
const PRIOR = 2;
/** A source's faded counts are capped, so an old habit can still be unlearned. */
const COUNT_CAP = 60;

interface Arm {
  /** Faded successes and misses. */
  s: number;
  m: number;
  /** When they were last faded. */
  at: number;
}

type Arms = Partial<Record<CandidateSource, Arm>>;

function read(): Arms {
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(ARMS_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Arms = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      const a = v as Partial<Arm> | null;
      if (!a || typeof a.s !== 'number' || typeof a.m !== 'number' || typeof a.at !== 'number') continue;
      if (!Number.isFinite(a.s) || !Number.isFinite(a.m) || a.s < 0 || a.m < 0) continue;
      out[k as CandidateSource] = { s: Math.min(a.s, COUNT_CAP), m: Math.min(a.m, COUNT_CAP), at: a.at };
    }
    return out;
  } catch {
    return {};
  }
}

function write(arms: Arms): void {
  try {
    localStorage.setItem(ARMS_KEY, JSON.stringify(arms));
  } catch {
    /* the record is optional: without storage every source stays at its prior */
  }
}

function faded(arm: Arm, now: number): Arm {
  const f = Math.pow(0.5, Math.max(0, now - arm.at) / ARM_HALF_LIFE_MS);
  return { s: arm.s * f, m: arm.m * f, at: now };
}

/** An automatic pick ended: every source that found it shares the verdict. */
export function recordArmOutcome(sources: readonly CandidateSource[], outcome: 'success' | 'miss', now = Date.now()): void {
  if (!sources.length) return;
  const arms = read();
  // A song three sources agreed on is weaker evidence about each of them.
  const share = 1 / Math.sqrt(sources.length);
  for (const source of new Set(sources)) {
    const arm = faded(arms[source] ?? { s: 0, m: 0, at: now }, now);
    if (outcome === 'success') arm.s = Math.min(COUNT_CAP, arm.s + share);
    else arm.m = Math.min(COUNT_CAP, arm.m + share);
    arms[source] = arm;
  }
  write(arms);
}

/** A standard normal draw from a uniform source (Box–Muller). */
function gauss(rand: () => number): number {
  const u = Math.max(1e-9, rand());
  const v = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/**
 * One draw per source: its lift for this plan, in −ARM_RANGE…+ARM_RANGE.
 * The draw is a normal approximation of the source's Beta record, which is
 * close enough from the prior up and needs no gamma sampler. `rand` is the
 * plan's own seeded generator, so a plan is repeatable.
 */
export function armLifts(rand: () => number, now = Date.now()): Partial<Record<CandidateSource, number>> {
  const out: Partial<Record<CandidateSource, number>> = {};
  for (const [source, raw] of Object.entries(read()) as Array<[CandidateSource, Arm]>) {
    const arm = faded(raw, now);
    const a = arm.s + PRIOR;
    const b = arm.m + PRIOR;
    const mean = a / (a + b);
    const sd = Math.sqrt((a * b) / ((a + b) * (a + b) * (a + b + 1)));
    const draw = Math.min(1, Math.max(0, mean + sd * gauss(rand)));
    out[source] = (draw - 0.5) * 2 * ARM_RANGE;
  }
  return out;
}

/** What is known per source, for the debug panel and tests: the mean rate and how much evidence stands behind it. */
export function armStats(now = Date.now()): Array<{ source: CandidateSource; rate: number; evidence: number }> {
  return (Object.entries(read()) as Array<[CandidateSource, Arm]>)
    .map(([source, raw]) => {
      const arm = faded(raw, now);
      return { source, rate: (arm.s + PRIOR) / (arm.s + arm.m + 2 * PRIOR), evidence: arm.s + arm.m };
    })
    .sort((x, y) => y.rate - x.rate);
}

export function resetArms(): void {
  try {
    localStorage.removeItem(ARMS_KEY);
  } catch {
    /* nothing to clear */
  }
}
