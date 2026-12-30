/**
 * How loud the music is, in six bands from bass to treble, each 0 to 1. The
 * recap's letters, picture strips and columns stand on these.
 */
export const BANDS = 6;
/** Where everything stands with no music and no motion. */
export const REST = 0.5;

/** Each band's bins [from, to) of a 256-bin spectrum (about 90 Hz a bin): octaves, from the bass drum up. */
const RANGES: ReadonlyArray<readonly [number, number]> = [[1, 2], [2, 4], [4, 8], [8, 18], [18, 40], [40, 90]];
/** A band's own peak and floor drift back this much per reading, so a quiet song moves as far as a loud one. */
const DRIFT = 0.004;
/** The least a band has to swing before it counts as movement. */
const MIN_SWING = 0.18;

export class BandMeter {
  private readonly peak = new Array<number>(BANDS).fill(0);
  private readonly floor = new Array<number>(BANDS).fill(1);

  read(bins: Uint8Array, out: number[]): void {
    RANGES.forEach(([from, to], b) => {
      let sum = 0;
      for (let i = from; i < to; i += 1) sum += bins[i] ?? 0;
      const v = sum / (to - from) / 255;
      this.peak[b] = Math.max(v, this.peak[b] - DRIFT);
      this.floor[b] = Math.min(v, this.floor[b] + DRIFT);
      const swing = Math.max(MIN_SWING, this.peak[b] - this.floor[b]);
      out[b] = Math.min(1, Math.max(0, (v - this.floor[b]) / swing));
    });
  }
}

/** A slow sway for when there is no sound to follow. `t` in seconds. */
export function sway(t: number, out: number[]): void {
  for (let b = 0; b < BANDS; b += 1) out[b] = REST + 0.32 * Math.sin(t * (1.1 + b * 0.23) + b * 1.9);
}
