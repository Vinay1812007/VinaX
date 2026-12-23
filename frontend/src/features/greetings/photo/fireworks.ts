import { clamp, type RGB } from './math';

/** A shell in the air, or its rocket on the way up, as the shader needs it. Places are in the picture (0 … 1). */
export interface Burst {
  x: number; y: number; size: number; age: number;
  drag: number; fall: number; life: number; trail: number;
  one: RGB; two: RGB;
  glitter: number; stars: number; bright: number;
  /** How much it lights the scene just now. */
  light: number;
}
type Kind = Pick<Burst, 'drag' | 'fall' | 'life' | 'trail' | 'glitter' | 'stars' | 'bright'> & { size: number };

const KINDS: Record<'peony' | 'willow' | 'crackle' | 'heart', Kind> = {
  peony: { drag: 2.3, fall: 0.045, life: 1.9, trail: 0.4, glitter: 0, stars: 300, bright: 2.5, size: 1 },
  willow: { drag: 1.35, fall: 0.085, life: 3.6, trail: 1.1, glitter: 0.4, stars: 200, bright: 1.7, size: 0.86 },
  crackle: { drag: 2.6, fall: 0.045, life: 2.2, trail: 0.4, glitter: 0.8, stars: 280, bright: 2.6, size: 0.92 },
  heart: { drag: 2.9, fall: 0.06, life: 1.5, trail: 0.16, glitter: 0, stars: 60, bright: 2.6, size: 0.42 },
};
const FIRE: [RGB, RGB][] = [
  [[1, 0.52, 0.16], [1, 0.72, 0.36]], [[1, 0.16, 0.2], [1, 0.6, 0.24]], [[0.24, 0.5, 1], [0.8, 0.85, 1]],
  [[0.2, 0.95, 0.5], [1, 0.8, 0.3]], [[0.75, 0.26, 1], [1, 0.4, 0.55]], [[1, 0.3, 0.55], [0.55, 0.6, 1]],
];
const GOLD: [RGB, RGB] = [[1, 0.56, 0.18], [1, 0.42, 0.1]];
const RISE = 1.15;

/** What the sky over a picture is like: the room there is for shells, and how big they are. */
export interface SkyRoom { left: number; right: number; top: number; low: number; from: number; size: number }

/** A display that never repeats: one or two shells at a time, now and then a volley. */
export class Sky {
  private shells: { at: number; x: number; y: number; kind: Kind; colour: [RGB, RGB]; scale: number }[] = [];
  private next = 0.5;
  constructor(private room: SkyRoom, private roll: () => number = Math.random) {
    // The still picture shows a sky with three shells at their best.
    this.shells = [
      { at: 7.1, x: room.left + (room.right - room.left) * 0.16, y: room.top + (room.low - room.top) * 0.5, kind: KINDS.peony, colour: FIRE[0], scale: 1 },
      { at: 6.4, x: room.left + (room.right - room.left) * 0.86, y: room.top + (room.low - room.top) * 0.35, kind: KINDS.willow, colour: GOLD, scale: 1.1 },
      { at: 7.3, x: room.left + (room.right - room.left) * 0.55, y: room.top + (room.low - room.top) * 0.1, kind: KINDS.crackle, colour: FIRE[5], scale: 0.8 },
    ];
  }

  /** Directions on a ball, evenly spread; more shells share them. */
  static stars(n = 320): number[] {
    const out: number[] = [];
    for (let i = 0; i < n; i++) {
      // A scattered order, so any first few of them still cover the ball.
      const k = (i * 197) % n;
      const z = 1 - (2 * (k + 0.5)) / n;
      const a = k * 2.399963;
      const r = Math.sqrt(1 - z * z);
      out.push(Math.cos(a) * r, Math.sin(a) * r, z, (i * 0.618034) % 1);
    }
    return out;
  }

  step(t: number): void {
    if (this.shells.length && this.shells[0].at > t + 5) this.shells = []; // the still picture's own
    if (t < this.next) return;
    const { room, roll } = this;
    const volley = roll() < 0.16 ? 4 : roll() < 0.45 ? 2 : 1;
    this.next = t + (volley > 2 ? 3.4 : 1.1 + roll() * 1.5);
    for (let i = 0; i < volley; i++) {
      const pick = roll();
      const kind = pick < 0.5 ? KINDS.peony : pick < 0.76 ? KINDS.willow : KINDS.crackle;
      const colour = kind === KINDS.willow ? GOLD : FIRE[Math.floor(roll() * FIRE.length)];
      const at = t + i * 0.28 + roll() * 0.2;
      const x = volley > 2 ? room.left + ((i + 0.5) / volley) * (room.right - room.left) : room.left + roll() * (room.right - room.left);
      const y = room.top + roll() * (room.low - room.top);
      const scale = 0.72 + roll() * 0.55;
      this.shells.push({ at, x, y, kind, colour, scale });
      // Often a second, smaller one goes off in its heart.
      if (kind === KINDS.peony && roll() < 0.6) this.shells.push({ at, x, y, kind: KINDS.heart, colour: FIRE[Math.floor(roll() * FIRE.length)], scale });
    }
    this.shells = this.shells.filter((s) => t - s.at < RISE + s.kind.life * 1.1);
  }

  at(t: number): Burst[] {
    const out: Burst[] = [];
    for (const s of this.shells) {
      const age = t - s.at - RISE;
      const { kind } = s;
      if (age < -RISE || age > kind.life * 1.1) continue;
      const base = { x: s.x, drag: kind.drag, fall: kind.fall, life: kind.life, one: s.colour[0], two: s.colour[1] };
      if (age < 0) {
        // The rocket: a few gold sparks climbing, slowing as they go.
        if (kind === KINDS.heart) continue;
        const k = 1 + age / RISE;
        out.push({ ...base, y: s.y + (this.room.from - s.y) * (1 - k) ** 1.9, size: 0.012, age: 0.25, trail: 0.24, life: 1, glitter: 0, stars: 10, bright: 0.8 * (1 - k * 0.5), one: GOLD[0], two: GOLD[1], light: 0 });
        continue;
      }
      const light = clamp(Math.exp(-2.1 * age) * 1.25 * s.scale, 0, 1.5) * (kind === KINDS.heart ? 0 : 1);
      out.push({ ...base, y: s.y, size: this.room.size * kind.size * s.scale * kind.drag, age, trail: kind.trail, glitter: kind.glitter, stars: kind.stars, bright: kind.bright, light });
    }
    return out;
  }
}
