/** What a listener gets while a service is down: the catalogue cache, and work that waits in the queue. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onRequestGet as catalogue } from '../functions/api/cat/[[path]]';
import { onRequestPost as events } from '../functions/api/events';
import type { AnswerCache } from '../functions/_lib/cache';
import { resetBreakers } from '../functions/_lib/breaker';
import { sendLater, type Email } from '../functions/_lib/email';
import { normalEmail } from '../functions/_lib/emailAuth';
import { runQueued } from '../functions/_lib/queue';
import { _resetRateLimitsForTests } from '../functions/_lib/ratelimit';
import { resetSettingsMemo } from '../functions/_lib/settings';
import { DB_ENV, fakeDb } from './helpers/fakeDb';

beforeEach(() => { resetBreakers(); resetSettingsMemo(); _resetRateLimitsForTests(); });
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); vi.restoreAllMocks(); });

const cacheIn = (map: Map<string, string>): AnswerCache => ({ get: async (k) => map.get(k) ?? null, set: async (k, v) => void map.set(k, v) });

describe('catalogue cache', () => {
  const songs = (ids: string[]) => new Response(JSON.stringify({ total: ids.length, results: ids.map((id) => ({ id, title: id })) }), { headers: { 'content-type': 'application/json' } });
  const ask = (env: object, query = 'query=arijit&limit=5') => catalogue({ request: new Request(`https://api.test/api/cat/search/songs?${query}`), params: { path: ['search', 'songs'] }, env });

  it('asks the source once for the same search, whatever the order of its parameters', async () => {
    const up = vi.fn(async () => songs(['a']));
    vi.stubGlobal('fetch', up);
    const env = { CACHE: cacheIn(new Map()) };
    const [one, two] = await Promise.all([ask(env), ask(env)]);
    const three = await ask(env, 'limit=5&query=arijit');
    expect(up).toHaveBeenCalledTimes(1);
    expect(three.headers.get('x-vinax-cache')).toBe('hit');
    const texts = await Promise.all([one.text(), two.text(), three.text()]);
    expect(new Set(texts).size).toBe(1);
    await ask(env, 'query=shreya&limit=5');
    expect(up).toHaveBeenCalledTimes(2);
  });

  it('gives the older answer while the source is down, and asks again once it is fresh no more', async () => {
    vi.useFakeTimers();
    const up = vi.fn(async (): Promise<Response> => songs(['a']));
    vi.stubGlobal('fetch', up);
    const env = { CACHE: cacheIn(new Map()) };
    await ask(env);
    vi.advanceTimersByTime(601_000);
    up.mockImplementation(async () => new Response('', { status: 503 }));
    const old = await ask(env);
    expect(old.status).toBe(200);
    expect(old.headers.get('x-vinax-cache')).toBe('stale');
    expect(await old.text()).toContain('"a"');
    // Nothing kept for this one: the honest answer.
    expect((await ask(env, 'query=new&limit=5')).status).toBe(502);
  });

  const failing = (code: string) => Object.assign(new TypeError('fetch failed'), { cause: { code } });

  it('asks once more when the connection drops before an answer, and says so without the search', async () => {
    const log = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const up = vi.fn(async (): Promise<Response> => songs(['a']));
    vi.stubGlobal('fetch', up);
    up.mockRejectedValueOnce(failing('ECONNRESET'));
    expect((await ask({})).status).toBe(200);
    expect(up).toHaveBeenCalledTimes(2);
    expect(log.mock.calls.flat()).toEqual(['[catalogue] direct: connection dropped (ECONNRESET), asked again']);
    // A wrapper too: it is not put aside for a minute over one drop.
    up.mockRejectedValueOnce(failing('UND_ERR_SOCKET'));
    const wrapped = { CATALOG_UPSTREAMS: 'https://wrapper.test' };
    expect((await ask(wrapped)).headers.get('x-vinax-source')).toBe('upstream');
    expect((await ask(wrapped)).headers.get('x-vinax-source')).toBe('upstream');
  });

  it('asks twice at most, and does not repeat a call that was refused', async () => {
    const log = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const up = vi.fn(async (): Promise<Response> => { throw failing('EPIPE'); });
    vi.stubGlobal('fetch', up);
    expect((await ask({})).status).toBe(502);
    expect(up).toHaveBeenCalledTimes(2);
    expect(log.mock.calls.flat()).toContain('[catalogue] direct: failed (EPIPE)');
    up.mockClear();
    up.mockImplementation(async () => { throw failing('ECONNREFUSED'); });
    expect((await ask({})).status).toBe(502);
    expect(up).toHaveBeenCalledTimes(1);
  });

  it('keeps "nothing found" for a minute only', async () => {
    vi.useFakeTimers();
    const up = vi.fn(async () => songs([]));
    vi.stubGlobal('fetch', up);
    const env = { CACHE: cacheIn(new Map()) };
    await ask(env);
    vi.advanceTimersByTime(30_000);
    await ask(env);
    expect(up).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(31_000);
    await ask(env);
    expect(up).toHaveBeenCalledTimes(2);
  });

  it('never keeps an answer marked no-store, and rests a source that keeps failing', async () => {
    vi.useFakeTimers();
    const radio = vi.fn(async () => new Response('{"data":[]}', { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } }));
    vi.stubGlobal('fetch', radio);
    const kept = new Map<string, string>();
    const wrapped = { CACHE: cacheIn(kept), CATALOG_UPSTREAMS: 'https://wrapper.test' };
    await catalogue({ request: new Request('https://api.test/api/cat/radio/x'), params: { path: ['radio', 'x'] }, env: wrapped });
    expect(kept.size).toBe(0);

    const down = vi.fn(async () => new Response('', { status: 503 }));
    vi.stubGlobal('fetch', down);
    for (let i = 0; i < 6; i += 1) { expect((await ask({}, `query=q${i}`)).status).toBe(502); vi.advanceTimersByTime(1000); }
    expect(down).toHaveBeenCalledTimes(3);
  });
});

describe('background queue', () => {
  it('an email the service did not take waits with its key, and goes out later', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    let status = 503;
    const keys: unknown[] = [];
    fakeDb({}, (_url, init) => { keys.push((init?.headers as Record<string, string>)['idempotency-key']); return new Response('{"id":"e1"}', { status }); });
    const add = vi.fn();
    const env = { ...DB_ENV, RESEND_API_KEY: 'k', QUEUE: { add } };
    const email: Email = { to: 'a@example.com', subject: 's', html: 'h', text: 't', kind: 'welcome' };
    await sendLater(env, undefined, 'welcome', () => email);
    expect(add).toHaveBeenCalledTimes(1);
    const [kind, waiting] = add.mock.calls[0];
    expect(await runQueued(env, kind, waiting)).toBe(false);
    status = 200;
    expect(await runQueued(env, kind, waiting)).toBe(true);
    expect(keys[0]).toBeTruthy();
    expect(new Set(keys).size).toBe(1);
    // Refused for good (a bad address): not queued.
    status = 422;
    await sendLater(env, undefined, 'welcome', () => email);
    expect(add).toHaveBeenCalledTimes(1);
  });

  it('plays sent while the database is down are stored afterwards, with their own time', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const fake = fakeDb();
    let down = true;
    fake.answer('events', (c) => { if (down) return new Response('{}', { status: 503 }); fake.rows('events').push(c.body as Record<string, unknown>); return new Response(null, { status: 201 }); });
    const add = vi.fn();
    const env = { ...DB_ENV, DEVICE_ID_SECRET: 'secret-for-tests-secret-for-tests', QUEUE: { add } };
    const res = await events({ request: new Request('https://api.test/api/events', { method: 'POST', headers: { 'x-vinax-consent': 'analytics', 'cf-connecting-ip': '203.0.113.7' }, body: JSON.stringify({ deviceId: 'device-1234567890', type: 'play', song: { id: 's1', title: 'T' } }) }), env: env as never });
    expect(res.status).toBeLessThan(300);
    expect(add).toHaveBeenCalledWith('event', expect.objectContaining({ kind: 'play', song_id: 's1', at: expect.any(String) }));
    const waiting = add.mock.calls[0][1];
    expect(await runQueued(env as never, 'event', waiting)).toBe(false);
    down = false;
    expect(await runQueued(env as never, 'event', waiting)).toBe(true);
    expect(fake.rows('events')).toEqual([waiting]);
  });
});

describe('sign-in address', () => {
  it('a wildcard is not an email address', () => {
    expect(normalEmail('*@gmail.com')).toBeNull();
    expect(normalEmail('v*@gmail.com')).toBeNull();
    expect(normalEmail(' First.Last+tag@Gmail.com ')).toBe('first.last+tag@gmail.com');
  });
});
