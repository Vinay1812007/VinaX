import { describe, expect, it } from 'vitest';
import { DrawScale, MAX_SCALE, MIN_SCALE, SAMPLE } from './quality';

const frames = (s: DrawScale, dt: number, n: number): number => {
  let drops = 0;
  for (let i = 0; i < n; i += 1) if (s.push(dt)) drops += 1;
  return drops;
};

describe('DrawScale', () => {
  it('starts at the screen’s own sharpness, capped', () => {
    expect(new DrawScale(3).value).toBe(MAX_SCALE);
    expect(new DrawScale(1).value).toBe(1);
    expect(new DrawScale(NaN).value).toBe(1);
  });
  it('stays sharp while frames are quick', () => {
    const s = new DrawScale(3);
    expect(frames(s, 16.7, SAMPLE * 20)).toBe(0);
  });
  it('steps down while frames are slow, to a floor, and never back up', () => {
    const s = new DrawScale(3);
    expect(frames(s, 40, SAMPLE * 20)).toBeGreaterThan(1);
    expect(s.value).toBe(MIN_SCALE);
    frames(s, 10, SAMPLE * 5);
    expect(s.value).toBe(MIN_SCALE);
  });
  it('ignores a pause (hidden tab)', () => {
    const s = new DrawScale(2);
    expect(frames(s, 5000, SAMPLE * 3)).toBe(0);
  });
});
