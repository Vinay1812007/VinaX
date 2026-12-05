/**
 * Adaptive frame (README.md › Design system › Layout classes): the layout
 * picks itself from the window — compact (tab bar), medium (navigation
 * rail), expanded (window bar + sidebar, panel on demand), large (panel open
 * by default) — and on every route at every size nothing scrolls sideways,
 * no text is clipped, the floating player never sits on the tab bar or the
 * page's last line, and the player can be reached.
 */
import { test, expect, type Page } from './support/test';
import { latestNotesFingerprint } from '../src/constants/changelog';

const VIEWPORTS = [
  { name: 'compact phone', width: 360, height: 800, touch: true, cls: 'compact' },
  { name: 'phone landscape', width: 800, height: 360, touch: true, cls: 'medium' },
  { name: 'tablet', width: 768, height: 1024, touch: true, cls: 'medium' },
  { name: 'laptop', width: 1366, height: 768, touch: false, cls: 'expanded' },
  { name: 'desktop', width: 1920, height: 1080, touch: false, cls: 'large' },
] as const;

const ROUTES = ['/', '/discover', '/search', '/library', '/queue', '/settings', '/album/qa1', '/artist/qa1', '/playlist/qa1', '/hindi-songs', '/charts', '/stats', '/together', '/no-such-page'];
// Full-screen surfaces: no mini player, by design.
const FULL_SCREEN = ['/now-playing', '/drive', '/karaoke', '/flow'];

function song(id: string, title: string, base: string) {
  return {
    id, name: title, type: 'song', year: '2024', language: 'hindi', playCount: 1000, duration: 200, explicitContent: false, hasLyrics: false,
    album: { id: 'qa1', name: 'An Album With A Fairly Long Name', url: '' },
    artists: { primary: [{ id: 'qa1', name: 'Artist Name', role: 'singer', image: [], type: 'artist', url: '' }] },
    image: [{ quality: '500x500', url: `${base}/icons/icon-512.png` }],
    downloadUrl: [{ quality: '160kbps', url: `${base}/x.mp4` }],
  };
}

async function prepare(page: Page, base: string) {
  const songs = Array.from({ length: 12 }, (_, i) => song(`qa${i + 1}`, i % 3 === 0 ? `A much longer song title that should truncate ${i + 1}` : `Song ${i + 1}`, base));
  await page.addInitScript(([fp, q]) => {
    localStorage.setItem('vinax.settings.v1', JSON.stringify({ state: { theme: 'dark', pinnedLanguages: ['hindi', 'telugu'] }, version: 7 }));
    localStorage.setItem('vinax.onboarded.v1', 'true');
    localStorage.setItem('vinax.analytics-consent', 'false');
    localStorage.setItem('vinax.usage-sharing-default-on.v1', 'true');
    localStorage.setItem('vinax.last-seen-version', JSON.stringify(fp));
    localStorage.setItem('vinax.player.v1', JSON.stringify({ state: { queue: q, index: 0, repeat: 'off', shuffle: false, volume: 1, muted: false, rate: 1 }, version: 1 }));
  }, [latestNotesFingerprint(), [{
    kind: 'song', id: 'qa1', title: 'A much longer song title that should truncate', subtitle: 'Artist Name', artists: [{ id: 'qa1', name: 'Artist Name' }], album: { id: 'qa1', name: 'Album' },
    images: [{ quality: '500x500', url: `${base}/icons/icon-512.png` }], audio: [{ quality: '160kbps', url: `${base}/x.mp4` }],
    duration: 200, language: 'hindi', year: '2020', explicit: false, hasLyrics: false, playCount: 1,
  }]] as const);
  const answer = (url: string): unknown => {
    if (/\/songs\/qa1|\/songs?\?id=/.test(url)) return { data: [songs[0]] };
    if (/\/albums?([/?]|$)/.test(url)) return { data: { id: 'qa1', name: 'An Album With A Fairly Long Name', year: '2024', songCount: 12, image: songs[0].image, songs, artists: { primary: songs[0].artists.primary } } };
    if (/\/artists?([/?]|$)/.test(url)) return { data: { id: 'qa1', name: 'Artist Name', image: songs[0].image, topSongs: songs, followerCount: 10 } };
    if (/\/playlists?([/?]|$)/.test(url)) return { data: { id: 'qa1', name: 'Playlist Name', songCount: 12, image: songs[0].image, songs } };
    if (/\/search($|\?)/.test(url)) return { data: { songs: { results: songs }, albums: { results: [] }, artists: { results: [] }, playlists: { results: [] } } };
    return { data: { results: songs } };
  };
  await page.route('**/*', (route) => {
    const raw = route.request().url();
    if (raw.startsWith('data:')) return route.continue();
    const url = new URL(raw);
    const local = url.origin.startsWith('http://localhost');
    if ((!local && url.pathname.startsWith('/api/')) || (local && url.pathname.startsWith('/api/cat/'))) {
      return route.fulfill({ json: answer(url.pathname.replace(/^\/api(\/cat)?/, '') + url.search) }).catch(() => undefined);
    }
    if (local && url.pathname.startsWith('/api/')) return route.fulfill({ json: {} }).catch(() => undefined);
    return local ? route.continue() : route.abort();
  });
}

