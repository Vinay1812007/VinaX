import { memo, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import * as m from 'motion/react-m';
import { PRESS_SCALE, SPRING } from '@/motion/presets';
import { getSquirclePath, SquircleFocusRing } from './Squircle';
import type { SharedRafController } from './useRafLoop';

export interface GridDot {
  col: number;
  row: number;
  x: number;
  y: number;
  active: boolean;
  isBar?: boolean;
}

const MORPH_PITCH = 2;
const BASE_R = 0.62;
const SKIP_R = 0.58;

function pointInTriangle(px: number, py: number, ax: number, ay: number, bx: number, by: number, cx: number, cy: number): boolean {
  const v0x = cx - ax;
  const v0y = cy - ay;
  const v1x = bx - ax;
  const v1y = by - ay;
  const v2x = px - ax;
  const v2y = py - ay;

  const dot00 = v0x * v0x + v0y * v0y;
  const dot01 = v0x * v1x + v0y * v1y;
  const dot02 = v0x * v2x + v0y * v2y;
  const dot11 = v1x * v1x + v1y * v1y;
  const dot12 = v1x * v2x + v1y * v2y;

  const denom = dot00 * dot11 - dot01 * dot01;
  if (Math.abs(denom) < 1e-6) return false;
  const inv = 1 / denom;
  const u = (dot11 * dot02 - dot01 * dot12) * inv;
  const v = (dot00 * dot12 - dot01 * dot02) * inv;
  return u >= 0 && v >= 0 && u + v <= 1;
}

function buildPlayDots(): GridDot[] {
  const dots: GridDot[] = [];
  for (let row = 0; row < 20; row += 1) {
    for (let col = 0; col < 20; col += 1) {
      const gx = col + 0.5;
      const gy = row + 0.5;
      // Optically centered ~1 dot right on 20x20 lattice.
      if (pointInTriangle(gx, gy, 3.8, 1.2, 3.8, 18.8, 17.8, 10.0)) {
        dots.push({ col, row, x: gx * MORPH_PITCH, y: gy * MORPH_PITCH, active: true });
      }
    }
  }
  return dots;
}

function buildPauseDots(): GridDot[] {
  const dots: GridDot[] = [];
  for (let row = 2; row <= 17; row += 1) {
    for (let col = 0; col < 20; col += 1) {
      if ((col >= 4 && col <= 7) || (col >= 12 && col <= 15)) {
        dots.push({ col, row, x: (col + 0.5) * MORPH_PITCH, y: (row + 0.5) * MORPH_PITCH, active: true });
      }
    }
  }
  return dots;
}

interface PairedParticle {
  sx: number;
  sy: number;
  sa: number;
  ex: number;
  ey: number;
  ea: number;
  targetCol: number;
  perpX: number;
  perpY: number;
  p: number;
  v: number;
  delayMs: number;
}

function pairDotSets(from: GridDot[], to: GridDot[]): PairedParticle[] {
  const a = [...from].sort((u, v) => (u.row !== v.row ? u.row - v.row : u.col - v.col));
  const b = [...to].sort((u, v) => (u.row !== v.row ? u.row - v.row : u.col - v.col));
  const n = Math.max(a.length, b.length);
  const particles: PairedParticle[] = [];

  for (let i = 0; i < n; i += 1) {
    const src = a[i];
    const dst = b[i];

    let sx: number;
    let sy: number;
    let sa: number;
    let ex: number;
    let ey: number;
    let ea: number;
    let targetCol: number;

    if (src && dst) {
      sx = src.x;
      sy = src.y;
      sa = 1;
      ex = dst.x;
      ey = dst.y;
      ea = 1;
      targetCol = dst.col;
    } else if (src && !dst) {
      // Collapse into nearest partner in `b`.
      let best = b[0] ?? src;
      let bestD = Infinity;
      for (const cand of b) {
        const d = Math.hypot(cand.x - src.x, cand.y - src.y);
        if (d < bestD) {
          bestD = d;
          best = cand;
        }
      }
      sx = src.x;
      sy = src.y;
      sa = 1;
      ex = best.x;
      ey = best.y;
      ea = 0;
      targetCol = best.col;
    } else {
      // Spawn from nearest partner in `a`.
      let best = a[0] ?? dst;
      let bestD = Infinity;
      for (const cand of a) {
        const d = Math.hypot(cand.x - dst.x, cand.y - dst.y);
        if (d < bestD) {
          bestD = d;
          best = cand;
        }
      }
      sx = best.x;
      sy = best.y;
      sa = 0;
      ex = dst.x;
      ey = dst.y;
      ea = 1;
      targetCol = dst.col;
    }

    const dx = ex - sx;
    const dy = ey - sy;
    const len = Math.hypot(dx, dy) || 1;
    particles.push({
      sx,
      sy,
      sa,
      ex,
      ey,
      ea,
      targetCol,
      perpX: -dy / len,
      perpY: dx / len,
      p: 0,
      v: 0,
      delayMs: Math.min(150, targetCol * 7),
    });
  }
  return particles;
}

export interface PlayPauseMorphProps {
  label: string;
  isPlaying: boolean;
  isBuffering: boolean;
  color: string;
  reducedMotion: boolean;
  onClick: () => void;
  buttonRef?: RefObject<HTMLButtonElement | null>;
  raf: SharedRafController;
}

export const PlayPauseMorph = memo(function PlayPauseMorph({
  label,
  isPlaying,
  isBuffering,
  color,
  reducedMotion,
  onClick,
  buttonRef,
  raf,
}: PlayPauseMorphProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hovered, setHovered] = useState(false);
  const [pressed, setPressed] = useState(false);
  const [focused, setFocused] = useState(false);

  const playDots = useMemo(() => buildPlayDots(), []);
  const pauseDots = useMemo(() => buildPauseDots(), []);

  const targetMode = isPlaying ? 'pause' : 'play';
  const prevModeRef = useRef<'play' | 'pause'>(targetMode);
  const particlesRef = useRef<PairedParticle[]>(
    pairDotSets(targetMode === 'pause' ? pauseDots : playDots, targetMode === 'pause' ? pauseDots : playDots).map((pt) => ({ ...pt, p: 1 })),
  );

  const morphStartMsRef = useRef(0);
  const morphDirRef = useRef<'forward' | 'reverse'>('forward');
  const hoverProgRef = useRef(0);
  const pressScaleRef = useRef(1);
  const pressVelRef = useRef(0);
  const bufferAngleRef = useRef(0);

  const dotColor = color || '#ffffff';
  const squircle64 = useMemo(() => getSquirclePath(64, 64, 22, 0.6), []);

  const propsRef = useRef({
    hovered,
    pressed,
    isBuffering,
    dotColor,
    reducedMotion,
  });
  propsRef.current = { hovered, pressed, isBuffering, dotColor, reducedMotion };

  // Trigger particle pairing on play <-> pause <-> error state change.
  useEffect(() => {
    if (prevModeRef.current === targetMode) return;
    const fromDots = prevModeRef.current === 'pause' ? pauseDots : playDots;
    const toDots = targetMode === 'pause' ? pauseDots : playDots;

    morphDirRef.current = targetMode === 'pause' ? 'forward' : 'reverse';
    prevModeRef.current = targetMode;
    particlesRef.current = pairDotSets(fromDots, toDots);
    morphStartMsRef.current = performance.now();
    raf.wake();
  }, [targetMode, playDots, pauseDots, raf]);

  const drawCanvas = useCallback((dt: number, nowMs: number): boolean => {
    const canvas = canvasRef.current;
    if (!canvas) return false;
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;

    const p = propsRef.current;
    const size = 40;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const px = Math.round(size * dpr);
    if (canvas.width !== px || canvas.height !== px) {
      canvas.width = px;
      canvas.height = px;
    }

    let stillAnimating = false;

    // Hover wave (180ms).
    const hTarget = p.hovered && !p.reducedMotion ? 1 : 0;
    if (Math.abs(hoverProgRef.current - hTarget) > 0.005) {
      hoverProgRef.current += (hTarget - hoverProgRef.current) * Math.min(1, dt / 0.09);
      stillAnimating = true;
    } else {
      hoverProgRef.current = hTarget;
    }

    // Glyph press spring (0.92, stiffness 700, damping 32).
    const sTarget = p.pressed && !p.reducedMotion ? 0.92 : 1;
    const sForce = (sTarget - pressScaleRef.current) * 700 - pressVelRef.current * 32;
    pressVelRef.current += sForce * dt;
    pressScaleRef.current += pressVelRef.current * dt;
    if (Math.abs(pressVelRef.current) > 0.002 || Math.abs(sTarget - pressScaleRef.current) > 0.001) {
      stillAnimating = true;
    } else {
      pressScaleRef.current = sTarget;
      pressVelRef.current = 0;
    }

    if (p.isBuffering) {
      bufferAngleRef.current = (bufferAngleRef.current + (dt / 0.9) * Math.PI * 2) % (Math.PI * 2);
      stillAnimating = true;
    }

    const stiffness = morphDirRef.current === 'forward' ? 220 : 200;
    const damping = morphDirRef.current === 'forward' ? 22 : 24;
    const elapsedMorph = nowMs - morphStartMsRef.current;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = p.dotColor;

    const particles = particlesRef.current;
    const center = size / 2;
    const perDotAlpha = p.isBuffering || hoverProgRef.current > 0.01;

    if (!perDotAlpha) {
      ctx.globalAlpha = 0.94;
      ctx.beginPath();
    }

    for (let i = 0; i < particles.length; i += 1) {
      const pt = particles[i];
      if (p.reducedMotion) {
        pt.p = 1;
        pt.v = 0;
      } else if (elapsedMorph >= pt.delayMs && (pt.p < 0.999 || Math.abs(pt.v) > 0.002)) {
        const force = (1 - pt.p) * stiffness - pt.v * damping;
        pt.v += force * dt;
        pt.p += pt.v * dt;
        stillAnimating = true;
      } else if (elapsedMorph < pt.delayMs) {
        stillAnimating = true;
      } else {
        pt.p = 1;
        pt.v = 0;
      }

      const t = pt.p;
      const arc = Math.sin(Math.PI * Math.max(0, Math.min(1, t))) * 3;
      const rawX = pt.sx + (pt.ex - pt.sx) * t + pt.perpX * arc;
      const rawY = pt.sy + (pt.ey - pt.sy) * t + pt.perpY * arc;

      const x = center + (rawX - center) * pressScaleRef.current;
      const y = center + (rawY - center) * pressScaleRef.current;

      const activeScale = pt.sa + (pt.ea - pt.sa) * Math.max(0, Math.min(1, t));
      const arcGrow = 1 + 0.25 * Math.sin(Math.PI * Math.max(0, Math.min(1, t)));

      const distFromCenter = Math.hypot(rawX - center, rawY - center) / 20;
      const wave = Math.max(0, Math.min(1, hoverProgRef.current * 1.4 - distFromCenter * 0.4));
      const r = BASE_R * activeScale * arcGrow * (1 + 0.08 * wave);

      if (r <= 0.08) continue;

      if (perDotAlpha) {
        let alpha = 0.94 + 0.06 * wave;
        if (p.isBuffering && distFromCenter > 0.45) {
          const angle = Math.atan2(rawY - center, rawX - center);
          const diff = Math.cos(angle - bufferAngleRef.current);
          alpha = 0.4 + 0.6 * Math.max(0, diff);
        }
        ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.moveTo(x + r, y);
        ctx.arc(x, y, r, 0, Math.PI * 2);
      }
    }

    if (!perDotAlpha) {
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    return stillAnimating;
  }, []);

  // Synchronous draw on mount so button is never empty on first paint.
  useLayoutEffect(() => {
    drawCanvas(0, performance.now());
  }, [drawCanvas, color]);

  useEffect(() => {
    raf.wake();
  }, [hovered, pressed, isBuffering, color, raf]);

  useEffect(() => {
    return raf.subscribe('play-pause-dots', drawCanvas);
  }, [drawCanvas, raf]);

  const bezelId = useId().replace(/:/g, '');

  return (
    <div
      className="relative h-[64px] w-[64px] rounded-[22px]"
      // A shadow of the box, not a filter: a filter would be drawn again with every frame of the dots.
      style={{ boxShadow: '0 10px 20px rgba(0, 0, 0, 0.65)' }}
    >
      <SquircleFocusRing size={64} radius={22} visible={focused} />
      <m.button
        ref={buttonRef}
        type="button"
        onClick={onClick}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => {
          setHovered(false);
          setPressed(false);
        }}
        onPointerDown={() => setPressed(true)}
        onPointerUp={() => setPressed(false)}
        onPointerCancel={() => setPressed(false)}
        onFocus={(e) => {
          try {
            setFocused(e.currentTarget.matches(':focus-visible'));
          } catch {
            setFocused(true);
          }
        }}
        onBlur={() => setFocused(false)}
        aria-label={label}
        whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE, transition: SPRING.snappy }}
        className="relative flex h-[64px] w-[64px] cursor-pointer items-center justify-center focus:outline-none"
        style={{
          background: hovered
            ? 'radial-gradient(120% 90% at 50% 0%, rgba(255,255,255,0.16) 0%, rgba(255,255,255,0.05) 55%, rgba(0,0,0,0.45) 100%), #161618'
            : 'radial-gradient(120% 90% at 50% 0%, rgba(255,255,255,0.11) 0%, rgba(255,255,255,0.03) 55%, rgba(0,0,0,0.45) 100%), #121214',
          boxShadow: 'inset 0 1px 1px rgba(255, 255, 255, 0.14), inset 0 -2px 5px rgba(0, 0, 0, 0.65)',
          clipPath: `path('${squircle64}')`,
          WebkitClipPath: `path('${squircle64}')`,
        }}
      >
        <svg aria-hidden="true" viewBox="0 0 64 64" className="pointer-events-none absolute inset-0 h-full w-full" fill="none">
          <defs>
            <linearGradient id={`${bezelId}-bezel`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="rgba(255, 255, 255, 0.34)" />
              <stop offset="50%" stopColor="rgba(255, 255, 255, 0.08)" />
              <stop offset="100%" stopColor="rgba(255, 255, 255, 0.03)" />
            </linearGradient>
          </defs>
          <path d={squircle64} stroke={`url(#${bezelId}-bezel)`} strokeWidth={2} vectorEffect="non-scaling-stroke" />
        </svg>
        <canvas ref={canvasRef} className="relative h-[40px] w-[40px]" aria-hidden="true" />
      </m.button>
    </div>
  );
});

