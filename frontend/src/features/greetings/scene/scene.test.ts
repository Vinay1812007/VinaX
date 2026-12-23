import { describe, expect, it } from 'vitest';
import { birthdayScene } from './birthday';
import { christmasScene } from './christmas';
import type { Scene } from './engine';
import { digit, Mesh, rgb, sphere, STRIDE } from './geometry';
import { newYearScene } from './newYear';

/** Problems with a mesh's numbers: a NaN or a normal that isn't one shows as a black hole or nothing at all. */
function faults(m: Mesh): string[] {
  const out: string[] = [];
  if (m.data.some((x) => !Number.isFinite(x))) out.push('a number that is not one');
  if (m.index.some((i) => i < 0 || i >= m.count)) out.push('an index past the end');
  if (m.index.length % 3) out.push('half a triangle');
  for (let i = 0; i < m.data.length; i += STRIDE) {
    if (Math.abs(Math.hypot(m.data[i + 3], m.data[i + 4], m.data[i + 5]) - 1) > 1e-3) {
      out.push(`normal ${i / STRIDE}`);
      break;
    }
  }
  return out;
}

const scenes: [string, () => Scene][] = [
  ['Christmas', christmasScene],
  ['New Year, wide', () => newYearScene(2027, false)],
  ['New Year, tall', () => newYearScene(2027, true)],
  ['birthday', () => birthdayScene(20)],
];

describe('greeting scenes', () => {
  it.each(scenes)('%s: every part is sound, at the start, mid-entrance and settled', (_, make) => {
    const s = make();
    for (const p of s.parts) {
      expect(p.mesh.index.length).toBeGreaterThan(0);
      expect(faults(p.mesh)).toEqual([]);
      for (const t of [0, 0.4, 1, 1.6, 7.2, 600]) expect(p.at?.(t).every(Number.isFinite) ?? true).toBe(true);
    }
  });

  it('the falling digits bounce on the floor, never through it', () => {
    const first = newYearScene(2027, false).parts.find((p) => p.foil);
    for (let t = 0; t < 4; t += 0.02) expect(first?.at?.(t)[13]).toBeGreaterThanOrEqual(0.05);
  });

  it('a candle for every year of the age', () => {
    expect(birthdayScene(20).lights).toHaveLength(20);
    expect(birthdayScene(21).lights).toHaveLength(21);
  });

  it('draws every digit, inside its box', () => {
    for (const d of '0123456789') {
      const m = digit(new Mesh(), d, 0.18, { c: rgb('#ffffff') });
      expect(faults(m), d).toEqual([]);
      const ys = m.data.filter((_, i) => i % STRIDE === 1);
      const xs = m.data.filter((_, i) => i % STRIDE === 0);
      expect(Math.min(...ys), d).toBeGreaterThan(-0.12);
      expect(Math.max(...ys), d).toBeLessThan(1.62);
      expect(Math.max(...xs.map(Math.abs)), d).toBeLessThan(0.62);
    }
  });

  it('normals point out of a shape, not into it', () => {
    const m = sphere(new Mesh(), 2, { c: [1, 1, 1] });
    for (let i = 0; i < m.data.length; i += STRIDE) {
      const [x, y, z, a, b, c] = m.data.slice(i, i + 6);
      expect(x * a + y * b + z * c).toBeGreaterThan(1.9);
    }
  });
});
