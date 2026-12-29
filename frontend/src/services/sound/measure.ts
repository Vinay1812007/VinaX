import type { Sound } from './store';

/**
 * 1.45 — energy and tempo, measured from the song itself.
 *
 * Until now both were guessed from the words of the title, which says nothing
 * about four songs in five. This is plain signal arithmetic (no model, no
 * service): how loud the loud parts are, how much changes from one moment to
 * the next, above all in the bass, how steady the beat is and how often
 * something hits.
 *
 * WEIGHTS come from a logistic fit over 547 songs of 48 editorial playlists
 * people had already sorted into dance / party / workout and sad / melody /
 * sleep (2026-12-29). Judged on playlists left out of the fit it puts a dance
 * song above a calm one 91 times in 100 (the title words: 54 to 61), the same
 * for songs since 2010 and for languages it was not fitted on. It hears
 * energy; it cannot tell a sad song from a romantic one.
 */

/** The 12 kbps copy is 8 kHz mono, and measures the same as the 160 kbps one. */
export const RATE = 8_000;
const N = 512;
const HOP = 256;
const FPS = RATE / HOP;
/** Edges of ten bands, in Hz: narrow in the bass, wide above. */
const EDGES = [60, 150, 250, 400, 600, 900, 1300, 1800, 2400, 3100, 3900].map((hz) => Math.round((hz * N) / RATE));
const BANDS = EDGES.length - 1;
/** Bands that count as bass (60–250 Hz). */
const BASS = 2;
const WEIGHTS = { peak: 0.566, flux: 19.995, bass: 16.532, pulse: 2.758, hits: 1.514, bias: -5.663 } as const;
/** Softens the fit's certainty, so songs spread over the whole scale instead of crowding both ends. */
const SPREAD = 0.6;
/** Less sound than this says too little. */
export const MIN_SECONDS = 30;
/** The opening is left out: many songs start with a slow introduction. */
const SKIP_SECONDS = 15;
/** Frames measured before the page gets a turn: a few milliseconds on a phone. */
const FRAMES_PER_TURN = 400;

const window_ = Float32Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
const cos = Float32Array.from({ length: N / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / N));
const sin = Float32Array.from({ length: N / 2 }, (_, i) => -Math.sin((2 * Math.PI * i) / N));
const reversed = Uint16Array.from({ length: N }, (_, i) => {
  let r = 0;
  for (let bit = 1, j = i; bit < N; bit <<= 1, j >>= 1) r = (r << 1) | (j & 1);
  return r;
});

/** In-place radix-2 FFT; the input is already in bit-reversed order. */
function fft(re: Float32Array, im: Float32Array): void {
  for (let size = 2; size <= N; size <<= 1) {
    const half = size >> 1;
    const step = N / size;
    for (let i = 0; i < N; i += size) {
      for (let j = 0; j < half; j += 1) {
        const a = i + j;
        const b = a + half;
        const x = re[b] * cos[j * step] - im[b] * sin[j * step];
        const y = re[b] * sin[j * step] + im[b] * cos[j * step];
        re[b] = re[a] - x;
        im[b] = im[a] - y;
        re[a] += x;
        im[a] += y;
      }
    }
  }
}

/** The steadiest beat between 55 and 200 a minute: how strong it is (0..1) and how fast. */
function beat(env: Float32Array, power: number): { pulse: number; tempo: number } {
  const lo = Math.floor((60 / 200) * FPS);
  const slowest = Math.ceil((60 / 55) * FPS);
  const at = new Float32Array(slowest * 2 + 2);
  for (let lag = lo - 1; lag < at.length; lag += 1) {
    let s = 0;
    for (let f = lag; f < env.length; f += 1) s += env[f] * env[f - lag];
    at[lag] = s / (power || 1);
  }
  let pulse = 0;
  let best = 0;
  for (let lag = lo; lag <= slowest; lag += 1) {
    // Half or double the beat fits almost as well: lean to what feet would tap, about 115.
    const lean = Math.exp(-0.5 * (Math.log2((60 * FPS) / lag / 115) / 0.9) ** 2);
    const v = (at[lag] + 0.5 * at[2 * lag]) * lean;
    if (v > pulse) {
      pulse = v;
      best = lag;
    }
  }
  if (!best) return { pulse: 0, tempo: 0 };
  // The true lag lies between two frames: fit a parabola through the peak.
  const shift = (at[best - 1] - at[best + 1]) / (2 * (at[best - 1] - 2 * at[best] + at[best + 1]) || 1);
  return { pulse, tempo: (60 * FPS) / (best + (Math.abs(shift) < 1 ? shift : 0)) };
}

