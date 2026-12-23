/**
 * New Year: the year in foil balloons by dark water, a city across it, and
 * fireworks that light both and lie mirrored under them.
 */
import type { Part, Scene, Spark } from './engine';
import { ROUND } from './engine';
import { box, digit, Mesh, rgb, sphere, surface, tube } from './geometry';
import { clamp, mix3, norm, place, scale, seeded, springIn, type V3 } from './math';

const GOLD = rgb('#ffc24a');
const ROSE = rgb('#f3cdb4');
const PEARL = rgb('#f3ece4');
const INK = rgb('#27356f');

/** Towers across the water, with some of their windows lit. */
function skyline(across: number, rnd: () => number, lights: Spark[]): Mesh {
  const mesh = new Mesh();
  const wall = rgb('#0d1130');
  let x = -across;
  while (x < across) {
    const w = 0.22 + rnd() * 0.36;
    const centre = 1 - Math.min(1, Math.abs(x) / across);
    const h = 0.3 + rnd() * 0.75 + (rnd() < 0.22 ? 0.55 + centre * 0.5 : 0);
    const z = -6.4 - rnd() * 1.2;
    box(mesh, [w / 2, h / 2, 0.16], 0.01, (p) => ({ c: mix3(wall, scale(wall, 0.3), clamp(p[1] / h + 0.5)), gloss: 0 }));
    // `box` is centred on the origin: move the last one to its street.
    for (let i = mesh.data.length - 13 * BOX_POINTS; i < mesh.data.length; i += 13) {
      mesh.data[i] += x + w / 2;
      mesh.data[i + 1] += h / 2;
      mesh.data[i + 2] += z;
    }
    const cols = Math.max(2, Math.round(w / 0.075));
    const rows = Math.round(h / 0.075);
    const lit = 0.2 + rnd() * 0.5; // some towers work late
    for (let c = 0; c < cols; c++) {
      for (let r = 1; r < rows; r++) {
        if (rnd() < lit) lights.push({ at: [x + ((c + 0.5) / cols) * w, (r / rows) * h, z + 0.18], c: scale(rnd() < 0.8 ? rgb('#ffcf8a') : rgb('#b9d4ff'), 0.28 + 0.4 * rnd()), size: 0.07, phase: rnd() * 0.1, start: rnd() * 0.6 });
      }
    }
    if (h > 1.15) lights.push({ at: [x + w / 2, h + 0.03, z], c: [0.9, 0.08, 0.06], size: 0.16, phase: rnd() * 7, start: 0.5 });
    if (h > 0.95 && rnd() < 0.5) tube(mesh, [[x + w / 2, h, z], [x + w / 2, h + 0.3, z]], 0.012, { c: wall }, { sides: 6 });
    x += w + rnd() * 0.05;
  }
  // The promenade: lamps along the water, and their haze, where the towers meet it.
  for (let i = 0; i < 90; i++) {
    const at = -across + (2 * across * (i + 0.5)) / 90;
    lights.push({ at: [at, 0.05, -6.0], c: scale(rgb('#ffc98a'), 0.7), size: 0.13, phase: 0.05, start: 0.2 });
    if (i % 6 === 0) lights.push({ at: [at, 0.12, -6.0], c: scale(rgb('#ff9d5c'), 0.05), size: 1.7, start: 0 });
  }
  return mesh;
}
const BOX_POINTS = (() => {
  const m = new Mesh();
  box(m, [1, 1, 1], 0.1, { c: [1, 1, 1] });
  return m.count;
})();

interface Shell { x: number; y: number; z: number; c: V3; tip?: V3; power: number; kind: 'peony' | 'willow' | 'ring' }

