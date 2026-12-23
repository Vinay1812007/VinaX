import { describe, expect, it, vi } from 'vitest';
import { birthdayDay, christmasDay, flakeCount, newYearDay, type Room } from './effects';
import { canDressUp } from '../occasions';

vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => null }) });
// Every prop has arrived.
vi.stubGlobal('Image', class { complete = true; naturalWidth = 80; naturalHeight = 80; src = ''; decoding = ''; });

const room = (w: number, h: number): Room => ({ w, h, top: 0, k: 1, light: false, touch: w < 600, ledges: [{ x: 0, y: h - 80, w }], mouse: null });

/** A canvas context that only checks what it is given. */
function paper() {
  let calls = 0;
  let bad = 0;
  let slices = 0;
  const gradient = { addColorStop: () => undefined };
  const g = new Proxy({} as Record<string, unknown>, {
    get: (o, k: string) => o[k] ?? ((...a: unknown[]) => {
      calls += 1;
      if (k === 'drawImage' && a.length === 9) slices += 1;
      for (const v of a) if (typeof v === 'number' && !Number.isFinite(v)) bad += 1;
      return gradient;
    }),
    set: (o, k: string, v) => { o[k] = v; return true; },
  });
  return { g: g as unknown as CanvasRenderingContext2D, calls: () => calls, bad: () => bad, banks: () => slices };
}

describe('the day over the app', () => {
  it('snows more on a big screen, never a blizzard', () => {
    expect(flakeCount(320, 480, true)).toBeGreaterThanOrEqual(44);
    expect(flakeCount(1440, 900, false)).toBeGreaterThan(flakeCount(390, 844, true));
    expect(flakeCount(3840, 2160, false)).toBeLessThanOrEqual(260);
  });

  it('snow lies on the player, inside its edges, and only there', () => {
    const r = room(390, 844);
    const effect = christmasDay();
    const { g, banks } = paper();
    effect.step(1 / 30, 0, r, 1);
    effect.paint(g, 0, r);
    expect(banks()).toBe(Math.ceil(390 / 6));
    effect.paint(g, 0, { ...r, ledges: [] });
    expect(banks()).toBe(Math.ceil(390 / 6));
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
