/** The dotted player's equalizer: 24 bands, 40 Hz to 12 kHz, and the bass. */
export const BAND_COUNT = 24;
const F_MIN = 40;
const F_MAX = 12_000;

export interface Spectrum {
  bands: Float32Array;
  bass: number;
}

/**
 * Where the bars get their height from this frame: fill `out` with bytes
 * (0-255) from an analyser and answer the width of one bin in Hz, or 0 when
 * there is nothing to read.
 */
export type ReadBins = (out: Uint8Array<ArrayBuffer>) => number;

/** Log-spaced [first, last] bins per band, so bass and treble get equal room. */
export function bandEdges(binHz: number, binCount: number): Array<[number, number]> {
  const top = Math.min(F_MAX, binHz * binCount);
  return Array.from({ length: BAND_COUNT }, (_, i) => {
    const at = (k: number) => F_MIN * (top / F_MIN) ** (k / BAND_COUNT);
    const first = Math.min(binCount - 1, Math.max(1, Math.floor(at(i) / binHz)));
    return [first, Math.min(binCount - 1, Math.max(first, Math.ceil(at(i + 1) / binHz)))];
  });
}

/** A calm made-up spectrum for a moment of a song: the same moment always looks the same. */
export function drawnSpectrum(t: number, out: Float32Array): void {
  for (let i = 0; i < BAND_COUNT; i += 1) {
    const freq = 2.1 + i * 0.73;
    const phase = i * 1.37;
    const wave = 0.5 + 0.28 * Math.sin(t * freq + phase) + 0.16 * Math.sin(t * (freq * 1.61) - phase * 0.5) + 0.08 * Math.cos(t * 7.4 + i * 2.1);
    out[i] = Math.max(0.04, Math.min(1, wave * (1 - i * 0.02)));
  }
}

const towards = (from: number, to: number, dt: number, rise: number, fall: number): number => from + (to - from) * Math.min(1, dt / (to > from ? rise : fall));

/**
 * Smoothed bands, frame by frame: quick to rise, slow to fall, levelled so a
 * quiet song still fills the bars. Without a readable signal (most songs play
 * without an analyser, README.md › Player) the bars follow `drawnSpectrum`.
 */
export function createSpectrum(binCount: number, read: ReadBins): { sample(dt: number, playing: boolean, at: number): Spectrum; bass(): number } {
  const bytes = new Uint8Array(binCount);
  const raw = new Float32Array(BAND_COUNT);
  const bands = new Float32Array(BAND_COUNT);
  let edges: Array<[number, number]> = [];
  let edgesFor = 0;
  let gain = 0.35;
  let bass = 0;

  /** Real levels into `raw`; false when the song cannot be heard by the app. */
  const readReal = (dt: number): boolean => {
    const binHz = read(bytes);
    if (!(binHz > 0)) return false;
    if (binHz !== edgesFor) {
      edges = bandEdges(binHz, binCount);
      edgesFor = binHz;
    }
    let peak = 0;
    edges.forEach(([first, last], i) => {
      let sum = 0;
      for (let b = first; b <= last; b += 1) sum += bytes[b];
      raw[i] = sum / (last - first + 1) / 255;
      peak = Math.max(peak, raw[i]);
    });
    if (peak < 0.005) return false;
    gain = towards(gain, peak, dt, 0.12, 4);
    for (let i = 0; i < BAND_COUNT; i += 1) raw[i] = Math.min(1, (raw[i] / Math.max(0.18, gain)) ** 0.8);
    return true;
  };

  return {
    bass: () => bass,
    sample(dt, playing, at) {
      if (!playing) raw.fill(0);
      else if (!readReal(dt)) drawnSpectrum(at, raw);
      for (let i = 0; i < BAND_COUNT; i += 1) bands[i] = towards(bands[i], raw[i], dt, 0.035, 0.18);
      bass = towards(bass, playing ? bands[0] * 0.6 + bands[1] * 0.4 : 0, dt, 0.06, 0.3);
      return { bands, bass };
    },
  };
}
