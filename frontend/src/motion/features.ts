/**
 * Motion's feature bundle (animations, gestures, exit, drag, layout and
 * layoutId). It is loaded by MotionProvider AFTER the first render, so none
 * of it counts against the first-load budget (scripts/check-bundle-size.mjs).
 * Import it only from MotionProvider's dynamic import, never statically.
 */
import { domMax } from 'motion/react';

export default domMax;
