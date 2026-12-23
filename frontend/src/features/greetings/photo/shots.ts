import type { Occasion } from '../occasions';
import { MAKER } from '../occasions';
import type { SkyRoom } from './fireworks';
import { dice, smooth, type RGB, type Stage } from './math';
import plates from './plates/plates.json';

/** One picture and everything that moves in it. Places are shares of the picture, from its top left. */
export interface Shot {
  w: number;
  h: number;
  /** One image per group of lamps. */
  pictures: string[];
  depth: string;
  cut: string;
  /** The part that has to be seen. */
  subject: Stage;
  /** How much further than its sides the picture may show, mirrored: only where the edges are plain floor. */
  beyond?: number;
  /** How near the thing in focus is (0 … 1): the camera turns about it. */
  focus: number;
  /** How far the camera moves. */
  sway: number;
  /** Strength of each group of lamps at `t`; `lit` rises once as the lights come on, `on` counts seconds from there. */
  gain: (t: number, lit: number, on: number) => RGB[];
  exposure: number;
  glow: number;
  sky: { top: RGB; low: RGB; glow: RGB; /** centre, reach */ at: [number, number, number, number] };
  /** Lamps too far off to be more than discs. */
  lights: { x: number; y: number; size: number; c: RGB }[];
  air: 'snow' | 'gold' | 'embers';
  foil?: RGB[];
  fireworks?: SkyRoom;
  /** Things on threads: tied at x, y; half as wide as this. */
  swings?: [number, number, number][];
  /** Where candles burn: x, y, one centimetre, nearness. */
  wicks?: number[][];
}

type Name = keyof typeof plates;
const files = import.meta.glob<string>('./plates/*.webp', { eager: true, query: '?url', import: 'default' });
const url = (name: string) => files[`./plates/${name}.webp`];

function picture(name: Name, groups: number, small: boolean) {
  const end = small ? '-s' : '';
  const p = plates[name] as { w: number; h: number; focus: number; wicks?: number[][] };
  return { w: p.w, h: p.h, focus: p.focus, wicks: p.wicks, pictures: ['a', 'b', 'c', 'd'].slice(0, groups).map((g) => url(`${name}-${g}${end}`)), cut: url(`${name}-cut${end}`), depth: url(`${name}-depth`) };
}

/** The years the pictures were made for: the gold year and the "20" on the cake. Other years keep the live night and the words. */
export const NEW_YEAR = 2027;
export const BIRTHDAY = MAKER.birthYear + 20;
export const hasPicture = (o: Occasion): boolean => (o.id === 'new-year' ? o.year === NEW_YEAR : o.id === 'birthday' ? o.year === BIRTHDAY : true);

const times = (k: number, tint: RGB = [1, 1, 1]): RGB => [tint[0] * k, tint[1] * k, tint[2] * k];
const WARM: RGB = [1, 0.46, 0.13];

function christmas(tall: boolean, small: boolean): Shot {
  const d = dice(12);
  // A town on a far hillside, and strings of lamps between here and there.
  const lights: Shot['lights'] = [];
  for (let i = 0; i < (tall ? 46 : 56); i++) {
    const far = d();
    const hue = d();
    const c: RGB = hue < 0.72 ? WARM : hue < 0.84 ? [1, 0.12, 0.05] : hue < 0.93 ? [1, 0.72, 0.42] : [0.16, 0.42, 1];
    const y = tall ? d(0.2, 1.0) : 0.16 + 0.84 * d() ** 0.75;
    lights.push({ x: d(-0.02, 1.02), y, size: (tall ? 0.017 : 0.030) * (0.45 + 0.75 * far), c: times(d(0.05, 0.42) * (0.5 + 0.6 * (1 - far)), c) });
  }
  return {
    ...picture(tall ? 'christmas-tall' : 'christmas-wide', 3, small),
    subject: tall ? { x: 0.04, y: 0.06, w: 0.92, h: 0.52 } : { x: 0.42, y: 0.05, w: 0.54, h: 0.88 },
    sway: tall ? 0.030 : 0.026,
    gain: (t, lit) => [
      times(1.0 * lit),
      times(lit * (1.0 + 0.26 * Math.sin(t * 0.9) + 0.05 * Math.sin(t * 7.1))),
      times(lit * (1.0 - 0.26 * Math.sin(t * 0.9) + 0.05 * Math.sin(t * 6.3 + 1))),
      times(0),
    ],
    exposure: 1.18,
    glow: 0.13,
    sky: { top: [0.0035, 0.0075, 0.020], low: [0.0055, 0.009, 0.020], glow: [0.020, 0.0105, 0.009], at: tall ? [0.5, 0.72, 0.9, 0.4] : [0.42, 0.95, 0.75, 0.55] },
    lights,
    air: 'snow',
    swings: tall ? undefined : undefined,
  };
}

