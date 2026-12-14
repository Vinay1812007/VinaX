import { useEffect, useLayoutEffect, useRef, useState, type HTMLAttributes, type ReactNode, type RefObject } from 'react';
import { useMotionValue, useSpring, useTransform, type MotionValue } from 'motion/react';
import * as m from 'motion/react-m';
import { SPRING } from '@/motion/presets';
import { useMotionTokens } from '@/motion/useMotionTokens';
import { cn } from '@/utils/cn';
import { CARD, cardPose, clamp01, scrollParts, span, type Box } from './scroll-morph-geometry';

/**
 * Pictures that fly in, fall into a line, close into a ring around `center`,
 * then open into an arc under `caption` and turn through the whole set.
 *
 * One clock drives it: `playhead` (0 → 1), so whoever owns the clock can pause
 * the hero by holding it. A wheel or a vertical drag on `scrollArea` takes the
 * second half over (`onScrub`). Cards flip to their title under a mouse.
 *
 * Every move is a motion value written straight to the element: no React
 * render per frame. The pictures are decoration (aria-hidden); say what
 * matters in `center` and `caption`. Import it from this file, not from the
 * ui barrel, so its springs stay out of first load.
 */
export interface HeroCard {
  key: string;
  /** Null shows `initial` instead. */
  src: string | null;
  initial: string;
  title: string;
  detail?: string;
}

export interface ScrollMorphHeroProps extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
  cards: readonly HeroCard[];
  center: ReactNode;
  caption: ReactNode;
  /** 0 → 1 over the hero's whole run. */
  playhead: MotionValue<number>;
  /** What listens for the wheel and the finger; the hero itself when left out. */
  scrollArea?: RefObject<HTMLElement | null>;
  /** The listener moved it by hand. `atEnd` once the last card is reached. */
  onScrub?: (atEnd: boolean) => void;
  /** Reduced motion: the finished ring, standing still. */
  still?: boolean;
}

/** Each move's stretch of the playhead. The clock sets the pace; the springs only round its corners. */
const LINE = [0.01, 0.09] as const;
const RING = [0.16, 0.25] as const;
const SCROLL = [0.42, 0.95] as const;
/** Pixels of wheel or finger for the whole scroll. */
const WHEEL_RANGE = 2400;
const TOUCH_RANGE = 900;
/** A finger has to travel this far before it is a drag, not a tap. */
const DRAG_SLOP = 8;
const LINE_HEIGHT = 16;
/** Cards are laid out this many times their size and scaled down, so they stay sharp when the arc enlarges them. */
const DRAWN = 2;
/** How far the arc leans after the mouse, before the layout's own parallax share. */
const LEAN = 100;

interface CardProps {
  card: HeroCard;
  index: number;
  count: number;
  box: Box;
  line: MotionValue<number>;
  ring: MotionValue<number>;
  arc: MotionValue<number>;
  turn: MotionValue<number>;
  lean: MotionValue<number>;
}

function FlipCard({ card, index, count, box, line, ring, arc, turn, lean }: CardProps) {
  const transform = useTransform([line, ring, arc, turn, lean], ([l, r, a, t, x]: number[]) => {
    const p = cardPose(index, count, box, { line: l, ring: r, arc: a, turn: t });
    return `translate3d(${(p.x + x * a).toFixed(2)}px, ${p.y.toFixed(2)}px, 0) rotate(${p.rotate.toFixed(2)}deg) scale(${(p.scale / DRAWN).toFixed(3)})`;
  });
  const face = 'absolute inset-0 overflow-hidden rounded-art bg-[var(--surface-2)] shadow-[var(--elev-2)] [backface-visibility:hidden]';
  return (
    <m.div
      data-hero-card
      className="group absolute [perspective:1000px] [will-change:transform] [@media(hover:hover)_and_(pointer:fine)]:pointer-events-auto"
      // The first card lies on top where the ring overlaps.
      style={{ width: CARD * DRAWN, height: CARD * DRAWN, zIndex: count - index, transform, opacity: line }}
    >
      <div className="relative h-full w-full transition-transform duration-[var(--dur-slow)] ease-[var(--ease-standard)] [transform-style:preserve-3d] group-hover:[transform:rotateY(180deg)]">
        <div className={cn(face, 'grid place-items-center text-4xl font-extrabold text-[color:var(--text-2)]')}>
          {card.initial}
          {card.src && (
            <img
              key={card.src}
              className="absolute inset-0 h-full w-full object-cover"
              src={card.src}
              alt=""
              decoding="async"
              draggable={false}
              onError={(e) => { e.currentTarget.style.display = 'none'; }}
            />
          )}
        </div>
        <div className={cn(face, 'flex flex-col items-center justify-center gap-1 p-2 text-center [transform:rotateY(180deg)]')}>
          <span className="line-clamp-3 text-lg font-bold leading-tight text-[color:var(--text-1)]">{card.title}</span>
          {card.detail && <span className="text-sm font-semibold leading-tight text-[color:var(--accent-text)]">{card.detail}</span>}
        </div>
      </div>
    </m.div>
  );
}

