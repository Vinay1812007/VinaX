export type RGB = [number, number, number];
export const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
export const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
export const smooth = (a: number, b: number, x: number): number => {
  const k = clamp((x - a) / (b - a), 0, 1);
  return k * k * (3 - 2 * k);
};
/** The same numbers every time, so a picture's lights stay where they were. `d()` is 0 … 1, `d(a, b)` between the two. */
export function dice(seed: number): (a?: number, b?: number) => number {
  let s = (seed * 2654435761) >>> 0 || 1;
  return (a = 0, b = 1) => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return a + (b - a) * (((t ^ (t >>> 14)) >>> 0) / 4294967296);
  };
}

/** Where on the canvas the subject goes, in CSS pixels. */
export interface Stage { x: number; y: number; w: number; h: number }
/** The part of the picture the canvas shows, in shares of the picture. */
export interface Frame { x: number; y: number; w: number; h: number }

/** Kept back at the edges, so the camera can move without running out of picture. */
const SPARE = 0.03;

/**
 * Fits a picture to a window: the subject in its stage as large as it goes,
 * and (`cover`) never an edge showing, whatever the window's shape.
 */
export function frameShot(shot: { w: number; h: number; subject: Stage; beyond?: number }, stage: Stage, w: number, h: number, cover: boolean): Frame {
  const s = shot.subject;
  const edge = SPARE - (shot.beyond ?? 0);
  let px = Math.min(stage.w / (s.w * shot.w), stage.h / (s.h * shot.h)); // CSS pixels for one of the picture's
  if (cover) px = Math.max(px, w / (shot.w * (1 - edge * 2)), h / (shot.h * (1 - SPARE * 2)));
  const fw = w / (shot.w * px);
  const fh = h / (shot.h * px);
  let x = s.x + s.w / 2 - ((stage.x + stage.w / 2) / w) * fw;
  let y = s.y + s.h / 2 - ((stage.y + stage.h / 2) / h) * fh;
  if (cover) {
    x = clamp(x, edge, 1 - edge - fw);
    y = clamp(y, SPARE, 1 - SPARE - fh);
  }
  return { x, y, w: fw, h: fh };
}
