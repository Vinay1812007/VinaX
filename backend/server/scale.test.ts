/** The cache, the background queue and the load balancer's messages. */
import { EventEmitter } from 'node:events';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { SHARED_NAMES, sharedBindings } from './app';
import { answerFor, remoteBindings } from './balancer';
import type { KvLike, RateLimitLike } from './bindings';
import { memoryCache, serverCache } from './cache';
import { sqliteQueue, waitAfter } from './queue';

const tmp = mkdtempSync(join(tmpdir(), 'vinax-scale-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

describe('memory cache', () => {
  it('forgets after its time, and drops the longest unused when it is full', async () => {
    let now = 0;
    const c = memoryCache(200, () => now); // two entries of about 80 bytes fit
    await c.set('a', 'x'.repeat(40), 10);
    await c.set('b', 'y'.repeat(40), 10);
    expect(await c.get('a')).not.toBeNull(); // a was used last
    await c.set('c', 'z'.repeat(40), 10);
    expect([await c.get('a'), await c.get('b'), await c.get('c')].map((v) => v !== null)).toEqual([true, false, true]);
    await c.set('big', 'w'.repeat(500), 10);
    expect(await c.get('big')).toBeNull();
    now = 10_000;
    expect(await c.get('a')).toBeNull();
  });

  it('answers from memory, at once, when Redis is set but not there', async () => {
    const quiet = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const c = serverCache('redis://127.0.0.1:1');
    const started = Date.now();
    await c.set('k', 'v', 60);
    expect(await c.get('k')).toBe('v');
    expect(Date.now() - started).toBeLessThan(200);
    expect(c.kind()).toBe('memory');
    c.close();
    quiet.mockRestore();
  });
});

describe('background queue', () => {
  it('tries again later and later, and is done once', async () => {
    let now = 0;
    const results = [false, new Error('boom'), true];
    const run = vi.fn(async () => { const r = results.shift(); if (r instanceof Error) throw r; return r as boolean; });
    const quiet = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const q = sqliteQueue(join(tmp, 'a.sqlite'), run, () => now);
    q.add('email', { to: 'a@example.com' });
    expect(await q.runDue()).toBe(0);
    expect(run).not.toHaveBeenCalled(); // the first try just failed: not at once
    now = 30_000;
    await q.runDue();
    await q.runDue();
    expect(run).toHaveBeenCalledTimes(1);
    now += waitAfter(1);
    await q.runDue();
    now += waitAfter(2);
    expect(await q.runDue()).toBe(1);
    expect(run).toHaveBeenLastCalledWith('email', { to: 'a@example.com' });
    expect(q.waiting()).toBe(0);
    await q.close();
    quiet.mockRestore();
  });

  it('survives a restart, and work left by a process that died is done by the next', async () => {
    let now = 0;
    const path = join(tmp, 'b.sqlite');
    const dying = sqliteQueue(path, () => new Promise(() => undefined), () => now);
    dying.add('event', { kind: 'play' });
    now = 30_000;
    void dying.runDue(); // taken, never finished
    const run = vi.fn(async () => true);
    const next = sqliteQueue(path, run, () => now);
    expect(await next.runDue()).toBe(0); // still leased
    now += 2 * 60_000;
    expect(await next.runDue()).toBe(1);
    expect(run).toHaveBeenCalledTimes(1);
    await next.close();
  });

  it('gives hopeless work up in the end', async () => {
    let now = 0;
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const run = vi.fn(async () => false);
    const q = sqliteQueue(join(tmp, 'c.sqlite'), run, () => now);
    q.add('email', {});
    for (let i = 0; i < 40; i += 1) { now += 3_600_000; await q.runDue(); }
    expect(run).toHaveBeenCalledTimes(24);
    expect(q.waiting()).toBe(0);
    // An email address must not reach the daily copy, which takes *.db files.
    expect(existsSync(join(tmp, 'c.sqlite'))).toBe(true);
    await q.close();
    quiet.mockRestore();
  });
});

describe('load balancer', () => {
  /** A server process's end of the line, wired straight to the balancer's. */
  const connect = (shared: Record<string, object>) => {
    const channel = new EventEmitter() as EventEmitter & { send(m: unknown): void };
    channel.send = (m) => void answerFor(shared, structuredClone(m) as never).then((a) => channel.emit('message', structuredClone(a)));
    return remoteBindings(SHARED_NAMES, channel as never);
  };

  it('two servers share one rate limit and one store', async () => {
    const shared = sharedBindings(join(tmp, 'shared'));
    const [a, b] = [connect(shared), connect(shared)];
    const allowed: boolean[] = [];
    for (let i = 0; i < 6; i += 1) for (const s of [a, b]) allowed.push((await (s.RATE_LIMIT_10 as RateLimitLike).limit({ key: 'ip' })).success);
    expect(allowed.filter(Boolean)).toHaveLength(10);
    await (a.HANDOFF as KvLike).put('k', 'v', { expirationTtl: 60 });
    expect(await (b.HANDOFF as KvLike).get('k')).toBe('v');
    await (b.HANDOFF as KvLike).delete('k');
    expect(await (a.HANDOFF as KvLike).get('k')).toBeNull();
  });

  it('refuses anything but the known calls', async () => {
    const shared = sharedBindings(join(tmp, 'shared2'));
    expect(await answerFor(shared, { ask: 1, name: 'HANDOFF', method: 'constructor', args: [] })).toMatchObject({ answer: 1, error: expect.any(String) });
    expect(await answerFor(shared, { ask: 2, name: '__proto__', method: 'get', args: [] })).toMatchObject({ error: expect.any(String) });
  });
});
