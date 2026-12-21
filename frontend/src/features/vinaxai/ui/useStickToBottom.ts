/**
 * VinaX AI — keep a scroller at its end while content grows (a reply or code
 * being written), until the person scrolls up; scrolling back to the end
 * follows again. Shared by the conversation and the artifact code view.
 */
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { scrollBehavior } from '@/utils/motion';

const NEAR_BOTTOM = 80;

export function useStickToBottom(dep: unknown, active = true): { ref: (el: HTMLDivElement | null) => void; atBottom: boolean; toBottom: (smooth?: boolean) => void } {
  const el = useRef<HTMLDivElement | null>(null);
  const pinned = useRef(true);
  // `active` false: never moves the view (a finished file opens at its top); turning on follows again.
  const live = useRef(active);
  useLayoutEffect(() => {
    if (active && !live.current) pinned.current = true;
    live.current = active;
  }, [active]);
  const [atBottom, setAtBottom] = useState(true);
  const onScroll = useCallback(() => {
    const s = el.current;
    if (!s) return;
    const near = s.scrollHeight - s.scrollTop - s.clientHeight < NEAR_BOTTOM;
    pinned.current = near;
    setAtBottom(near);
  }, []);
  // The scroller shrinking (an on-screen keyboard opening) keeps a pinned view at its end.
  const resize = useRef<ResizeObserver | null>(null);
  const ref = useCallback((node: HTMLDivElement | null) => {
    el.current?.removeEventListener('scroll', onScroll);
    resize.current?.disconnect();
    el.current = node;
    if (!node) return;
    node.addEventListener('scroll', onScroll, { passive: true });
    if (typeof ResizeObserver !== 'undefined') {
      resize.current = new ResizeObserver(() => { if (pinned.current && live.current) node.scrollTop = node.scrollHeight; });
      resize.current.observe(node);
    }
  }, [onScroll]);
  useLayoutEffect(() => {
    const s = el.current;
    if (s && pinned.current && active) s.scrollTop = s.scrollHeight;
  }, [dep, active]);
  const toBottom = useCallback((smooth = true) => {
    const s = el.current;
    pinned.current = true;
    setAtBottom(true);
    if (s) s.scrollTo({ top: s.scrollHeight, behavior: smooth ? scrollBehavior() : 'auto' });
  }, []);
  return { ref, atBottom, toBottom };
}
