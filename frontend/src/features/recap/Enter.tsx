import type { ComponentPropsWithoutRef } from 'react';
import * as m from 'motion/react-m';
import { STORY, type BurstSpot, type StoryMove } from '@/motion/story';
import { useReducedMotionPref } from '@/motion/useReducedMotionPref';

const TAGS = { div: m.div, li: m.li, p: m.p, h2: m.h2, span: m.span } as const;

type EnterProps = Omit<ComponentPropsWithoutRef<typeof m.div>, 'slot' | 'custom' | 'variants' | 'initial' | 'animate'> & {
  as?: keyof typeof TAGS;
  move?: StoryMove;
  /** The beat it arrives on; a landing spot for `burst`. */
  slot?: number | BurstSpot;
};

/** One piece of a recap screen, arriving on its beat (motion/story.ts). In place at once with reduced motion. */
export function Enter({ as = 'div', move = 'rise', slot = 0, ...rest }: EnterProps) {
  const reduced = useReducedMotionPref();
  const Tag = TAGS[as] as typeof m.div;
  return <Tag variants={STORY[move]} custom={slot} initial={reduced ? false : 'hidden'} animate="shown" {...rest} />;
}