function newYear(tall: boolean, small: boolean): Shot {
  const d = dice(31);
  const horizon = tall ? 0.462 : 0.476;
  const lights: Shot['lights'] = [];
  // Towers across the water: columns of windows, thrown out of focus.
  for (let b = tall ? -2 : 0; b < (tall ? 15 : 26); b++) {
    const x = (b + d()) / (tall ? 13 : 26);
    const high = (tall ? 0.05 : 0.09) * (0.35 + 1.5 * d() ** 2) * (1 + 0.8 * Math.sin(x * 7 + 1) ** 2);
    const hue = d();
    const c: RGB = hue < 0.62 ? [1, 0.52, 0.2] : hue < 0.82 ? [1, 0.74, 0.5] : hue < 0.92 ? [0.35, 0.55, 1] : [1, 0.22, 0.4];
    for (let i = 0; i < 10; i++) lights.push({ x: x + d(-0.018, 0.018) * (tall ? 1.8 : 1), y: horizon - 0.006 - high * d(), size: (tall ? 0.0062 : 0.0105) * d(0.55, 1.15), c: times(d(0.04, 0.34), c) });
  }
  for (let i = tall ? -2 : 0; i < (tall ? 18 : 30); i++) lights.push({ x: (i + d(0.2, 0.8)) / (tall ? 16 : 30), y: horizon - d(0, 0.006), size: tall ? 0.0068 : 0.0115, c: times(d(0.3, 0.75), [1, 0.5, 0.17]) });
  return {
    ...picture(tall ? 'new-year-tall' : 'new-year-wide', 4, small),
    subject: tall ? { x: 0.09, y: 0.0, w: 0.82, h: 0.64 } : small ? { x: 0.17, y: 0.08, w: 0.66, h: 0.62 } : { x: 0.02, y: 0.02, w: 0.96, h: 0.66 },
    beyond: tall ? 0.1 : 0,
    sway: tall ? 0.05 : 0.042,
    gain: (t, lit) => [times(lit * 0.92), times(lit * (0.95 + 0.05 * Math.sin(t * 1.7))), times(lit * 0.05), times(lit * 0.05)],
    exposure: 1.12,
    glow: 0.15,
    sky: { top: [0.0032, 0.0040, 0.016], low: [0.012, 0.010, 0.026], glow: [0.075, 0.036, 0.034], at: [0.5, horizon, 0.75, tall ? 0.10 : 0.16] },
    lights,
    air: 'gold',
    foil: [[1, 0.66, 0.26], [1, 0.72, 0.36], [0.95, 0.94, 0.95], [1, 0.52, 0.42]],
    fireworks: tall ? { left: 0.12, right: 0.88, top: 0.03, low: 0.26, from: 0.46, size: 0.125 } : { left: 0.05, right: 0.95, top: 0.07, low: 0.28, from: 0.47, size: 0.21 },
  };
}

function birthday(tall: boolean, small: boolean): Shot {
  const d = dice(20);
  const lights: Shot['lights'] = [];
  // Warm strings of lamps across the back of the room, in loose swags.
  for (let s = 0; s < 4; s++) for (let i = 0; i < 17; i++) {
    const u = (i + d(0.15, 0.85)) / 17;
    const y = (tall ? 0.05 : 0.02) + s * (tall ? 0.10 : 0.125) + (tall ? 0.05 : 0.10) * Math.sin(((u * 1.6 + s * 0.37) % 1) * Math.PI);
    lights.push({ x: u * 1.06 - 0.03, y, size: (tall ? 0.0135 : 0.024) * d(0.7, 1.2), c: times(d(0.12, 0.55), d() < 0.85 ? WARM : [1, 0.7, 0.42]) });
  }
  const flick = (t: number) => 1 + 0.06 * Math.sin(t * 8.3) * Math.sin(t * 5.1 + 1) + 0.05 * Math.sin(t * 2.9) + 0.03 * Math.sin(t * 13.7);
  return {
    ...picture(tall ? 'birthday-tall' : 'birthday-wide', 3, small),
    subject: tall ? { x: 0.06, y: 0.14, w: 0.88, h: 0.52 } : { x: 0.44, y: 0.06, w: 0.46, h: 0.9 },
    sway: tall ? 0.032 : 0.028,
    // The room first; then the candles are lit and it dims a little for them.
    gain: (t, lit, on) => [times(lit * (0.95 - 0.33 * smooth(1, 3, on)), [1, 0.96, 0.9]), times(smooth(0.6, 2, on) * lit * flick(t) * 1.15), times(lit), times(0)],
    exposure: 1.2,
    glow: 0.15,
    sky: { top: [0.014, 0.0055, 0.008], low: [0.015, 0.0065, 0.0055], glow: [0.046, 0.016, 0.008], at: tall ? [0.5, 0.35, 0.8, 0.28] : [0.62, 0.3, 0.6, 0.4] },
    lights,
    air: 'embers',
  };
}

export function shotFor(o: Occasion, tall: boolean, small = false): Shot {
  const s = o.id === 'christmas' ? christmas(tall, small) : o.id === 'new-year' ? newYear(tall, small) : birthday(tall, small);
  return hasPicture(o) ? s : { ...s, pictures: [], depth: '', cut: '', wicks: undefined };
}
