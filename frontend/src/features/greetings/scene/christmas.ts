/** Christmas: a snowy tree that lights up from the bottom, presents under it, snow all round. */
import type { Scene, Spark } from './engine';
import { box, lathe, Mesh, rgb, sphere, star, surface, tube, type Paint } from './geometry';
import { aim, clamp, mix3, place, seeded, springIn, type V3 } from './math';

const TOP = 3.35;
const FOOT = 0.42;
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

const PINE_DARK = rgb('#0b3d2c');
const PINE_LIGHT = rgb('#3a8f56');
const SNOW = rgb('#f4f9ff');
const GOLD = rgb('#ffc95e');
const RED = rgb('#c4122f');
const CREAM = rgb('#fff3dc');

/** The tree's outline: k = 0 at the foot, 1 at the tip, in seven stepped layers. */
const outline = (k: number): number => {
  const layer = (k * 7) % 1;
  return (1.32 * (1 - k) ** 0.92 + 0.05) * (1 - 0.2 * layer);
};
const heightAt = (k: number): number => FOOT + (TOP - FOOT) * k;

function present(mesh: Mesh, at: V3, turn: number, half: V3, paper: V3, ribbon: V3): void {
  const m = place([at[0], half[1] + at[1], at[2]], [0, turn, 0]);
  const wrap: Paint = { c: paper, gloss: 0.55 };
  const satin: Paint = { c: ribbon, gloss: 0.8, metal: 0.35 };
  const own = new Mesh();
  box(own, half, 0.03, wrap);
  const w = Math.min(half[0], half[2]) * 0.2;
  box(own, [w, half[1] + 0.008, half[2] + 0.008], 0.012, satin);
  box(own, [half[0] + 0.008, half[1] + 0.008, w], 0.012, satin);
  // The bow: four loops and a knot.
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + 0.5;
    const loop: V3[] = [];
    for (let j = 0; j < 14; j++) {
      const s = (j / 14) * Math.PI * 2;
      const out = 0.13 * (1 - Math.cos(s));
      loop.push([Math.cos(a) * out - Math.sin(a) * 0.05 * Math.sin(s), half[1] + 0.03 + 0.075 * (1 - Math.cos(s)) + 0.03 * Math.sin(s), Math.sin(a) * out + Math.cos(a) * 0.05 * Math.sin(s)]);
    }
    tube(own, loop, 0.022, satin, { closed: true, sides: 8 });
  }
  own.stamp(sphere(new Mesh(), 0.05, satin, 12, 8), place([0, half[1] + 0.045, 0]));
  mesh.stamp(own, m);
}

