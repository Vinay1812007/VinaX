// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { whenNoDialog } from './whenNoDialog';

beforeEach(() => vi.useFakeTimers());
afterEach(() => { vi.useRealTimers(); document.body.innerHTML = ''; });

describe('whenNoDialog', () => {
  it('waits out a sheet that opens a moment after start, then runs once', () => {
    const fn = vi.fn();
    whenNoDialog(fn);
    vi.advanceTimersByTime(1000);
    document.body.innerHTML = '<div role="dialog" aria-modal="true"></div>';
    vi.advanceTimersByTime(20_000);
    expect(fn).not.toHaveBeenCalled();
    document.body.innerHTML = '';
    vi.advanceTimersByTime(20_000);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('runs after the clear spell when nothing opens', () => {
    const fn = vi.fn();
    whenNoDialog(fn);
    vi.advanceTimersByTime(3000);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
