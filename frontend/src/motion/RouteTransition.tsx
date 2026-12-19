import { useEffect, useRef, type ReactNode } from 'react';
import * as m from 'motion/react-m';
import { useNavigationType } from 'react-router-dom';
import { route, type RouteCustom } from './presets';
import { useMotionTokens } from './useMotionTokens';
import { useReducedMotionPref } from './useReducedMotionPref';

/**
 * Route changes: the new page slides a short way in the direction of travel
 * (forward on a link, back on the back button). Travel is shorter on compact
 * and nothing moves under reduced motion. `routeKey` decides what counts as a
 * new page.
 *
 * 1.35.9 — the old page goes at once. It used to fade out over the new one
 * (AnimatePresence, popLayout), and on quick changes (back to a page still
 * leaving, two taps in a row) the leaving page could stay stuck half-faded
 * over the new one while the address bar moved on, on phones and PCs. With
 * one keyed wrapper there is never more than one page on screen.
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
    <m.div key={routeKey} className={className} custom={custom} variants={route} initial={first.current ? false : 'hidden'} animate="shown">
      {children}
    </m.div>
  );
}
