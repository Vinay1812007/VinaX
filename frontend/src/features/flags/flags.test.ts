import { describe, expect, it } from 'vitest';
import { flagOn, placeOf, resolveFlags } from '.';

const devices = Array.from({ length: 4000 }, (_, i) => `device-${i}`);

describe('feature switches', () => {
  it('a feature is on unless it was switched off', () => {
    expect(flagOn({}, 'flow')).toBe(true);
    expect(flagOn(undefined, 'flow')).toBe(true);
    expect(flagOn({ flow: false }, 'flow')).toBe(false);
  });

  it('a share reaches about that many devices, and raising it only adds devices', () => {
    const inAt = (pct: number) => new Set(devices.filter((d) => flagOn(resolveFlags({ rollout: { karaoke: pct } }, d), 'karaoke')));
    const five = inAt(5);
    const quarter = inAt(25);
    expect(five.size / devices.length).toBeGreaterThan(0.03);
    expect(five.size / devices.length).toBeLessThan(0.07);
    expect(quarter.size / devices.length).toBeGreaterThan(0.21);
    expect(quarter.size / devices.length).toBeLessThan(0.29);
    for (const d of five) expect(quarter.has(d)).toBe(true);
  });

  it('two features do not pick the same devices', () => {
    const both = devices.filter((d) => placeOf(d, 'karaoke') < 25 && placeOf(d, 'flow') < 25);
    expect(both.length / devices.length).toBeLessThan(0.1);
  });

  it('ignores an answer it cannot read', () => {
    expect(resolveFlags({ flags: 'x', rollout: { flow: '5' } }, 'd')).toEqual({});
  });
});
