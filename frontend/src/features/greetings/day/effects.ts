/**
 * What moves over the app all day: snow that settles on the player, small
 * fireworks and gold dust, or balloons, paper and bunting. Each effect keeps
 * its own pieces and paints one frame of them; run.ts owns the canvas.
 */
import { balloon, crystal, softDot, type Sprite } from './sprites';

export interface Room {
  w: number;
  h: number;
  /** Below the phone's status bar. */
  top: number;
  k: number;
  light: boolean;
  touch: boolean;
  /** Things snow can lie on: the top edges of the player and the tab bar. */
  ledges: { x: number; y: number; w: number }[];
  /** The pointer, when there is a mouse. */
  mouse: { x: number; y: number; vx: number } | null;
}

export interface Effect {
  /** `amount` 0 … 1: how much of it this device can afford. */
  step: (dt: number, t: number, room: Room, amount: number) => void;
  paint: (g: CanvasRenderingContext2D, t: number, room: Room) => void;
}

const rnd = (a = 1, b = 0): number => b + Math.random() * (a - b);
const TAU = Math.PI * 2;

/* ------------------------------------------------------------ Christmas -- */

interface Flake { x: number; y: number; deep: number; phase: number; turn: number; kind: number }

/** Snow per window: denser on a big screen, never a blizzard. */
export const flakeCount = (w: number, h: number, touch: boolean): number => Math.round(Math.max(36, Math.min(touch ? 100 : 190, (w * h) / (touch ? 3900 : 7000))));

const STEP = 6;
const DEEPEST = 11;

/** Snow lying along an edge: a row of heights that fills in and evens out. */
export class Drift {
  heights: number[] = [];
  constructor(public x: number, public y: number, public w: number) {
    this.fit(x, y, w);
  }
  fit(x: number, y: number, w: number): void {
    const n = Math.max(2, Math.ceil(w / STEP) + 1);
    if (n !== this.heights.length) this.heights = Array.from({ length: n }, (_, i) => this.heights[i] ?? Math.min(this.limit(i, n), 4.6 + 1.7 * Math.sin(i * 0.31) + 1.1 * Math.sin(i * 0.83)));
    Object.assign(this, { x, y, w });
  }
  /** How deep it may get here: rounded off towards the ends. */
  private limit(i: number, n = this.heights.length): number {
    const fromEnd = Math.min(i, n - 1 - i) * STEP;
    return DEEPEST * Math.min(1, Math.sqrt(fromEnd / 46)) * (0.72 + 0.28 * Math.sin(i * 0.17 + 1));
  }
  land(x: number, size: number): void {
    const i = Math.round((x - this.x) / STEP);
    for (let j = -2; j <= 2; j++) {
      const at = i + j;
      if (at < 0 || at >= this.heights.length) continue;
      this.heights[at] = Math.min(this.limit(at), this.heights[at] + size * [0.5, 0.3, 0.12][Math.abs(j)]);
    }
  }
  settle(): void {
    const h = this.heights;
    for (let i = 0; i < h.length; i++) {
      const even = ((h[i - 1] ?? 0) + h[i] * 2 + (h[i + 1] ?? 0)) / 4;
      h[i] = Math.max(0, Math.min(this.limit(i), h[i] + (even - h[i]) * 0.12));
    }
  }
}

function lights(g: CanvasRenderingContext2D, t: number, { w, top, light }: Room): void {
  const span = w < 600 ? 92 : 132;
  const n = Math.ceil(w / span);
  const wide = w / n;
  g.strokeStyle = light ? 'rgb(38 74 58 / 0.7)' : 'rgb(96 128 112 / 0.75)';
  g.lineWidth = 1.2;
  g.beginPath();
  for (let i = 0; i < n; i++) {
    g.moveTo(i * wide, top - 1);
    g.quadraticCurveTo((i + 0.5) * wide, top + 15, (i + 1) * wide, top - 1);
  }
  g.stroke();
  const colours = ['255 201 107', '255 92 82', '120 214 150', '122 184 255'];
  let c = 0;
  for (let i = 0; i < n; i++) {
    for (const s of [0.16, 0.39, 0.61, 0.84]) {
      const x = (i + s) * wide;
      const y = top - 1 + 4 * 16 * 0.5 * s * (1 - s) + 3.5;
      const rgb = colours[c++ % 4];
      const on = 0.55 + 0.45 * Math.sin(t * 1.5 + c * 1.9);
      const r = 9 + 4 * on;
      const glow = g.createRadialGradient(x, y, 0, x, y, r);
      glow.addColorStop(0, `rgb(${rgb} / ${(0.6 * on).toFixed(3)})`);
      glow.addColorStop(1, `rgb(${rgb} / 0)`);
      g.fillStyle = glow;
      g.fillRect(x - r, y - r, r * 2, r * 2);
      g.fillStyle = `rgb(${rgb} / ${(0.65 + 0.35 * on).toFixed(3)})`;
      g.beginPath();
      g.ellipse(x, y, 2.3, 3.4, 0, 0, TAU);
      g.fill();
    }
  }
}

