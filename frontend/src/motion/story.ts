/**
 * Entrances for a full-screen story (VinaX Recap): bigger moves than the
 * app's own (presets.ts), because each screen is one moment with nothing else
 * on it. `custom` is a slot: the beat on which the piece arrives.
 *
 * Apart from presets.ts so first load never carries it.
 */
import type { Transition, Variants } from 'motion/react';
import { SPRING, STAGGER_STEP } from './presets';
import { DEFAULT_MOTION, tween } from './tokens';

/** Seconds between two slots. */
const BEAT = (STAGGER_STEP / 1000) * 3;
const on = (slot = 0): { delay: number } => ({ delay: slot * BEAT });

/** Columns leave one after another; the whole wipe is over before the first words have settled. */
const WIPE: Transition = tween(DEFAULT_MOTION, 'page', 'exit');
const WIPE_STEP = 0.035;

/** The artists' race: milliseconds from January to December. */
export const RACE_MS = 5200;
/** How fast letters and strips follow the music (share of the gap closed per frame at 60 Hz): up at once, down slowly. */
export const FOLLOW = { up: 0.45, down: 0.12 } as const;

export const STORY = {
  /** Words: up into place. */
  rise: { hidden: { opacity: 0, y: 32 }, shown: (slot?: number) => ({ opacity: 1, y: 0, transition: { ...SPRING.layout, ...on(slot) } }) },
  /** The star of the screen: springs up from small. */
  pop: { hidden: { opacity: 0, scale: 0.4, rotate: -10 }, shown: (slot?: number) => ({ opacity: 1, scale: 1, rotate: 0, transition: { ...SPRING.bouncy, ...on(slot) } }) },
  /** Rows: in from the side. */
  fly: { hidden: { opacity: 0, x: 120 }, shown: (slot?: number) => ({ opacity: 1, x: 0, transition: { ...SPRING.layout, ...on(slot) } }) },
  flyBack: { hidden: { opacity: 0, x: -120 }, shown: (slot?: number) => ({ opacity: 1, x: 0, transition: { ...SPRING.layout, ...on(slot) } }) },
  /** Bars (set the transform-origin in CSS). */
  growX: { hidden: { scaleX: 0 }, shown: (slot?: number) => ({ scaleX: 1, transition: { ...SPRING.scroll, ...on(slot) } }) },
  growY: { hidden: { scaleY: 0 }, shown: (slot?: number) => ({ scaleY: 1, transition: { ...SPRING.bouncy, ...on(slot) } }) },
  /** Strips of a picture, sliding in from above and below. */
  fall: { hidden: { opacity: 0, y: '-60%' }, shown: (slot?: number) => ({ opacity: 1, y: '0%', transition: { ...SPRING.scroll, ...on(slot) } }) },
  climb: { hidden: { opacity: 0, y: '60%' }, shown: (slot?: number) => ({ opacity: 1, y: '0%', transition: { ...SPRING.scroll, ...on(slot) } }) },
  /** The last screen's colour drawing back in columns (set the transform-origin in CSS). */
  wipe: { hidden: { scaleY: 1 }, shown: (slot?: number) => ({ scaleY: 0, transition: { ...WIPE, delay: (slot ?? 0) * WIPE_STEP } }) },
} satisfies Record<string, Variants>;

export type StoryMove = keyof typeof STORY;