/** Everything the frame promises, measured in the page. */
const measure = () => {
  const vw = innerWidth;
  const vh = innerHeight;
  const main = document.getElementById('main-content');
  const box = (sel: string) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return r.width && r.height && cs.display !== 'none' && cs.visibility !== 'hidden' ? { top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height } : null;
  };
  const clipped: string[] = [];
  for (const el of Array.from(document.querySelectorAll<HTMLElement>('#main-content *, .vx-sidebar *, .vx-bottom-chrome *'))) {
    if (el.children.length || !(el.textContent ?? '').trim()) continue;
    if (el.closest('.sr-only, [aria-hidden="true"]')) continue;
    const cs = getComputedStyle(el);
    if (cs.position === 'absolute' && el.clientWidth <= 1) continue;
    const r = el.getBoundingClientRect();
    if (!r.width || r.bottom < 0 || r.top > vh) continue;
    const clipsX = cs.overflowX !== 'visible' && cs.textOverflow !== 'ellipsis' && el.scrollWidth > el.clientWidth + 1;
    if (clipsX) clipped.push(`${el.tagName.toLowerCase()}.${el.className}: ${(el.textContent ?? '').trim().slice(0, 30)}`);
  }
  const chrome = document.querySelector('.vx-bottom-chrome');
  const chromeFixed = !!chrome && getComputedStyle(chrome).position === 'fixed';
  return {
    hScroll: document.documentElement.scrollWidth > vw + 1 || (!!main && main.scrollWidth > main.clientWidth + 1),
    clipped,
    dock: box('.vx-dock'),
    mini: box('.np-mini'),
    deckPlay: box('.vx-deck-wrap .np-play-desktop'),
    rail: box('.vx-sidebar.is-rail'),
    sidebar: box('.vx-sidebar:not(.is-rail)'),
    winbar: box('.vx-winbar'),
    panel: box('.vx-playing-rail'),
    main: box('#main-content'),
    chromeFixed,
    chromeH: chromeFixed && chrome ? chrome.getBoundingClientRect().height : 0,
    mainPadBottom: main ? parseFloat(getComputedStyle(main).paddingBottom) : 0,
    vh,
  };
};