export function christmasDay(): Effect {
  const flakes: Flake[] = [];
  const drifts: Drift[] = [];
  let art: { light: boolean; soft: Sprite; far: Sprite; ice: Sprite[] } | null = null;
  const fresh = (room: Room, above: boolean): Flake => {
    const deep = Math.random() ** 1.7; // most of the snow is far away
    return { x: rnd(room.w + 80, -40), y: above ? rnd(-8, -60) : rnd(room.h), deep, phase: rnd(TAU), turn: rnd(0.7, -0.7), kind: deep > 0.45 && Math.random() < 0.4 ? Math.floor(rnd(3)) : -1 };
  };
  const radius = (f: Flake) => (f.kind < 0 ? 1.1 + f.deep * 3.2 : 4.5 + f.deep * 4.5);
  return {
    step(dt, t, room, amount) {
      const want = Math.round(flakeCount(room.w, room.h, room.touch) * amount);
      while (flakes.length < want) flakes.push(fresh(room, false));
      flakes.length = Math.min(flakes.length, want);
      room.ledges.forEach((l, i) => (drifts[i] ? drifts[i].fit(l.x, l.y, l.w) : drifts.push(new Drift(l.x, l.y, l.w))));
      drifts.length = room.ledges.length;
      const wind = Math.sin(t * 0.13) * 16 + Math.sin(t * 0.047 + 1.7) * 11;
      for (const f of flakes) {
        const was = f.y;
        f.phase += dt * (0.5 + f.deep * 0.6);
        f.x += (wind * (0.35 + f.deep) + Math.cos(f.phase) * (7 + 12 * f.deep)) * dt;
        f.y += (16 + f.deep * 44) * dt;
        const m = room.mouse;
        if (m) {
          // A hand through the snow: near flakes are swept along and aside.
          const dx = f.x - m.x;
          const dy = f.y - m.y;
          const near = 1 - Math.hypot(dx, dy) / 110;
          if (near > 0) {
            f.x += (dx * 0.9 + m.vx * 0.35) * near * dt * (0.4 + f.deep);
            f.y += dy * 0.5 * near * dt;
          }
        }
        const under = drifts.find((d) => f.deep > 0.12 && was < d.y && f.y >= d.y - 3 && f.x >= d.x && f.x <= d.x + d.w);
        if (under) {
          under.land(f.x, radius(f) * 0.42);
          Object.assign(f, fresh(room, true));
        } else if (f.y > room.h + 12) Object.assign(f, fresh(room, true));
        if (f.x < -50) f.x += room.w + 90;
        else if (f.x > room.w + 50) f.x -= room.w + 90;
      }
      for (const d of drifts) d.settle();
    },
    paint(g, t, room) {
      if (art?.light !== room.light) {
        // White by night; by day a cool blue, so it shows on white panels.
        const rgb = room.light ? '132 164 200' : '255 255 255';
        art = { light: room.light, soft: softDot(rgb, room.k), far: softDot(rgb, room.k, 0.1), ice: [0, 1, 2].map((i) => crystal(rgb, room.k, i)) };
      }
      for (const f of flakes) {
        const r = radius(f);
        g.globalAlpha = f.kind < 0 ? 0.32 + f.deep * 0.5 : 0.55 + f.deep * 0.3;
        if (f.kind < 0) g.drawImage(f.deep < 0.3 ? art.far : art.soft, f.x - r, f.y - r, r * 2, r * 2);
        else {
          g.save();
          g.translate(f.x, f.y);
          g.rotate(f.phase * f.turn);
          g.drawImage(art.ice[f.kind], -r, -r, r * 2, r * 2);
          g.restore();
        }
      }
      g.globalAlpha = 1;
      for (const d of drifts) {
        const line = () => {
          const last = d.heights.length - 1;
          g.beginPath();
          g.moveTo(d.x, d.y + 1);
          for (let i = 0; i < last; i++) {
            const x = d.x + Math.min(d.w, i * STEP);
            const nx = d.x + Math.min(d.w, (i + 1) * STEP);
            g.quadraticCurveTo(x, d.y - d.heights[i], (x + nx) / 2, d.y - (d.heights[i] + d.heights[i + 1]) / 2);
          }
          g.lineTo(d.x + d.w, d.y + 1);
        };
        const fill = g.createLinearGradient(0, d.y - DEEPEST, 0, d.y + 1);
        fill.addColorStop(0, 'rgb(255 255 255)');
        fill.addColorStop(0.5, 'rgb(250 252 255)');
        fill.addColorStop(1, room.light ? 'rgb(206 221 238)' : 'rgb(208 221 238)');
        g.fillStyle = fill;
        line();
        g.fill();
        if (room.light) {
          g.strokeStyle = 'rgb(140 168 200 / 0.7)';
          g.lineWidth = 1;
          g.stroke();
        }
      }
      lights(g, t, room);
    },
  };
}