export function newYearScene(year: number, portrait: boolean): Scene {
  const rnd = seeded(2027);
  const chars = String(year).split('');
  // On a tall screen the year stands in two rows, so the digits stay big.
  const perRow = portrait ? 2 : 4;
  const rows = Math.ceil(chars.length / perRow);
  const WIDE = 1.14;
  const HIGH = 1.62;
  const parts: Part[] = [];
  const sparks: Spark[] = [];

  const water = surface(new Mesh(), 48, 16, (u, v) => {
    const r = 0.01 + (1 - v) * 10;
    return [r * Math.cos(u * Math.PI * 2), -0.012, r * Math.sin(u * Math.PI * 2)];
  }, { c: rgb('#101735'), gloss: 0.5 });
  parts.push({ mesh: water, flat: true, melt: [2.5, 9] });

  parts.push({ mesh: skyline(portrait ? 3.4 : 7, rnd, sparks), flat: false, still: true });

  chars.forEach((ch, i) => {
    const row = Math.floor(i / perRow);
    const x = ((i % perRow) - (perRow - 1) / 2) * WIDE;
    const y = (rows - 1 - row) * HIGH + 0.06;
    const mesh = digit(new Mesh(), ch, 0.185, { c: i % 2 ? ROSE : GOLD, metal: 1, gloss: 0.93 });
    const wait = 0.15 + i * 0.16;
    parts.push({
      mesh,
      foil: 0.05,
      at: (t) => {
        const s = springIn(t - wait);
        const bob = Math.sin(t * 1.3 + i * 1.4) * 0.025 * clamp(t - 2);
        // Past its place the spring turns back up: a bounce on the floor, never through it.
        return place([x, y + Math.abs(1 - s) * 3.2 + (row < rows - 1 ? bob : Math.max(0, bob)), 0], [0, Math.sin(t * 0.8 + i) * 0.06, (1 - s) * 0.5 + Math.sin(t * 0.9 + i * 2) * 0.02], Math.max(0.001, Math.min(1, s * 1.4)));
      },
    });
  });

  // Loose baubles and paper streamers at their feet.
  const loose = new Mesh();
  const ball = sphere(new Mesh(), 1, { c: [1, 1, 1] }, 28, 18);
  const half = (perRow * WIDE) / 2;
  const spots: [number, number, number, V3, number][] = [
    [-half - 0.12, 0.72, 0.2, GOLD, 1], [-half + 0.3, 0.95, 0.12, PEARL, 0.1], [half + 0.05, 0.75, 0.17, INK, 0.6],
    [half - 0.32, 1.0, 0.1, GOLD, 1], [0.12, 0.92, 0.13, INK, 0.6], [-0.32, 1.1, 0.08, ROSE, 1], [half - 0.7, 0.72, 0.07, PEARL, 0.1],
  ];
  for (const [x, z, r, c, metal] of spots) loose.stamp(ball, place([x, r, z], [0, 0, 0], r), { c, metal, gloss: 0.95 });
  for (const [x0, z0, dir] of [[-half * 0.62, 0.85, 1], [half * 0.4, 0.95, -1]]) {
    const curl: V3[] = Array.from({ length: 110 }, (_, i) => {
      const s = i / 109;
      return [x0 + dir * s * 0.95 + 0.07 * Math.cos(s * 38), 0.08 + 0.07 * Math.sin(s * 38), z0 + 0.12 * Math.sin(s * 5)];
    });
    tube(loose, curl, 0.012, { c: GOLD, metal: 1, gloss: 0.85 }, { sides: 8 });
  }
  parts.push({ mesh: loose, at: (t) => place([0, 0, 0], [0, 0, 0], Math.max(0.001, springIn(t - 0.9))) });

  // The display: round peonies, gold willows that hang and fall, a ring or two.
  const amber = rgb('#ffb347');
  const palette: [V3, V3?][] = [[rgb('#ff4f6d'), amber], [rgb('#5aa2ff')], [amber], [rgb('#6ff0b4'), rgb('#eafff4')], [rgb('#c98bff'), rgb('#ff9ad0')], [rgb('#ffe2b0')]];
  const top = rows * HIGH;
  const across = portrait ? 2.6 : 5.6;
  const shells: Shell[] = Array.from({ length: 11 }, (_, b) => {
    const kind = b % 4 === 2 ? 'willow' : b % 5 === 3 ? 'ring' : 'peony';
    const [c, tip] = kind === 'willow' ? [amber, undefined] : palette[b % palette.length];
    return {
      kind, c, tip,
      x: (((b * 0.618 + 0.2) % 1) * 2 - 1) * across,
      y: top * (portrait ? 0.82 : 0.86) + rnd() * (portrait ? 1.7 : 1.0),
      z: -3.2 - rnd() * 1.8,
      power: kind === 'willow' ? 2.1 + rnd() * 0.5 : 2.4 + rnd() * 1.5,
    };
  });
  const flashes: Scene['flashes'] = [];
  shells.forEach((s, b) => {
    const at: V3 = [s.x, s.y, s.z];
    const start = 0.7 + (b * ROUND) / shells.length;
    flashes.push({ at, c: scale(s.c, 0.55), start });
    for (let k = 0; k < 10; k++) sparks.push({ at, c: scale([1, 0.78, 0.45], 0.55), size: 0.06 - k * 0.003, phase: k * 0.02, start, kind: 2 });
    const stars = s.kind === 'ring' ? 46 : s.kind === 'willow' ? 78 : 118;
    const tail = s.kind === 'willow' ? 14 : 9;
    for (let j = 0; j < stars; j++) {
      const h = s.kind === 'ring' ? 0 : 1 - (2 * (j + 0.5)) / stars;
      const a = s.kind === 'ring' ? (j / stars) * Math.PI * 2 : j * 2.39996;
      const w = Math.sqrt(1 - h * h);
      const dir: V3 = s.kind === 'ring' ? [Math.cos(a), 0.42 * Math.sin(a), 0.9 * Math.sin(a)] : [w * Math.cos(a), h, w * Math.sin(a)];
      const vel = scale(norm(dir), s.power * (0.9 + 0.16 * rnd()));
      const own = s.tip && j % 3 === 0 ? s.tip : s.c;
      for (let k = 0; k < tail; k++) sparks.push({ at, vel, c: scale(k ? own : mix3(own, [1, 0.96, 0.9], 0.6), 0.9 * (1 - k / tail) ** 1.3), size: 0.1 * (1 - (0.6 * k) / tail), phase: k * 0.021, start, kind: 3 });
    }
    // What is left hanging in the air.
    for (let k = 0; k < 4; k++) sparks.push({ at: [s.x + (rnd() - 0.5) * 0.9, s.y + (rnd() - 0.5) * 0.7, s.z - 0.2], vel: [0.09, -0.03, 0], c: scale(mix3(s.c, [0.6, 0.6, 0.7], 0.6), 0.035), size: 1.9, start, kind: 4 });
  });

  return {
    look: {
      top: [0.012, 0.016, 0.05], low: [0.04, 0.042, 0.11], glow: [0.12, 0.085, 0.1], reach: 0.55,
      sun: [1.8, 1.6, 1.4], sunDir: [-0.45, 0.8, 0.7], lamp: [1.1, 0.7, 0.42], lampAt: [0, 1.6, 2],
      sky: [0.2, 0.21, 0.4], horizon: [0.62, 0.42, 0.34], ground: [0.05, 0.045, 0.1],
    },
    parts,
    sparks,
    flashes,
    confetti: { colours: [GOLD, ROSE, rgb('#ff6f91'), rgb('#7ab8ff'), PEARL], count: 150 },
    size: { w: perRow * WIDE + 0.5, h: rows * HIGH + 0.5, mid: (rows * HIGH) / 2 - 0.08 },
    tilt: 0.075,
    turn: 'sway',
    mirror: 0.5,
  };
}
