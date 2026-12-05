import type { Variants } from 'motion/react';
import { useLayoutClass } from '@/hooks/useLayoutClass';
import { pop, sheet } from './presets';

/**
 * How an overlay (menu, picker, dialog) arrives for this layout class:
 * compact gets a bottom sheet that slides up and drags down to close;
 * medium and up get a popover that scales and fades from its trigger
 * (set transform-origin to the trigger's side).
 */
export function useOverlayMotion(): { asSheet: boolean; variants: Variants; drag: 'y' | false } {
  const asSheet = useLayoutClass() === 'compact';
  return { asSheet, variants: asSheet ? sheet : pop, drag: asSheet ? 'y' : false };
}