/* ------------------------------------------------------------- New Year -- */

interface Ember { x: number; y: number; vx: number; vy: number; age: number; life: number; rgb: string; size: number; drag: number; fall: number; px: number[]; py: number[] }
interface Rocket { x: number; y: number; to: number; vy: number; rgb: string; willow: boolean }

const FIRE = ['255 196 84', '255 110 140', '120 180 255', '150 240 200', '255 236 205', '200 150 255'];
const FIRE_DAY = ['196 122 0', '210 40 90', '30 96 210', '0 134 96', '176 96 20', '122 60 200'];
const TRAIL = 7;

/** Gold stars on threads along the top edge, turning in the light. */
function stars(g: CanvasRenderingContext2D, t: number, { w, top, light }: Room): void {
  const n = Math.max(7, Math.round(w / 74));
  for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) / n) * w + Math.sin(t * 0.7 + i * 1.9) * 1.6;
    const y = top + 8 + 7 * ((i * 0.618) % 1);
    const r = 4.2 + 1.8 * ((i * 0.382) % 1);
    const turn = Math.cos(t * (0.5 + 0.25 * ((i * 0.7) % 1)) + i * 2.1);
    g.strokeStyle = light ? 'rgb(150 104 20 / 0.55)' : 'rgb(255 222 150 / 0.4)';
    g.lineWidth = 0.8;
    g.beginPath();
    g.moveTo(((i + 0.5) / n) * w, top - 2);
    g.lineTo(x, y - r);
    g.stroke();
    const bright = 0.5 + 0.5 * Math.abs(turn);
    g.fillStyle = light ? `rgb(${200 - 30 * bright} ${140 - 24 * bright} 24)` : `rgb(255 ${Math.round(176 + 60 * bright)} ${Math.round(70 + 110 * bright)})`;
    g.beginPath();
    for (let k = 0; k < 10; k++) {
      const a = (k * Math.PI) / 5 - Math.PI / 2;
      const long = k % 2 ? r * 0.45 : r;
      g.lineTo(x + Math.cos(a) * long * (0.25 + 0.75 * Math.abs(turn)), y + Math.sin(a) * long);
    }
    g.closePath();
    g.fill();
  }
}