function buildSkipDots(direction: 'prev' | 'next'): GridDot[] {
  const dots: GridDot[] = [];
  for (let row = 0; row < 16; row += 1) {
    for (let col = 0; col < 16; col += 1) {
      const gx = col + 0.5;
      const gy = row + 0.5;
      const inBar = direction === 'prev' ? col >= 2 && col <= 3 && row >= 2 && row <= 13 : col >= 12 && col <= 13 && row >= 2 && row <= 13;
      const inTri = direction === 'prev' ? pointInTriangle(gx, gy, 5.2, 8.0, 14.0, 2.2, 14.0, 13.8) : pointInTriangle(gx, gy, 10.8, 8.0, 2.0, 2.2, 2.0, 13.8);
      if (inBar || inTri) {
        dots.push({
          col,
          row,
          x: gx * MORPH_PITCH,
          y: gy * MORPH_PITCH,
          active: true,
          isBar: inBar,
        });
      }
    }
  }
  return dots;
}

export const SkipDotButton = memo(function SkipDotButton({
  label,
  direction,
  disabled,
  reducedMotion,
  onClick,
  raf,
}: {
  label: string;
  direction: 'prev' | 'next';
  disabled: boolean;
  reducedMotion: boolean;
  onClick: () => void;
  raf: SharedRafController;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hovered, setHovered] = useState(false);
  const [pressed, setPressed] = useState(false);
  const [focused, setFocused] = useState(false);

  const dots = useMemo(() => buildSkipDots(direction), [direction]);
  const squircle52 = useMemo(() => getSquirclePath(52, 52, 18, 0.6), []);

  const pressShiftRef = useRef(0);
  const pressVelRef = useRef(0);
  const clickAnimElapsedRef = useRef<number | null>(null);

  const propsRef = useRef({ direction, disabled, hovered, pressed, reducedMotion });
  propsRef.current = { direction, disabled, hovered, pressed, reducedMotion };

  const drawCanvas = useCallback(
    (dt: number): boolean => {
      const canvas = canvasRef.current;
      if (!canvas) return false;
      const ctx = canvas.getContext('2d');
      if (!ctx) return false;

      const p = propsRef.current;
      const size = 32;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const px = Math.round(size * dpr);
      if (canvas.width !== px || canvas.height !== px) {
        canvas.width = px;
        canvas.height = px;
      }

      let stillAnimating = false;
      const sign = p.direction === 'next' ? 1 : -1;

      // Press 3px shift spring.
      const shiftTarget = p.pressed && !p.disabled && !p.reducedMotion ? sign * 3 : 0;
      const force = (shiftTarget - pressShiftRef.current) * 520 - pressVelRef.current * 28;
      pressVelRef.current += force * dt;
      pressShiftRef.current += pressVelRef.current * dt;
      if (Math.abs(pressVelRef.current) > 0.01 || Math.abs(shiftTarget - pressShiftRef.current) > 0.01) {
        stillAnimating = true;
      } else {
        pressShiftRef.current = shiftTarget;
        pressVelRef.current = 0;
      }

      // Click 260ms triangle slide (6px in direction while fading to 30%, then returning).
      let triSlide = 0;
      let triAlphaMul = 1;
      if (clickAnimElapsedRef.current !== null && !p.reducedMotion) {
        clickAnimElapsedRef.current += dt;
        const t = clickAnimElapsedRef.current / 0.26;
        if (t >= 1) {
          clickAnimElapsedRef.current = null;
        } else {
          const wave = Math.sin(Math.PI * t);
          triSlide = sign * 6 * wave;
          triAlphaMul = 1 - 0.7 * wave;
          stillAnimating = true;
        }
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);
      ctx.fillStyle = '#ffffff';

      const baseAlpha = p.disabled ? 0.25 : p.hovered ? 1 : 0.8;

      // Batch into at most 2 fill() calls (bar + triangle).
      ctx.globalAlpha = baseAlpha;
      ctx.beginPath();
      for (let i = 0; i < dots.length; i += 1) {
        const d = dots[i];
        if (!d.isBar) continue;
        const colStagger = 1 - Math.min(0.4, d.col * 0.03);
        const x = d.x + pressShiftRef.current * colStagger;
        ctx.moveTo(x + SKIP_R, d.y);
        ctx.arc(x, d.y, SKIP_R, 0, Math.PI * 2);
      }
      ctx.fill();

      ctx.globalAlpha = baseAlpha * triAlphaMul;
      ctx.beginPath();
      for (let i = 0; i < dots.length; i += 1) {
        const d = dots[i];
        if (d.isBar) continue;
        const colStagger = 1 - Math.min(0.4, d.col * 0.03);
        const x = d.x + pressShiftRef.current * colStagger + triSlide;
        ctx.moveTo(x + SKIP_R, d.y);
        ctx.arc(x, d.y, SKIP_R, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.globalAlpha = 1;

      return stillAnimating;
    },
    [dots],
  );

  useLayoutEffect(() => {
    drawCanvas(0);
  }, [drawCanvas, disabled, hovered]);

  useEffect(() => {
    raf.wake();
  }, [disabled, hovered, pressed, raf]);

  useEffect(() => {
    return raf.subscribe(`skip-dots-${direction}`, (dt) => drawCanvas(dt));
  }, [direction, drawCanvas, raf]);

  return (
    <div className="relative h-[52px] w-[52px]">
      <SquircleFocusRing size={52} radius={18} visible={focused} />
      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          if (disabled) return;
          clickAnimElapsedRef.current = 0;
          raf.wake();
          onClick();
        }}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => {
          setHovered(false);
          setPressed(false);
        }}
        onPointerDown={() => setPressed(true)}
        onPointerUp={() => setPressed(false)}
        onPointerCancel={() => setPressed(false)}
        onFocus={(e) => {
          try {
            setFocused(e.currentTarget.matches(':focus-visible'));
          } catch {
            setFocused(true);
          }
        }}
        onBlur={() => setFocused(false)}
        aria-label={label}
        className="relative flex h-[52px] w-[52px] cursor-pointer items-center justify-center transition-colors duration-150 focus:outline-none disabled:cursor-not-allowed"
        style={{
          backgroundColor: !disabled && hovered ? 'rgba(255, 255, 255, 0.06)' : 'transparent',
          clipPath: `path('${squircle52}')`,
          WebkitClipPath: `path('${squircle52}')`,
        }}
      >
        <canvas ref={canvasRef} className="h-[32px] w-[32px]" aria-hidden="true" />
      </button>
    </div>
  );
});
