// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { holdScreenAwake, RETRY_MS, wakeLockState } from './wakeLock';

class Lock extends EventTarget {
  released = false;
  release = vi.fn(async () => this.drop());
  drop(): void {
    this.released = true;
    this.dispatchEvent(new Event('release'));
  }
}
let locks: Lock[] = [];
const request = vi.fn();
let view: DocumentVisibilityState = 'visible';
const show = (v: DocumentVisibilityState) => {
  view = v;
  document.dispatchEvent(new Event('visibilitychange'));
};
const flush = () => vi.advanceTimersByTimeAsync(0);
let open: Array<() => void> = [];
const hold = () => {
  const off = holdScreenAwake();
  open.push(off);
  return off;
};

beforeEach(() => {
  vi.useFakeTimers();
  locks = [];
  view = 'visible';
  request.mockReset().mockImplementation(async () => {
    const l = new Lock();
    locks.push(l);
    return l;
  });
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => view });
  Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request } });
});
afterEach(() => {
  open.forEach((off) => off());
  open = [];
  vi.useRealTimers();
});

describe('holdScreenAwake', () => {
  it('takes the lock, takes it again after the page was hidden, and gives it back', async () => {
    const off = hold();
    await flush();
    expect(request).toHaveBeenCalledTimes(1);
    expect(wakeLockState()).toBe('on');
    // The browser drops it with the page out of sight; it is not asked for until the page is back.
    view = 'hidden';
    locks[0].drop();
    show('hidden');
    await vi.advanceTimersByTimeAsync(RETRY_MS * 2);
    expect(request).toHaveBeenCalledTimes(1);
    show('visible');
    await flush();
    expect(request).toHaveBeenCalledTimes(2);
    expect(wakeLockState()).toBe('on');
    off();
    expect(locks[1].release).toHaveBeenCalledTimes(1);
    show('visible');
    await vi.advanceTimersByTimeAsync(RETRY_MS * 2);
    expect(request).toHaveBeenCalledTimes(2);
    expect(wakeLockState()).toBe('off');
  });

  it('asks again when the browser drops it while the page is showing', async () => {
    hold();
    await flush();
    locks[0].drop();
    await vi.advanceTimersByTimeAsync(RETRY_MS + 10);
    expect(request).toHaveBeenCalledTimes(2);
    expect(wakeLockState()).toBe('on');
  });

  it('after a refusal, tries on the next tap', async () => {
    request.mockRejectedValueOnce(new DOMException('no', 'NotAllowedError'));
    hold();
    await flush();
    expect(wakeLockState()).toBe('refused');
    document.dispatchEvent(new Event('pointerup'));
    await flush();
    expect(wakeLockState()).toBe('on');
  });

  it('one page handing over to another keeps the lock until the last one leaves', async () => {
    const first = hold();
    await flush();
    const second = hold();
    first();
    first(); // leaving twice counts once
    await flush();
    expect(locks[0].release).not.toHaveBeenCalled();
    second();
    expect(locks[0].release).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('gives back a lock that arrives after everyone left', async () => {
    const off = hold();
    off();
    await flush();
    expect(locks[0].release).toHaveBeenCalledTimes(1);
    expect(wakeLockState()).toBe('off');
  });

  it('says so where the browser has no such thing', async () => {
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: undefined });
    hold();
    await flush();
    expect(wakeLockState()).toBe('unsupported');
  });
});
