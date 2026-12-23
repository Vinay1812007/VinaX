/** New Year: the year in gold balloons on a mirror-dark floor, fireworks behind it, confetti over it. */
import type { Part, Scene, Spark } from './engine';
import { digit, Mesh, rgb, sphere, surface, tube } from './geometry';
import { clamp, norm, place, scale, seeded, springIn, type V3 } from './math';

const GOLD = rgb('#ffc858');
const CHAMPAGNE = rgb('#f7dcae');
const PEARL = rgb('#f3ece4');
const INK = rgb('#27356f');

export function newYearScene(year: number, portrait: boolean): Scene {
  const rnd = seeded(2027);
  const chars = String(year).split('');
  // On a tall screen the year stands in two rows, so the digits stay big.
  const perRow = portrait ? 2 : 4;
  const rows = Math.ceil(chars.length / perRow);
  const WIDE = 1.14;
  const HIGH = 1.62;
  const parts: Part[] = [];

  const floor = surface(new Mesh(), 48, 12, (u, v) => {
    const r = 0.01 + (1 - v) * 7;
    return [r * Math.cos(u * Math.PI * 2), -0.012, r * Math.sin(u * Math.PI * 2)];
  }, { c: rgb('#1a2350'), gloss: 0.4 });

  chars.forEach((ch, i) => {
    const row = Math.floor(i / perRow);
    const x = ((i % perRow) - (perRow - 1) / 2) * WIDE;
    const y = (rows - 1 - row) * HIGH + 0.05;
    const mesh = digit(new Mesh(), ch, 0.185, { c: i % 2 ? CHAMPAGNE : GOLD, metal: 1, gloss: 0.86 });
    const wait = 0.15 + i * 0.16;
    parts.push({
      mesh,
      foil: 0.11,
      at: (t) => {
        const s = springIn(t - wait);
        // Past its place the spring turns back up: a bounce on the floor, never through it.
        const bob = Math.sin(t * 1.3 + i * 1.4) * 0.025 * clamp(t - 2);
        return place([x, y + Math.abs(1 - s) * 3.2 + (row < rows - 1 ? bob : Math.max(0, bob)), 0], [0, Math.sin(t * 0.8 + i) * 0.05, (1 - s) * 0.5 + Math.sin(t * 0.9 + i * 2) * 0.02], Math.max(0.001, Math.min(1, s * 1.4)));
      },
    });
  });

  // Loose baubles and paper streamers at their feet.
  const loose = new Mesh();
  const ball = sphere(new Mesh(), 1, { c: [1, 1, 1] }, 24, 16);
  const half = (perRow * WIDE) / 2;
  const spots: [number, number, number, V3, number][] = [
    [-half - 0.12, 0.72, 0.2, GOLD, 1], [-half + 0.3, 0.95, 0.12, PEARL, 0.1], [half + 0.05, 0.75, 0.17, INK, 0.5],
    [half - 0.32, 1.0, 0.1, GOLD, 1], [0.12, 0.92, 0.13, INK, 0.5], [-0.32, 1.1, 0.08, CHAMPAGNE, 1], [half - 0.7, 0.72, 0.07, PEARL, 0.1],
  ];
  for (const [x, z, r, c, metal] of spots) loose.stamp(ball, place([x, r, z], [0, 0, 0], r), { c, metal, gloss: 0.92 });
  for (const [x0, z0, dir] of [[-half * 0.62, 0.85, 1], [half * 0.4, 0.95, -1]]) {
    const curl: V3[] = Array.from({ length: 70 }, (_, i) => {
      const s = i / 69;
      return [x0 + dir * s * 0.95 + 0.07 * Math.cos(s * 38), 0.08 + 0.07 * Math.sin(s * 38), z0 + 0.12 * Math.sin(s * 5)];
    });
    tube(loose, curl, 0.014, { c: GOLD, metal: 1, gloss: 0.8 }, { sides: 6 });
  }
  parts.push({ mesh: loose, at: (t) => place([0, 0, 0], [0, 0, 0], Math.max(0.001, springIn(t - 0.9))) });

  // Fireworks behind: rockets climb, burst, trail and fall.
  const sparks: Spark[] = [];
  const colours = [rgb('#ffc65c'), rgb('#ff6f91'), rgb('#7ab8ff'), rgb('#ffe9c4'), rgb('#9affd0'), rgb('#ff9a5c')];
  const top = rows * HIGH;
  const across = portrait ? 2.5 : 5.2;
  for (let b = 0; b < 12; b++) {
    const at: V3 = [(((b * 0.618) % 1) * 2 - 1) * across, top * (portrait ? 0.75 : 0.6) + rnd() * (portrait ? 1.9 : 1.2), -2.6 - rnd() * 1.6];
    const c = colours[b % colours.length];
    const start = 0.9 + (b * 6.4) / 12;
    const power = 2.0 + rnd() * 1.5;
    for (let k = 0; k < 7; k++) sparks.push({ at, c: scale([1, 0.8, 0.5], 0.5), size: 0.07, phase: k * 0.03, start, kind: 2 });
    for (let j = 0; j < 84; j++) {
      const h = 1 - (2 * (j + 0.5)) / 84;
      const a = j * 2.39996;
      const s = Math.sqrt(1 - h * h);
      const vel = scale(norm([s * Math.cos(a), h, s * Math.sin(a)]), power * (0.86 + 0.22 * rnd()));
      for (let k = 0; k < 8; k++) sparks.push({ at, vel, c: scale(k ? c : [1, 0.95, 0.85], 1 - k * 0.09), size: 0.12 - k * 0.009, phase: k * 0.032, start, kind: 3 });
    }
  }

  return {
    look: {
      top: [0.018, 0.022, 0.07], low: [0.05, 0.05, 0.13], glow: [0.13, 0.085, 0.075], reach: 0.5,
      sun: [1.7, 1.5, 1.3], sunDir: [-0.45, 0.8, 0.7], lamp: [1.2, 0.7, 0.4], lampAt: [0, 1.6, 2],
      sky: [0.3, 0.3, 0.5], horizon: [0.5, 0.34, 0.3], ground: [0.1, 0.07, 0.13],
    },
    parts: [{ mesh: floor, flat: true, melt: [0.5, 5] }, ...parts],
    sparks,
    confetti: { colours: [GOLD, CHAMPAGNE, rgb('#ff6f91'), rgb('#7ab8ff'), PEARL], count: 190 },
    size: { w: perRow * WIDE + 0.5, h: rows * HIGH + 0.5, mid: (rows * HIGH) / 2 - 0.08 },
    tilt: 0.09,
    turn: 'sway',
    mirror: 0.4,
  };
}
