import { useLayoutEffect, useRef } from 'react';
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
  const container = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    container.current = document.getElementById('main-content');
  }, []);
  const { scrollY } = useScroll({ container });
  const progress = useTransform(scrollY, [0, range], [0, 1], { clamp: true });
  const artY = useTransform(scrollY, (v) => Math.min(Math.max(v, 0), range) * tokens.parallax);
  const artScale = useTransform(progress, [0, 1], [1, tokens.parallax ? 0.92 : 1]);
  const barOpacity = useTransform(progress, [0.6, 1], [0, 1]);
  return { progress, artY, artScale, barOpacity };
}
