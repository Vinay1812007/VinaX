import { describe, expect, it, vi } from 'vitest';
import { Drift, birthdayDay, christmasDay, flakeCount, newYearDay, type Room } from './effects';
import { canDressUp } from '../occasions';

vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => null }) });

const room = (w: number, h: number): Room => ({ w, h, top: 0, k: 1, light: false, touch: w < 600, ledges: [{ x: 0, y: h - 80, w }], mouse: null });

/** A canvas context that only checks what it is given. */
function paper() {
  let calls = 0;
  let bad = 0;
  const gradient = { addColorStop: () => undefined };
  const g = new Proxy({} as Record<string, unknown>, {
    get: (o, k: string) => o[k] ?? ((...a: unknown[]) => {
      calls += 1;
      for (const v of a) if (typeof v === 'number' && !Number.isFinite(v)) bad += 1;
      return gradient;
    }),
    set: (o, k: string, v) => { o[k] = v; return true; },
  });
  return { g: g as unknown as CanvasRenderingContext2D, calls: () => calls, bad: () => bad };
}

describe('the day over the app', () => {
  it('snows more on a big screen, never a blizzard', () => {
    expect(flakeCount(320, 480, true)).toBeGreaterThanOrEqual(36);
    expect(flakeCount(1440, 900, false)).toBeGreaterThan(flakeCount(390, 844, true));
    expect(flakeCount(3840, 2160, false)).toBeLessThanOrEqual(190);
  });

  it('settled snow stays shallow and thins out at the ends, however long it falls', () => {
    const d = new Drift(0, 100, 600);
    for (let i = 0; i < 6000; i++) {
      d.land((i * 37) % 600, 2);
      if (i % 4 === 0) d.settle();
    }
    expect(Math.max(...d.heights)).toBeLessThanOrEqual(11);
    expect(Math.max(...d.heights)).toBeGreaterThan(5);
    expect(d.heights[0]).toBe(0);
    expect(d.heights[d.heights.length - 1]).toBe(0);
  });

  it.each([['Christmas', christmasDay], ['New Year', newYearDay], ['birthday', birthdayDay]])('%s runs for minutes on a phone and a PC', (_name, make) => {
    for (const r of [room(390, 844), room(1440, 900)]) {
      const effect = make();
      const { g, calls, bad } = paper();
      for (let i = 0; i < 1800; i++) {
        effect.step(1 / 20, i / 20, r, i > 900 ? 0.4 : 1);
        if (i % 30 === 0) effect.paint(g, i / 20, r);
      }
      expect(calls()).toBeGreaterThan(500);
      expect(bad()).toBe(0);
    }
  });

  it('stays out of videos, the road and sing-along', () => {
    for (const p of ['/drive', '/karaoke', '/flow', '/disco', '/recap/2026']) expect(canDressUp(p)).toBe(false);
    for (const p of ['/', '/search', '/now-playing', '/vinaxai', '/library']) expect(canDressUp(p)).toBe(true);
  });
});
