/**
 * Aurora motion (1.23): `motion` (formerly Framer Motion) through LazyMotion.
 * Use `m.*` from 'motion/react-m' plus these presets and primitives; never
 * the full `motion.*` component (LazyMotion strict throws on it).
 */
export { MotionProvider } from './MotionProvider';
export { useReducedMotionPref } from './useReducedMotionPref';
export { SPRING, EASE, TWEEN, PRESS_SCALE, STAGGER_STEP, STAGGER_MAX, staggerDelay, rise, lift, pop, sheet, fade } from './presets';
export { Reveal, Stagger, StaggerItem, Pressable, Presence, CountUp } from './primitives';
