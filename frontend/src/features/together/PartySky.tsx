import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useRoom } from './room';
import type { PartyKind } from './party';

const COLOURS = ['rgb(30 215 96)', 'rgb(255 92 168)', 'rgb(255 209 71)', 'rgb(86 180 255)', 'rgb(174 112 255)', 'rgb(255 122 64)'];
const still = (): boolean => document.documentElement.classList.contains('reduce-motion') || !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

interface Bit { x: number; y: number; vx: number; vy: number; g: number; drag: number; size: number; spin: number; turn: number; c: string; born: number; life: number; round: boolean }

/** Confetti and fireworks: one canvas, gone when the last piece has landed. */
function Pieces({ kind }: { kind: 'confetti' | 'fireworks' }): ReactNode {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const W = window.innerWidth;
    const H = window.innerHeight;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.scale(dpr, dpr);
    const rnd = (a: number, b: number): number => a + Math.random() * (b - a);
    const pick = (): string => COLOURS[Math.floor(Math.random() * COLOURS.length)];
    const bits: Bit[] = [];
    if (kind === 'confetti') {
      // Two cannons, from the bottom corners.
      const n = Math.min(170, Math.round(W / 5) + 70);
      for (let i = 0; i < n; i += 1) {
        const left = i % 2 === 0;
        bits.push({ x: left ? -8 : W + 8, y: H * 0.92, vx: (left ? 1 : -1) * rnd(0.15, 1) * Math.min(W, 1100) * 0.95, vy: -rnd(0.75, 1.55) * H, g: H * 1.15, drag: 0.9, size: rnd(6, 11), spin: rnd(-9, 9), turn: rnd(0, 6), c: pick(), born: rnd(0, 0.35), life: 3.9, round: false });
      }
    } else {
      for (let s = 0; s < 6; s += 1) {
        const x = rnd(0.15, 0.85) * W;
        const y = rnd(0.14, 0.46) * H;
        const c = pick();
        const reach = rnd(0.16, 0.26) * Math.max(320, Math.min(W, H));
        for (let i = 0; i < 44; i += 1) {
          const a = (i / 44) * Math.PI * 2;
          const v = reach * rnd(1.4, 2.3);
          bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 60, drag: 2.1, size: rnd(2, 3.6), spin: 0, turn: 0, c: i % 5 === 0 ? 'rgb(255 255 255)' : c, born: s * 0.62 + rnd(0, 0.04), life: 1.7, round: true });
        }
      }
    }
    let raf = 0;
    const began = performance.now();
    const frame = (now: number): void => {
      const t = (now - began) / 1000;
      ctx.clearRect(0, 0, W, H);
      let left = false;
      for (const b of bits) {
        const age = t - b.born;
        if (age > b.life) continue;
        left = true;
        if (age < 0) continue;
        // Where a slowing piece is after `age` seconds: exact, so a slow phone draws fewer frames of the same flight.
        const k = (1 - Math.exp(-b.drag * age)) / b.drag;
        const x = b.x + b.vx * k;
        const y = b.y + b.vy * k + (b.g / b.drag) * (age - k);
        ctx.globalAlpha = Math.min(1, (b.life - age) / (b.life * 0.35));
        ctx.fillStyle = b.c;
        if (b.round) {
          ctx.beginPath();
          ctx.arc(x, y, b.size, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(b.turn + b.spin * age);
          ctx.scale(1, Math.cos(b.turn + b.spin * 0.8 * age));
          ctx.fillRect(-b.size / 2, -b.size / 3, b.size, b.size * 0.66);
          ctx.restore();
        }
      }
      if (left) raf = requestAnimationFrame(frame);
      else ctx.clearRect(0, 0, W, H);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [kind]);
  return <canvas ref={ref} className="vx-lt-pieces" />;
}

/** 3, 2, 1, and the confetti goes. */
function Drop({ calm }: { calm: boolean }): ReactNode {
  const [n, setN] = useState(3);
  useEffect(() => {
    if (n === 0) return;
    const t = window.setTimeout(() => setN(n - 1), 800);
    return () => window.clearTimeout(t);
  }, [n]);
  return (
    <>
      {n > 0 ? <span key={n} className="vx-lt-count">{n}</span> : calm ? null : <Pieces kind="confetti" />}
    </>
  );
}

function Moment({ kind }: { kind: PartyKind }): ReactNode {
  const [calm] = useState(still);
  if (kind === 'drop') return <Drop calm={calm} />;
  // Reduced motion: the line above says what happened, and nothing flies.
  if (calm) return null;
  if (kind === 'confetti' || kind === 'fireworks') return <Pieces kind={kind} />;
  // Slow sweeping beams, never a flash (WCAG 2.3.1).
  if (kind === 'lights') return <div className="vx-lt-beams"><i /><i /><i /><i /><i /></div>;
  return (
    <div className="vx-lt-wave">
      {Array.from({ length: 12 }, (_, i) => <span key={i} style={{ animationDelay: `${i * 0.11}s` }}>👋</span>)}
    </div>
  );
}

/** The party moment that is on, over the whole screen, and who set it off. */
export function PartySky(): ReactNode {
  const now = useRoom((s) => s.party);
  if (!now) return null;
  return (
    <>
      <Moment key={now.id} kind={now.kind} />
      <p key={`by-${now.id}`} className="vx-lt-said">{now.by ?? 'You'} {now.by === null && now.kind === 'drop' ? 'are counting down' : now.said}</p>
    </>
  );
}
