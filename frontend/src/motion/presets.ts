/**
 * Motion presets: ready-made transitions and variants on the motion tokens
 * (tokens.ts). Components use these, or useMotionTokens() when the feel must
 * follow the layout class or the app style; never an inline number.
 *
 * Variants share three states: `hidden` → `shown` → `gone`.
 */
import type { Transition, Variants } from 'motion/react';
import { DEFAULT_MOTION, staggerDelay as delayFor, tween, type MotionSet } from './tokens';

const T = DEFAULT_MOTION;

/** Springs by job (tokens.ts MotionSet.spring). */
export const SPRING = T.spring;

/** The CSS curves as cubic-bezier arrays (tokens.css --ease-*). */
export const EASE = T.ease;

/** Tweens on the duration tokens. Exits are quicker than entrances. */
export const TWEEN = {
  quick: tween(T, 'quick'),
  base: tween(T, 'base'),
  enter: tween(T, 'slow', 'enter'),
  exit: tween(T, 'quick', 'exit'),
} as const satisfies Record<string, Transition>;

/** How far a pressed control sinks (tokens.css --press-scale). */
export const PRESS_SCALE = T.press;

/** Stagger: ms between items, and the item after which everything shows at once. */
export const STAGGER_STEP = T.stagger.step * 1000;
export const STAGGER_MAX = T.stagger.max;

/** Delay (seconds) for item `index` of a staggered reveal. */
export function staggerDelay(index: number, set: Pick<MotionSet, 'stagger'> = T): number {
  return delayFor(index, set);
}

/**
 * A rise: up into place and in. The `custom` value is a delay in seconds
 * (Reveal's delay, StaggerItem's slot): a variant's own transition beats the
 * component's, so the delay rides here.
 */
export const rise: Variants = {
  hidden: { opacity: 0, y: T.distance.rise },
  shown: (delay: number = 0) => ({ opacity: 1, y: 0, transition: { ...TWEEN.enter, delay } }),
  gone: { opacity: 0, y: T.distance.rise * 0.6, transition: TWEEN.exit },
};

/** Slide-only rise for text an accessibility scan may read mid-move, and for first-screen content (no fade, so it never waits). */
export const lift: Variants = {
  hidden: { y: T.distance.rise },
  shown: (delay: number = 0) => ({ y: 0, transition: { ...TWEEN.enter, delay } }),
  gone: { y: T.distance.rise * 0.6, transition: TWEEN.exit },
};

/** Pop: menus, popovers, toasts. Grows from its transform-origin (set it to the trigger's side). */
export const pop: Variants = {
  hidden: { opacity: 0, scale: 0.96 },
  shown: { opacity: 1, scale: 1, transition: SPRING.snappy },
  gone: { opacity: 0, scale: 0.98, transition: TWEEN.exit },
};

/** Sheet: up from the bottom edge (compact). Drag-to-dismiss uses SPRING.sheet with the finger's velocity. */
export const sheet: Variants = {
  hidden: { y: '100%' },
  shown: { y: 0, transition: SPRING.sheet },
  gone: { y: '100%', transition: tween(T, 'base', 'exit') },
};

/** Side panel: in from the end edge (expanded right panel, medium overlays). */
export const panel: Variants = {
  hidden: { opacity: 0, x: T.distance.route * 2 },
  shown: { opacity: 1, x: 0, transition: SPRING.gentle },
  gone: { opacity: 0, x: T.distance.route, transition: TWEEN.exit },
};

/** Scrim behind sheets and dialogs; also the plain cross-fade. */
export const fade: Variants = {
  hidden: { opacity: 0 },
  shown: { opacity: 1, transition: TWEEN.base },
  gone: { opacity: 0, transition: TWEEN.exit },
};

/**
 * Route change: a short slide in the direction of travel. `custom` is
 * { dir, d }: dir +1 forward (a link, a push), -1 back; d the travel in px
 * (MotionSet.distance.route, shorter on compact, 0 under reduced motion).
 * The new page slides without fading in, so its text is readable at once
 * and it never holds back the largest paint; the old one fades out quickly.
 */
export type RouteCustom = { dir: number; d: number };
export const route: Variants = {
  hidden: ({ dir, d }: RouteCustom = { dir: 1, d: T.distance.route }) => ({ x: dir * d }),
  shown: { x: 0, opacity: 1, transition: SPRING.gentle },
  gone: ({ dir, d }: RouteCustom = { dir: 1, d: T.distance.route }) => ({ x: dir * -d * 0.5, opacity: 0, transition: TWEEN.exit }),
};

/** Icon swap (play ↔ pause, like ↔ liked): the old one shrinks out, the new one springs in. */
export const morph: Variants = {
  hidden: { opacity: 0, scale: 0.5, rotate: -30 },
  shown: { opacity: 1, scale: 1, rotate: 0, transition: SPRING.bouncy },
  gone: { opacity: 0, scale: 0.5, rotate: 30, transition: TWEEN.exit },
};
