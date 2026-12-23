/** The birthday: a tiered cake with a candle for every year, the age on top in gold, balloons round it. */
import type { Part, Scene, Spark } from './engine';
import { box, digit, drum, lathe, Mesh, rgb, sphere, surface, tube, type Paint } from './geometry';
import { clamp, mix, mix3, place, seeded, springIn, type V3 } from './math';

const CREAM = rgb('#ffeedd');
const CORAL = rgb('#f0476a');
const GOLD = rgb('#ffc858');
const BERRY = rgb('#b80f35');

interface Tier { r: number; y0: number; y1: number }
const TIERS: Tier[] = [
  { r: 1.2, y0: 0.2, y1: 0.82 },
  { r: 0.84, y0: 0.82, y1: 1.38 },
  { r: 0.5, y0: 1.38, y1: 1.86 },
];

function tierMesh({ r, y0, y1 }: Tier, index: number): Mesh {
  const mesh = new Mesh();
  lathe(mesh, drum(r, y0, y1, 0.05), { c: index === 1 ? rgb('#ffc9cf') : CREAM, gloss: 0.3 }, 72);
  // Icing: over the top and down the side in uneven drips.
  const icing: Paint = { c: index === 1 ? CREAM : CORAL, gloss: 0.82 };
  const top = y1 + 0.022;
  const out = r + 0.024;
  surface(mesh, 140, 22, (u, v) => {
    const a = u * Math.PI * 2;
    const drip = 0.1 + 0.075 * Math.sin(a * 9 + index * 2) + 0.06 * Math.sin(a * 14 + index) + 0.035 * Math.sin(a * 23);
    const low = Math.max(0.05, drip) + 0.05;
    const w = 1 - v; // v climbs from the drip's end to the middle of the top
    if (w > 0.45) {
      const s = (w - 0.45) / 0.55;
      const swell = 0.018 * Math.sin(Math.PI * clamp(s * 1.02)) + (s > 0.93 ? -0.026 * ((s - 0.93) / 0.07) : 0);
      return [(out + swell) * Math.cos(a), top - 0.035 - s * low, (out + swell) * Math.sin(a)];
    }
    if (w > 0.25) {
      const b = ((w - 0.25) / 0.2) * (Math.PI / 2);
      const rr = out - 0.035 + 0.035 * Math.sin(b);
      return [rr * Math.cos(a), top - 0.035 + 0.035 * Math.cos(b), rr * Math.sin(a)];
    }
    const rr = Math.max(0.001, (w / 0.25) * (out - 0.035));
    return [rr * Math.cos(a), top, rr * Math.sin(a)];
  }, icing);
  // Pearls round the foot.
  const pearl = sphere(new Mesh(), 0.042, { c: index === 1 ? CORAL : CREAM, gloss: 0.7 }, 12, 8);
  const n = Math.round((r * Math.PI * 2) / 0.086);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    mesh.stamp(pearl, place([Math.cos(a) * (r + 0.02), y0 + 0.035, Math.sin(a) * (r + 0.02)]));
  }
  return mesh;
}

/** A turned rosette of cream. */
function rosette(): Mesh {
  return surface(new Mesh(), 40, 14, (u, v) => {
    const a = u * Math.PI * 2;
    const r = 0.088 * (1 - v) ** 0.7 * (1 + 0.16 * Math.cos(a * 6 + v * 7));
    return [r * Math.cos(a), v * 0.13, r * Math.sin(a)];
  }, { c: CREAM, gloss: 0.4 });
}

