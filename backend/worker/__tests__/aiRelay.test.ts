import { describe, expect, it, vi } from 'vitest';
import { aiRelay, RELAY_HEADER, RELAY_MODELS, relaySign, relayVerify } from '../functions/_lib/ai/relay';
import { onRequestPost } from '../functions/api/internal/ai-run';
import { workersAiError } from '../functions/_lib/ai/adapters/workersAi';
import { IMAGE_MODEL } from '../functions/_lib/ai/images';

const SECRET = 'test-session-secret';

describe('relay signature', () => {
  it('verifies its own signature and refuses a changed body, another secret or an old request', async () => {
    const now = 1_765_000_000_000;
    const h = await relaySign(SECRET, '{"a":1}', now);
    expect(h).toMatch(/^t=\d+,s=[0-9a-f]{64}$/);
    expect(await relayVerify(SECRET, h, '{"a":1}', now + 5_000)).toBe(true);
    expect(await relayVerify(SECRET, h, '{"a":2}', now)).toBe(false);
    expect(await relayVerify('other', h, '{"a":1}', now)).toBe(false);
    expect(await relayVerify(SECRET, h, '{"a":1}', now + 61_000)).toBe(false);
    expect(await relayVerify(SECRET, null, '{"a":1}', now)).toBe(false);
    expect(await relayVerify(null, h, '{"a":1}', now)).toBe(false);
    expect(await relayVerify(SECRET, 'garbage', '{"a":1}', now)).toBe(false);
  });

  it('runs only the Cloudflare chat models and the image model', () => {
    expect(RELAY_MODELS.has('@cf/openai/gpt-oss-120b')).toBe(true);
    expect(RELAY_MODELS.has(IMAGE_MODEL)).toBe(true);
    expect(RELAY_MODELS.has('@cf/moonshotai/kimi-k2.6')).toBe(false);
  });
});

const signed = async (body: string, secret = SECRET): Promise<Request> =>
  new Request('https://www.vinaxmusic.online/api/internal/ai-run', { method: 'POST', body, headers: { [RELAY_HEADER]: await relaySign(secret, body) } });

describe('POST /api/internal/ai-run', () => {
  const env = (run: (m: string, i: unknown) => Promise<unknown>) => ({ AUTH_SECRET: SECRET, AI: { run } }) as never;

  it('refuses an unsigned or wrongly signed request', async () => {
    const run = vi.fn();
    const body = JSON.stringify({ model: '@cf/openai/gpt-oss-120b', inputs: {} });
    const plain = new Request('https://x/api/internal/ai-run', { method: 'POST', body });
    expect((await onRequestPost({ request: plain, env: env(run) })).status).toBe(401);
    expect((await onRequestPost({ request: await signed(body, 'nope'), env: env(run) })).status).toBe(401);
    expect(run).not.toHaveBeenCalled();
  });

  it('refuses a model it does not offer (paid ones included)', async () => {
    const run = vi.fn();
    const res = await onRequestPost({ request: await signed(JSON.stringify({ model: '@cf/moonshotai/kimi-k2.6', inputs: {} })), env: env(run) });
    expect(res.status).toBe(400);
    expect(run).not.toHaveBeenCalled();
  });

  it('passes a stream through and a JSON result back', async () => {
    const stream = new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('data: {"response":"hi"}\n\n')); c.close(); } });
    const s = await onRequestPost({ request: await signed(JSON.stringify({ model: '@cf/openai/gpt-oss-120b', inputs: { stream: true } })), env: env(async () => stream) });
    expect(s.headers.get('content-type')).toBe('text/event-stream');
    expect(await s.text()).toContain('"hi"');
    const j = await onRequestPost({ request: await signed(JSON.stringify({ model: IMAGE_MODEL, inputs: { prompt: 'x' } })), env: env(async () => ({ image: 'AAAA' })) });
    expect(await j.json()).toEqual({ result: { image: 'AAAA' } });
  });

  it('keeps Cloudflare\'s error code', async () => {
    const res = await onRequestPost({ request: await signed(JSON.stringify({ model: '@cf/openai/gpt-oss-120b', inputs: {} })), env: env(async () => { throw new Error('4006: you have used up your daily free allocation'); }) });
    expect(res.status).toBe(429);
    expect(((await res.json()) as { error: string }).error).toContain('4006');
  });
});

describe('aiRelay (the Node server end)', () => {
  it('signs, posts to the Worker and answers the binding\'s shapes', async () => {
    const seen: Array<{ url: string; init?: RequestInit }> = [];
    const f = async (url: string, init?: RequestInit) => {
      seen.push({ url, init });
      // Run it through the real route, as the Worker would.
      return onRequestPost({ request: new Request(url, init as RequestInit), env: { AUTH_SECRET: SECRET, AI: { run: async () => ({ image: 'QUJD' }) } } as never });
    };
    const ai = aiRelay('https://www.vinaxmusic.online/', SECRET, f);
    expect(await ai.run(IMAGE_MODEL, { prompt: 'a cat' })).toEqual({ image: 'QUJD' });
    expect(seen[0].url).toBe('https://www.vinaxmusic.online/api/internal/ai-run');
  });

  it('turns a failure into an error workersAiError understands', async () => {
    const f = async () => new Response(JSON.stringify({ error: '4006: daily free allocation used' }), { status: 429, headers: { 'content-type': 'application/json' } });
    const ai = aiRelay('https://w', SECRET, f);
    const err = await ai.run('@cf/openai/gpt-oss-120b', { stream: true }).catch((e: unknown) => e);
    expect(workersAiError(err).kind).toBe('quota');
    const down = aiRelay('https://w', SECRET, async () => { throw new Error('ECONNREFUSED'); });
    expect(workersAiError(await down.run('@cf/openai/gpt-oss-120b', {}).catch((e: unknown) => e)).kind).toBe('upstream');
  });
});
