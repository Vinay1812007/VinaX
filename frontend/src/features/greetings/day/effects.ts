/**
 * What moves over the app all day: snow that settles on the player under a fir
 * garland; fireworks, gold foil and mirror balls; or balloons under warm lamps.
 * Each effect keeps its own pieces and paints one frame of them; run.ts owns
 * the canvas.
 */
import { flake, prop, softDot, type Sprite } from './sprites';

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

/** One strip along the top edge, tile after tile, each a whole number of times across. */
function along(g: CanvasRenderingContext2D, img: Sprite, w: number, y: number, h: number, tile: number): void {
  const n = Math.max(1, Math.round(w / tile));
  for (let i = 0; i < n; i++) g.drawImage(img, (i * w) / n, y, w / n + 0.5, h);
}

/** A strip of lamps: two sets that take turns, and the warm light round them. */
function lamps(g: CanvasRenderingContext2D, name: string, t: number, { w, light }: Room, y: number, h: number): void {
  const a = prop(`${name}-a`);
  const b = prop(`${name}-b`);
  const glow = prop(`${name}-glow`);
  if (!a || !b) return;
  const turn = 0.5 + 0.5 * Math.sin(t * 1.1);
  if (glow) {
    g.globalCompositeOperation = light ? 'source-over' : 'lighter';
    g.globalAlpha = (light ? 0.5 : 0.62) + 0.1 * Math.sin(t * 2.3);
    along(g, glow, w, y, h, h * 6);
    g.globalCompositeOperation = 'source-over';
  }
  g.globalAlpha = 1;
  along(g, a, w, y, h, h * 6);
  g.globalAlpha = turn;
  along(g, b, w, y, h, h * 6);
  g.globalAlpha = 1;
}

interface Foil { x: number; y: number; v: number; a: number; b: number; c: number; s: number }
/** Foil paper: dull on edge, a flash when it faces the light. Three shades of each: in shadow, plain, shining. */
type Shades = readonly [string, string, string];
const freshFoil = (room: Room, above: boolean, shades: number): Foil => ({ x: rnd(room.w), y: above ? rnd(-8, -40) : rnd(room.h), v: rnd(46, 24), a: rnd(TAU), b: rnd(TAU), c: Math.floor(rnd(shades)), s: rnd(1.15, 0.7) });
function stepFoil(list: Foil[], want: number, dt: number, room: Room, shades: number): void {
  while (list.length < want) list.push(freshFoil(room, false, shades));
  list.length = Math.min(list.length, want);
  for (const p of list) {
    p.a += dt * (2 + p.s);
    p.b += dt * 1.1;
    p.y += p.v * dt * (0.75 + 0.35 * Math.abs(Math.cos(p.a)));
    p.x += Math.sin(p.b) * 18 * dt;
    if (p.y > room.h + 8) Object.assign(p, freshFoil(room, true, shades));
  }
}
function paintFoil(g: CanvasRenderingContext2D, list: Foil[], shades: readonly Shades[]): void {
  for (const p of list) {
    const face = Math.cos(p.a);
    const shine = Math.abs(Math.cos(p.a + 0.6) * Math.cos(p.b * 0.7)) ** 9;
    g.save();
    g.translate(p.x, p.y);
    g.rotate(p.b);
    g.scale(p.s, p.s * Math.max(0.08, Math.abs(face)));
    g.globalAlpha = 0.95;
    g.fillStyle = shades[p.c][shine > 0.35 ? 2 : face > 0 ? 1 : 0];
    g.fillRect(-3.3, -2.3, 6.6, 4.6);
    g.restore();
  }
  g.globalAlpha = 1;
}

/* ------------------------------------------------------------ Christmas -- */

interface Flake { x: number; y: number; deep: number; phase: number; turn: number; kind: number }

/** Snow per window: denser on a big screen, never a blizzard. */
export const flakeCount = (w: number, h: number, touch: boolean): number => Math.round(Math.max(44, Math.min(touch ? 120 : 260, (w * h) / (touch ? 3200 : 5200))));

/** The bank of snow on the player, in CSS pixels, once it is as deep as it gets; how much of it stands above the edge; and how long that takes. */
const BANK = 28;
const ABOVE = 0.64;
const FILL_S = 240;
const KINDS = 5;

