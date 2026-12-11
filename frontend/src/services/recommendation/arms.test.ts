// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { ARM_HALF_LIFE_MS, ARM_RANGE, ARMS_KEY, armLifts, armStats, recordArmOutcome, resetArms } from './arms';
import { walkRng } from './walk';

const T0 = 1_800_000_000_000;

beforeEach(() => resetArms());

describe('1.27 — the per-source record', () => {
  it('a source with no record has no lift at all', () => {
    expect(armLifts(walkRng(1), T0)).toEqual({});
  });

  it('a source whose picks are heard through is lifted, one whose picks are skipped is cut', () => {
    for (let i = 0; i < 30; i += 1) {
      recordArmOutcome(['second-step'], 'success', T0);
      recordArmOutcome(['era'], 'miss', T0);
    }
    const mean = (source: 'second-step' | 'era'): number => {
      let sum = 0;
      for (let salt = 1; salt <= 200; salt += 1) sum += armLifts(walkRng(salt), T0)[source] ?? 0;
      return sum / 200;
    };
    expect(mean('second-step')).toBeGreaterThan(0.04);
    expect(mean('era')).toBeLessThan(-0.04);
  });

  it('a lift never leaves its range, whatever the draw', () => {
    for (let i = 0; i < 80; i += 1) recordArmOutcome(['loved'], 'success', T0);
    for (let salt = 1; salt <= 300; salt += 1) {
      const lift = armLifts(walkRng(salt), T0).loved ?? 0;
      expect(Math.abs(lift)).toBeLessThanOrEqual(ARM_RANGE + 1e-9);
    }
  });

  it('little evidence means a wide draw (the source still gets tried), much evidence a narrow one', () => {
    recordArmOutcome(['album'], 'miss', T0);
    for (let i = 0; i < 40; i += 1) recordArmOutcome(['genre'], 'miss', T0);
    const spread = (source: 'album' | 'genre'): number => {
      const draws = Array.from({ length: 200 }, (_, i) => armLifts(walkRng(i + 1), T0)[source] ?? 0);
      return Math.max(...draws) - Math.min(...draws);
    };
    expect(spread('album')).toBeGreaterThan(spread('genre') * 2);
    // One miss does not write a source off: some plans still lift it.
    expect(Array.from({ length: 200 }, (_, i) => armLifts(walkRng(i + 1), T0).album ?? 0).some((l) => l > 0)).toBe(true);
  });

  it('a song several sources found is weaker evidence about each', () => {
    recordArmOutcome(['related'], 'success', T0);
    recordArmOutcome(['album', 'genre', 'era', 'loved'], 'success', T0);
    const by = Object.fromEntries(armStats(T0).map((a) => [a.source, a.evidence]));
    expect(by.related).toBe(1);
    expect(by.album).toBeCloseTo(0.5);
  });

  it('evidence fades, so a change of habit is followed', () => {
    for (let i = 0; i < 20; i += 1) recordArmOutcome(['related'], 'miss', T0);
    const then = armStats(T0)[0];
    const later = armStats(T0 + 3 * ARM_HALF_LIFE_MS)[0];
    expect(later.evidence).toBeCloseTo(then.evidence / 8, 1);
    expect(later.rate).toBeGreaterThan(then.rate);
  });

  it('a damaged or hostile row is ignored, never thrown on', () => {
    localStorage.setItem(ARMS_KEY, '{"related":{"s":"x","m":1,"at":1},"era":{"s":-5,"m":1,"at":1},"album":null,"loved":{"s":1e9,"m":0,"at":' + T0 + '}}');
    expect(() => armLifts(walkRng(3), T0)).not.toThrow();
    expect(armStats(T0).map((a) => a.source)).toEqual(['loved']);
    expect(armStats(T0)[0].evidence).toBeLessThanOrEqual(60);
    localStorage.setItem(ARMS_KEY, 'not json');
    expect(armLifts(walkRng(3), T0)).toEqual({});
  });
});
