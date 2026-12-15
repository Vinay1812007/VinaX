/**
 * Motion tokens: the only place an animation number lives. Components pick a
 * named spring, duration, ease, distance or stagger from here (through
 * presets.ts or useMotionTokens), never an inline number; motion.test.tsx
 * fails on a spring or duration literal outside src/motion.
 *
 * Springs are written as visualDuration + bounce: the time the move LOOKS
 * done, and how much it overshoots. That keeps them comparable with the CSS
 * duration tokens (tokens.css --dur-*, utils/motion.ts DURATION).
 *
 * Rules (README.md › Design system › Motion): transform and opacity only,
 * plus layout animations; exits about 65% of the entrance; nothing loops on
 * its own; everything is interruptible (springs pick up the current velocity).
 */
import type { LayoutClass } from '@/constants/layout';
import { DURATION } from '@/utils/motion';

type Spring = { type: 'spring'; visualDuration: number; bounce: number };
const spring = (visualDuration: number, bounce: number): Spring => ({ type: 'spring', visualDuration, bounce });

export type SpringName = 'snappy' | 'smooth' | 'gentle' | 'bouncy' | 'sheet' | 'layout' | 'scroll';
export type EaseName = 'standard' | 'enter' | 'exit';

export interface MotionSet {
  /**
   * Three springs, reused everywhere (2026-12-15 liquid glass brief):
   *   snappy — presses, toggles, the active pill, icon morphs;
   *   smooth — sheets, drawers, pages, shared elements (mini player → Now
   *            Playing, tile → album), popovers;
   *   gentle — the slow, soft moves: parallax, lyrics following the song,
   *            ambient changes.
   * The older names are the same three by job: bouncy = snappy, sheet and
   * layout = smooth, scroll = gentle.
   */
  spring: Record<SpringName, Spring>;
  /** Seconds, mirroring the CSS --dur-* tokens. */
  duration: { instant: number; quick: number; base: number; slow: number; page: number };
  ease: Record<EaseName, readonly [number, number, number, number]>;
  /** Pixels things travel: a route change, a rise into view, a popover's lift. */
  distance: { route: number; rise: number; pop: number };
  /** Scale a pressed control sinks to. */
  press: number;
  /** Seconds between items, and the item after which the rest show at once. */
  stagger: { step: number; max: number };
  /** Share of scroll that artwork travels on album, artist and playlist pages (0 = none). */
  parallax: number;
}

const s = (ms: number): number => ms / 1000;

export const DEFAULT_MOTION: MotionSet = {
  spring: (() => {
    const snappy = spring(0.22, 0.28);
    const smooth = spring(0.4, 0.14);
    const gentle = spring(0.6, 0.06);
    return { snappy, smooth, gentle, bouncy: snappy, sheet: smooth, layout: smooth, scroll: gentle };
  })(),
  duration: {
    instant: s(DURATION.instant),
    quick: s(DURATION.quick),
    base: s(DURATION.base),
    slow: s(DURATION.slow),
    page: s(DURATION.page),
  },
  ease: {
    standard: [0.2, 0, 0, 1],
    enter: [0.05, 0.7, 0.1, 1],
    exit: [0.3, 0, 0.8, 0.15],
  },
  distance: { route: 14, rise: 10, pop: 6 },
  press: 0.97,
  stagger: { step: 0.04, max: 8 },
  parallax: 0.3,
};

/**
 * What a layout class changes. Compact screens are small and busy: shorter
 * staggers, less travel, no parallax (it fights the thumb). Large screens
 * have room for a little more.
 */
const BY_CLASS: Record<LayoutClass, (set: MotionSet) => Partial<MotionSet>> = {
  compact: (t) => ({ stagger: { step: t.stagger.step * 0.6, max: 4 }, distance: { ...t.distance, route: t.distance.route * 0.6 }, parallax: 0 }),
  medium: (t) => ({ stagger: { step: t.stagger.step * 0.8, max: 6 }, parallax: t.parallax * 0.6 }),
  expanded: () => ({}),
  large: () => ({}),
};

/** Reduced motion: no travel, no stagger, no parallax; springs settle at once. */
const REDUCED: Partial<MotionSet> = {
  distance: { route: 0, rise: 0, pop: 0 },
  stagger: { step: 0, max: 0 },
  parallax: 0,
  press: 1,
};

export function motionSet(opts: { layout?: LayoutClass; reduced?: boolean } = {}): MotionSet {
  const sized = { ...DEFAULT_MOTION, ...BY_CLASS[opts.layout ?? 'expanded'](DEFAULT_MOTION) };
  return opts.reduced ? { ...sized, ...REDUCED } : sized;
}

/** A tween on a duration token and an ease token. */
export function tween(set: MotionSet, duration: keyof MotionSet['duration'], ease: EaseName = 'standard'): { duration: number; ease: MotionSet['ease'][EaseName] } {
  return { duration: set.duration[duration], ease: set.ease[ease] };
}

/** Delay (seconds) for item `index` of a staggered reveal. */
export function staggerDelay(index: number, set: Pick<MotionSet, 'stagger'> = DEFAULT_MOTION): number {
  return Math.min(Math.max(0, index), set.stagger.max) * set.stagger.step;
}
