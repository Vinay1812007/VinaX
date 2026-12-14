/**
 * Entrances for a full-screen story (VinaX Recap): bigger moves than the
 * app's own (presets.ts), because each screen is one moment with nothing else
 * on it. `custom` is a slot: the beat on which the piece arrives.
 *
 * Apart from presets.ts so first load never carries it.
 */
import type { Variants } from 'motion/react';
import { SPRING, STAGGER_STEP } from './presets';

/** Seconds between two slots. */
const BEAT = (STAGGER_STEP / 1000) * 3;
const on = (slot = 0): { delay: number } => ({ delay: slot * BEAT });

export interface BurstSpot {
  /** Where it lands, as a share of the stage from its middle. */
  x: string;
  y: string;
  slot: number;
}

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
  /** A record leaving its sleeve. */
  slideOut: { hidden: { x: '0%' }, shown: (slot?: number) => ({ x: '46%', transition: { ...SPRING.scroll, ...on(slot) } }) },
  /** Out from the middle of the stage. */
  burst: {
    hidden: { opacity: 0, scale: 0.2, x: '0%', y: '0%' },
    shown: (to: BurstSpot) => ({ opacity: 1, scale: 1, x: to.x, y: to.y, transition: { ...SPRING.layout, ...on(to.slot) } }),
  },
} satisfies Record<string, Variants>;

export type StoryMove = keyof typeof STORY;
