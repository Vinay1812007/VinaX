/**
 * Motion tokens: the only place an animation number lives. Components pick a
 * named spring, duration, ease, distance or stagger from here (through
 * presets.ts or useMotionTokens), never an inline number; motion.test.tsx
 * fails on a spring or duration literal outside src/motion.
 *
 * Springs are written as visualDuration + bounce: the time the move LOOKS
 * done, and how much it overshoots. That keeps them comparable with the CSS
 * duration tokens (tokens.css --dur-*, utils/motion.ts DURATION) and lets an
 * app style re-tune the feel without touching a component.
 *
 * Rules (README.md › Design system › Motion): transform and opacity only,
 * plus layout animations; exits about 65% of the entrance; nothing loops on
 * its own; everything is interruptible (springs pick up the current velocity).
 */
import type { LayoutClass } from '@/constants/layout';
import type { TemplateId } from '@/utils/theme';
import { DURATION } from '@/utils/motion';

type Spring = { type: 'spring'; visualDuration: number; bounce: number };
const spring = (visualDuration: number, bounce: number): Spring => ({ type: 'spring', visualDuration, bounce });

export type SpringName = 'snappy' | 'gentle' | 'bouncy' | 'sheet' | 'layout' | 'scroll';
export type EaseName = 'standard' | 'enter' | 'exit';

export interface MotionSet {
  /**
   * snappy: presses, toggles, the active pill. gentle: panels, pages, popovers.
   * bouncy: like, play, celebrations. sheet: sheets and the player opening.
   * layout: shared elements and the frame between layout classes.
   * scroll: lyrics and other scripted scrolls that follow a target.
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
  spring: {
    snappy: spring(0.18, 0),
    gentle: spring(0.32, 0.08),
    bouncy: spring(0.35, 0.3),
    sheet: spring(0.38, 0.05),
    layout: spring(0.4, 0.1),
    scroll: spring(0.5, 0),
  },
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

/** A style's own feel: any part of a MotionSet, springs by name. */
export type StyleMotion = Partial<Omit<MotionSet, 'spring'>> & { spring?: Partial<MotionSet['spring']> };

/**
 * An app style may bring its own feel, merged over the default. Add an
 * entry here with the style (README.md › App styles).
 */
export const STYLE_MOTION: Partial<Record<TemplateId, StyleMotion>> = {
  vinax: {},
  // Studio: quick and exact, no overshoot anywhere.
  studio: { spring: { snappy: spring(0.16, 0), gentle: spring(0.28, 0), bouncy: spring(0.3, 0.1), sheet: spring(0.34, 0) }, press: 0.98 },
  // Analog: slower and softer, like a platter coming up to speed.
  analog: { spring: { gentle: spring(0.4, 0.05), sheet: spring(0.45, 0.02), layout: spring(0.46, 0.05) } },
  // Neon: lively, a little more spring in everything.
  neon: { spring: { snappy: spring(0.18, 0.1), bouncy: spring(0.35, 0.35) }, press: 0.95 },
  // Bloom: the bounciest set.
  bloom: { spring: { snappy: spring(0.2, 0.15), gentle: spring(0.36, 0.18), bouncy: spring(0.4, 0.35), sheet: spring(0.42, 0.12) }, press: 0.94 },
  // Utsav: warm and gentle.
  utsav: { spring: { gentle: spring(0.34, 0.1), bouncy: spring(0.36, 0.25) } },
  // Christmas: soft, like snow settling.
  christmas: { spring: { gentle: spring(0.38, 0.08), sheet: spring(0.42, 0.05), bouncy: spring(0.38, 0.22) } },
};

/** The default springs as they were defined, before any style re-tuned the live ones. */
const PRISTINE_SPRINGS: Readonly<Record<SpringName, Spring>> = Object.fromEntries(
  Object.entries(DEFAULT_MOTION.spring).map(([k, v]) => [k, { ...v }]),
) as Record<SpringName, Spring>;

/**
 * Re-tune the live springs for an app style. presets.ts SPRING is
 * DEFAULT_MOTION.spring, and every variant holds those very objects, so
 * updating them in place gives every preset, primitive and component the
 * style's feel without re-rendering anything. MotionProvider calls this
 * when html[data-template] changes.
 */
export function applyStyleSprings(template: TemplateId | undefined): void {
  const own = (template && STYLE_MOTION[template]?.spring) || {};
  for (const name of Object.keys(PRISTINE_SPRINGS) as SpringName[]) {
    Object.assign(DEFAULT_MOTION.spring[name], PRISTINE_SPRINGS[name], own[name]);
  }
}

/** Reduced motion: no travel, no stagger, no parallax; springs settle at once. */
const REDUCED: Partial<MotionSet> = {
  distance: { route: 0, rise: 0, pop: 0 },
  stagger: { step: 0, max: 0 },
  parallax: 0,
  press: 1,
};

export function motionSet(opts: { template?: TemplateId; layout?: LayoutClass; reduced?: boolean } = {}): MotionSet {
  const style = (opts.template && STYLE_MOTION[opts.template]) || {};
  const base: MotionSet = { ...DEFAULT_MOTION, ...style, spring: { ...PRISTINE_SPRINGS, ...style.spring } };
  const sized = { ...base, ...BY_CLASS[opts.layout ?? 'expanded'](base) };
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
