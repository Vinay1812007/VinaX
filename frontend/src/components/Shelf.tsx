import { Children, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { SectionHeader } from './SectionHeader';
import { scrollBehavior } from '@/utils/motion';
import { ChevronDownIcon } from './Icons';
import { IconButton } from './IconButton';
import * as m from 'motion/react-m';
import { lift, staggerDelay } from '@/motion/presets';
import { BENTO_MAX, ShelfLayoutContext, TileContext, bentoPattern, tileSize } from './bento';
import { useReducedMotionPref } from '@/motion/useReducedMotionPref';

interface Props {
  title: string;
  /** Explainability tag — why this shelf exists. */
  explanation?: string;
  seeAllTo?: string;
  action?: ReactNode;
  children: ReactNode;
  /** rail: a scrolling row; grid: a wrapping grid; bento: glass tiles in mixed sizes. Home makes its shelves bento (bento.ts). */
  layout?: 'rail' | 'grid' | 'bento';
}

export function Shelf({ title, explanation, seeAllTo, action, children, layout: asked }: Props) {
  const home = useContext(ShelfLayoutContext);
  // Home (ShelfLayoutContext) decides for every shelf on it; elsewhere the shelf's own layout.
  const layout = home ?? asked ?? 'rail';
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
    if (!el) return;
    measure();
    el.addEventListener('scroll', measure, { passive: true });
    window.addEventListener('resize', measure);
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    ro?.observe(el);
    return () => {
      el.removeEventListener('scroll', measure);
      window.removeEventListener('resize', measure);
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

  if (layout === 'bento') {
    const pattern = bentoPattern(title);
    const cells = Children.toArray(children).slice(0, BENTO_MAX);
    return (
      <m.section className="vx-shelf vx-shelf-bento cv-auto" variants={lift} initial={reduced ? false : 'hidden'} whileInView="shown" viewport={{ once: true, margin: '0px 0px -6% 0px' }}>
        <SectionHeader title={title} explanation={explanation} seeAllTo={seeAllTo} action={action} />
        <div className="vx-bento" data-pattern={pattern}>
          {cells.map((child, i) => {
            const size = tileSize(pattern, i);
            return (
              <m.div
                key={i}
                className={`vx-bento-cell is-${size}`}
                variants={lift}
                custom={staggerDelay(i)}
                initial={reduced ? false : 'hidden'}
                whileInView="shown"
                viewport={{ once: true, margin: '0px 0px -4% 0px' }}
              >
                <TileContext.Provider value={size}>{child}</TileContext.Provider>
              </m.div>
            );
          })}
        </div>
      </m.section>
    );
  }

  return (
    // pointerenter re-measures: the section is content-visibility:auto, so a
    // shelf that was skipped at mount reports no overflow until it is rendered.
    // 1.23 Aurora — the shelf slides up 10px as it first scrolls into view
    // (Motion, slide only: no fade, so a shelf on the first screen shows at
    // once and never holds back the page's largest paint).
    <m.section
      className="vx-shelf cv-auto"
      onPointerEnter={measure}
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
