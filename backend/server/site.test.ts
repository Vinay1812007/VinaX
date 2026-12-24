import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import worker from '../worker/index';
import { createSite, parseHeaders, parseRedirects, type Site } from './site';

const tmp = mkdtempSync(join(tmpdir(), 'vinax-site-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

const put = (build: string, files: Record<string, string>): void => {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(tmp, build, path)), { recursive: true });
    writeFileSync(join(tmp, build, path), text);
  }
};
const point = (build: string): void => {
  symlinkSync(join(tmp, build), join(tmp, 'next'));
  renameSync(join(tmp, 'next'), join(tmp, 'current'));
};
/** The rules the real site ships. */
const real = (name: string): string => readFileSync(fileURLToPath(new URL(`../../frontend/public/${name}`, import.meta.url)), 'utf8');

const WWW = 'https://www.vinaxmusic.online';
let clock = 0;
let site: Site;
const get = (path: string, init?: RequestInit): Promise<Response> => site.fetch(new Request(path.startsWith('http') ? path : WWW + path, init));
const goes = async (path: string): Promise<string> => {
  const r = await get(path);
  return `${r.status} ${r.headers.get('location')}`;
};

beforeAll(() => {
  put('one', {
    _redirects: real('_redirects'),
    _headers: real('_headers'),
    'index.html': 'shell',
    'about.html': 'about',
    'discover/index.html': 'discover',
    'languages/index.html': 'languages',
    'song/abc.html': 'song abc',
    'song/404.html': 'no such song',
    'artist/x1.html': 'artist x1',
    'artist/404.html': 'no such artist',
    'assets/app-1.js': 'one',
    'assets/404.html': 'no such file',
    'admin/index.html': 'console',
    'admin/app.js': 'console js',
    'status/index.html': 'status page',
    'status/app.js': 'status js',
    'sw.js': 'sw',
    'robots.txt': 'robots',
    'fonts/a.woff2': 'font',
    '.well-known/assetlinks.json': '[]',
  });
  put('two', { _redirects: real('_redirects'), _headers: real('_headers'), 'index.html': 'shell two', 'assets/app-2.js': 'two', 'assets/404.html': 'no such file' });
  point('one');
  site = createSite(join(tmp, 'current'), () => clock);
});

