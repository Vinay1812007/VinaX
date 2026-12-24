/**
 * 1.35 — the old / 90s / wedding pages open, and the console previews
 * what the app will show before it is saved.
 */
import { test, expect } from './support/test';
import { mockConsole, signedIn, watchErrors } from './support/consoleMocks';

test('the old, 90s and wedding pages are worded the way people search', async ({ page }) => {
  for (const [path, h1] of [['/telugu-old-songs', 'Old Telugu Songs'], ['/hindi-90s-songs', '90s Hindi Songs'], ['/tamil-wedding-songs', 'Tamil Wedding Songs']]) {
    const html = await (await page.request.get(path)).text();
    expect(html).toContain(`<h1>${h1}</h1>`);
    expect(html).toContain('/icons/share-card.png');
  }
});

test('the console previews Home, updates and notifications before they are saved', async ({ page }) => {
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
