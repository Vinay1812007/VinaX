import { describe, expect, it } from 'vitest';
import { rememberArtOrigin, takeArtOrigin } from './artOrigin';

const el = { getBoundingClientRect: () => ({ left: 10, top: 700, width: 40, height: 40 }) } as unknown as Element;

describe('artOrigin', () => {
  it('hands the box over once', () => {
    rememberArtOrigin(el);
    expect(takeArtOrigin()).toEqual({ x: 10, y: 700, w: 40, h: 40 });
    expect(takeArtOrigin()).toBeNull();
  });
  it('goes stale', () => {
    rememberArtOrigin(el);
    expect(takeArtOrigin(Date.now() + 5000)).toBeNull();
  });
  it('ignores a missing element', () => {
    rememberArtOrigin(null);
    expect(takeArtOrigin()).toBeNull();
  });
});
