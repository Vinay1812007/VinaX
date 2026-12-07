import { describe, expect, it } from 'vitest';
import { flakeCount, makeFlake, snowWanted, stepFlakes } from './snowfall';
import { pickSettings, useSettingsStore } from '@/store/settingsStore';

/** A repeatable stand-in for Math.random. */
function seeded(seed = 7): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

const base = { pref: 'christmas' as const, template: 'christmas' as const, reduceMotion: false, dataSaver: false, systemReduce: false };

describe('snowfall: when it falls', () => {
  it('falls with the Christmas style by default, and only there', () => {
    expect(snowWanted(base)).toBe(true);
    expect(snowWanted({ ...base, template: 'vinax' })).toBe(false);
  });
  it('"Every style" falls in any style; "Off" never', () => {
    expect(snowWanted({ ...base, pref: 'always', template: 'studio' })).toBe(true);
    expect(snowWanted({ ...base, pref: 'off' })).toBe(false);
  });
  it('never with Reduce motion (app or device) or Data saver', () => {
    for (const k of ['reduceMotion', 'dataSaver', 'systemReduce'] as const) {
      expect(snowWanted({ ...base, pref: 'always', [k]: true })).toBe(false);
    }
  });
});

describe('snowfall: the flakes', () => {
  it('scales with the window and stays within its bounds', () => {
    expect(flakeCount(390, 844, true)).toBeGreaterThanOrEqual(24);
    expect(flakeCount(3840, 2160, false)).toBe(160);
    expect(flakeCount(3840, 2160, true)).toBe(90);
    expect(flakeCount(1440, 900, false)).toBeGreaterThan(flakeCount(390, 844, true));
  });

  it('falls, and comes back in at the top once it leaves the bottom', () => {
    const rand = seeded();
    const f = makeFlake(400, 800, rand);
    const y0 = f.y;
    stepFlakes([f], 0.5, 400, 800, 0, rand);
    expect(f.y).toBeGreaterThan(y0);
    f.y = 900;
    stepFlakes([f], 0.016, 400, 800, 0, rand);
    expect(f.y).toBeLessThan(0);
  });

  it('wraps a flake blown off one side to the other', () => {
    const rand = seeded(3);
    const f = makeFlake(400, 800, rand);
    f.x = 405;
    f.sway = 0;
    stepFlakes([f], 1, 400, 800, 60, rand);
    expect(f.x).toBeGreaterThanOrEqual(-10);
    expect(f.x).toBeLessThan(400);
  });

  it('keeps far flakes small, dim and slow', () => {
    const rand = seeded(11);
    for (let i = 0; i < 50; i++) {
      const f = makeFlake(400, 800, rand);
      expect(f.r).toBeGreaterThan(0.5);
      expect(f.r).toBeLessThanOrEqual(3.4);
      expect(f.alpha).toBeGreaterThanOrEqual(0.35);
      expect(f.alpha).toBeLessThanOrEqual(0.9);
    }
  });
});

describe('snowfall: the setting', () => {
  it('defaults to the Christmas style and keeps only known values', () => {
    expect(useSettingsStore.getState().snowfall).toBe('christmas');
    expect(pickSettings({ snowfall: 'always' }).snowfall).toBe('always');
    expect(pickSettings({ snowfall: 'blizzard' }).snowfall).toBeUndefined();
    useSettingsStore.getState().setSnowfall('off');
    expect(useSettingsStore.getState().snowfall).toBe('off');
    useSettingsStore.getState().setSnowfall('nope' as never);
    expect(useSettingsStore.getState().snowfall).toBe('christmas');
  });
  it('keeps the Christmas style from a stored record', () => {
    expect(pickSettings({ template: 'christmas' }).template).toBe('christmas');
  });
});
