import { describe, expect, it } from 'vitest';
import { artKey } from './art';

describe('artKey', () => {
  it('is one address for every size of a cover (sw.js builds the same one)', () => {
    const key = '/offline-art/c.saavncdn.com/1/Film-2024-any.jpg';
    for (const px of [50, 150, 350, 500]) expect(artKey(`https://c.saavncdn.com/1/Film-2024-${px}x${px}.jpg`)).toBe(key);
    expect(artKey('not a url')).toBeNull();
  });
});
