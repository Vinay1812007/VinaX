import { memo, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { formatDuration } from '@/utils/format';
import { parseHexRgb } from './color';
import type { SharedRafController } from './useRafLoop';

export interface ProgressDotsProps {
  label: string;
  color: string;
  duration: number;
  isPlaying: boolean;
  reducedMotion: boolean;
  getCurrentTime: () => number;
  getBufferedRatio: () => number;
  sampleSpectrum: (dt: number) => { bands: Float32Array; bass: number };
  onSeek: (seconds: number) => void;
  onScrubStateChange?: (scrubbing: boolean, scrubTime: number | null) => void;
  onDisplayTimeTick?: (seconds: number) => void;
  raf: SharedRafController;
}

const EQ_PITCH = 4;
const MAX_EQ_ROWS = 12;
const BAR_HEIGHT = 64;
const BUCKET_COUNT = 6;
const MAX_COLS = 160;

/** Deterministic ±6% per-column variation so neighboring columns feel organic. */
function seededColJitter(col: number): number {
  const x = Math.sin(col * 12.9898 + 78.233) * 43758.5453;
  const frac = x - Math.floor(x);
  return 0.94 + frac * 0.12;
}

export const ProgressDots = memo(function ProgressDots({
  label,
  color,
  duration,
  isPlaying,
  reducedMotion,
  getCurrentTime,
  getBufferedRatio,
  sampleSpectrum,
  onSeek,
  onScrubStateChange,
  onDisplayTimeTick,
  raf,
}: ProgressDotsProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [hoverTime, setHoverTime] = useState<{ x: number; time: number } | null>(null);
  const [ariaNow, setAriaNow] = useState(0);

  // Pre-allocated physics & peak-hold buffers (zero allocations per frame).
  const colHeightsRef = useRef<Float32Array>(new Float32Array(MAX_COLS));
  const colVelocitiesRef = useRef<Float32Array>(new Float32Array(MAX_COLS));
  const peakHeightsRef = useRef<Float32Array>(new Float32Array(MAX_COLS));
  const peakHoldTimersRef = useRef<Float32Array>(new Float32Array(MAX_COLS));
  const peakVelsRef = useRef<Float32Array>(new Float32Array(MAX_COLS));

  const bucketXRef = useRef<Float32Array[]>(Array.from({ length: BUCKET_COUNT }, () => new Float32Array(MAX_COLS * (MAX_EQ_ROWS + 2))));
  const bucketYRef = useRef<Float32Array[]>(Array.from({ length: BUCKET_COUNT }, () => new Float32Array(MAX_COLS * (MAX_EQ_ROWS + 2))));
  const bucketRRef = useRef<Float32Array[]>(Array.from({ length: BUCKET_COUNT }, () => new Float32Array(MAX_COLS * (MAX_EQ_ROWS + 2))));
  const bucketCountsRef = useRef<Int32Array>(new Int32Array(BUCKET_COUNT));

  const displayPosRef = useRef(0);
  const snapNextRef = useRef(false);
  const mountStartRef = useRef<number | null>(null);
  const lastAriaAtRef = useRef(0);
  const lastUiSecondRef = useRef(-1);

  const pointerHoverXRef = useRef<number | null>(null);
  const scrubbingRef = useRef(false);
  const scrubRatioRef = useRef(0);

  const rippleActiveRef = useRef(false);
  const rippleOriginXRef = useRef(0);
  const rippleTimeRef = useRef(0);

  const cachedSizeRef = useRef({ w: 324, cols: 81 });

  const propsRef = useRef({
    color,
    duration,
    isPlaying,
    reducedMotion,
    getCurrentTime,
    getBufferedRatio,
    sampleSpectrum,
    onSeek,
    onScrubStateChange,
    onDisplayTimeTick,
  });
  propsRef.current = {
    color,
    duration,
    isPlaying,
    reducedMotion,
    getCurrentTime,
    getBufferedRatio,
    sampleSpectrum,
    onSeek,
    onScrubStateChange,
    onDisplayTimeTick,
  };

  const bucketStyles = useMemo(() => {
    const [r, g, b] = parseHexRgb(color);
    const alphas = [0.22, 0.34, 0.48, 0.64, 0.8, 0.95];
    return alphas.map((a) => `rgba(${r},${g},${b},${a})`);
  }, [color]);
  const bucketStylesRef = useRef(bucketStyles);
  bucketStylesRef.current = bucketStyles;

  const triggerRipple = useCallback(
    (originX: number) => {
      if (propsRef.current.reducedMotion) return;
      rippleActiveRef.current = true;
      rippleOriginXRef.current = originX;
      rippleTimeRef.current = 0;
      raf.wake();
    },
    [raf],
  );

  useEffect(() => {
    const node = wrapRef.current;
    if (!node || typeof ResizeObserver === 'undefined') return;
    const updateSize = () => {
      const w = node.clientWidth || 324;
      const cols = Math.max(8, Math.min(MAX_COLS, Math.floor(w / EQ_PITCH)));
      cachedSizeRef.current = { w, cols };
      raf.wake();
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(node);
    return () => ro.disconnect();
  }, [raf]);

  useEffect(() => {
    raf.wake();
  }, [isPlaying, duration, color, raf]);

  useEffect(() => {
    return raf.subscribe('progress-dots', (dt, nowMs) => {
      const canvas = canvasRef.current;
      if (!canvas) return false;
      const ctx = canvas.getContext('2d');
      if (!ctx) return false;

      if (mountStartRef.current === null) mountStartRef.current = nowMs;
      const mountElapsed = nowMs - mountStartRef.current;

      const p = propsRef.current;
      const { w, cols } = cachedSizeRef.current;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const pxW = Math.max(1, Math.round(w * dpr));
      const pxH = Math.max(1, Math.round(BAR_HEIGHT * dpr));
      if (canvas.width !== pxW || canvas.height !== pxH) {
        canvas.width = pxW;
        canvas.height = pxH;
      }

      let stillAnimating = false;
      const dur = p.duration > 0 ? p.duration : 1;
      const trueTime = p.getCurrentTime();
      const trueRatio = Math.min(1, Math.max(0, trueTime / dur));

      const targetRatio = scrubbingRef.current ? scrubRatioRef.current : trueRatio;
      if (snapNextRef.current || scrubbingRef.current) {
        displayPosRef.current = targetRatio;
        snapNextRef.current = false;
      } else {
        const diff = targetRatio - displayPosRef.current;
        if (Math.abs(diff) > 0.0002) {
          displayPosRef.current += diff * Math.min(1, dt * 18);
          stillAnimating = true;
        } else {
          displayPosRef.current = targetRatio;
        }
      }

      if (p.isPlaying) {
        stillAnimating = true;
      }

      const shownSec = Math.floor(displayPosRef.current * (p.duration || 0));
      if (!scrubbingRef.current && shownSec !== lastUiSecondRef.current) {
        lastUiSecondRef.current = shownSec;
        p.onDisplayTimeTick?.(shownSec);
      }
      if (nowMs - lastAriaAtRef.current >= 1000) {
        lastAriaAtRef.current = nowMs;
        setAriaNow(shownSec);
      }

      const { bands } = p.sampleSpectrum(dt);
      const bandCount = bands.length;
      const maxRows = p.reducedMotion ? 2 : MAX_EQ_ROWS;
      const playheadCol = displayPosRef.current * (cols - 1);
      const bufferedCols = p.getBufferedRatio() * (cols - 1);
      const hoverCol = pointerHoverXRef.current !== null ? pointerHoverXRef.current / EQ_PITCH - 0.5 : null;

      if (rippleActiveRef.current) {
        rippleTimeRef.current += dt;
        if (rippleTimeRef.current > 1.2) {
          rippleActiveRef.current = false;
        } else {
          stillAnimating = true;
        }
      }

      const totalMountMs = Math.min(400, cols * 4);
      if (mountElapsed < totalMountMs + 220) {
        stillAnimating = true;
      }

      // Per-column spring + peak-hold update.
      const colHeights = colHeightsRef.current;
      const colVels = colVelocitiesRef.current;
      const peakHeights = peakHeightsRef.current;
      const peakHoldTimers = peakHoldTimersRef.current;
      const peakVels = peakVelsRef.current;
      const stiffness = 260;
      const damping = 20;

      for (let c = 0; c < cols; c += 1) {
        let targetH = 0;

        if (p.isPlaying) {
          const dist = Math.abs(c - playheadCol);
          if (dist <= 16) {
            // Soft outer-edge taper only; spectrum drives the ragged per-bar heights.
            const u = dist / 12.5;
            const superGauss = Math.exp(-(u * u * u * u));
            // Map each column to distinct frequency bands so neighboring bars move independently.
            const bA = (c * 7) % bandCount;
            const bB = (c * 13 + 5) % bandCount;
            const specVal = Math.max(0.08, bands[bA] * 0.72 + bands[bB] * 0.28);
            // Scale to 86% of maxRows so bars never clip flat against the ceiling.
            targetH = Math.min(maxRows * 0.86, specVal * superGauss * seededColJitter(c) * maxRows * 0.92);
          }
        }

        if (scrubbingRef.current && hoverCol !== null) {
          const hDist = Math.abs(c - hoverCol);
          if (hDist <= 6) {
            targetH = Math.max(targetH, (1 - hDist / 6.5) * maxRows * 0.75);
          }
        }

        const force = (targetH - colHeights[c]) * stiffness - colVels[c] * damping;
        colVels[c] += force * dt;
        colHeights[c] = Math.max(0, colHeights[c] + colVels[c] * dt);

        // Peak-hold dot: holds 200ms at new peak, then falls with gravity.
        if (colHeights[c] >= peakHeights[c]) {
          peakHeights[c] = colHeights[c];
          peakHoldTimers[c] = 0.2;
          peakVels[c] = 0;
        } else if (peakHoldTimers[c] > 0) {
          peakHoldTimers[c] = Math.max(0, peakHoldTimers[c] - dt);
        } else {
          peakVels[c] += 28 * dt;
          peakHeights[c] = Math.max(colHeights[c], peakHeights[c] - peakVels[c] * dt);
        }

        if (Math.abs(colVels[c]) > 0.01 || Math.abs(targetH - colHeights[c]) > 0.01 || peakHeights[c] > colHeights[c] + 0.05) {
          stillAnimating = true;
        }
      }

      const counts = bucketCountsRef.current;
      counts.fill(0);

      const baselineY = BAR_HEIGHT - 4;
      const rowStep = 4;
      const offsetX = (w - cols * EQ_PITCH) * 0.5 + EQ_PITCH * 0.5;

      const pushDot = (x: number, y: number, r: number, opacity: number) => {
        if (r <= 0.1 || opacity <= 0.05) return;
        const clamped = Math.max(0.05, Math.min(1, opacity));
        const bucket = Math.min(BUCKET_COUNT - 1, Math.max(0, Math.round(((clamped - 0.2) / 0.75) * (BUCKET_COUNT - 1))));
        const idx = counts[bucket];
        bucketXRef.current[bucket][idx] = x;
        bucketYRef.current[bucket][idx] = y;
        bucketRRef.current[bucket][idx] = r;
        counts[bucket] = idx + 1;
      };

      for (let c = 0; c < cols; c += 1) {
        const x = offsetX + c * EQ_PITCH;

        const colDelay = Math.min(400, c * 4);
        const mountT = Math.max(0, Math.min(1, (mountElapsed - colDelay) / 180));
        const mountEase = 1 - Math.pow(1 - mountT, 3);
        const mountYOffset = (1 - mountEase) * 8;

        let rippleDy = 0;
        if (rippleActiveRef.current) {
          const tR = rippleTimeRef.current;
          const distPx = Math.abs(x - rippleOriginXRef.current);
          const waveFront = 360 * tR;
          if (distPx <= waveFront + 40) {
            const k = 0.09;
            rippleDy = -6 * Math.sin(k * (distPx - waveFront)) * Math.exp(-tR / 0.4) * Math.exp(-Math.max(0, waveFront - distPx) * 0.012);
          }
        }

        let scrubScale = 1;
        if (scrubbingRef.current && hoverCol !== null) {
          const hDist = Math.abs(c - hoverCol);
          if (hDist <= 6) {
            scrubScale = 1 + 0.5 * (1 - hDist / 6);
          }
        }

        // Baseline row: played 0.95 (r=1.0), buffered 0.40, unbuffered 0.22 (r=0.8).
        let baseAlpha = 0.22;
        if (c <= Math.floor(playheadCol)) {
          baseAlpha = 0.95;
        } else if (c === Math.floor(playheadCol) + 1) {
          const frac = playheadCol - Math.floor(playheadCol);
          const restAlpha = c <= bufferedCols ? 0.4 : 0.22;
          baseAlpha = restAlpha + (0.95 - restAlpha) * frac;
        } else if (c <= bufferedCols) {
          baseAlpha = 0.4;
        }

        const isHoverCol = hoverCol !== null && !scrubbingRef.current && Math.round(hoverCol) === c;
        if (isHoverCol) {
          baseAlpha = Math.max(baseAlpha, 0.5);
        }

        const isPlayed = c <= Math.ceil(playheadCol);
        const baseR = (isPlayed ? 1.0 : 0.8) * scrubScale;
        pushDot(x, baselineY + mountYOffset + rippleDy, baseR, baseAlpha * mountEase);

        // Equalizer rows above baseline: lit radius 1.15px, opacity ramps 0.95 -> 0.30.
        const hRows = colHeights[c];
        const wholeRows = Math.floor(hRows);
        const fracRow = hRows - wholeRows;

        for (let rIdx = 1; rIdx <= maxRows; rIdx += 1) {
          const heightFrac = rIdx / maxRows;
          const rampAlpha = 0.95 - heightFrac * (0.95 - 0.3);

          if (rIdx <= wholeRows) {
            pushDot(x, baselineY - rIdx * rowStep + mountYOffset + rippleDy, 1.15 * scrubScale, rampAlpha * mountEase);
          } else if (rIdx === wholeRows + 1 && fracRow > 0.06) {
            // Top dot scales smoothly by fractional height.
            pushDot(x, baselineY - rIdx * rowStep + mountYOffset + rippleDy, 1.15 * fracRow * scrubScale, rampAlpha * mountEase);
          } else if (isHoverCol && rIdx <= 5) {
            pushDot(x, baselineY - rIdx * rowStep + mountYOffset + rippleDy, 1.0 * scrubScale, 0.5 * (1 - rIdx * 0.12) * mountEase);
          }
        }

        // Peak-hold dot above active column.
        const peakRow = Math.round(peakHeights[c]);
        if (peakRow > wholeRows + 1 && peakRow <= maxRows) {
          const peakAlpha = 0.95 - (peakRow / maxRows) * (0.95 - 0.3);
          pushDot(x, baselineY - peakRow * rowStep + mountYOffset + rippleDy, 1.15 * scrubScale, peakAlpha * mountEase);
        }
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, BAR_HEIGHT);
      const styles = bucketStylesRef.current;

      for (let b = 0; b < BUCKET_COUNT; b += 1) {
        const count = counts[b];
        if (count === 0) continue;
        ctx.fillStyle = styles[b];
        ctx.beginPath();
        const bx = bucketXRef.current[b];
        const by = bucketYRef.current[b];
        const br = bucketRRef.current[b];
        for (let i = 0; i < count; i += 1) {
          const cx = bx[i];
          const cy = by[i];
          const cr = br[i];
          ctx.moveTo(cx + cr, cy);
          ctx.arc(cx, cy, cr, 0, Math.PI * 2);
        }
        ctx.fill();
      }

      return stillAnimating;
    });
  }, [raf]);

  const ratioFromClientX = (clientX: number): { ratio: number; localX: number } => {
    const rect = wrapRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return { ratio: 0, localX: 0 };
    const localX = Math.max(0, Math.min(rect.width, clientX - rect.left));
    return { ratio: localX / rect.width, localX };
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    // Nothing to seek in until the song has loaded.
    if (duration <= 0 || e.button > 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const { ratio, localX } = ratioFromClientX(e.clientX);
    scrubbingRef.current = true;
    scrubRatioRef.current = ratio;
    pointerHoverXRef.current = localX;
    const t = ratio * (duration || 0);
    setHoverTime({ x: localX, time: t });
    onScrubStateChange?.(true, t);
    triggerRipple(localX);
    raf.wake();
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const { ratio, localX } = ratioFromClientX(e.clientX);
    pointerHoverXRef.current = localX;
    const t = ratio * (duration || 0);
    setHoverTime({ x: localX, time: t });
    if (scrubbingRef.current) {
      scrubRatioRef.current = ratio;
      onScrubStateChange?.(true, t);
    }
    raf.wake();
  };

  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (!scrubbingRef.current) return;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore capture release errors.
    }
    const { ratio } = ratioFromClientX(e.clientX);
    scrubbingRef.current = false;
    snapNextRef.current = true;
    const targetSec = ratio * (duration || 0);
    onSeek(targetSec);
    onScrubStateChange?.(false, null);
    raf.wake();
  };

  /** The browser took the gesture over (a scroll, a call): let go without seeking. */
  const onPointerCancel = () => {
    scrubbingRef.current = false;
    pointerHoverXRef.current = null;
    setHoverTime(null);
    onScrubStateChange?.(false, null);
    raf.wake();
  };

  const onPointerLeave = () => {
    if (!scrubbingRef.current) {
      pointerHoverXRef.current = null;
      setHoverTime(null);
      raf.wake();
    }
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (duration <= 0) return;
    const step = e.shiftKey ? 15 : 5;
    let nextTime: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') nextTime = getCurrentTime() + step;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') nextTime = getCurrentTime() - step;
    else if (e.key === 'Home') nextTime = 0;
    else if (e.key === 'End') nextTime = duration - 1;
    else if (e.key === 'PageUp') nextTime = getCurrentTime() + 30;
    else if (e.key === 'PageDown') nextTime = getCurrentTime() - 30;
    if (nextTime === null) return;

    e.preventDefault();
    const clamped = Math.max(0, Math.min(duration || 0, nextTime));
    snapNextRef.current = true;
    onSeek(clamped);
    const playheadX = (clamped / (duration || 1)) * cachedSizeRef.current.w || 0;
    triggerRipple(playheadX);
  };

  const pillLeft = hoverTime ? Math.max(24, Math.min((cachedSizeRef.current.w || 324) - 24, hoverTime.x)) : 0;

  return (
    <div
      ref={wrapRef}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={Math.max(0, Math.round(duration))}
      aria-valuenow={ariaNow}
      aria-valuetext={`${formatDuration(ariaNow)} of ${formatDuration(duration)}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onPointerLeave={onPointerLeave}
      onKeyDown={onKeyDown}
      className="relative h-[64px] w-full cursor-pointer select-none touch-none rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-white/80"
    >
      <canvas ref={canvasRef} className="block h-full w-full" aria-hidden="true" />
      {hoverTime !== null ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-6 -translate-x-1/2 rounded-md border border-white/15 px-1.5 py-0.5 text-[11px] tabular-nums text-white/95"
          style={{
            left: pillLeft,
            backgroundColor: 'rgba(20, 20, 20, 0.92)',
          }}
        >
          {formatDuration(hoverTime.time)}
        </div>
      ) : null}
    </div>
  );
});
