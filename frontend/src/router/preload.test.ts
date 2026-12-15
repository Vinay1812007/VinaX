// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { preloadRoute, preloadable, registerPreload } from './preload';

describe('preloadable pages', () => {
  it('fetches a registered detail page for a link to it, once, and nothing for other links', async () => {
    const factory = vi.fn(async () => ({ default: () => null }));
    registerPreload('/album/', preloadable(factory));
    preloadRoute('/search');
    expect(factory).not.toHaveBeenCalled();
    preloadRoute('/album/some-album-123');
    preloadRoute('/album/another-456');
    await Promise.resolve();
    expect(factory).toHaveBeenCalledTimes(1);
  });
});
