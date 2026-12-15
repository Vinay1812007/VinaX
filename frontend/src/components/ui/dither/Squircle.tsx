import { useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { cn } from '@/utils/cn';

/**
 * Generates an SVG superellipse (Figma-style squircle, cornerSmoothing ~ 0.6) path
 * for a given width, height, and corner radius.
 */
export function getSquirclePath(width: number, height: number, radius: number, smoothing = 0.6): string {
  const w = Math.max(0, width);
  const h = Math.max(0, height);
  if (w === 0 || h === 0) return '';

  const maxR = Math.min(w, h) / 2;
  const r = Math.max(0, Math.min(radius, maxR));
  if (r <= 0.5) {
    return `M0,0 H${w} V${h} H0 Z`;
  }

  // Extend the tangent run-out based on cornerSmoothing (Figma 0.6 ≈ 1.28x radius, clamped).
  const p = Math.min(maxR, r * (1 + smoothing * 0.48));
  // Pull control handles inward for continuous curvature (G2-like smooth transition).
  const k = r * (0.45 * (1 - smoothing * 0.35));

  return [
    `M ${p.toFixed(2)},0`,
    `L ${(w - p).toFixed(2)},0`,
    `C ${(w - k).toFixed(2)},0 ${w.toFixed(2)},${k.toFixed(2)} ${w.toFixed(2)},${p.toFixed(2)}`,
    `L ${w.toFixed(2)},${(h - p).toFixed(2)}`,
    `C ${w.toFixed(2)},${(h - k).toFixed(2)} ${(w - k).toFixed(2)},${h.toFixed(2)} ${(w - p).toFixed(2)},${h.toFixed(2)}`,
    `L ${p.toFixed(2)},${h.toFixed(2)}`,
    `C ${k.toFixed(2)},${h.toFixed(2)} 0,${(h - k).toFixed(2)} 0,${(h - p).toFixed(2)}`,
    `L 0,${p.toFixed(2)}`,
    `C 0,${k.toFixed(2)} ${k.toFixed(2)},0 ${p.toFixed(2)},0`,
    'Z',
  ].join(' ');
}

export interface SquircleProps {
  radius: number;
  smoothing?: number;
  /** Optional 1px inner stroke color drawn inside the squircle path. */
  strokeColor?: string;
  /** Optional top-edge highlight color fading down to transparent. */
  topHighlightColor?: string;
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
}

/**
 * Clips children to a true superellipse squircle path and optionally draws
 * a crisp 1px inner stroke + top-edge highlight inside the path.
 */
export function Squircle({ radius, smoothing = 0.6, strokeColor, topHighlightColor, className, style, children }: SquircleProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const gradId = useId().replace(/:/g, '');

  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const measure = () => {
      const w = node.clientWidth;
      const h = node.clientHeight;
      setSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(node);
    return () => ro.disconnect();
  }, []);

  const path = useMemo(() => getSquirclePath(size.w, size.h, radius, smoothing), [size.w, size.h, radius, smoothing]);

  return (
    <div
      ref={ref}
      className={cn('relative', className)}
      style={{
        ...style,
        clipPath: path ? `path('${path}')` : undefined,
        WebkitClipPath: path ? `path('${path}')` : undefined,
      }}
    >
      {children}

      {(strokeColor || topHighlightColor) && size.w > 0 && size.h > 0 ? (
        <svg aria-hidden="true" viewBox={`0 0 ${size.w} ${size.h}`} className="pointer-events-none absolute inset-0 z-30 h-full w-full" fill="none">
          {topHighlightColor ? (
            <defs>
              <linearGradient id={`${gradId}-hi`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={topHighlightColor} />
                <stop offset="28%" stopColor="rgba(255,255,255,0)" />
              </linearGradient>
            </defs>
          ) : null}
          {strokeColor ? <path d={path} stroke={strokeColor} strokeWidth={2} vectorEffect="non-scaling-stroke" /> : null}
          {topHighlightColor ? <path d={path} stroke={`url(#${gradId}-hi)`} strokeWidth={2} vectorEffect="non-scaling-stroke" /> : null}
        </svg>
      ) : null}
    </div>
  );
}

/** Squircle-shaped focus ring overlay (2px stroke, 3px outside the button). */
export function SquircleFocusRing({ size, radius, visible }: { size: number; radius: number; visible: boolean }) {
  const pad = 3;
  const outer = size + pad * 2;
  const path = useMemo(() => getSquirclePath(size + pad, size + pad, radius + pad * 0.5, 0.6), [size, pad, radius]);

  return (
    <svg
      aria-hidden="true"
      viewBox={`0 0 ${outer} ${outer}`}
      className="pointer-events-none absolute -inset-[3px] z-30 transition-opacity duration-150"
      style={{ width: outer, height: outer, opacity: visible ? 1 : 0 }}
      fill="none"
    >
      <g transform={`translate(${pad * 0.5}, ${pad * 0.5})`}>
        <path d={path} stroke="rgba(255, 255, 255, 0.8)" strokeWidth={2} />
      </g>
    </svg>
  );
}