export function ScrollMorphHero({ cards, center, caption, playhead, scrollArea, onScrub, still = false, className, ...rest }: ScrollMorphHeroProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [box, setBox] = useState<Box>({ width: 0, height: 0 });
  const parallax = useMotionTokens().parallax;

  // Measured before the first paint, then whenever the box changes.
  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const measure = () => setBox((b) => (b.width === el.clientWidth && b.height === el.clientHeight ? b : { width: el.clientWidth, height: el.clientHeight }));
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  /** The listener's own scroll, 0–1; -1 until they take over from the clock. */
  const scrub = useMotionValue(-1);
  const scroll = useTransform([playhead, scrub], ([p, s]: number[]) => (s >= 0 ? s : span(p, ...SCROLL)));
  const lineTo = useTransform([playhead, scrub], ([p, s]: number[]) => (still || s >= 0 ? 1 : span(p, ...LINE)));
  const ringTo = useTransform([playhead, scrub], ([p, s]: number[]) => (still || s >= 0 ? 1 : span(p, ...RING)));
  const arcTo = useTransform(scroll, (v) => scrollParts(v).arc);
  const turnTo = useTransform(scroll, (v) => scrollParts(v).turn);
  const leanTo = useMotionValue(0);
  const line = useSpring(lineTo, SPRING.scroll);
  const ring = useSpring(ringTo, SPRING.scroll);
  const arc = useSpring(arcTo, SPRING.scroll);
  const turn = useSpring(turnTo, SPRING.scroll);
  const lean = useSpring(leanTo, SPRING.scroll);

  // The words in the ring wait until it has closed and leave as it opens; the caption arrives with the arc.
  const centerOpacity = useTransform([ring, arc], ([r, a]: number[]) => span(r, 0.85, 1) * (1 - span(a, 0, 0.25)));
  const captionOpacity = useTransform(arc, [0.7, 1], [0, 1]);
  const captionY = useTransform(arc, [0.7, 1], [20, 0]);

  useEffect(() => {
    const area = scrollArea?.current ?? rootRef.current;
    if (!area || still) return;

    const move = (delta: number) => {
      const from = scroll.get();
      const to = clamp01(from + delta);
      if (to === from) return;
      scrub.set(to);
      onScrub?.(to >= 1);
    };
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey) return; // a pinch: the browser's zoom
      e.preventDefault();
      move((e.deltaMode === WheelEvent.DOM_DELTA_LINE ? e.deltaY * LINE_HEIGHT : e.deltaY) / WHEEL_RANGE);
    };

    let lastY = 0;
    let dragging = false;
    const onTouchStart = (e: TouchEvent) => {
      lastY = e.touches[0].clientY;
      dragging = false;
    };
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length > 1) return;
      const y = e.touches[0].clientY;
      if (!dragging && Math.abs(y - lastY) < DRAG_SLOP) return;
      dragging = true;
      if (e.cancelable) e.preventDefault();
      move((lastY - y) / TOUCH_RANGE);
      lastY = y;
    };

    const onMouseMove = (e: MouseEvent) => {
      const r = area.getBoundingClientRect();
      if (r.width) leanTo.set((((e.clientX - r.left) / r.width) * 2 - 1) * LEAN * parallax);
    };

    area.addEventListener('wheel', onWheel, { passive: false });
    area.addEventListener('touchstart', onTouchStart, { passive: true });
    area.addEventListener('touchmove', onTouchMove, { passive: false });
    if (parallax) area.addEventListener('mousemove', onMouseMove);
    return () => {
      area.removeEventListener('wheel', onWheel);
      area.removeEventListener('touchstart', onTouchStart);
      area.removeEventListener('touchmove', onTouchMove);
      area.removeEventListener('mousemove', onMouseMove);
    };
  }, [scrollArea, still, onScrub, parallax, scroll, scrub, leanTo]);

  return (
    <div ref={rootRef} className={cn('relative h-full w-full overflow-hidden', className)} {...rest}>
      <div aria-hidden className="absolute inset-0 isolate grid place-items-center">
        {cards.map((card, i) => (
          <FlipCard key={card.key} card={card} index={i} count={cards.length} box={box} line={line} ring={ring} arc={arc} turn={turn} lean={lean} />
        ))}
      </div>
      <m.div className="pointer-events-none absolute inset-0 grid place-items-center text-center" style={{ opacity: centerOpacity }}>
        <div>{center}</div>
      </m.div>
      <m.div className="pointer-events-none absolute inset-x-0 top-0 text-center" style={{ opacity: captionOpacity, y: captionY }}>
        {caption}
      </m.div>
    </div>
  );
}
