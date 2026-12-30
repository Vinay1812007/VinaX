import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/** The recap's paints, read from the real stylesheet: words 4.5:1 or more on every screen, letters and charts 3:1. */
const css = readFileSync(resolve(__dirname, '../../styles/pages/recap.css'), 'utf8');
type RGB = number[];
const lum = (c: RGB): number => {
  const [r, g, b] = c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: RGB, b: RGB): number => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
const vars = (body: string) => Object.fromEntries([...body.matchAll(/--([\w-]+):\s*(\d+) (\d+) (\d+);/g)].map(([, k, ...v]) => [k, v.map(Number)])) as Record<string, RGB>;

const palettes = [...css.matchAll(/^(?:\.vxr-stage, \.vxr-wipe|\[data-palette='(\w+)'\]) \{([^}]*--vxr-bg[^}]*)\}/gm)].map(([, name, body]) => [name ?? 'night', vars(body)] as const);
const tones = [...css.matchAll(/^\.vxr-tone-(\d) \{ background: rgb\((\d+) (\d+) (\d+)\); color: rgb\((\d+) (\d+) (\d+)\); \}/gm)].map(([, n, ...v]) => [n, v.map(Number)] as const);

describe('the recap’s colours', () => {
  it('has a paint for every palette and five tones', () => {
    expect(palettes.map(([n]) => n).sort()).toEqual(['indigo', 'marigold', 'night', 'peacock', 'rani', 'vermilion']);
    expect(tones.map(([n]) => n)).toEqual(['1', '2', '3', '4', '5']);
  });
  it.each(palettes)('%s: words and letters read', (_, p) => {
    expect(ratio(p['vxr-ink'], p['vxr-bg'])).toBeGreaterThanOrEqual(4.5);
    for (const c of ['c1', 'c2', 'c3', 'c4']) expect(ratio(p[c], p['vxr-bg']), c).toBeGreaterThanOrEqual(3);
  });
  it.each(tones)('tone %s: words on it read', (_, v) => {
    expect(ratio(v.slice(0, 3), v.slice(3))).toBeGreaterThanOrEqual(4.5);
  });
});
