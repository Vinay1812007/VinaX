import { describe, expect, it } from 'vitest';
import { washStrength } from './pageWash';

type RGB = [number, number, number];
const lum = (c: RGB): number => {
  const ch = (v: number) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
  return 0.2126 * ch(c[0]) + 0.7152 * ch(c[1]) + 0.0722 * ch(c[2]);
};
const ratio = (a: RGB, b: RGB): number => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
/** The wash at its strongest (the very top of the page) over the dark panel. */
const over = (tone: RGB, a: number): RGB => tone.map((v, i) => v * a + [18, 18, 18][i] * (1 - a)) as RGB;

describe('the page wash', () => {
  it.each<[string, RGB]>([['yellow', [255, 221, 40]], ['white-pink', [255, 220, 235]], ['mint', [120, 255, 190]], ['orange', [240, 130, 40]], ['deep blue', [60, 90, 220]], ['red', [220, 60, 60]]])('%s: titles and secondary text stay AA on it', (_, tone) => {
    const bg = over(tone, washStrength(tone.join(' ')));
    expect(ratio([255, 255, 255], bg)).toBeGreaterThanOrEqual(7);
    expect(ratio([179, 179, 179], bg)).toBeGreaterThanOrEqual(4.5);
  });
  it('deep covers are laid on thicker than bright ones, and nonsense gets a quiet default', () => {
    expect(washStrength('60 60 160')).toBeGreaterThan(washStrength('255 240 120'));
    expect(washStrength('var(--art)')).toBe(0.34);
  });
});