describe('addresses', () => {
  it('serves pages without .html and folders with a slash', async () => {
    expect(await (await get('/')).text()).toBe('shell');
    expect(await (await get('/about')).text()).toBe('about');
    expect(await (await get('/song/abc')).text()).toBe('song abc');
    expect(await (await get('/discover/')).text()).toBe('discover');
  });

  it('sends every other spelling to the one address, keeping the query', async () => {
    expect(await goes('/discover?a=1')).toBe('308 /discover/?a=1');
    expect(await goes('/about.html')).toBe('308 /about');
    expect(await goes('/about/')).toBe('308 /about');
    expect(await goes('/index.html')).toBe('308 /');
    expect(await goes('/discover/index.html')).toBe('308 /discover/');
  });

  it('answers the app shell for the app’s own routes and the nearest 404 page otherwise', async () => {
    const app = await get('/search');
    expect([app.status, await app.text()]).toEqual([200, 'shell']);
    const song = await get('/song/none');
    expect([song.status, await song.text(), song.headers.get('cache-control')]).toEqual([404, 'no such song', 'no-store']);
    const chunk = await get('/assets/gone.js');
    expect([chunk.status, chunk.headers.get('cache-control')]).toEqual([404, 'no-store']);
  });

  it('never leaves the folder, shows the host files, or redirects to another host', async () => {
    for (const p of ['/..%2f..%2fetc/passwd', '/%2e%2e%2fsecret', '/a%5c..%5cb', '/%00']) expect((await get(p)).status).toBe(400);
    expect((await get('/%zz')).status).toBe(400);
    expect(await (await get('/_headers')).text()).toBe('shell');
    expect(await (await get('/_redirects')).text()).toBe('shell');
    expect(await goes('https://vinaxmusic.online//evil.example/x')).toMatch(/^301 https:\/\/www\.vinaxmusic\.online\//);
    expect((await get('//evil.example/index.html')).headers.get('location')).toBe('/evil.example/');
  });

  it('only reads', async () => {
    expect((await get('/', { method: 'POST' })).status).toBe(405);
    const head = await get('/about', { method: 'HEAD' });
    expect([head.status, head.headers.get('content-length'), await head.text()]).toEqual([200, '5', '']);
  });
});

describe('the site’s own rules', () => {
  it('redirects', async () => {
    expect(await goes('https://vinaxmusic.online/song/abc?x=1')).toBe('301 https://www.vinaxmusic.online/song/abc?x=1');
    expect(await goes('/vinaxai')).toBe('301 /');
    expect(await goes('/vinaxai/c/1')).toBe('301 /');
    expect(await goes('/explore/x')).toBe('301 /discover/');
    expect(await goes('/sitemaps/a.xml')).toBe('301 /sitemap.xml');
  });

  it('serves the artist page for All songs, and the 404 page for an artist it does not have', async () => {
    expect(await (await get('/artist/x1/songs')).text()).toBe('artist x1');
    expect((await get('/artist/zz/songs')).status).toBe(404);
  });

  it('headers', async () => {
    const home = await get('/');
    expect(home.headers.get('cache-control')).toBe('public, max-age=0, must-revalidate');
    expect(home.headers.get('x-frame-options')).toBe('DENY');
    expect(home.headers.get('content-security-policy')).toMatch(/^default-src 'self';/);
    expect(home.headers.get('x-robots-tag')).toBeNull();
    expect((await get('/assets/app-1.js')).headers.get('cache-control')).toBe('public, max-age=31536000');
    expect((await get('/assets/app-1.js')).headers.get('content-type')).toBe('application/javascript');
    expect((await get('/fonts/a.woff2')).headers.get('cache-control')).toBe('public, max-age=2592000');
    expect((await get('/sw.js')).headers.get('cache-control')).toBe('no-cache');
    expect((await get('/admin/app.js')).headers.get('cache-control')).toBe('no-cache');
    expect((await get('/.well-known/assetlinks.json')).headers.get('content-type')).toBe('application/json');
    expect((await get('/gone-but-shell')).headers.get('x-content-type-options')).toBe('nosniff');
  });

  it('the status host is the status page, kept out of search', async () => {
    for (const p of ['/', '/status/']) {
      const r = await get(`https://status.vinaxmusic.online${p}`);
      expect([await r.text(), r.headers.get('x-robots-tag')]).toEqual(['status page', 'noindex']);
    }
    expect(await (await get('https://status.vinaxmusic.online/app.js')).text()).toBe('status js');
  });
});

describe('behind the API router', () => {
  const ctx = { waitUntil: () => undefined };
  const call = (url: string): Promise<Response> => worker.fetch(new Request(url), { SITE: site }, ctx);

  it('pages come from the disk; hosts keep their redirects', async () => {
    expect(await (await call(`${WWW}/about`)).text()).toBe('about');
    expect(await (await call('https://admin.vinaxmusic.online/admin/')).text()).toBe('console');
    expect((await call('https://admin.vinaxmusic.online/')).headers.get('location')).toBe('https://admin.vinaxmusic.online/admin/');
    expect((await call('https://update.vinaxmusic.online/')).headers.get('location')).toBe('https://update.vinaxmusic.online/api/apk');
  });

  it('an unknown API address and the API host answer a JSON 404, not the app', async () => {
    for (const url of [`${WWW}/api/ai/chat`, 'https://api.vinaxmusic.online/', 'https://api.vinaxmusic.online/about']) {
      const r = await call(url);
      expect([r.status, r.headers.get('content-type')]).toEqual([404, 'application/json']);
    }
  });
});

describe('a new build', () => {
  it('answers 304 for a file the browser has', async () => {
    const etag = (await get('/about')).headers.get('etag')!;
    const again = await get('/about', { headers: { 'if-none-match': `W/${etag}` } });
    expect([again.status, await again.text(), again.headers.get('etag')]).toEqual([304, '', etag]);
    expect((await get('/about', { headers: { 'if-none-match': '"other"' } })).status).toBe(200);
  });

  it('is picked up by itself, and the last build’s hashed files stay a while', async () => {
    point('two');
    expect(await (await get('/')).text()).toBe('shell');
    clock += 5_000;
    expect(await (await get('/')).text()).toBe('shell two');
    expect(await (await get('/assets/app-1.js')).text()).toBe('one');
    expect((await get('/assets/never.js')).status).toBe(404);
    expect((await get('/about')).status).toBe(200); // The app shell: the page itself is gone.
    expect(await (await get('/about')).text()).toBe('shell two');
  });

  it('no build yet: 503, never a crash', async () => {
    const none = createSite(join(tmp, 'nowhere'));
    expect((await none.fetch(new Request(WWW))).status).toBe(503);
  });
});

describe('rule files', () => {
  it('skips comments, unknown codes and the shell catch-all', () => {
    expect(parseRedirects('# a\n/a /b # c\n/c /d 418\n/* /index.html 200\n').map((r) => [r.to, r.status])).toEqual([['/b', 302]]);
    expect(parseHeaders('/a/*\n  # note\n  X-A: b:c\n')[0].set).toEqual([['X-A', 'b:c']]);
  });
});
