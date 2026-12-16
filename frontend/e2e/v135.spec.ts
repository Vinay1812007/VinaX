/**
 * 1.35 — VinaX AI has no player bar, the old / 90s / wedding pages open, the
 * notification switch says what an iPhone needs, and the console previews
 * what the app will show before it is saved.
 */
import { test, expect } from './support/test';
import { mockConsole, signedIn, watchErrors } from './support/consoleMocks';

const SONG = (base: string) => ({
  kind: 'song', id: 'qa1', title: 'Song one', subtitle: 'Artist', artists: [{ id: 'a', name: 'Artist' }], album: null,
  images: [{ quality: '500x500', url: `${base}/icons/icon-512.png` }], audio: [{ quality: '160kbps', url: `${base}/x.mp4` }],
  duration: 200, language: 'telugu', year: '2020', explicit: false, hasLyrics: false, playCount: 1,
});

for (const size of [{ width: 390, height: 844 }, { width: 820, height: 1180 }, { width: 1366, height: 768 }]) {
  test(`VinaX AI has the whole height, with no player bar under it (${size.width}px)`, async ({ page, baseURL }) => {
    await page.setViewportSize(size);
    await page.addInitScript((song) => {
      localStorage.setItem('vinax.onboarded.v1', 'true');
      localStorage.setItem('vinax.player.v1', JSON.stringify({ state: { queue: [song], index: 0, repeat: 'off', shuffle: false, volume: 1, muted: false, rate: 1 }, version: 1 }));
    }, SONG(baseURL!));
    await page.route('**/*', (r) => {
      const u = new URL(r.request().url());
      if (!u.origin.startsWith('http://localhost')) return r.abort();
      return u.pathname.startsWith('/api/') ? r.fulfill({ json: {} }) : r.continue();
    });
    await page.goto('/library');
    const bar = page.locator('.np-mini, .vx-pb');
    await expect(bar.filter({ visible: true }).first()).toBeVisible();
    await page.goto('/vinaxai');
    await expect(page.locator('main')).toBeVisible();
    await expect(bar.filter({ visible: true })).toHaveCount(0);
  });
}

test('the old, 90s and wedding pages are worded the way people search', async ({ page }) => {
  for (const [path, h1] of [['/telugu-old-songs', 'Old Telugu Songs'], ['/hindi-90s-songs', '90s Hindi Songs'], ['/tamil-wedding-songs', 'Tamil Wedding Songs']]) {
    const html = await (await page.request.get(path)).text();
    expect(html).toContain(`<h1>${h1}</h1>`);
    expect(html).toContain('/icons/share-card.png');
  }
});

test('the console previews Home, updates, VinaX AI and notifications before they are saved', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  const errors = watchErrors(page);
  await mockConsole(page);
  await signedIn(page);

  await page.goto('/admin/#/app-settings/home-screen');
  const layout = page.locator('#setting-home-layout');
  await expect(layout.locator('.pv-home li')).toHaveCount(12);
  await layout.getByRole('switch', { name: 'Show Charts' }).or(layout.getByRole('checkbox', { name: 'Show Charts' })).first().click({ force: true });
  await expect(layout.locator('.pv-home li')).toHaveCount(11);
  await expect(layout.locator('.pv-home')).not.toContainText('Charts');

  await page.goto('/admin/#/app-settings/updates');
  await page.getByRole('button', { name: 'Leave without saving' }).click();
  await expect(page.locator('#setting-min-version .phone')).toBeVisible();
  await page.goto('/admin/#/app-settings/features');
  await expect(page.locator('#setting-flags .phone')).toContainText('Listen Together');
  await expect(page.locator('#setting-vinax-ai .phone')).toContainText('VinaX AI');
  await page.goto('/admin/#/app-settings/search');
  await expect(page.locator('#setting-search-synonyms .phone')).toBeVisible();

  await page.goto('/admin/#/send-notification');
  const preview = page.locator('.np-preview');
  await preview.getByRole('radio', { name: 'Android' }).click();
  await expect(preview.locator('.np-card.is-android')).toBeVisible();
  await preview.getByRole('radio', { name: 'Computer' }).click();
  await expect(preview.locator('.np-desk')).toBeVisible();
  expect(errors).toEqual([]);
});