export function christmasDay(): Effect {
  const flakes: Flake[] = [];
  let deep = 0.72; // snow already lying there when the page opens
  let art: { light: boolean; near: Sprite[]; soft: Sprite } | null = null;
  const fresh = (room: Room, above: boolean): Flake => ({ x: rnd(room.w + 80, -40), y: above ? rnd(-8, -60) : rnd(room.h), deep: Math.random() ** 2.6, phase: rnd(TAU), turn: rnd(0.8, -0.8), kind: Math.floor(rnd(KINDS)) });
  /** Most of it is far away and fine; a few flakes pass close by, large and out of focus. */
  const radius = (f: Flake) => 1.5 + f.deep * 4.2 + (f.deep > 0.86 ? (f.deep - 0.86) * 60 : 0);
  return {
    step(dt, t, room, amount) {
      const want = Math.round(flakeCount(room.w, room.h, room.touch) * amount);
      while (flakes.length < want) flakes.push(fresh(room, false));
      flakes.length = Math.min(flakes.length, want);
      deep = Math.min(1, deep + dt / FILL_S);
      const wind = Math.sin(t * 0.13) * 16 + Math.sin(t * 0.047 + 1.7) * 11;
      for (const f of flakes) {
        const was = f.y;
        f.phase += dt * (0.5 + f.deep * 0.6);
        f.x += (wind * (0.35 + f.deep) + Math.cos(f.phase) * (7 + 12 * f.deep)) * dt;
        f.y += (17 + f.deep * 62) * dt;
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
        const lands = f.deep > 0.05 && f.deep < 0.86 && room.ledges.some((l) => was < l.y - 6 && f.y >= l.y - 6 && f.x >= l.x && f.x <= l.x + l.w);
        if (lands || f.y > room.h + 20) Object.assign(f, fresh(room, true));
        if (f.x < -50) f.x += room.w + 90;
        else if (f.x > room.w + 50) f.x -= room.w + 90;
      }
    },
    paint(g, t, room) {
      if (art?.light !== room.light) art = { light: room.light, near: Array.from({ length: KINDS }, (_, i) => flake(room.k, room.light, i)), soft: softDot(room.light ? '176 200 230' : '255 255 255', room.k, 0.25) };
      for (const f of flakes) {
        const r = radius(f);
        if (f.deep > 0.86) {
          g.globalAlpha = room.light ? 0.3 : 0.16;
          g.drawImage(art.soft, f.x - r, f.y - r, r * 2, r * 2);
          continue;
        }
        const d = r * (room.light ? 2.3 : 1.95); // the clump fills a good half of its sheet
        g.globalAlpha = room.light ? 0.7 + f.deep * 0.3 : 0.45 + f.deep * 0.45;
        g.save();
        g.translate(f.x, f.y);
        g.rotate(f.phase * f.turn);
        g.drawImage(art.near[f.kind], -d, -d, d * 2, d * 2);
        g.restore();
      }
      g.globalAlpha = 1;
      const bank = prop('snowbank');
      if (bank) for (const l of room.ledges) {
        // It thins out towards both ends, sags a little over the edge, and grows by the minute.
        const n = Math.max(1, Math.round(l.w / 270));
        const wide = l.w / n;
        const slice = 6;
        for (let x = 0; x < l.w; x += slice) {
          const end = Math.min(1, Math.min(x + slice / 2, l.w - x - slice / 2) / 34);
          const high = BANK * deep * Math.sqrt(Math.max(0.02, end * (2 - end)));
          const step = Math.min(slice, l.w - x);
          g.drawImage(bank, ((x % wide) / wide) * (bank.naturalWidth - 1), 0, Math.max(1, (step / wide) * bank.naturalWidth), bank.naturalHeight, l.x + x, l.y - high * ABOVE, step + 0.4, high);
        }
      }
      lamps(g, 'garland', t, room, room.top - 13, 42);
    },
  };
}

/* ------------------------------------------------------------- New Year -- */

interface Ember { x: number; y: number; vx: number; vy: number; age: number; life: number; rgb: string; size: number; drag: number; fall: number; px: number[]; py: number[] }
interface Rocket { x: number; y: number; to: number; vy: number; rgb: string; willow: boolean }

const FIRE = ['255 196 84', '255 110 140', '120 180 255', '150 240 200', '255 236 205', '200 150 255'];
const FIRE_DAY = ['196 122 0', '210 40 90', '30 96 210', '0 134 96', '176 96 20', '122 60 200'];
const TRAIL = 22;

