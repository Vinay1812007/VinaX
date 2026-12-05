/**
 * Motion (formerly Framer Motion) through LazyMotion. Use `m.*` from
 * 'motion/react-m' plus these tokens, presets and primitives; never the full
 * `motion.*` component (LazyMotion strict throws on it) and never an inline
 * spring or duration (motion.test.tsx). README.md (Design system › Motion).
 *
 * App-shell code imports from the individual files, not this barrel: the
 * barrel pulls every primitive's `m` elements into whatever imports it.
 */
export { MotionProvider } from './MotionProvider';
export { useReducedMotionPref } from './useReducedMotionPref';
export { useMotionTokens } from './useMotionTokens';
export { DEFAULT_MOTION, STYLE_MOTION, motionSet, tween, type MotionSet, type SpringName } from './tokens';
export { SPRING, EASE, TWEEN, PRESS_SCALE, STAGGER_STEP, STAGGER_MAX, staggerDelay, rise, lift, pop, sheet, panel, fade, route, morph } from './presets';
export { Reveal, Stagger, StaggerItem, Pressable, IconMorph, SkeletonSwap, Presence, CountUp } from './primitives';
export { RouteTransition } from './RouteTransition';
export { useCollapsingHeader } from './useCollapsingHeader';
export { useOverlayMotion } from './overlay';