const nextTurn = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 0); });

/** Measure a song's sound (RATE samples a second, one channel). Null when there is too little of it. */
export async function measureSound(pcm: Float32Array, signal?: AbortSignal): Promise<Sound | null> {
  if (pcm.length < MIN_SECONDS * RATE) return null;
  const from = Math.min(SKIP_SECONDS * RATE, Math.floor(pcm.length * 0.2));
  const frames = Math.floor((pcm.length - from - N) / HOP);
  const re = new Float32Array(N);
  const im = new Float32Array(N);
  let was = new Float32Array(BANDS);
  let now = new Float32Array(BANDS);
  const loud = new Float32Array(frames);
  const onset = new Float32Array(frames);
  let flux = 0;
  let bass = 0;
  for (let f = 0; f < frames; f += 1) {
    if (f % FRAMES_PER_TURN === FRAMES_PER_TURN - 1) {
      await nextTurn();
      if (signal?.aborted) return null;
    }
    const at = from + f * HOP;
    let power = 0;
    im.fill(0);
    for (let i = 0; i < N; i += 1) {
      const v = pcm[at + i];
      power += v * v;
      re[reversed[i]] = v * window_[i];
    }
    fft(re, im);
    loud[f] = 10 * Math.log10(power / N + 1e-9);
    for (let b = 0; b < BANDS; b += 1) {
      let p = 0;
      for (let k = EDGES[b]; k < EDGES[b + 1]; k += 1) p += re[k] * re[k] + im[k] * im[k];
      now[b] = Math.log10(1 + p * 100);
      const rise = f ? now[b] - was[b] : 0;
      if (rise <= 0) continue;
      onset[f] += rise;
      if (b < BASS) bass += rise;
    }
    flux += onset[f];
    [was, now] = [now, was];
  }
  const peak = loud.sort()[Math.floor(0.95 * (frames - 1))];
  // Near silence all through: a broken file, not a calm song.
  if (peak < -60) return null;

  // What rises above the last half second is a hit; what is left repeats, or does not.
  const span = 16;
  let run = 0;
  let mean = 0;
  const env = new Float32Array(frames);
  for (let f = 0; f < frames; f += 1) {
    run += onset[f] - (f >= span ? onset[f - span] : 0);
    env[f] = Math.max(0, onset[f] - run / Math.min(f + 1, span));
    mean += env[f] / frames;
  }
  let power = 0;
  for (let f = 0; f < frames; f += 1) {
    env[f] -= mean;
    power += env[f] * env[f];
  }
  const floor = Math.sqrt(power / frames);
  let hits = 0;
  for (let f = 1; f < frames - 1; f += 1) if (env[f] > floor && env[f] >= env[f - 1] && env[f] > env[f + 1]) hits += 1;
  const { pulse, tempo } = beat(env, power);

  const score = WEIGHTS.bias + WEIGHTS.peak * peak + (WEIGHTS.flux * flux) / (frames * BANDS) + (WEIGHTS.bass * bass) / (frames * BASS) + WEIGHTS.pulse * pulse + (WEIGHTS.hits * hits) / (frames / FPS);
  return { energy: 1 / (1 + Math.exp(-SPREAD * score)), tempo };
}
