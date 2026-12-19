/**
 * Page changes (2026-12-15 liquid glass brief) are Motion's: AnimatePresence
 * in layouts/AppLayout.tsx through motion/RouteTransition.tsx. The new page
 * slides in the direction of travel; since 1.35.9 the old one goes at once
 * (it used to fade out over the new one and could get stuck there), so there
 * is never more than one page wrapper (.vx-route) on screen. View Transitions
 * are left to the theme change; a spy counts them to prove pages don't use them.
 */
import { expect, test, type Page } from './support/test';
import { latestNotesFingerprint } from '../src/constants/changelog';

const song = (base: string) => ({
  kind: 'song', id: 'vt1', title: 'Transition song', subtitle: 'Artist', artists: [{ id: 'a1', name: 'Artist' }], album: { id: 'al1', name: 'Album' },
  images: [{ quality: '500x500', url: `${base}/icons/icon-512.png` }], audio: [{ quality: '160kbps', url: `${base}/x.mp4` }],
  duration: 200, language: 'telugu', year: '2020', explicit: false, hasLyrics: false, playCount: 1,
});

async function seed(page: Page, baseURL: string, opts: { reduce?: boolean; track?: boolean } = {}) {
  await page.addInitScript(
    ([fp, q, reduce]) => {
      localStorage.setItem('vinax.settings.v1', JSON.stringify({ state: { theme: 'dark', pinnedLanguages: ['telugu'], reduceMotion: reduce }, version: 3 }));
      localStorage.setItem('vinax.onboarded.v1', 'true');
      localStorage.setItem('vinax.analytics-consent', 'false');
      localStorage.setItem('vinax.last-seen-version', JSON.stringify(fp));
      if (q.length) localStorage.setItem('vinax.player.v1', JSON.stringify({ state: { queue: q, index: 0, repeat: 'off', shuffle: false, volume: 1, muted: false, rate: 1 }, version: 1 }));
      const w = window as unknown as { __vt: number; __vtErrors: string[]; __routesMax: number };
      w.__vt = 0;
      w.__vtErrors = [];
      // The most page wrappers on screen at once: always 1.
      w.__routesMax = 0;
      new MutationObserver(() => {
        w.__routesMax = Math.max(w.__routesMax, document.querySelectorAll('.vx-route').length);
      }).observe(document, { childList: true, subtree: true });
      const doc = document as Document & { startViewTransition?: (cb: () => unknown) => unknown };
      const real = doc.startViewTransition?.bind(document);
      if (real) {
        doc.startViewTransition = (cb: () => unknown) => {
          w.__vt += 1;
          const t = real(cb) as { finished: Promise<void> };
          t.finished.catch((e: Error) => w.__vtErrors.push(String(e)));
          return t;
        };
      }
    },
    [latestNotesFingerprint(), opts.track ? [song(baseURL)] : [], !!opts.reduce] as const,
  );
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (!url.origin.startsWith('http://localhost') && !url.origin.startsWith('http://127.0.0.1')) return route.abort();
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: {} });
    return route.continue();
  });
}

const count = (page: Page) => page.evaluate(() => (window as unknown as { __vt: number }).__vt);
const routesMax = (page: Page) => page.evaluate(() => (window as unknown as { __routesMax: number }).__routesMax);
const resetRoutes = (page: Page) => page.evaluate(() => { (window as unknown as { __routesMax: number }).__routesMax = 0; });

test('a page change is a Motion transition with one page on screen, even on quick back and forth', async ({ page, baseURL }) => {
  await seed(page, baseURL!);
  await page.goto('/library');
  await expect(page.getByRole('heading', { level: 1, name: 'Your library' })).toBeVisible({ timeout: 15_000 });
  await resetRoutes(page);
  const nav = page.getByRole('navigation', { name: 'Main navigation' });
  await nav.getByRole('link', { name: 'Search' }).click();
  await expect(page).toHaveURL(/\/search$/);
  await expect(page.locator('.vx-route')).toHaveCount(1);
  expect(await count(page)).toBe(0);

  // Back to a page that was leaving, then on again, without waiting: the
  // old page never stays over the new one (the 2026-12-19 stuck-page report).
  await page.goBack();
  await nav.getByRole('link', { name: 'Search' }).click();
  await page.goBack();
  await expect(page).toHaveURL(/\/library$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Your library' })).toBeVisible();
  await expect(page.locator('.vx-route')).toHaveCount(1);
  await expect(page.locator('.vx-route')).toHaveCSS('opacity', '1');
  expect(await routesMax(page)).toBe(1);
  expect(await count(page)).toBe(0);
});

test('moving inside one screen (a search query) keeps the page mounted', async ({ page, baseURL }) => {
  await seed(page, baseURL!);
  await page.goto('/search');
  const box = page.getByRole('searchbox').or(page.getByRole('combobox')).first();
  await expect(box).toBeVisible({ timeout: 15_000 });
  await page.evaluate(() => { (window as unknown as { __page: Element | null }).__page = document.querySelector('.vx-route'); });
  await box.fill('kesariya');
  await box.press('Enter');
  await expect(page).toHaveURL(/\/search\/kesariya/);
  expect(await page.evaluate(() => (window as unknown as { __page: Element | null }).__page?.isConnected)).toBe(true);
});

test('reduced motion: page changes are instant, never two pages at once', async ({ page, baseURL }) => {
  await seed(page, baseURL!, { reduce: true });
  await page.goto('/library');
  await expect(page.getByRole('heading', { level: 1, name: 'Your library' })).toBeVisible({ timeout: 15_000 });
  await resetRoutes(page);
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Search' }).click();
  await expect(page).toHaveURL(/\/search$/);
  await expect(page.locator('.vx-route')).toHaveCount(1);
  expect(await routesMax(page)).toBeLessThanOrEqual(1);
});

test('the mini player opens Now Playing', async ({ page, baseURL }) => {
  await seed(page, baseURL!, { track: true });
  await page.goto('/library');
  const open = page.getByRole('button', { name: 'Open full screen player' });
  await expect(open).toBeVisible({ timeout: 15_000 });
  await open.click();
  await expect(page).toHaveURL(/\/now-playing$/);
  await expect(page.getByRole('region', { name: 'Dotted player' })).toBeVisible();
});
