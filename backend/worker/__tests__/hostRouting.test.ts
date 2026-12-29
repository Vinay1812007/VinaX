/**
 * Host-level routing regression — the update.<domain> APK loop.
 *
 * _middleware.ts used to 302 EVERY request on the update host to
 * `${origin}/api/apk` — including /api/apk itself, which sits on the same
 * origin. The browser followed the redirect straight back into the same
 * rule forever (ERR_TOO_MANY_REDIRECTS) and no APK ever streamed. The
 * download route must reach its handler; everything else still bounces.
 */
import { describe, expect, it } from 'vitest';
import { isApkDownloadPath, onRequest as hostMiddleware } from '../functions/_middleware';
import worker from '../index';

const UPDATE = 'https://update.vinaxmusic.online';

const run = (url: string, next = async () => new Response('handler', { status: 200 })) =>
  hostMiddleware({ request: new Request(url), next });

describe('isApkDownloadPath', () => {
  it('matches only the two download routes', () => {
    for (const p of ['/api/apk', '/api/apk/', '/apk', '/apk/']) expect(isApkDownloadPath(p), p).toBe(true);
    for (const p of ['/', '/api/apkx', '/api/status', '/apk/latest', '/download']) expect(isApkDownloadPath(p), p).toBe(false);
  });
});

describe('update host middleware', () => {
  it('bounces the root and arbitrary paths to /api/apk on the same origin', async () => {
    for (const path of ['/', '/latest', '/something?x=1']) {
      const res = await run(`${UPDATE}${path}`);
      expect(res.status, path).toBe(302);
      expect(res.headers.get('location'), path).toBe(`${UPDATE}/api/apk`);
    }
  });

  it('lets /api/apk reach its handler instead of redirecting to itself', async () => {
    let reached = 0;
    const res = await run(`${UPDATE}/api/apk`, async () => {
      reached += 1;
      return new Response('apk-bytes', { status: 200 });
    });
    expect(res.status).toBe(200);
    expect(reached).toBe(1);
    expect(res.headers.get('location')).toBeNull();
  });

  it('terminates within one hop: the redirect target is never itself redirected', async () => {
    // Follow redirects by hand, the way a browser would, and prove the chain
    // ends on a non-redirect response after a bounded number of hops.
    let url = `${UPDATE}/`;
    let hops = 0;
    let res: Response;
    for (;;) {
      res = await run(url);
      if (res.status !== 301 && res.status !== 302) break;
      hops += 1;
      expect(hops, 'redirect loop on the update host').toBeLessThan(4);
      url = res.headers.get('location') ?? '';
    }
    expect(url).toBe(`${UPDATE}/api/apk`);
    expect(res.status).toBe(200);
  });

  it('keeps the apex canonicalisation and admin root redirect intact', async () => {
    const apex = await run('https://vinaxmusic.online/song/abc?x=1');
    expect(apex.status).toBe(301);
    expect(apex.headers.get('location')).toBe('https://www.vinaxmusic.online/song/abc?x=1');
    const admin = await run('https://admin.vinaxmusic.online/');
    expect(admin.status).toBe(302);
    expect(admin.headers.get('location')).toBe('https://admin.vinaxmusic.online/admin/');
    // 2026-12-29: the public pages are not served a second time on the admin address.
    const copy = await run('https://admin.vinaxmusic.online/charts/?a=1');
    expect(copy.status).toBe(301);
    expect(copy.headers.get('location')).toBe('https://www.vinaxmusic.online/charts/?a=1');
    for (const own of ['/admin/', '/admin/app.js', '/icons/icon-192.png', '/api/admin/session', '/robots.txt']) expect((await run(`https://admin.vinaxmusic.online${own}`)).status, own).not.toBe(301);
    const plain = await run('https://www.vinaxmusic.online/api/apk');
    expect(plain.status).toBe(200);
  });
});

describe('worker entry point on the update host', () => {
  const ctx = { waitUntil: () => undefined };
  const env = {}; // no GitHub token → the handler answers 503, proving it ran

  it('routes /api/apk to the APK handler (503 without a release token, not a 302)', async () => {
    const res = await worker.fetch(new Request(`${UPDATE}/api/apk`), env, ctx);
    expect(res.status).toBe(503);
    expect(await res.text()).toBe('Updates not configured');
  });

  it('/apk on the update host redirects once to /api/apk, which then serves', async () => {
    const first = await worker.fetch(new Request(`${UPDATE}/apk`), env, ctx);
    expect(first.status).toBe(302);
    const target = first.headers.get('location') ?? '';
    expect(target).toBe(`${UPDATE}/api/apk`);
    const second = await worker.fetch(new Request(target), env, ctx);
    expect(second.status).toBe(503);
  });

  it('the bare update host still redirects to the download route', async () => {
    const res = await worker.fetch(new Request(`${UPDATE}/`), env, ctx);
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe(`${UPDATE}/api/apk`);
  });
});

describe('the retired AI pages', () => {
  const toml = async (): Promise<string> => {
    const { readFileSync } = await import('node:fs');
    return readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8');
  };
  it('the retired AI pages are not Worker routes: _redirects sends them Home', async () => {
    const { readFileSync } = await import('node:fs');
    const routes = await toml();
    expect(routes).not.toMatch(/pattern = "www\.vinaxmusic\.online\/ai-playlist/);
    expect(routes).not.toMatch(/pattern = "www\.vinaxmusic\.online\/ai\/shared/);
    expect(routes).not.toMatch(/vinaxmusic\.online\/vinaxai/i);
    const redirects = readFileSync(new URL('../../../frontend/public/_redirects', import.meta.url), 'utf8');
    for (const from of ['/ai-playlist', '/ai-playlist/*', '/ai/shared/*', '/vinaxai', '/vinaxai/*']) expect(redirects).toMatch(new RegExp(`^${from.replace(/[/*]/g, '\\$&')}\\s+/\\s+301$`, 'm'));
  });
});
