import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBreaker, resetBreakers } from './breaker';
import { db } from './db';

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); resetBreakers(); });

describe('circuit breaker', () => {
  const at = () => {
    const clock = { t: 100_000 };
    const b = createBreaker('test', { failures: 3, openMs: 10_000, now: () => clock.t });
    /** A call that began at `t` and failed `took` ms later. */
    const fail = (took = 0) => { const s = clock.t; clock.t += took; b.failed(s); };
    return { clock, b, fail };
  };

  it('opens after three failures in a row, lets one trial through, and closes when it works', () => {
    const { clock, b, fail } = at();
    for (let i = 0; i < 3; i += 1) { expect(b.allows()).toBe(true); fail(); clock.t += 1000; }
    expect(b.state).toBe('open');
    expect(b.allows()).toBe(false);
    clock.t += 10_000;
    expect(b.state).toBe('half-open');
    expect([b.allows(), b.allows(), b.allows()]).toEqual([true, false, false]);
    b.succeeded();
    expect(b.state).toBe('closed');
    expect(b.allows()).toBe(true);
  });

  it('a failed trial opens it again', () => {
    const { clock, b, fail } = at();
    for (let i = 0; i < 3; i += 1) { fail(); clock.t += 1000; }
    clock.t += 10_000;
    expect(b.allows()).toBe(true);
    fail(8000);
    expect(b.state).toBe('open');
  });

  it('a trial that never reports back does not block the service for ever', () => {
    const { clock, b, fail } = at();
    for (let i = 0; i < 3; i += 1) { fail(); clock.t += 1000; }
    clock.t += 10_000;
    expect(b.allows()).toBe(true);
    clock.t += 31_000;
    expect(b.allows()).toBe(true);
  });

  it('twenty calls that fail together count once', () => {
    const { clock, b } = at();
    const started = clock.t;
    clock.t += 8000;
    for (let i = 0; i < 20; i += 1) b.failed(started);
    expect(b.state).toBe('closed');
  });

  it('a slow query is not an outage: another call succeeded meanwhile', () => {
    const { clock, b } = at();
    for (let i = 0; i < 10; i += 1) {
      const started = clock.t;
      clock.t += 4000;
      b.succeeded();
      clock.t += 4000;
      b.failed(started);
      clock.t += 1000;
    }
    expect(b.state).toBe('closed');
  });

  it('the database: refused at once while it is down, asked again later, and a refused query never counts', async () => {
    vi.useFakeTimers();
    const env = { SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_ROLE_KEY: 'k' };
    let status = 400;
    const fetched = vi.fn(async () => new Response('{}', { status }));
    vi.stubGlobal('fetch', fetched);
    const ask = async () => { const r = await db.select(env, 'meta', 'limit=1'); vi.advanceTimersByTime(1000); return r; };
    for (let i = 0; i < 5; i += 1) expect(await ask()).toMatchObject({ ok: false, error: 'bad_request' });
    expect(fetched).toHaveBeenCalledTimes(5);
    status = 503;
    for (let i = 0; i < 3; i += 1) await ask();
    expect(await ask()).toMatchObject({ ok: false, error: 'unavailable', code: 'circuit_open' });
    expect(fetched).toHaveBeenCalledTimes(8);
    status = 200;
    vi.advanceTimersByTime(10_000);
    expect((await ask()).ok).toBe(true);
    expect((await ask()).ok).toBe(true);
  });
});
