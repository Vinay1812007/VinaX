import { describe, expect, it } from 'vitest';
import { parseHexRgb } from './color';
import { BAND_COUNT, bandEdges, createSpectrum, drawnSpectrum } from './spectrum';

describe('the dotted player’s bars', () => {
  it('bands climb from bass to treble and stay inside the analyser', () => {
    for (const binHz of [43.07, 46.875, 93.75]) {
      const edges = bandEdges(binHz, 512);
      expect(edges).toHaveLength(BAND_COUNT);
      edges.forEach(([a, b], i) => {
        expect(a).toBeGreaterThanOrEqual(1);
        expect(b).toBeGreaterThanOrEqual(a);
        expect(b).toBeLessThan(512);
        if (i) expect(a).toBeGreaterThanOrEqual(edges[i - 1][0]);
      });
    }
  });

  it('follow the real sound when it can be read: bass lifts the low bars only', () => {
    const s = createSpectrum(512, (out) => {
      out.fill(0);
      out.fill(220, 1, 5);
      return 46.875;
    });
    for (let i = 0; i < 60; i += 1) s.sample(1 / 60, true, i / 60);
    const { bands, bass } = s.sample(1 / 60, true, 1);
    expect(bands[0]).toBeGreaterThan(0.8);
    expect(bands[BAND_COUNT - 1]).toBeLessThan(0.05);
    expect(bass).toBeGreaterThan(0.6);
  });

  it('fall back to a drawn spectrum when there is no signal, the same for the same moment', () => {
    for (const read of [
      () => 0,
      (out: Uint8Array<ArrayBuffer>) => {
        out.fill(0);
        return 46.875;
      },
    ]) {
      const s = createSpectrum(512, read);
      for (let i = 0; i < 60; i += 1) s.sample(1 / 60, true, 10);
      const want = new Float32Array(BAND_COUNT);
      drawnSpectrum(10, want);
      s.sample(1 / 60, true, 10).bands.forEach((v, i) => expect(v).toBeCloseTo(want[i], 1));
    }
  });

  it('settle to nothing once the song is paused', () => {
    const s = createSpectrum(512, () => 0);
    for (let i = 0; i < 60; i += 1) s.sample(1 / 60, true, i / 60);
    for (let i = 0; i < 240; i += 1) s.sample(1 / 60, false, 1);
    expect(Math.max(...s.sample(1 / 60, false, 1).bands)).toBeLessThan(0.01);
    expect(s.bass()).toBeLessThan(0.01);
  });
});

it('reads a short or long hex colour, and anything else as white', () => {
  expect(parseHexRgb('#05d495')).toEqual([5, 212, 149]);
  expect(parseHexRgb('#0f8')).toEqual([0, 255, 136]);
  expect(parseHexRgb('tomato')).toEqual([255, 255, 255]);
});