export function newYearDay(): Effect {
  let embers: Ember[] = [];
  let rockets: Rocket[] = [];
  const dust: { x: number; y: number; v: number; phase: number; r: number }[] = [];
  let next = 0.8;
  let spark: { light: boolean; s: Sprite } | null = null;
  const burst = (r: Rocket, amount: number, size: number) => {
    const n = Math.round((r.willow ? 54 : 72) * (0.5 + amount * 0.5));
    for (let i = 0; i < n; i++) {
      // Points on a ball seen from the front, so the middle is as full as a real shell's.
      const z = rnd(1, -1);
      const a = i * 2.39996;
      const flat = Math.sqrt(1 - z * z);
      const v = size * (r.willow ? 0.8 : 1) * rnd(1.06, 0.88);
      embers.push({ x: r.x, y: r.y, vx: Math.cos(a) * flat * v, vy: Math.sin(a) * flat * v, age: 0, life: r.willow ? rnd(2.9, 2.1) : rnd(1.9, 1.2), rgb: r.rgb, size: 0.9 + (z + 1) * 0.5, drag: r.willow ? 1.5 : 2.1, fall: r.willow ? 34 : 46, px: [], py: [] });
    }
  };
  return {
    step(dt, _t, room, amount) {
      const small = room.w < 600;
      next -= dt;
      if (next <= 0) {
        next = rnd(5.5, 2.6);
        const pair = Math.random() < 0.35 ? 2 : 1;
        for (let i = 0; i < pair; i++) {
          const to = room.top + rnd(room.h * 0.36, 50);
          rockets.push({ x: rnd(room.w * 0.94, room.w * 0.06), y: room.h * 0.78, to, vy: -(room.h * 0.78 - to) / rnd(1.15, 0.85), rgb: (room.light ? FIRE_DAY : FIRE)[Math.floor(rnd(6))], willow: Math.random() < 0.3 });
        }
      }
      for (const r of rockets) {
        r.y += r.vy * dt * Math.max(0.25, Math.min(1, (r.y - r.to) / (room.h * 0.2)));
        if (r.y - r.to < 6) {
          r.vy = 0;
          burst(r, amount, small ? 150 : 235);
        }
      }
      rockets = rockets.filter((r) => r.vy);
      for (const e of embers) {
        e.px.unshift(e.x);
        e.py.unshift(e.y);
        if (e.px.length > TRAIL) {
          e.px.pop();
          e.py.pop();
        }
        const k = Math.exp(-e.drag * dt);
        e.vx *= k;
        e.vy = e.vy * k + e.fall * dt;
        e.x += e.vx * dt;
        e.y += e.vy * dt;
        e.age += dt;
      }
      embers = embers.filter((e) => e.age < e.life);
      const want = Math.round((small ? 22 : 54) * amount);
      while (dust.length < want) dust.push({ x: rnd(room.w), y: rnd(room.h), v: rnd(22, 9), phase: rnd(TAU), r: rnd(1.9, 0.8) });
      dust.length = Math.min(dust.length, want);
      for (const d of dust) {
        d.y += d.v * dt;
        d.phase += dt * 1.6;
        d.x += Math.sin(d.phase * 0.6) * 7 * dt;
        if (d.y > room.h + 6) Object.assign(d, { y: -6, x: rnd(room.w) });
      }
    },
    paint(g, t, room) {
      const gold = room.light ? '190 130 20' : '255 205 110';
      if (spark?.light !== room.light) spark = { light: room.light, s: softDot(gold, room.k, 0.12) };
      for (const d of dust) {
        const shine = Math.max(0, Math.sin(d.phase * 2)) ** 3;
        g.globalAlpha = 0.28 + 0.65 * shine;
        const r = d.r * (2 + shine * 1.6);
        g.drawImage(spark.s, d.x - r, d.y - r, r * 2, r * 2);
      }
      // Light adds up in the dark; on white it has to be ink.
      g.globalCompositeOperation = room.light ? 'source-over' : 'lighter';
      g.lineCap = 'round';
      for (const r of rockets) {
        const tail = g.createLinearGradient(0, r.y, 0, r.y + 46);
        tail.addColorStop(0, `rgb(${gold} / 0.85)`);
        tail.addColorStop(1, `rgb(${gold} / 0)`);
        g.globalAlpha = 1;
        g.strokeStyle = tail;
        g.lineWidth = 1.8;
        g.beginPath();
        g.moveTo(r.x, r.y);
        g.lineTo(r.x + Math.sin(r.y * 0.09) * 1.5, r.y + 46);
        g.stroke();
      }
      for (const e of embers) {
        const left = 1 - e.age / e.life;
        // Embers gutter out: they flicker in their last third.
        const flicker = left < 0.35 ? 0.45 + 0.55 * Math.abs(Math.sin(e.age * 34 + e.vx)) : 1;
        const hot = e.age < 0.16 && !room.light;
        g.strokeStyle = hot ? 'rgb(255 250 235)' : `rgb(${e.rgb})`;
        for (let i = 0; i < e.px.length - 1; i += 2) {
          g.globalAlpha = Math.min(1, left * 1.5) * flicker * (1 - i / TRAIL) * 0.8;
          g.lineWidth = e.size * (1 - i / (TRAIL * 1.3)) * 1.5;
          g.beginPath();
          g.moveTo(i ? e.px[i - 1] : e.x, i ? e.py[i - 1] : e.y);
          g.lineTo(e.px[i + 1], e.py[i + 1]);
          g.stroke();
        }
      }
      g.globalCompositeOperation = 'source-over';
      g.globalAlpha = 1;
      stars(g, t, room);
    },
  };
}

/* ------------------------------------------------------------- Birthday -- */

const PARTY: [string, string][] = [['240 71 106', '160 20 60'], ['255 176 46', '196 104 0'], ['124 92 255', '66 36 180'], ['255 128 72', '196 60 14'], ['46 190 160', '8 116 96']];

