import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { occasionOn, type Occasion } from '../occasions';
import { Sky } from './fireworks';
import { dice, frameShot } from './math';
import { hasPicture, shotFor } from './shots';

const days: Occasion[] = [new Date(2026, 11, 25), new Date(2027, 0, 1), new Date(2027, 0, 18)].map((d) => occasionOn(d) as Occasion);
const windows: [string, number, number][] = [['PC', 1440, 860], ['wide PC', 2560, 1080], ['old laptop', 1024, 768], ['phone', 390, 800], ['small phone', 360, 640], ['phone on its side', 844, 390], ['tablet', 820, 1180]];

describe('greeting pictures', () => {
  it.each(windows)('%s: no edge of a picture shows, however far the camera is pulled', (_name, w, h) => {
    const tall = w < h * 0.95;
    for (const o of days) {
      const shot = shotFor(o, tall);
      const f = frameShot(shot, { x: tall ? 0 : w * 0.45, y: 0, w: tall ? w : w * 0.55, h: tall ? h * 0.6 : h }, w, h, true);
      const over = shot.beyond ?? 0; // mirrored floor
      expect(Math.min(f.x + over, f.y)).toBeGreaterThanOrEqual(0.0299);
      expect(Math.max(f.x + f.w - over, f.y + f.h)).toBeLessThanOrEqual(0.9701);
      // Square pixels: nothing is stretched.
      expect((f.w * shot.w) / w).toBeCloseTo((f.h * shot.h) / h, 5);
    }
  });

  it('the subject stands in its stage on the Home card', () => {
    for (const o of days) {
      const shot = shotFor(o, false, true);
      const f = frameShot(shot, { x: 400, y: 0, w: 400, h: 208 }, 800, 208, false);
      const s = shot.subject;
      const x = (s.x + s.w / 2 - f.x) / f.w;
      expect(x).toBeCloseTo(0.75, 5);
      expect((s.w / f.w) * 800).toBeLessThanOrEqual(400.001);
      expect((s.h / f.h) * 208).toBeLessThanOrEqual(208.001);
    }
  });

  it('every picture is in the app, in both sizes, and a flame stands on every candle', () => {
    for (const o of days) for (const tall of [true, false]) for (const small of [true, false]) {
      const shot = shotFor(o, tall, small);
      for (const file of [...shot.pictures, shot.depth, shot.cut]) expect(file, o.id).toMatch(/\.webp/);
      expect(shot.pictures).toHaveLength(o.id === 'new-year' ? 4 : 3);
      expect(shot.gain(5, 1, 5).flat().every((v) => Number.isFinite(v) && v >= 0)).toBe(true);
      expect(shot.wicks?.length ?? 0).toBe(o.id === 'birthday' ? 8 : 0);
    }
  });

  it('another year keeps the live night but never shows the wrong number', () => {
    const later: Occasion[] = [{ id: 'new-year', year: 2028, key: 'new-year-2028' }, { id: 'birthday', year: 2028, key: 'birthday-2028' }];
    for (const o of later) {
      expect(hasPicture(o)).toBe(false);
      expect(shotFor(o, false).pictures).toEqual([]);
      expect(shotFor(o, false).wicks).toBeUndefined();
      expect(shotFor(o, false).lights.length).toBeGreaterThan(20);
    }
    expect(hasPicture({ id: 'christmas', year: 2031, key: 'christmas-2031' })).toBe(true);
  });

  it('the pictures were packed the way the shader reads them', () => {
    const here = path.dirname(new URL(import.meta.url).pathname);
    const pack = path.join(here, '../../../../scripts/greetings/plates.mjs');
    expect(existsSync(pack)).toBe(true);
    for (const f of [pack, path.join(here, 'shaders.ts')]) expect(readFileSync(f, 'utf8')).toContain('8.005625');
  });
});

describe('the firework display', () => {
  const room = { left: 0.1, right: 0.9, top: 0.05, low: 0.3, from: 0.5, size: 0.2 };
  it('keeps going for minutes, inside its sky, and never piles up', () => {
    const roll = dice(4);
    const sky = new Sky(room, () => roll());
    let most = 0;
    let lit = 0;
    for (let t = 0; t < 240; t += 1 / 30) {
      sky.step(t);
      const all = sky.at(t);
      most = Math.max(most, all.length);
      if (all.length) lit += 1;
      for (const b of all) {
        expect(b.x >= room.left && b.x <= room.right && b.y >= room.top && b.y <= room.from).toBe(true);
        expect(b.light >= 0 && b.light <= 1.5 && b.age >= 0).toBe(true);
      }
    }
    expect(most).toBeLessThan(16);
    expect(lit / (240 * 30)).toBeGreaterThan(0.85);
  });

  it('has something in the sky for the still picture', () => {
    expect(new Sky(room).at(9).length).toBeGreaterThanOrEqual(2);
  });

  it('spreads its stars evenly, whichever few are used', () => {
    const s = Sky.stars();
    for (const n of [60, 200, 320]) for (const axis of [0, 1, 2]) {
      let sum = 0;
      for (let i = 0; i < n; i++) sum += s[i * 4 + axis];
      expect(Math.abs(sum / n)).toBeLessThan(0.08);
    }
  });
});