const GOLDS: readonly Shades[] = [['rgb(122 78 20)', 'rgb(214 158 58)', 'rgb(255 240 196)'], ['rgb(130 84 74)', 'rgb(226 160 138)', 'rgb(255 236 226)'], ['rgb(104 108 118)', 'rgb(190 195 206)', 'rgb(255 255 255)']];

/** Foil stars and mirror balls on threads along the top edge, turning in the light. */
function hangings(g: CanvasRenderingContext2D, t: number, { w, top, light }: Room): void {
  const star = prop('star');
  const ball = prop('mirror');
  if (!star || !ball) return;
  const n = Math.max(5, Math.round(w / 74));
  for (let i = 0; i < n; i++) {
    const roll = (i * 0.618034 + 0.31) % 1;
    const isBall = i % 3 === 1;
    const size = isBall ? 15 + roll * 3 : 12 + roll * 4;
    const down = 3 + roll * 6; // clear of the logo and the buttons
    const swing = Math.sin(t * (0.55 + roll * 0.3) + i * 1.9) * 0.06;
    const x0 = ((i + 0.5) / n) * w;
    const x = x0 + Math.sin(swing) * down;
    const y = top - 4 + down;
    g.strokeStyle = light ? 'rgb(120 96 52 / 0.5)' : 'rgb(255 226 170 / 0.35)';
    g.lineWidth = 0.7;
    g.beginPath();
    g.moveTo(x0, top - 6);
    g.lineTo(x, y);
    g.stroke();
    const frames = isBall ? 16 : 12;
    const s = t * (isBall ? 1.6 : 2.4) * (0.7 + roll * 0.6) + i * 3.3;
    // A star looks the same from behind; a ball on a thread turns one way, then back.
    const f = isBall ? Math.round((0.5 - 0.5 * Math.cos(s * 0.4)) * (frames - 1)) : Math.floor(s) % frames;
    g.drawImage(isBall ? ball : star, f * 80, 0, 80, 80, x - size / 2, y - 1, size, size);
  }
}

export function newYearDay(): Effect {
  let embers: Ember[] = [];
  let rockets: Rocket[] = [];
  const dust: { x: number; y: number; v: number; phase: number; r: number }[] = [];
  let next = 0.8;
  const paper: Foil[] = [];
  const flashes: { x: number; y: number; age: number; rgb: string }[] = [];
  let puff: Map<string, Sprite> | null = null;
  let spark: { light: boolean; s: Sprite } | null = null;
  const burst = (r: Rocket, amount: number, size: number) => {
    const n = Math.round((r.willow ? 80 : 120) * (0.5 + amount * 0.5));
    flashes.push({ x: r.x, y: r.y, age: 0, rgb: r.rgb });
    for (let i = 0; i < n; i++) {
      // Points on a ball seen from the front, so the middle is as full as a real shell's.
      const z = rnd(1, -1);
      const a = i * 2.39996;
      const flat = Math.sqrt(1 - z * z);
      const v = size * (r.willow ? 0.8 : 1) * rnd(1.06, 0.88);
      embers.push({ x: r.x, y: r.y, vx: Math.cos(a) * flat * v, vy: Math.sin(a) * flat * v, age: 0, life: r.willow ? rnd(2.9, 2.1) : rnd(1.9, 1.2), rgb: r.rgb, size: 0.65 + (z + 1) * 0.35, drag: r.willow ? 1.5 : 2.1, fall: r.willow ? 30 : 24, px: [], py: [] });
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
      const want = Math.round((small ? 20 : 48) * amount);
      while (dust.length < want) dust.push({ x: rnd(room.w), y: rnd(room.h), v: rnd(22, 9), phase: rnd(TAU), r: rnd(1.9, 0.8) });
      dust.length = Math.min(dust.length, want);
      for (const d of dust) {
        d.y += d.v * dt;
        d.phase += dt * 1.6;
        d.x += Math.sin(d.phase * 0.6) * 7 * dt;
        if (d.y > room.h + 6) Object.assign(d, { y: -6, x: rnd(room.w) });
      }
      stepFoil(paper, Math.round((small ? 12 : 30) * amount), dt, room, GOLDS.length);
      for (const f of flashes) f.age += dt;
      while (flashes.length && flashes[0].age > 0.9) flashes.shift();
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
      paintFoil(g, paper, GOLDS);
      // Light adds up in the dark; on white it has to be ink.
      g.globalCompositeOperation = room.light ? 'source-over' : 'lighter';
      g.lineCap = 'round';
      // The sky lights up for a moment round each burst.
      puff ??= new Map();
      for (const f of flashes) {
        let s = puff.get(f.rgb);
        if (!s) puff.set(f.rgb, (s = softDot(f.rgb, room.k, 0.02)));
        const r = (room.w < 600 ? 120 : 200) * (0.7 + f.age * 0.5);
        g.globalAlpha = (room.light ? 0.16 : 0.42) * Math.exp(-4.5 * f.age);
        g.drawImage(s, f.x - r, f.y - r, r * 2, r * 2);
      }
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
        // On white the first crowded moment would be a blot: it fades in instead.
        const open = room.light ? Math.min(1, e.age / 0.32) ** 2 : 1;
        g.strokeStyle = hot ? 'rgb(255 250 235)' : `rgb(${e.rgb})`;
        for (let i = 0; i < e.px.length - 3; i += 4) {
          g.globalAlpha = Math.min(1, left * 1.5) * open * flicker * (1 - i / TRAIL) * 0.8;
          g.lineWidth = e.size * (1 - i / (TRAIL * 1.15)) * 1.35;
          g.beginPath();
          g.moveTo(i ? e.px[i - 1] : e.x, i ? e.py[i - 1] : e.y);
          g.lineTo(e.px[i + 3], e.py[i + 3]);
          g.stroke();
        }
      }
      g.globalCompositeOperation = 'source-over';
      g.globalAlpha = 1;
      hangings(g, t, room);
    },
  };
}

