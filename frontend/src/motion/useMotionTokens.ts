import { useMemo } from 'react';
import { useLayoutClass } from '@/hooks/useLayoutClass';
import { motionSet, type MotionSet } from './tokens';
import { useReducedMotionPref } from './useReducedMotionPref';

/**
 * The motion tokens for here and now: sized for the layout class (shorter
 * staggers and no parallax on compact), and stripped of travel under reduced
 * motion (the OS or Settings).
 */
export function useMotionTokens(): MotionSet {
  const layout = useLayoutClass();
  const reduced = useReducedMotionPref();
  return useMemo(() => motionSet({ layout, reduced }), [layout, reduced]);
}