export function birthdayDay(): Effect {
  const up: { x: number; y: number; v: number; phase: number; size: number; c: number }[] = [];
  const paper: { x: number; y: number; v: number; a: number; b: number; c: number }[] = [];
  let skins: Sprite[] | null = null;
  let next = 0.4;
  return {
    step(dt, _t, room, amount) {
      const small = room.w < 600;
      next -= dt;
      if (next <= 0 && up.length < (small ? 4 : 9)) {
        next = rnd(small ? 5 : 3.2, small ? 2.6 : 1.4);
        // Mostly up the sides, where there is less to read.
        const side = rnd(0.22, 0.02) * room.w;
        const x = Math.random() < 0.7 ? (Math.random() < 0.5 ? side : room.w - side) : rnd(room.w);
        up.push({ x, y: room.h + 70, v: rnd(52, 32), phase: rnd(TAU), size: rnd(1.15, 0.75) * (small ? 0.72 : 1), c: Math.floor(rnd(PARTY.length)) });
      }
      for (const b of up) {
        b.phase += dt;
        b.y -= b.v * dt;
        b.x += Math.sin(b.phase * 0.8) * 9 * dt;
      }
      for (let i = up.length - 1; i >= 0; i--) if (up[i].y < -130) up.splice(i, 1);
      const want = Math.round((small ? 16 : 40) * amount);
      while (paper.length < want) paper.push({ x: rnd(room.w), y: rnd(room.h), v: rnd(46, 24), a: rnd(TAU), b: rnd(TAU), c: Math.floor(rnd(PARTY.length)) });
      paper.length = Math.min(paper.length, want);
      for (const p of paper) {
        p.a += dt * 2.6;
        p.b += dt * 1.3;
        p.y += p.v * dt;
        p.x += Math.sin(p.b) * 16 * dt;
        if (p.y > room.h + 8) Object.assign(p, { y: -8, x: rnd(room.w) });
      }
    },
    paint(g, t, room) {
      skins ??= PARTY.map(([rgb, dark]) => balloon(rgb, dark, room.k));
      for (const p of paper) {
        g.save();
        g.translate(p.x, p.y);
        g.rotate(p.b);
        g.scale(1, Math.cos(p.a));
        g.globalAlpha = 0.9;
        g.fillStyle = `rgb(${PARTY[p.c][0]})`;
        g.fillRect(-3.4, -2.2, 6.8, 4.4);
        g.restore();
      }
      for (const b of up) {
        g.save();
        g.translate(b.x, b.y);
        g.rotate(Math.sin(b.phase * 0.8) * 0.07);
        g.scale(b.size, b.size);
        g.globalAlpha = 0.92;
        g.strokeStyle = room.light ? 'rgb(90 60 80 / 0.5)' : 'rgb(255 240 230 / 0.5)';
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(0, 28);
        g.bezierCurveTo(Math.sin(b.phase * 1.4) * 9, 48, -Math.sin(b.phase * 1.4) * 9, 66, Math.sin(b.phase) * 5, 88);
        g.stroke();
        g.drawImage(skins[b.c], -22, -29, 44, 58);
        g.restore();
      }
      g.globalAlpha = 1;
      // Bunting along the top, stirring a little.
      const span = room.w < 600 ? 128 : 190;
      const n = Math.ceil(room.w / span);
      const wide = room.w / n;
      const y0 = room.top - 2;
      g.strokeStyle = room.light ? 'rgb(120 84 96 / 0.7)' : 'rgb(255 232 220 / 0.55)';
      g.lineWidth = 1.2;
      for (let i = 0; i < n; i++) {
        g.beginPath();
        g.moveTo(i * wide, y0);
        g.quadraticCurveTo((i + 0.5) * wide, y0 + 16, (i + 1) * wide, y0);
        g.stroke();
        const flags = 6;
        for (let j = 0; j < flags; j++) {
          const s = (j + 0.5) / flags;
          const x = (i + s) * wide;
          const y = y0 + 32 * s * (1 - s);
          const lean = Math.sin(t * 1.3 + i * 2 + j * 0.8) * 1.8;
          const half = wide / flags / 2.7;
          g.fillStyle = `rgb(${PARTY[(i * flags + j) % PARTY.length][0]})`;
          g.beginPath();
          g.moveTo(x - half, y);
          g.lineTo(x + half, y);
          g.lineTo(x + lean, y + 13);
          g.closePath();
          g.fill();
        }
      }
    },
  };
}
