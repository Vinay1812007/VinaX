/**
 * Aurora motion presets: the springs and tweens every `m.*` component uses.
 * Durations come from utils/motion.ts DURATION, which mirrors the --dur-*
 * CSS tokens, so script and stylesheet motion keep the same rhythm.
 *
 * Rules (README.md › Design system › Motion):
 * - animate transform and opacity only;
 * - things leave faster than they arrive;
 * - nothing loops on its own;
 * - long lists don't stagger (STAGGER_MAX caps the wait).
 */
import type { Transition, Variants } from 'motion/react';
import { DURATION } from '@/utils/motion';

const s = (ms: number): number => ms / 1000;

/** Springs by feel. `snappy`: presses, toggles, pills. `gentle`: sheets, panels, pages. `bouncy`: likes, play, celebrations. */
export const SPRING = {
  snappy: { type: 'spring', stiffness: 520, damping: 34, mass: 0.8 },
  gentle: { type: 'spring', stiffness: 260, damping: 30, mass: 1 },
  bouncy: { type: 'spring', stiffness: 420, damping: 16, mass: 0.9 },
} as const satisfies Record<string, Transition>;

/** The CSS curves as cubic-bezier arrays (tokens.css --ease-*). */
export const EASE = {
  standard: [0.2, 0, 0, 1],
  enter: [0.05, 0.7, 0.1, 1],
  exit: [0.3, 0, 0.8, 0.15],
} as const;

/** Tweens on the duration tokens. */
export const TWEEN = {
  quick: { duration: s(DURATION.quick), ease: EASE.standard },
  base: { duration: s(DURATION.base), ease: EASE.standard },
  enter: { duration: s(DURATION.slow), ease: EASE.enter },
  exit: { duration: s(DURATION.quick), ease: EASE.exit },
} as const satisfies Record<string, Transition>;

/** How far a pressed control sinks (tokens.css --press-scale). */
export const PRESS_SCALE = 0.97;

/** Stagger: ms between items, and the item after which everything shows at once. */
export const STAGGER_STEP = 40;
export const STAGGER_MAX = 8;

/** Delay (seconds) for item `index` of a staggered reveal. */
export function staggerDelay(index: number, step = STAGGER_STEP, max = STAGGER_MAX): number {
  return s(Math.min(Math.max(0, index), max) * step);
}

/**
 * A rise: 10px up and in. Exit is quicker and shorter than enter. The
 * `custom` value is a delay in seconds (Reveal's delay, StaggerItem's slot):
 * a variant's own transition beats the component's, so the delay rides here.
 */
export const rise: Variants = {
  hidden: { opacity: 0, y: 10 },
  shown: (delay: number = 0) => ({ opacity: 1, y: 0, transition: { ...TWEEN.enter, delay } }),
  gone: { opacity: 0, y: 6, transition: TWEEN.exit },
};

/** Slide-only rise for text that axe may scan mid-animation (no opacity, so contrast is always full). */
export const lift: Variants = {
  hidden: { y: 10 },
  shown: (delay: number = 0) => ({ y: 0, transition: { ...TWEEN.enter, delay } }),
  gone: { y: 6, transition: TWEEN.exit },
};

/** Pop: menus, popovers, toasts. Grows from 96%. */
export const pop: Variants = {
  hidden: { opacity: 0, scale: 0.96 },
  shown: { opacity: 1, scale: 1, transition: SPRING.snappy },
  gone: { opacity: 0, scale: 0.98, transition: TWEEN.exit },
};

/** Sheet: up from the bottom edge. */
export const sheet: Variants = {
  hidden: { y: '100%' },
  shown: { y: 0, transition: SPRING.gentle },
  gone: { y: '100%', transition: { duration: s(DURATION.base), ease: EASE.exit } },
};

/** Scrim behind sheets and dialogs. */
export const fade: Variants = {
  hidden: { opacity: 0 },
  shown: { opacity: 1, transition: TWEEN.base },
  gone: { opacity: 0, transition: TWEEN.exit },
};
