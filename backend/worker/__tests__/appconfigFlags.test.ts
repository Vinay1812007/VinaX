/** v5.13.0 — feature flags: only well-named booleans reach clients. */
import { describe, expect, it } from 'vitest';
import { publicFlags } from '../functions/api/appconfig';
import { flagOff, publicRollout } from '../functions/_lib/clientConfig';

describe('publicFlags', () => {
  it('keeps boolean flags with sane names and drops everything else', () => {
    expect(publicFlags({ promoBar: false, listenTogether: true, 'bad name': true, nested: { a: 1 }, count: 3, '9x': true })).toEqual({
      promoBar: false,
      listenTogether: true,
    });
  });
  it('is empty for non-objects', () => {
    expect(publicFlags(null)).toEqual({});
    expect(publicFlags(['a'])).toEqual({});
    expect(publicFlags('x')).toEqual({});
  });
  it('caps the number of flags shipped', () => {
    const many: Record<string, boolean> = {};
    for (let i = 0; i < 80; i++) many[`f${i}`] = true;
    expect(Object.keys(publicFlags(many)).length).toBeLessThanOrEqual(50);
  });
});

describe('a feature for a share of devices', () => {
  it('sends whole percents from 1 to 99 for the features the app knows, nothing else', () => {
    expect(publicRollout({ karaoke: 25, flow: 0, puzzle: 100, disco: 5.5, madeUp: 10, publicRooms: false })).toEqual({ karaoke: 25 });
    expect(publicRollout(null)).toEqual({});
  });
  it('is off for the server only when it is off for everyone', () => {
    expect(flagOff({ roomPhotos: false }, 'roomPhotos')).toBe(true);
    expect(flagOff({ roomPhotos: 5 }, 'roomPhotos')).toBe(false);
    expect(flagOff(null, 'roomPhotos')).toBe(false);
  });
});
