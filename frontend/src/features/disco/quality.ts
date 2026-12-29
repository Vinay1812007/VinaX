/**
 * Disco lights — how sharp to draw. The canvas starts at up to 1.5 pixels per
 * CSS pixel (soft light gains nothing from more) and steps down when the
 * device cannot keep up, so a slower phone gets a smooth show, not a sharp
 * stutter. It never steps back up in one visit: that would only flicker
 * between the two.
 */
export const MAX_SCALE = 1.5;
export const MIN_SCALE = 0.65;
/** Each step down keeps this much of the sharpness. */
const STEP = 0.75;
/** Frames averaged before judging. */
export const SAMPLE = 45;
/** Slower than this (ms a frame, about 42 a second) is worth fewer pixels. */
export const SLOW_MS = 24;

export class DrawScale {
  value: number;
  private sum = 0;
  private n = 0;
  constructor(dpr: number) {
    this.value = Math.max(MIN_SCALE, Math.min(MAX_SCALE, dpr || 1));
  }
  /** One frame took `dt` ms. True when the scale just went down. */
  push(dt: number): boolean {
    // A pause (hidden tab, a sheet opening) says nothing about drawing.
    if (dt > 250) return false;
    this.sum += dt;
    this.n += 1;
    if (this.n < SAMPLE) return false;
    const mean = this.sum / this.n;
    this.sum = 0;
    this.n = 0;
    if (mean <= SLOW_MS || this.value <= MIN_SCALE) return false;
    this.value = Math.max(MIN_SCALE, this.value * STEP);
    return true;
  }
}