export function christmasScene(): Scene {
  const rnd = seeded(25);
  const tree = new Mesh();
  lathe(tree, [[0.16, 0], [0.13, 0.3], [0.12, 0.7]], { c: rgb('#4a2c1a'), gloss: 0.1 }, 14);
  // A dark core, so no gap shows through.
  lathe(tree, [[0.001, FOOT + 0.1], [0.78, FOOT + 0.16], [0.4, 1.9], [0.02, TOP - 0.12]], { c: mix3(PINE_DARK, [0, 0, 0], 0.55), gloss: 0 }, 20);

  // One sprig, stamped some 2,600 times in a sunflower spiral.
  const sprig = surface(new Mesh(), 5, 3, (u, v) => {
    const a = u * Math.PI * 2;
    const r = 0.5 * Math.sin(Math.PI * Math.min(1, v * 0.86 + 0.14)) ** 0.8 * (1 - v * 0.35);
    return [r * Math.cos(a), v, r * 0.42 * Math.sin(a) + 0.12 * v * v];
  }, { c: [1, 1, 1] });
  const COUNT = 2600;
  for (let i = 0; i < COUNT; i++) {
    const k = 1 - Math.sqrt(1 - (i + 0.5) / COUNT);
    const a = i * GOLDEN;
    const r = outline(k);
    const long = (0.2 + 0.32 * (1 - k)) * (k > 0.97 ? 0.6 : 1);
    const droop = k > 0.97 ? 1.2 : -0.42 + 0.35 * rnd();
    const dir: V3 = [Math.cos(a), droop, Math.sin(a)];
    const start = Math.max(0, r - long * 0.8);
    const snowy = rnd() < 0.34;
    const leaf = mix3(PINE_DARK, PINE_LIGHT, 0.2 + 0.8 * rnd());
    tree.stamp(sprig, aim([Math.cos(a) * start, heightAt(k) + 0.1, Math.sin(a) * start], dir, [0.1 + 0.045 * (1 - k), long, 0.11]), (p, n) => {
      const tip = p[1];
      const c = mix3(mix3(leaf, [0, 0, 0], 0.65), leaf, clamp(tip * 1.5));
      const cap = snowy ? clamp((n[1] - 0.1) * 2.2) * clamp((tip - 0.45) * 3) : 0;
      return { c: mix3(c, SNOW, cap * 0.92), gloss: 0.18 };
    });
  }

  // Baubles, and a string of lights that winds up the tree.
  const ball = sphere(new Mesh(), 1, { c: [1, 1, 1] }, 18, 12);
  const looks: Paint[] = [{ c: RED, metal: 0.75, gloss: 0.9 }, { c: GOLD, metal: 1, gloss: 0.88 }, { c: CREAM, metal: 0.2, gloss: 0.9 }, { c: RED, metal: 0.3, gloss: 0.95 }];
  for (let i = 0; i < 54; i++) {
    const k = 0.03 + 0.85 * (1 - Math.sqrt(1 - (i + 0.5) / 54));
    const a = i * GOLDEN * 1.7 + 0.4;
    const r = outline(k) + 0.06;
    const s = 0.062 + 0.035 * rnd();
    tree.stamp(ball, place([Math.cos(a) * r, heightAt(k) - 0.02, Math.sin(a) * r], [0, 0, 0], s), looks[i % looks.length]);
  }
  const lights: Spark[] = [];
  const colours = [rgb('#ffcf7a'), rgb('#ffcf7a'), rgb('#ff6a4d'), rgb('#ffe3ad'), rgb('#7fd0ff')];
  const BULBS = 130;
  const bulb = sphere(new Mesh(), 0.02, { c: [1, 1, 1] }, 8, 6);
  for (let i = 0; i < BULBS; i++) {
    const k = 0.02 + 0.93 * (1 - (1 - i / BULBS) ** 0.62);
    const a = i * 0.41;
    const r = outline(k) + 0.075;
    const at: V3 = [Math.cos(a) * r, heightAt(k) + 0.03, Math.sin(a) * r];
    const c = colours[i % colours.length];
    tree.stamp(bulb, place(at), { c: [c[0] * 2 + 0.5, c[1] * 2 + 0.4, c[2] * 2 + 0.2], glow: 1 });
    lights.push({ at, c: [c[0] * 0.75, c[1] * 0.75, c[2] * 0.75], size: 0.24, phase: rnd() * 7, start: 0.7 + k * 1.5 });
  }

  const topper = star(new Mesh(), 0.32, 0.14, 0.085, { c: rgb('#ffd061'), metal: 1, gloss: 0.62 });
  const crown: V3 = [0, TOP + 0.35, 0];
  lights.push({ at: crown, c: [0.62, 0.4, 0.13], size: 1.9, phase: 0.1, start: 2.2 });

  const gifts = new Mesh();
  present(gifts, [0.95, 0, 0.75], 0.4, [0.27, 0.23, 0.27], RED, GOLD);
  present(gifts, [-0.85, 0, 0.92], -0.5, [0.32, 0.17, 0.24], CREAM, RED);
  present(gifts, [0.2, 0, 1.25], 0.15, [0.2, 0.15, 0.2], rgb('#14614a'), GOLD);
  present(gifts, [-1.15, 0, -0.55], 0.9, [0.25, 0.3, 0.25], GOLD, CREAM);
  present(gifts, [0.75, 0, -1.05], -0.3, [0.34, 0.2, 0.26], rgb('#14614a'), CREAM);
  present(gifts, [-0.12, 0, -1.3], 0.7, [0.23, 0.24, 0.23], RED, CREAM);

  const ground = surface(new Mesh(), 72, 40, (u, v) => {
    const a = u * Math.PI * 2;
    const r = 0.01 + (1 - v) * 6;
    const lump = 0.05 * Math.sin(3 * a + r * 1.6) + 0.045 * Math.sin(5 * a - r * 2.3 + 1);
    return [r * Math.cos(a), lump * clamp(r - 1.5) + 0.14 * Math.exp(-r * r * 5) - 0.02 * r, r * Math.sin(a)];
  }, { c: rgb('#dfeaf7'), gloss: 0.2 });

  const sparks: Spark[] = Array.from({ length: 420 }, () => {
    const near = rnd();
    return {
      at: [(rnd() * 2 - 1) * 7, rnd() * 9, -5.5 + near * 10] as V3,
      vel: [0.15 + 0.3 * rnd(), 0.35 + 0.45 * rnd(), 0.2] as V3,
      c: [0.62, 0.7, 0.8] as V3,
      size: 0.035 + 0.045 * rnd(),
      phase: rnd(),
      kind: 1 as const,
    };
  });

  return {
    look: {
      top: [0.016, 0.07, 0.095], low: [0.035, 0.135, 0.16], glow: [0.1, 0.13, 0.115], reach: 0.46,
      sun: [1.15, 1.2, 1.4], sunDir: [-0.5, 0.75, 0.62], lamp: [3.2, 1.7, 0.6], lampAt: [0, 1, 1.5],
      sky: [0.24, 0.32, 0.42], horizon: [0.34, 0.27, 0.22], ground: [0.12, 0.11, 0.12],
    },
    parts: [
      { mesh: ground, flat: true, melt: [1.7, 5.2] },
      { mesh: tree, at: (t) => { const s = springIn(t * 1.1); return place([0, 0, 0], [0, (1 - s) * 1.5, 0], [Math.max(0.01, 0.55 + 0.45 * s), Math.max(0.01, s), Math.max(0.01, 0.55 + 0.45 * s)]); } },
      { mesh: gifts, at: (t) => { const s = springIn(t - 0.55); return place([0, 1.1 * (1 - Math.min(1, s)) * (s > 0 ? 1 : 0), 0], [0, 0, 0], Math.max(0.001, s)); } },
      { mesh: topper, at: (t) => place(crown, [0, 0.55 * Math.sin(t * 0.9) - t * 0.22, 0], Math.max(0.001, springIn(t - 1.7))) },
    ],
    lights,
    sparks,
    size: { w: 3.3, h: 4.25, mid: 1.97 },
    tilt: 0.13,
    turn: 'spin',
  };
}