/* ------------------------------------------------------------- Birthday -- */

const PARTY: readonly Shades[] = [['rgb(112 14 34)', 'rgb(206 40 72)', 'rgb(255 196 206)'], GOLDS[0], ['rgb(150 76 74)', 'rgb(240 150 146)', 'rgb(255 236 232)'], ['rgb(52 24 120)', 'rgb(118 84 220)', 'rgb(226 214 255)'], ['rgb(6 70 74)', 'rgb(30 150 150)', 'rgb(200 250 244)']];
const BALLOONS = ['wine', 'gold', 'blush', 'plum', 'teal'];

export function birthdayDay(): Effect {
  const up: { x: number; y: number; v: number; phase: number; size: number; c: number }[] = [];
  const paper: Foil[] = [];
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
        up.push({ x, y: room.h + 80, v: rnd(52, 32), phase: rnd(TAU), size: rnd(1.25, 0.75) * (small ? 0.72 : 1), c: Math.floor(rnd(BALLOONS.length)) });
        up.sort((a, b) => a.size - b.size); // near ones in front
      }
      for (const b of up) {
        b.phase += dt;
        b.y -= b.v * b.size * dt;
        b.x += Math.sin(b.phase * 0.8) * 9 * dt;
      }
      for (let i = up.length - 1; i >= 0; i--) if (up[i].y < -150) up.splice(i, 1);
      stepFoil(paper, Math.round((small ? 16 : 40) * amount), dt, room, PARTY.length);
    },
    paint(g, t, room) {
      paintFoil(g, paper, PARTY);
      for (const b of up) {
        const img = prop(`balloon-${BALLOONS[b.c]}`);
        if (!img) continue;
        g.save();
        g.translate(b.x, b.y);
        g.rotate(Math.sin(b.phase * 0.8) * 0.07);
        g.scale(b.size, b.size);
        // A curl of satin ribbon, light where it turns to the lamp.
        const w1 = Math.sin(b.phase * 1.4);
        const ribbon = g.createLinearGradient(-6, 30, 6, 96);
        ribbon.addColorStop(0, PARTY[b.c][1]);
        ribbon.addColorStop(0.4 + 0.15 * w1, PARTY[b.c][2]);
        ribbon.addColorStop(1, PARTY[b.c][0]);
        g.strokeStyle = ribbon;
        g.lineWidth = 1.3;
        g.beginPath();
        g.moveTo(0, 30);
        g.bezierCurveTo(w1 * 9, 50, -w1 * 9, 68, Math.sin(b.phase) * 5, 94);
        g.stroke();
        g.drawImage(img, -25, -32, 50, 64);
        g.restore();
      }
      lamps(g, 'festoon', t, room, room.top - 4, 29);
    },
  };
}
