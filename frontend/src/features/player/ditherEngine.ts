import { useMemo, useRef } from 'react';
import type { DitherEngine } from '@/components/ui/dither-music-player';
import { audioEngine } from '@/services/audio/engine';
import { usePlayerStore } from '@/store/playerStore';

/**
 * The app's player, as the dither player wants it (components/ui/
 * dither-music-player.tsx): the store's state and actions, the playhead read
 * straight from the audio element, and a spectrum for the equaliser.
 *
 * The spectrum is the real one while the sound effects graph is on (the
 * equaliser, spatial audio, normalise: services/audio/effects.ts has an
 * analyser then). Otherwise the sound goes straight to the speakers, which is
 * what keeps it playing with the screen off, so there is nothing to measure
 * and the dots move to a steady pattern in time with the song's clock.
 */

const BANDS = 24;
const LOW_HZ = 40;
const HIGH_HZ = 12_000;
const BINS = 512;

/** The frequency range of each band: evenly spaced to the ear. */
export function bandEdges(hzPerBin: number, bins = BINS): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let i = 0; i < BANDS; i += 1) {
    const from = LOW_HZ * (HIGH_HZ / LOW_HZ) ** (i / BANDS);
    const to = LOW_HZ * (HIGH_HZ / LOW_HZ) ** ((i + 1) / BANDS);
    const a = Math.min(bins - 1, Math.max(1, Math.floor(from / hzPerBin)));
    out.push([a, Math.min(bins - 1, Math.max(a, Math.ceil(to / hzPerBin)))]);
  }
  return out;
}

/** No analyser: waves of different speeds, one per band, the low ones higher. */
function steadyPattern(t: number, out: Float32Array): void {
  for (let i = 0; i < out.length; i += 1) {
    const f = 2.1 + i * 0.73;
    const wave = 0.5 + 0.28 * Math.sin(t * f + i * 1.37) + 0.16 * Math.sin(t * f * 1.61 - i * 0.68) + 0.08 * Math.cos(t * 7.4 + i * 2.1);
    out[i] = Math.max(0.04, Math.min(1, wave * (1 - i * 0.03)));
  }
}

type ReadSpectrum = (out: Uint8Array<ArrayBuffer>) => number;

/** One sampler per mounted player; nothing is allocated per frame. */
export function createSampler(now: () => { playing: boolean; at: number }, read: () => ReadSpectrum | null) {
  const raw = new Float32Array(BANDS);
  const bands = new Float32Array(BANDS);
  const data = new Uint8Array(BINS);
  let edges: Array<[number, number]> | null = null;
  let gain = 0.35;
  let bass = 0;
  return {
    bass: () => bass,
    sample(dt: number) {
      const { playing, at } = now();
      let peak = 0;
      const hz = playing ? read()?.(data) ?? 0 : 0;
      if (hz > 0) {
        edges ??= bandEdges(hz);
        edges.forEach(([a, b], i) => {
          let sum = 0;
          for (let k = a; k <= b; k += 1) sum += data[k];
          raw[i] = sum / (b - a + 1) / 255;
          peak = Math.max(peak, raw[i]);
        });
      }
      if (!playing) raw.fill(0);
      else if (peak < 0.005) steadyPattern(at, raw);
      else {
        // Quiet songs still dance: the gain follows the loudest band, quickly up and slowly down.
        gain += (peak - gain) * Math.min(1, dt / (peak > gain ? 0.12 : 4));
        for (let i = 0; i < BANDS; i += 1) raw[i] = Math.min(1, (raw[i] / Math.max(0.18, gain)) ** 0.8);
      }
      for (let i = 0; i < BANDS; i += 1) bands[i] += (raw[i] - bands[i]) * Math.min(1, dt / (raw[i] > bands[i] ? 0.035 : 0.18));
      const low = bands[0] * 0.6 + bands[1] * 0.4;
      bass += (low - bass) * Math.min(1, dt / (low > bass ? 0.06 : 0.3));
      return { bands, bass };
    },
  };
}

export function useDitherEngine(): DitherEngine {
  const duration = usePlayerStore((s) => s.duration);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const isBuffering = usePlayerStore((s) => s.isBuffering);
  const spectrum = useRef<ReadSpectrum | null>(null);
  const fixed = useMemo(() => {
    void import('@/services/audio/effects').then((m) => (spectrum.current = m.readSpectrum)).catch(() => undefined);
    const st = usePlayerStore.getState;
    const at = () => audioEngine.position() ?? st().currentTime;
    const sampler = createSampler(() => ({ playing: st().isPlaying, at: at() }), () => spectrum.current);
    return {
      toggle: () => st().togglePlay(),
      next: () => st().next(true),
      prev: () => st().prev(),
      seek: (s: number) => st().seek(s),
      getCurrentTime: at,
      getBufferedRatio: () => audioEngine.bufferedRatio(),
      sampleSpectrum: sampler.sample,
      getBass: sampler.bass,
      onMoved: (cb: () => void) => usePlayerStore.subscribe((now, before) => {
        if (!now.isPlaying && now.currentTime !== before.currentTime) cb();
      }),
    };
  }, []);
  return useMemo(() => ({ ...fixed, duration, isPlaying, isBuffering }), [fixed, duration, isPlaying, isBuffering]);
}
