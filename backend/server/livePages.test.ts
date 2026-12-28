import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createLivePages, type LivePages, type LivePagesOptions } from './livePages';
import { createSite } from './site';

const WWW = 'https://www.vinaxmusic.online';
const DAY = 86_400_000;
const SHELL = '<html><head><title>VinaX Music</title><meta name="description" content="x"/><script src="/assets/app-1.js"></script><meta name="robots" content="noindex"/></head><body><div id="seo-slot"></div></body></html>';
const SONG = {
  id: 'dG7VkQKS', name: 'Raavana', year: '2017', duration: 258, language: 'telugu', playCount: 5_000_000, album: { id: '672', name: 'Jai Lava Kusa' },
  artists: { primary: [{ id: '47', name: 'Divya Kumar' }], all: [{ id: '47', name: 'Divya Kumar', role: 'singer' }] },
};
const OTHER = { ...SONG, id: 'ApYFqBJ7', name: 'Tring Tring' };

let tmp: string;
let site: string;
let asked: string[];
let clock: number;
let down: boolean;
let hold: Promise<void> | null;
let open: LivePages[];

const fetcher = (async (url: string) => {
  const path = url.replace('https://catalog.test/api/', '');
  asked.push(path);
  if (hold) await hold;
  if (down) return new Response('no', { status: 502 });
  const data =
    path === 'songs/dG7VkQKS' ? [SONG]
    : path === 'songs/coverXYZ' ? [{ ...SONG, id: 'coverXYZ', name: 'Raavana Cover', playCount: 12 }]
    : path === 'albums?id=672' ? { id: '672', name: 'Jai Lava Kusa', year: '2017', language: 'telugu', songs: [SONG, OTHER, { ...OTHER, id: 'unbuilt1', name: 'Dochestha' }] }
    : null;
  return data ? Response.json({ data }) : Response.json({ success: false }, { status: 404 });
}) as unknown as typeof fetch;

const make = (over: Partial<LivePagesOptions> = {}): LivePages => {
  const p = createLivePages({ dataDir: join(tmp, 'data'), sources: ['https://catalog.test/api'], fetcher, now: () => clock, ...over });
  open.push(p);
  return p;
};
const get = async (pages: LivePages, path: string, host = WWW): Promise<Response> => createSite(site, () => clock, { pages }).fetch(new Request(host + path));

beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), 'vinax-pages-'));
  site = join(tmp, 'site');
  mkdirSync(join(site, 'song'), { recursive: true });
  mkdirSync(join(site, 'artist'), { recursive: true });
  writeFileSync(join(site, 'index.html'), 'home');
  writeFileSync(join(site, 'song/404.html'), SHELL);
  writeFileSync(join(site, 'artist/404.html'), SHELL);
  writeFileSync(join(site, '_redirects'), '/artist/:id/songs  /artist/:id  200\n');
  writeFileSync(join(site, 'song/tring-tring-ApYFqBJ7.html'), 'built page');
  writeFileSync(join(site, 'entity-pages.xml'), `<urlset><url><loc>${WWW}/song/tring-tring-ApYFqBJ7</loc></url></urlset>`);
  asked = [];
  clock = Date.parse('2026-12-28T00:00:00Z');
  down = false;
  hold = null;
  open = [];
});
afterEach(() => {
  for (const p of open) p.close();
  rmSync(tmp, { recursive: true, force: true });
});

describe('a song page nobody built', () => {
  it('is made from the catalogue in the live shell, indexable, linking only to built pages', async () => {
    const r = await get(make(), '/song/raavana-dG7VkQKS');
    const html = await r.text();
    expect([r.status, r.headers.get('content-type')]).toEqual([200, 'text/html; charset=utf-8']);
    expect(html).toContain('<title>Raavana - Song by Divya Kumar | Jai Lava Kusa | VinaX Music</title>');
    expect(html).toContain(`<link rel="canonical" href="${WWW}/song/raavana-dG7VkQKS"/>`);
    expect(html).toContain('content="index,follow');
    expect(html).not.toContain('content="noindex"');
    expect(html).toContain('/assets/app-1.js');
    expect(html).toContain('<a href="/song/tring-tring-ApYFqBJ7">Tring Tring</a>');
    expect(html).toContain('Dochestha');
    expect(html).not.toContain('href="/song/dochestha');
  });

  it('is kept: the next visitor, and the next start, ask the catalogue nothing; a new build gives it its new shell', async () => {
    const one = make();
    await get(one, '/song/raavana-dG7VkQKS');
    const n = asked.length;
    const r = await get(one, '/song/raavana-dG7VkQKS');
    expect((await get(one, '/song/raavana-dG7VkQKS')).headers.get('etag')).toBe(r.headers.get('etag'));
    const next = join(tmp, 'site2');
    mkdirSync(join(next, 'song'), { recursive: true });
    writeFileSync(join(next, 'song/404.html'), SHELL.replace('app-1', 'app-2'));
    const again = await make().answer('/song/raavana-dG7VkQKS', next);
    expect(again.kind === 'page' && again.html).toContain('/assets/app-2.js');
    expect(asked).toHaveLength(n);
  });

  it('has one address: another slug or a bare id is a 301', async () => {
    const pages = make();
    for (const p of ['/song/dG7VkQKS', '/song/old-name-dG7VkQKS?utm=1']) {
      const r = await get(pages, p);
      expect([r.status, r.headers.get('location')]).toEqual([301, `/song/raavana-dG7VkQKS${p.includes('?') ? '?utm=1' : ''}`]);
    }
    asked = [];
    const built = await get(pages, '/song/whatever-ApYFqBJ7');
    expect([built.status, built.headers.get('location'), asked.length]).toEqual([301, '/song/tring-tring-ApYFqBJ7', 0]);
  });

  it('with too little behind it is served noindex and left out of the sitemap', async () => {
    const pages = make();
    const r = await get(pages, '/song/raavana-cover-coverXYZ');
    expect(r.status).toBe(200);
    expect(await r.text()).toContain('content="noindex,follow"');
    await get(pages, '/song/raavana-dG7VkQKS');
    const xml = await (await get(pages, '/sitemap-more.xml')).text();
    expect(xml).toContain(`<loc>${WWW}/song/raavana-dG7VkQKS</loc><lastmod>2026-12-28</lastmod>`);
    expect(xml).not.toContain('cover');
  });

  it('is asked for once, however many want it', async () => {
    const pages = make();
    await Promise.all(Array.from({ length: 5 }, () => get(pages, '/song/raavana-dG7VkQKS')));
    expect(asked.filter((p) => p === 'songs/dG7VkQKS')).toHaveLength(1);
  });

  it('older than 30 days is still served, and made again behind it', async () => {
    const pages = make();
    await get(pages, '/song/raavana-dG7VkQKS');
    asked = [];
    clock += 31 * DAY;
    expect((await get(pages, '/song/raavana-dG7VkQKS')).status).toBe(200);
    await expect.poll(() => asked.includes('songs/dG7VkQKS')).toBe(true);
  });
});