for (const vp of VIEWPORTS) {
  test(`adaptive frame — ${vp.name} ${vp.width}x${vp.height} (${vp.cls})`, async ({ browser, baseURL }) => {
    test.setTimeout(240_000);
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, hasTouch: vp.touch, isMobile: vp.touch });
    const page = await ctx.newPage();
    await prepare(page, baseURL!.replace(/\/$/, ''));
    const problems: string[] = [];
    for (const route of ROUTES) {
      await page.goto(route, { waitUntil: 'domcontentloaded' });
      await page.locator('#main-content').waitFor();
      await page.waitForTimeout(700);
      const m = await page.evaluate(measure);
      const at = `${route}:`;
      if (m.hScroll) problems.push(`${at} scrolls sideways`);
      if (m.clipped.length) problems.push(`${at} clipped text ${m.clipped.slice(0, 3).join(' | ')}`);
      // The frame for the class.
      if (vp.cls === 'compact' && (!m.dock || m.rail || m.sidebar || m.winbar)) problems.push(`${at} compact frame wrong (dock ${!!m.dock}, rail ${!!m.rail}, sidebar ${!!m.sidebar}, winbar ${!!m.winbar})`);
      if (vp.cls === 'medium' && (m.dock || !m.rail || m.winbar)) problems.push(`${at} medium frame wrong (dock ${!!m.dock}, rail ${!!m.rail}, winbar ${!!m.winbar})`);
      if ((vp.cls === 'expanded' || vp.cls === 'large') && (m.dock || m.rail || !m.sidebar || !m.winbar)) problems.push(`${at} wide frame wrong (dock ${!!m.dock}, rail ${!!m.rail}, sidebar ${!!m.sidebar}, winbar ${!!m.winbar})`);
      if (vp.cls === 'expanded' && m.panel) problems.push(`${at} the right panel opened by itself on an expanded window`);
      if (vp.cls === 'large' && !m.panel) problems.push(`${at} the right panel is not open by default on a large window`);
      // Nothing overlaps.
      if (m.dock && m.mini && m.mini.bottom > m.dock.top + 1) problems.push(`${at} the mini player overlaps the tab bar`);
      const navBox = m.rail ?? m.sidebar;
      if (navBox && m.main && navBox.right > m.main.left + 1) problems.push(`${at} the navigation overlaps the page`);
      if (m.chromeFixed && m.mainPadBottom + 1 < m.chromeH) problems.push(`${at} the floating player covers the page's last line (padding ${m.mainPadBottom} < ${m.chromeH})`);
      // The player is reachable.
      const player = m.mini ?? m.deckPlay;
      if (!player || player.bottom > m.vh + 1 || player.top < 0) problems.push(`${at} the player is out of reach`);
    }
    expect(problems).toEqual([]);
    await ctx.close();
  });
}

for (const vp of [VIEWPORTS[0], VIEWPORTS[1]]) {
  test(`full-screen surfaces fit both orientations — ${vp.width}x${vp.height}`, async ({ browser, baseURL }) => {
    test.setTimeout(120_000);
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    await prepare(page, baseURL!.replace(/\/$/, ''));
    const problems: string[] = [];
    for (const route of FULL_SCREEN) {
      await page.goto(route, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(900);
      const sideways = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
      if (sideways) problems.push(`${route}: scrolls sideways`);
      // Something to act on is on screen (a button inside the viewport).
      const reachable = await page.evaluate(() => Array.from(document.querySelectorAll('button')).some((b) => {
        const r = b.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth;
      }));
      if (!reachable) problems.push(`${route}: no control on screen`);
    }
    expect(problems).toEqual([]);
    await ctx.close();
  });
}

test('compact: the top bar keeps four tools and Ideas & bugs opens from the profile menu', async ({ browser, baseURL }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  await prepare(page, baseURL!.replace(/\/$/, ''));
  await page.goto('/search');
  await expect(page.locator('.vx-topbar .vx-topbar-feedback')).toHaveCount(0);
  await page.getByRole('button', { name: /profile and settings/i }).click();
  await page.getByRole('menuitem', { name: 'Ideas & bugs' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await ctx.close();
});

test('expanded: Ideas & bugs stays in the window bar', async ({ browser, baseURL }) => {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const page = await ctx.newPage();
  await prepare(page, baseURL!.replace(/\/$/, ''));
  await page.goto('/search');
  await expect(page.locator('.vx-winbar .vx-topbar-feedback')).toBeVisible();
  await ctx.close();
});
