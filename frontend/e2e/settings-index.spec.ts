/**
 * 1.27 — Settings lays itself out by the PAGE's width, and so does its
 * section index. On a wide window with the right panel open the page is
 * narrower than the two-column layout needs: the side index used to be
 * rendered into the one-column page (a blank block, the index, then the
 * title underneath). Now the row of sections shows there, and the side
 * index only beside a two-column page.
 */
import { expect, test, type Page } from './support/test';
import { latestNotesFingerprint } from '../src/constants/changelog';

async function open(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await page.addInitScript((fp) => {
    localStorage.setItem('vinax.onboarded.v1', 'true');
    localStorage.setItem('vinax.last-seen-version', JSON.stringify(fp));
  }, latestNotesFingerprint());
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (!url.origin.startsWith('http://localhost')) return route.abort();
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: {} });
    return route.continue();
  });
  await page.goto('/settings');
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible({ timeout: 15_000 });
}

/** The page container's width, as the stylesheet's `@container page` sees it. */
const pageWidth = (page: Page) => page.locator('.vx-settings').evaluate((el) => (el.parentElement as HTMLElement).getBoundingClientRect().width);

test('a one-column Settings page shows the row of sections, with the title on top', async ({ page }) => {
  // 1240px: a computer's frame (sidebar and window bar) but a page too narrow for two columns.
  await open(page, 1240, 860);
  expect(await pageWidth(page)).toBeGreaterThan(600);
  const title = await page.getByRole('heading', { level: 1, name: 'Settings' }).boundingBox();
  const first = await page.getByRole('heading', { level: 2, name: 'Profile' }).boundingBox();
  const twoColumn = await page.locator('.vx-settings').evaluate((el) => getComputedStyle(el).display === 'grid');
  const side = page.locator('.vx-set-index');
  const row = page.locator('.vx-set-jump');
  if (twoColumn) {
    await expect(side).toBeVisible();
    await expect(row).toBeHidden();
  } else {
    await expect(row).toBeVisible();
    await expect(side).toBeHidden();
  }
  // Either way: exactly one index, and the title leads the page.
  expect(title && first && title.y < first.y).toBe(true);
  expect(title!.y).toBeLessThan(260);
});

test('a two-column Settings page shows the side index and no row', async ({ page }) => {
  await open(page, 1920, 1080);
  await expect.poll(() => page.locator('.vx-settings').evaluate((el) => getComputedStyle(el).display)).toBe('grid');
  await expect(page.locator('.vx-set-index')).toBeVisible();
  await expect(page.locator('.vx-set-jump')).toBeHidden();
  const title = await page.getByRole('heading', { level: 1, name: 'Settings' }).boundingBox();
  expect(title!.y).toBeLessThan(260);
});

test('the reported case: a large window with the Now playing panel open', async ({ page }) => {
  await open(page, 1440, 900);
  const title = await page.getByRole('heading', { level: 1, name: 'Settings' }).boundingBox();
  expect(title!.y).toBeLessThan(260);
  const shown = [await page.locator('.vx-set-index').isVisible(), await page.locator('.vx-set-jump').isVisible()];
  expect(shown.filter(Boolean)).toHaveLength(1);
});
