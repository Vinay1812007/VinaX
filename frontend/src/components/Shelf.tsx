import { Children, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { SectionHeader } from './SectionHeader';
import { scrollBehavior } from '@/utils/motion';
import { ChevronDownIcon } from './Icons';
import { IconButton } from './IconButton';
import * as m from 'motion/react-m';
import { lift } from '@/motion/presets';
import { useReducedMotionPref } from '@/motion/useReducedMotionPref';

interface Props {
  title: string;
  /** Explainability tag — why this shelf exists. */
  explanation?: string;
  seeAllTo?: string;
  action?: ReactNode;
  children: ReactNode;
  /** rail: a row that scrolls sideways; grid: a wrapping grid (from 1024px). */
  layout?: 'rail' | 'grid';
}

/**
 * 1.35.7 — the prev / next buttons only show where a fine pointer is
 * (shell.css .vx-shelf-pager), so only there is the rail measured. Reading
 * scrollWidth / scrollLeft forces a layout; every shelf did it on mount and on
 * every sideways scroll, which was the largest single cost of scrolling Home
 * on phones (a shelf mounts as it scrolls near).
 */
function hasFinePointer(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    && window.matchMedia('(any-hover: hover) and (any-pointer: fine)').matches;
}

export function Shelf({ title, explanation, seeAllTo, action, children, layout = 'rail' }: Props) {
  // Mouse paging: a horizontal rail has no mouse affordance without a
  // trackpad or shift+wheel, so wherever a fine pointer is present (any
  // width, a touch laptop too) the header carries prev / next. Touch swipes.
  const railRef = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ atStart: true, atEnd: true });
  const measure = useCallback(() => {
    const el = railRef.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    const atStart = el.scrollLeft <= 1;
    const atEnd = el.scrollLeft >= max - 1;
    setEdges((prev) => (prev.atStart === atStart && prev.atEnd === atEnd ? prev : { atStart, atEnd }));
  }, []);
  const count = Children.count(children);
  useEffect(() => {
    const el = railRef.current;
    if (!el || !hasFinePointer()) return;
    // At most one measure a frame, read after the browser's own layout.
    let frame = 0;
    let pending = false;
    const soon = () => {
      if (pending) return;
      pending = true;
      frame = requestAnimationFrame(() => { pending = false; measure(); });
    };
    el.addEventListener('scroll', soon, { passive: true });
    window.addEventListener('resize', soon);
    // The observer's first report (after layout) is the first measure.
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(soon);
    if (ro) ro.observe(el);
    else soon();
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener('scroll', soon);
      window.removeEventListener('resize', soon);
      ro?.disconnect();
    };
    // `count`: cards arriving change scrollWidth without resizing the rail.
  }, [measure, count, layout]);
  const page = (dir: -1 | 1): void => {
    const el = railRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: scrollBehavior() });
  };
  const scrollable = !(edges.atStart && edges.atEnd);
  const reduced = useReducedMotionPref();

  return (
    // pointerenter re-measures: the section is content-visibility:auto, so a
    // shelf that was skipped at mount reports no overflow until it is rendered.
    // 1.23 Aurora — the shelf slides up 10px as it first scrolls into view
    // (Motion, slide only: no fade, so a shelf on the first screen shows at
    // once and never holds back the page's largest paint).
    <m.section
      className="vx-shelf cv-auto"
      onPointerEnter={hasFinePointer() ? measure : undefined}
      variants={lift}
      initial={reduced ? false : 'hidden'}
      whileInView="shown"
      viewport={{ once: true, margin: '0px 0px -6% 0px' }}
    >
      <SectionHeader title={title} explanation={explanation} seeAllTo={seeAllTo} action={<>
        {scrollable && <div className="vx-shelf-pager items-center">
          <IconButton size="sm" className="vx-shelf-nav" label={`Scroll ${title} back`} onClick={() => page(-1)} disabled={edges.atStart}><ChevronDownIcon className="w-5 h-5 rotate-90" /></IconButton>
          <IconButton size="sm" className="vx-shelf-nav ml-2" label={`Scroll ${title} forward`} onClick={() => page(1)} disabled={edges.atEnd}><ChevronDownIcon className="w-5 h-5 -rotate-90" /></IconButton>
        </div>}
        {action}
      </>} />
      <div ref={railRef} className={`vx-media-rail ${layout === 'grid' ? 'vx-media-grid' : ''}`}>{children}</div>
    </m.section>
  );
}
