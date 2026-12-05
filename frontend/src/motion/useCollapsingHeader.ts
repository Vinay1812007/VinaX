import { useLayoutEffect, useState, type RefObject } from 'react';
import { useScroll, useTransform, type MotionValue } from 'motion/react';
import { useMotionTokens } from './useMotionTokens';

/**
 * Scroll-linked header for album, artist and playlist pages. Reads the
 * page scroller (<main id="main-content">) and returns motion values to bind
 * with `style` on `m.*` elements:
 *
 *   progress    0 → 1 over `range` px of scroll
 *   artY        artwork parallax (none on compact or under reduced motion)
 *   artScale    the artwork shrinks a little as it leaves
 *   barOpacity  the compact title bar fades in near the end
 *
 * Transform and opacity only, so it stays on the compositor.
 */
export function useCollapsingHeader(range = 240): { progress: MotionValue<number>; artY: MotionValue<number>; artScale: MotionValue<number>; barOpacity: MotionValue<number> } {
  const tokens = useMotionTokens();
  // The scroller is handed to Motion only once it is really there: a
  // container ref that is still empty makes useScroll throw (in development
  // and tests) and follow nothing. Without the app frame (a test, a page
  // rendered on its own) the header simply follows the window.
  const [container, setContainer] = useState<RefObject<HTMLElement | null> | undefined>(undefined);
  useLayoutEffect(() => {
    const main = document.getElementById('main-content');
    if (main) setContainer({ current: main });
  }, []);
  const { scrollY } = useScroll(container ? { container } : {});
  const progress = useTransform(scrollY, [0, range], [0, 1], { clamp: true });
  const artY = useTransform(scrollY, (v) => Math.min(Math.max(v, 0), range) * tokens.parallax);
  const artScale = useTransform(progress, [0, 1], [1, tokens.parallax ? 0.92 : 1]);
  const barOpacity = useTransform(progress, [0.6, 1], [0, 1]);
  return { progress, artY, artScale, barOpacity };
}
