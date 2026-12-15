import { describe, expect, it } from 'vitest';
import { BENTO_MAX, bentoPattern, tileSize } from './bento';
import { markSharedArt, takeSharedArt } from '@/utils/sharedArt';

describe('bento shelves', () => {
  it('every pattern has one large, one wide and six singles, so no shelf is a row of identical squares', () => {
    for (const p of [0, 1, 2]) {
      const sizes = Array.from({ length: BENTO_MAX }, (_, i) => tileSize(p, i));
      expect(sizes.filter((s) => s === 'l')).toHaveLength(1);
      expect(sizes.filter((s) => s === 'w')).toHaveLength(1);
      expect(sizes.filter((s) => s === 's')).toHaveLength(6);
    }
  });
  it('the three patterns differ, and a shelf keeps its pattern', () => {
    const shapes = [0, 1, 2].map((p) => Array.from({ length: BENTO_MAX }, (_, i) => tileSize(p, i)).join(''));
    expect(new Set(shapes).size).toBe(3);
    expect(bentoPattern('Trending now')).toBe(bentoPattern('Trending now'));
    const titles = ['Trending now', 'New releases', 'Top charts', 'Made for you', 'Genres', 'Trending artists'];
    expect(new Set(titles.map(bentoPattern)).size).toBeGreaterThan(1);
  });
});

describe('a tile’s cover into its page (shared layout)', () => {
  it('is taken once, by the page opened within a moment of the tap', () => {
    markSharedArt('/album/x', 1000);
    expect(takeSharedArt(1500)).toBe(true);
    expect(takeSharedArt(1500)).toBe(false);
    markSharedArt('/album/y', 1000);
    expect(takeSharedArt(4000)).toBe(false);
  });
});
