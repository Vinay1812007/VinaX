import { useEffect, useRef, type ReactNode } from 'react';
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
  // The first page does not move (it is the largest paint). Not AnimatePresence's
  // initial={false}: Motion hands that on through context to everything in the
  // first page, for its whole life, so nothing in it (a Recap, a Reveal) would
  // ever animate in. Only this wrapper skips its entrance.
  const first = useRef(true);
  useEffect(() => {
    first.current = false;
  }, []);
  // Reduced motion: a plain swap, never two pages on screen at once.
  if (reduced) return <div key={routeKey} className={className}>{children}</div>;
  return (
    <AnimatePresence mode="popLayout" custom={custom}>
      <m.div key={routeKey} className={className} custom={custom} variants={route} initial={first.current ? false : 'hidden'} animate="shown" exit="gone">
        {children}
      </m.div>
    </AnimatePresence>
  );
}