export function birthdayScene(age: number): Scene {
  const rnd = seeded(118);
  const lights: Spark[] = [];
  const parts: Part[] = [];

  const floor = surface(new Mesh(), 48, 16, (u, v) => {
    const r = 0.01 + (1 - v) * 7;
    return [r * Math.cos(u * Math.PI * 2), 0, r * Math.sin(u * Math.PI * 2)];
  }, { c: rgb('#6d2a4c'), gloss: 0.2 });
  parts.push({ mesh: floor, flat: true, melt: [1.4, 5] });

  const stand = lathe(new Mesh(), [[0.001, 0], [0.75, 0], [0.72, 0.04], [0.3, 0.07], [0.24, 0.13], [1.36, 0.15], [1.42, 0.18], [1.4, 0.205], [0.001, 0.2]], (p) => (Math.hypot(p[0], p[2]) > 1.33 || p[1] < 0.14 ? { c: GOLD, metal: 1, gloss: 0.8 } : { c: CREAM, gloss: 0.7 }), 72);
  parts.push({ mesh: stand, at: (t) => place([0, 0, 0], [0, 0, 0], Math.max(0.001, springIn(t))) });

  TIERS.forEach((tier, i) => {
    const mesh = tierMesh(tier, i);
    parts.push({
      mesh,
      at: (t) => {
        const s = springIn(t - 0.2 - i * 0.22);
        // Drops in and squashes a touch as it lands.
        const squash = 1 + 0.35 * (s - 1) * (s > 0.6 ? 1 : 0);
        return place([0, s > 0 ? Math.max(0, 1 - s) * 2.4 + tier.y0 * (1 - squash) : 9, 0], [0, 0, 0], [1 / Math.sqrt(squash), squash, 1 / Math.sqrt(squash)]);
      },
    });
  });

  // A candle for every year, on the two ledges; cream rosettes and berries between them.
  const trim = new Mesh();
  const flames = new Mesh();
  const swirl = rosette();
  const berry = sphere(new Mesh(), 0.05, { c: BERRY, gloss: 0.95 }, 16, 10);
  const candle = lathe(new Mesh(), [[0.001, 0], [0.021, 0.001], [0.021, 0.27], [0.017, 0.285], [0.001, 0.285]], (p) => ({ c: Math.sin(p[1] * 75 + Math.atan2(p[2], p[0])) > 0 ? CREAM : CORAL, gloss: 0.5 }), 14);
  const flame = lathe(new Mesh(), [[0.001, 0], [0.02, 0.018], [0.027, 0.045], [0.018, 0.085], [0.007, 0.12], [0.001, 0.14]], (p) => {
    const h = clamp(p[1] / 0.14);
    const c = mix3([3.2, 2.3, 1.1], [2.4, 0.75, 0.12], h);
    return { c, glow: 1, sway: 0.012 * h * h };
  }, 12);
  const light = (at: V3, i: number, big = 1) => {
    flames.stamp(flame, place(at, [0, 0, 0], big));
    lights.push({ at: [at[0], at[1] + 0.06 * big, at[2]], c: [0.5, 0.24, 0.07], size: 0.55 * big, phase: i * 0.37, start: 1.5 + i * 0.05 });
  };
  const shown = Math.min(Math.max(1, age), 40);
  const lower = Math.round(shown * 0.6);
  const ledge = (r: number, y: number, count: number, from: number) => {
    const n = Math.max(count, 8);
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n) * Math.PI * 2;
      const p: V3 = [Math.cos(a) * r, y, Math.sin(a) * r];
      if (i < count) {
        trim.stamp(candle, place(p));
        light([p[0], y + 0.292, p[2]], from + i);
      }
      const b = a + Math.PI / n;
      const q: V3 = [Math.cos(b) * r, y, Math.sin(b) * r];
      trim.stamp(swirl, place(q));
      trim.stamp(berry, place([q[0], y + 0.135, q[2]]));
    }
  };
  ledge(1.03, TIERS[0].y1 + 0.02, lower, 0);
  ledge(0.68, TIERS[1].y1 + 0.02, shown - lower, lower);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    trim.stamp(swirl, place([Math.cos(a) * 0.39, TIERS[2].y1 + 0.02, Math.sin(a) * 0.39], [0, 0, 0], 0.85));
  }
  parts.push({ mesh: trim, at: (t) => { const s = springIn(t - 0.95); return place([0, (1 - Math.min(1, s)) * -0.35, 0], [0, 0, 0], s > 0 ? 1 : 0.001); } });
  parts.push({ mesh: flames, flat: true, at: (t) => (t > 1.55 ? place([0, 0, 0]) : place([0, -9, 0], [0, 0, 0], 0.001)) });

  // The age, in gold.
  const figures = String(age).split('');
  const number = new Mesh();
  figures.forEach((ch, i) => {
    const x = (i - (figures.length - 1) / 2) * 1.12;
    number.stamp(digit(new Mesh(), ch, 0.17, { c: GOLD, metal: 1, gloss: 0.88 }), place([x, 0.1, 0]));
    number.stamp(box(new Mesh(), [0.025, 0.25, 0.025], 0.01, { c: GOLD, metal: 1, gloss: 0.7 }), place([x, 0, 0]));
  });
  const seat = TIERS[2].y1 + 0.05;
  parts.push({ mesh: number, foil: 0.09, at: (t) => { const s = springIn(t - 1.05); return place([0, seat + (1 - Math.min(1, s)) * 0.8, 0], [0, (1 - s) * 3, 0], Math.max(0.001, s * 0.64)); } });

  // Balloons, each on its own string and its own breeze.
  const skins: Paint[] = [
    { c: CORAL, gloss: 0.9 }, { c: GOLD, metal: 1, gloss: 0.85 }, { c: rgb('#ff8a4c'), gloss: 0.9 }, { c: CREAM, gloss: 0.9 },
    { c: rgb('#7c5cff'), gloss: 0.9 }, { c: CORAL, metal: 0.8, gloss: 0.85 }, { c: rgb('#ff8a4c'), gloss: 0.9 },
  ];
  const spots: V3[] = [[-1.5, 2.5, -0.5], [1.55, 2.75, -0.45], [-1.12, 3.3, -1.0], [1.05, 3.45, -0.95], [-1.78, 1.72, -0.95], [1.85, 1.9, -0.8], [0.1, 3.62, -1.5]];
  spots.forEach((p, i) => {
    const mesh = new Mesh();
    const r = 0.36 + 0.05 * rnd();
    surface(mesh, 32, 22, (u, v) => {
      const a = u * Math.PI * 2;
      const b = (v - 0.5) * Math.PI;
      // Rounder above, drawn to a neck below.
      const neck = v < 0.5 ? mix(0.8, 1, v * 2) : 1;
      return [r * Math.cos(b) * neck * Math.cos(a), r * Math.sin(b) * (v < 0.5 ? 1.28 : 1.06), r * Math.cos(b) * neck * Math.sin(a)];
    }, skins[i % skins.length]);
    lathe(mesh, [[0.045, -r * 1.28 - 0.05], [0.012, -r * 1.28]], skins[i % skins.length], 14);
    const drop = p[1] - 0.5;
    const string: V3[] = Array.from({ length: 24 }, (_, k) => {
      const s = k / 23;
      return [0.05 * Math.sin(s * 7 + i) * s, -r * 1.28 - 0.04 - s * drop, 0.04 * Math.cos(s * 6 + i) * s];
    });
    tube(mesh, string, 0.0065, { c: CREAM, gloss: 0.3 }, { sides: 5 });
    parts.push({
      mesh,
      at: (t) => {
        const s = 1 - Math.exp(-1.7 * Math.max(0, t - 0.5 - i * 0.13));
        return place([p[0] + 0.05 * Math.sin(t * 0.7 + i * 2), p[1] - (1 - s) * 5 + 0.07 * Math.sin(t * 0.9 + i * 1.3), p[2]], [0.03 * Math.sin(t * 0.8 + i), 0, 0.06 * Math.sin(t * 0.7 + i * 2)]);
      },
    });
  });

  return {
    look: {
      top: [0.13, 0.03, 0.12], low: [0.3, 0.085, 0.17], glow: [0.3, 0.13, 0.07], reach: 0.46,
      sun: [1.45, 1.3, 1.25], sunDir: [-0.5, 0.85, 0.65], lamp: [2.6, 1.25, 0.45], lampAt: [0, 2, 1.3],
      sky: [0.42, 0.3, 0.4], horizon: [0.46, 0.28, 0.26], ground: [0.18, 0.08, 0.11],
    },
    parts,
    lights,
    confetti: { colours: [CORAL, GOLD, CREAM, rgb('#ff8a4c'), rgb('#7c5cff')], count: 170 },
    size: { w: 4.3, h: 4.35, mid: 2.02 },
    tilt: 0.17,
    turn: 'sway',
  };
}
