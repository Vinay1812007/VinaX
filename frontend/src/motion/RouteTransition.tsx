import type { ReactNode } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { useNavigationType } from 'react-router-dom';
import { route, type RouteCustom } from './presets';
import { useMotionTokens } from './useMotionTokens';
import { useReducedMotionPref } from './useReducedMotionPref';

/**
 * Route changes: the page slides a short way in the direction of travel
 * (forward on a link, back on the back button) and the old one fades out
 * quickly over it. Travel is shorter on compact and nothing moves under
 * reduced motion. `routeKey` decides what counts as a new page.
 */
export function RouteTransition({ routeKey, className, children }: { routeKey: string; className?: string; children: ReactNode }) {
  const nav = useNavigationType();
  const tokens = useMotionTokens();
  const reduced = useReducedMotionPref();
  const custom: RouteCustom = { dir: nav === 'POP' ? -1 : 1, d: tokens.distance.route };
  return (
    <AnimatePresence initial={false} mode="popLayout" custom={custom}>
      <m.div key={routeKey} className={className} custom={custom} variants={route} initial={reduced ? false : 'hidden'} animate="shown" exit={reduced ? undefined : 'gone'}>
        {children}
      </m.div>
    </AnimatePresence>
  );
}
