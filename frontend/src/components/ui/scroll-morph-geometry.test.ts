import { describe, expect, it } from 'vitest';
import { arcPose, cardPose, CARD, linePose, ringPose, scatterPose, scrollParts } from './scroll-morph-geometry';

const PHONE = { width: 390, height: 844 };
const WIDE = { width: 1200, height: 800 };
const SHORT = { width: 460, height: 240 };
const DONE = { line: 1, ring: 1, arc: 1, turn: 0 };

describe('scroll-morph poses', () => {
  it('the scroll first opens the arc, then turns it', () => {
    expect(scrollParts(0)).toEqual({ arc: 0, turn: 0 });
    expect(scrollParts(0.25)).toEqual({ arc: 1, turn: 0 });
    expect(scrollParts(1)).toEqual({ arc: 1, turn: 1 });
  });

  it('scatter is the same on every render and differs from card to card', () => {
    expect(scatterPose(3, PHONE)).toEqual(scatterPose(3, PHONE));
    expect(new Set(Array.from({ length: 20 }, (_, i) => scatterPose(i, PHONE).x)).size).toBe(20);
  });

  it('the line is centred', () => {
    expect(linePose(0, 20).x).toBe(-linePose(19, 20).x);
  });

  it.each([PHONE, WIDE, SHORT])('the ring starts at the top and stays inside the box (%o)', (box) => {
    expect(ringPose(0, 20, box).x).toBeCloseTo(0);
    expect(ringPose(0, 20, box).y).toBeLessThan(0);
    for (let i = 0; i < 20; i++) {
      const p = ringPose(i, 20, box);
      expect(Math.hypot(p.x, p.y) + (CARD * p.scale) / 2).toBeLessThanOrEqual(Math.min(box.width, box.height) / 2);
    }
  });

  it.each([PHONE, WIDE, SHORT])('the arc shows the first card at the start and the last at the end (%o)', (box) => {
    for (const [i, turn] of [[0, 0], [19, 1]]) {
      const p = arcPose(i, 20, box, turn);
      expect(Math.abs(p.x)).toBeLessThanOrEqual(box.width / 2 - CARD + 0.01);
      expect(Math.abs(p.y) + (CARD * p.scale) / 2).toBeLessThan(box.height / 2 + CARD * 0.6);
    }
  });

  it('a short arc that fits is centred and does not turn', () => {
    expect(arcPose(0, 2, WIDE, 0).x).toBeCloseTo(-arcPose(1, 2, WIDE, 0).x);
    expect(arcPose(0, 2, WIDE, 1)).toEqual(arcPose(0, 2, WIDE, 0));
  });

  it('each finished blend is exactly its pose', () => {
    expect(cardPose(4, 20, PHONE, { line: 0, ring: 0, arc: 0, turn: 0 })).toEqual(scatterPose(4, PHONE));
    expect(cardPose(4, 20, PHONE, { line: 1, ring: 0, arc: 0, turn: 0 })).toEqual(linePose(4, 20));
    expect(cardPose(4, 20, PHONE, DONE)).toEqual(arcPose(4, 20, PHONE, 0));
  });

  it('a box not measured yet gives finite numbers', () => {
    for (const v of Object.values(cardPose(0, 12, { width: 0, height: 0 }, DONE))) expect(Number.isFinite(v)).toBe(true);
  });
});
