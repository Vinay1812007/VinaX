/**
 * Disco lights — the bigger scenes (1.42): mirror ball, stage, tunnel, dance
 * floor, and the extras that play over any scene (confetti, strobe lamps).
 * Each draws one frame from the shared `Stage` and keeps only its own
 * animation state; lights.ts owns the clock, the beat and the safety rules.
 *
 * Everything is plain 2D canvas: paths and a handful of gradients a frame,
 * no blur filters, no per-pixel work, so a mid-range phone keeps up.
 */

/** One frame, as every scene sees it. */
export interface Stage {
  ctx: CanvasRenderingContext2D;
  w: number;
  h: number;
  /** Milliseconds since the last frame (capped). */
  d: number;
  /** The show's own clock (ms, already scaled by speed and reduced motion). */
  t: number;
  /** Light, 0.2-1.5, already faded while one scene gives way to another. */
  b: number;
  /** The beat, 1 on the hit and falling. */
  pulse: number;
  /** Bass level 0-1, smoothed. */
  glow: number;
  /** High-end level 0-1. */
  sparkle: number;
  /** Goes up by one on a beat. */
  step: number;
  hue: (i: number) => number;
}

const TAU = Math.PI * 2;
const hsla = (h: number, s: number, l: number, a: number): string => `hsla(${h}, ${s}%, ${l}%, ${Math.max(0, Math.min(1, a))})`;
/** A steady 0-1 number for a pair of indexes (which floor tile is lit on which beat). */
const noise = (a: number, b: number): number => {
  const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/** A cone of light from (x, y) along `ang`, fading out over `len`. */
export function cone(ctx: CanvasRenderingContext2D, x: number, y: number, ang: number, spread: number, len: number, hue: number, a: number): void {
  const g = ctx.createLinearGradient(x, y, x + Math.cos(ang) * len, y + Math.sin(ang) * len);
  g.addColorStop(0, hsla(hue, 100, 66, a));
  g.addColorStop(0.35, hsla(hue, 100, 58, a * 0.42));
  g.addColorStop(1, hsla(hue, 100, 50, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + Math.cos(ang - spread) * len, y + Math.sin(ang - spread) * len);
  ctx.lineTo(x + Math.cos(ang + spread) * len, y + Math.sin(ang + spread) * len);
  ctx.closePath();
  ctx.fill();
}

/** A round glow. */
export function glowAt(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, hue: number, a: number, light = 60): void {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, hsla(hue, 100, light, a));
  g.addColorStop(1, hsla(hue, 100, 50, 0));
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

/** A turning mirror ball, two lamps on it, and its spots sweeping the whole room. */
export function mirrorBall(s: Stage): void {
  const { ctx, w, h, b, t, pulse, glow, sparkle, hue } = s;
  const cx = w / 2;
  const cy = h * 0.27;
  const R = Math.min(w, h) * (w > h ? 0.15 : 0.18);
  const turn = t * 0.00035;

  // The two lamps that light the ball, from the top corners.
  for (const side of [-1, 1]) {
    const lx = cx + side * w * 0.52;
    const ang = Math.atan2(cy + h * 0.04, cx - lx);
    cone(ctx, lx, -h * 0.04, ang, 0.09, Math.hypot(cx - lx, cy) * 1.15, hue(side > 0 ? 1 : 0), b * (0.3 + 0.25 * pulse));
  }

  // The room's spots: rows of them, all turning with the ball, longer the further they fall.
  const reach = Math.hypot(w, h) * 0.72;
  const a = b * (0.5 + 0.34 * pulse + 0.2 * glow);
  for (let row = 0; row < 8; row += 1) {
    const count = 13 + row * 4;
    const far = 0.22 + row * 0.115;
    const dir = row % 2 ? 1 : 0.8;
    for (let i = 0; i < count; i += 1) {
      const ang = (i / count) * TAU + turn * dir + row * 0.7;
      const x = cx + Math.cos(ang) * reach * far;
      const y = cy + Math.sin(ang) * reach * far;
      if (x < -20 || x > w + 20 || y < -20 || y > h + 20) continue;
      const tw = 0.72 + 0.28 * Math.sin(t * 0.005 + i * 2.1 + row);
      const size = R * (0.075 + 0.05 * far);
      ctx.fillStyle = hsla(hue(i % 5 === 0 ? 2 : (i + row) % 2), 92, 72, a * tw);
      ctx.beginPath();
      ctx.ellipse(x, y, size * (1 + far), size, ang, 0, TAU);
      ctx.fill();
    }
  }

  // The ball: a dark sphere tiled with little mirrors that catch the lamps as they pass.
  ctx.globalCompositeOperation = 'source-over';
  ctx.strokeStyle = hsla(hue(0), 10, 45, 0.7 * Math.min(1, b));
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(cx, 0);
  ctx.lineTo(cx, cy - R);
  ctx.stroke();
  const body = ctx.createRadialGradient(cx - R * 0.35, cy - R * 0.4, R * 0.1, cx, cy, R);
  body.addColorStop(0, hsla(hue(0), 22, 34, Math.min(1, b + 0.2)));
  body.addColorStop(1, hsla(hue(1), 30, 9, Math.min(1, b + 0.2)));
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, TAU);
  ctx.fill();
  const rows = 11;
  for (let j = 0; j < rows; j += 1) {
    const lat0 = (j / rows - 0.5) * Math.PI;
    const lat1 = ((j + 0.86) / rows - 0.5) * Math.PI;
    const n = Math.max(5, Math.round(22 * Math.cos((lat0 + lat1) / 2)));
    for (let i = 0; i < n; i += 1) {
      const lon = (((i / n) * TAU + turn * 3) % TAU) - Math.PI;
      const lonB = lon + (TAU / n) * 0.84;
      if (lon < -Math.PI / 2 || lonB > Math.PI / 2) continue;
      const y0 = cy + Math.sin(lat0) * R;
      const y1 = cy + Math.sin(lat1) * R;
      const r0 = Math.cos(lat0) * R;
      const r1 = Math.cos(lat1) * R;
      // How squarely this mirror faces a lamp right now.
      const shine = Math.max(0, Math.cos(lon + 0.75) * Math.cos(lat0 + 0.55)) ** 6 + Math.max(0, Math.cos(lon - 0.75) * Math.cos(lat0 + 0.55)) ** 6;
      const flick = noise(i, j) * (0.35 + 0.65 * sparkle);
      ctx.fillStyle = hsla(hue(lon < 0 ? 0 : 1), 60 - 30 * Math.min(1, shine), 24 + 62 * Math.min(1, shine + 0.35 * flick + 0.15 * pulse), Math.min(1, b));
      ctx.beginPath();
      ctx.moveTo(cx + Math.sin(lon) * r0, y0);
      ctx.lineTo(cx + Math.sin(lonB) * r0, y0);
      ctx.lineTo(cx + Math.sin(lonB) * r1, y1);
      ctx.lineTo(cx + Math.sin(lon) * r1, y1);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.globalCompositeOperation = 'lighter';
  glowAt(ctx, cx, h * 0.95, Math.max(w, h) * 0.55, hue(2), b * (0.1 + 0.16 * pulse));
  glowAt(ctx, cx, cy, R * 2.4, hue(0), b * (0.12 + 0.2 * pulse));
}

/** Moving-head lamps: a row above and a row on the floor, crossing in mirror image, a new figure every few beats. */
export class StageLights {
  private aim = [0, 0, 0, 0];

  draw(s: Stage): void {
    const { ctx, w, h, b, d, t, pulse, glow, step, hue } = s;
    const n = 4;
    const len = Math.hypot(w, h) * 0.98;
    const figure = Math.floor(step / 4) % 4;
    const k = Math.min(1, d / 320);
    for (let i = 0; i < n; i += 1) {
      const u = i / (n - 1) - 0.5;
      const target = figure === 0 ? u * 1.3 : figure === 1 ? -u * 1.7 : figure === 2 ? Math.sin(step * 1.7 + i) * 0.6 : 0.5 * (i % 2 ? 1 : -1);
      this.aim[i] += (target - this.aim[i]) * k;
    }
    const a = b * (0.3 + 0.42 * pulse + 0.12 * glow);
    for (let i = 0; i < n; i += 1) {
      const x = w * ((i + 0.5) / n);
      const sway = Math.sin(t * 0.0009 + i * 0.9) * 0.14;
      const lean = this.aim[i] + sway;
      const width = 0.045 + 0.03 * glow;
      cone(ctx, x, -6, Math.PI / 2 - lean, width, len, hue(i), a);
      cone(ctx, x, h + 6, -Math.PI / 2 + lean, width, len, hue(i + 1), a * 0.8);
      glowAt(ctx, x, 0, Math.min(w, h) * 0.13, hue(i), b * (0.5 + 0.4 * pulse), 74);
      glowAt(ctx, x, h, Math.min(w, h) * 0.13, hue(i + 1), b * (0.4 + 0.4 * pulse), 74);
    }
    // Haze drifting through the beams.
    for (let i = 0; i < 3; i += 1) {
      const x = w * (0.5 + 0.55 * Math.sin(t * 0.00016 + i * 2.1));
      glowAt(ctx, x, h * (0.35 + 0.16 * i), Math.max(w, h) * 0.42, hue(i + 2), b * (0.07 + 0.05 * glow));
    }
  }
}

/** Neon rings flying out of the middle; each beat sends a brighter one. */
export class Tunnel {
  private rings: Array<{ z: number; hue: number; hot: boolean }> = [];
  private lastStep = -1;
  private since = 0;

  draw(s: Stage): void {
    const { ctx, w, h, b, d, t, pulse, glow, step, hue } = s;
    const beat = step !== this.lastStep && this.lastStep >= 0;
    this.lastStep = step;
    this.since += d;
    if (!this.rings.length) for (let i = 0; i < 9; i += 1) this.rings.push({ z: 0.06 + i * 0.11, hue: hue(i), hot: i % 3 === 0 });
    if (beat || this.since > 420) {
      this.rings.push({ z: 0.03, hue: hue(this.rings.length), hot: beat });
      this.since = 0;
    }
    if (this.rings.length > 26) this.rings.splice(0, this.rings.length - 26);
    const cx = w * (0.5 + 0.05 * Math.sin(t * 0.0005));
    const cy = h * (0.5 + 0.04 * Math.cos(t * 0.0004));
    const reach = Math.hypot(w, h) * 0.62;
    // The show's clock carries speed and reduced motion: read this frame's share of it.
    const move = this.prevT == null ? 0 : Math.max(0, t - this.prevT);
    this.prevT = t;
    ctx.lineJoin = 'round';
    for (const r of this.rings) {
      r.z += move * (0.00016 + r.z * 0.0011);
      const size = r.z * r.z * reach + r.z * reach * 0.12;
      const a = b * Math.min(1, r.z * 3) * (r.hot ? 0.95 : 0.45) * (0.7 + 0.3 * pulse);
      const turn = t * 0.00022 + r.z * 0.9;
      const path = (): void => {
        ctx.beginPath();
        for (let i = 0; i <= 6; i += 1) {
          const ang = turn + (i / 6) * TAU;
          const x = cx + Math.cos(ang) * size;
          const y = cy + Math.sin(ang) * size;
          if (i) ctx.lineTo(x, y);
          else ctx.moveTo(x, y);
        }
        ctx.closePath();
      };
      path();
      ctx.strokeStyle = hsla(r.hue, 100, 58, a * 0.28);
      ctx.lineWidth = 6 + r.z * 26;
      ctx.stroke();
      ctx.strokeStyle = hsla(r.hue, 100, 74, a);
      ctx.lineWidth = 1.2 + r.z * 4;
      ctx.stroke();
    }
    this.rings = this.rings.filter((r) => r.z < 1.25);
    glowAt(ctx, cx, cy, Math.min(w, h) * (0.16 + 0.1 * glow), hue(0), b * (0.4 + 0.4 * pulse), 72);
  }
  private prevT: number | null = null;
}

const COLS = 8;
const ROWS = 7;

/** A lit dance floor running to the horizon: a new pattern of tiles on every beat, each fading over to its next colour. */
export class DanceFloor {
  private lit = new Float32Array(COLS * ROWS);

  draw(s: Stage): void {
    const { ctx, w, h, b, d, t, pulse, glow, step, hue } = s;
    const horizon = h * (w > h ? 0.44 : 0.5);
    const cx = w / 2;
    const near = Math.max(w * 0.86, h * 0.62);
    const far = near * 0.2;
    // Rows get deeper toward the viewer.
    const yAt = (r: number): number => horizon + (h * 1.02 - horizon) * (r / ROWS) ** 1.7;
    const halfAt = (y: number): number => far + (near - far) * ((y - horizon) / (h * 1.02 - horizon));
    const k = Math.min(1, d / 170);
    const pattern = Math.floor(step / 8) % 3;
    for (let r = 0; r < ROWS; r += 1) {
      const y0 = yAt(r);
      const y1 = yAt(r + 0.93);
      const h0 = halfAt(y0);
      const h1 = halfAt(y1);
      for (let c = 0; c < COLS; c += 1) {
        const i = r * COLS + c;
        const on = pattern === 0 ? (r + c + step) % 2 === 0 : pattern === 1 ? noise(i, step) > 0.45 : (Math.max(Math.abs(c - 3.5), Math.abs(r - 3)) + step) % 3 < 1.2;
        this.lit[i] += ((on ? 1 : 0.1) - this.lit[i]) * k;
        const a = b * this.lit[i] * (0.5 + 0.28 * pulse + 0.12 * glow) * (0.45 + 0.55 * ((r + 1) / ROWS));
        const u0 = (c / COLS) * 2 - 1;
        const u1 = ((c + 0.93) / COLS) * 2 - 1;
        ctx.fillStyle = hsla(hue((c + r * 3) % 7), 100, 56, a);
        ctx.beginPath();
        ctx.moveTo(cx + u0 * h0, y0);
        ctx.lineTo(cx + u1 * h0, y0);
        ctx.lineTo(cx + u1 * h1, y1);
        ctx.lineTo(cx + u0 * h1, y1);
        ctx.closePath();
        ctx.fill();
      }
    }
    glowAt(ctx, cx, horizon, Math.max(w, h) * 0.45, hue(1), b * (0.16 + 0.24 * pulse));
    for (let i = 0; i < 4; i += 1) {
      const lean = Math.sin(t * 0.0007 + i * 1.4) * 0.5;
      cone(ctx, w * ((i + 0.5) / 4), -6, Math.PI / 2 - lean, 0.06, h * 0.95, hue(i + 1), b * (0.2 + 0.3 * pulse));
    }
  }
}

interface Paper { x: number; y: number; vx: number; vy: number; spin: number; ang: number; hue: number; size: number }
/** Confetti never comes closer together than this. */
export const CONFETTI_GAP_MS = 9000;
const PAPERS = 90;

/** Coloured paper thrown from both sides on a big beat, falling through the lights. */
export class Confetti {
  private papers: Paper[] = [];
  private last = -Infinity;
  bursts = 0;
  private readonly rand: () => number;
  constructor(rand: () => number) {
    this.rand = rand;
  }

  throwIt(now: number, w: number, h: number, hue: (i: number) => number): void {
    if (now - this.last < CONFETTI_GAP_MS) return;
    this.last = now;
    this.bursts += 1;
    const r = this.rand;
    for (let i = 0; i < PAPERS; i += 1) {
      const left = i % 2 === 0;
      this.papers.push({
        x: left ? -8 : w + 8, y: h * (0.45 + 0.25 * r()),
        vx: (left ? 1 : -1) * w * (0.00025 + 0.00085 * r()), vy: -h * (0.0005 + 0.0008 * r()),
        spin: (r() - 0.5) * 0.02, ang: r() * TAU, hue: hue(i), size: 5 + 6 * r(),
      });
    }
    if (this.papers.length > PAPERS * 2) this.papers.splice(0, this.papers.length - PAPERS * 2);
  }

  draw(ctx: CanvasRenderingContext2D, h: number, d: number, b: number): void {
    if (!this.papers.length) return;
    ctx.globalCompositeOperation = 'source-over';
    for (const p of this.papers) {
      p.vy += h * 0.0000011 * d;
      p.vy = Math.min(p.vy, h * 0.00028);
      p.vx *= Math.exp(-d / 900);
      p.x += p.vx * d + Math.sin(p.ang) * 0.03 * d;
      p.y += p.vy * d;
      p.ang += p.spin * d;
      const flat = Math.cos(p.ang * 1.7);
      ctx.fillStyle = hsla(p.hue, 95, 52 + 18 * Math.abs(flat), Math.min(1, b + 0.25));
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.ang);
      ctx.fillRect(-p.size / 2, (-p.size * 0.6 * flat) / 2, p.size, p.size * 0.6 * flat);
      ctx.restore();
    }
    this.papers = this.papers.filter((p) => p.y < h + 20);
    ctx.globalCompositeOperation = 'lighter';
  }
}