describe('when there is no page to give', () => {
  it('an id the catalogue does not have is a 404, remembered; an impossible one is never asked for', async () => {
    const pages = make();
    expect((await get(pages, '/song/x-zzzzzzzz')).status).toBe(404);
    const n = asked.length;
    expect((await get(pages, '/song/x-zzzzzzzz')).status).toBe(404);
    expect((await get(pages, '/song/x')).status).toBe(404);
    expect(asked).toHaveLength(n);
  });

  it('a slow catalogue is a 503 with the app in it; the page is there the next time', async () => {
    let go = (): void => undefined;
    hold = new Promise((r) => { go = r; });
    const pages = make({ waitMs: 20 });
    const r = await get(pages, '/song/raavana-dG7VkQKS');
    expect([r.status, r.headers.get('retry-after'), r.headers.get('cache-control')]).toEqual([503, '120', 'no-store']);
    expect(await r.text()).toContain('/assets/app-1.js');
    go();
    await expect.poll(async () => (await get(pages, '/song/raavana-dG7VkQKS')).status).toBe(200);
  });

  it('past the queue it is a 503, not a longer queue', async () => {
    let go = (): void => undefined;
    hold = new Promise((r) => { go = r; });
    const pages = make({ active: 1, waiting: 1, waitMs: 20 });
    const all = await Promise.all(['aaaaaaa1', 'aaaaaaa2', 'aaaaaaa3', 'aaaaaaa4'].map((id) => pages.answer(`/song/x-${id}`, site)));
    expect(all.every((a) => a.kind === 'busy')).toBe(true);
    expect(asked).toEqual(['songs/aaaaaaa1']);
    go();
    await expect.poll(() => asked.length).toBe(2);
  });

  it('a catalogue that is down is left alone for a minute (404 as before); kept pages still answer', async () => {
    const pages = make();
    await get(pages, '/song/raavana-dG7VkQKS');
    down = true;
    for (let i = 0; i < 5; i++) expect((await get(pages, `/song/x-aaaaaaa${i}`)).status).toBe(503);
    const n = asked.length;
    expect((await get(pages, '/song/x-aaaaaaa9')).status).toBe(404);
    expect((await get(pages, '/song/raavana-dG7VkQKS')).status).toBe(200);
    expect(asked).toHaveLength(n);
    down = false;
    clock += 61_000;
    expect((await get(pages, '/song/raavana-cover-coverXYZ')).status).toBe(200);
  });

  it('only on the public site, and the pages kept never pass the cap', async () => {
    const pages = make({ max: 1 });
    expect((await get(pages, '/song/raavana-dG7VkQKS', 'https://admin.vinaxmusic.online')).status).toBe(404);
    await get(pages, '/song/raavana-dG7VkQKS');
    clock += 1000;
    await get(pages, '/song/raavana-cover-coverXYZ');
    expect(pages.sitemap()).not.toContain('raavana-dG7VkQKS');
  });
});

describe('robots.txt', () => {
  const GOOD = 'User-agent: *\nAllow: /\nSitemap: https://www.vinaxmusic.online/sitemap.xml\n';
  it('is what the console says now, then the last good one, then the build’s file', async () => {
    writeFileSync(join(site, 'robots.txt'), 'the file');
    let answer: () => Promise<string | null> = async () => null;
    const s = createSite(site, () => clock, { robots: () => answer() });
    const read = async (): Promise<string> => (await s.fetch(new Request(`${WWW}/robots.txt`))).text();
    expect(await read()).toBe('the file');
    answer = async () => '<html>not robots</html>';
    expect(await read()).toBe('the file');
    answer = async () => GOOD;
    expect(await read()).toBe(GOOD);
    answer = async () => { throw new Error('database down'); };
    expect(await read()).toBe(GOOD);
  });
});
