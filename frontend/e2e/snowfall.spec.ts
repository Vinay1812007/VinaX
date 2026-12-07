/**
 * Snowfall (utils/snowfall.ts, Settings › Appearance › Snowfall): it falls
 * in the Christmas style only after the first tap (never before first
 * paint), stops the moment Snowfall is Off, and never runs with reduced motion.
 */
import { expect, test, type Page } from './support/test';
import { latestNotesFingerprint } from '../src/constants/changelog';

async function seed(page: Page, settings: Record<string, unknown>) {
  await page.addInitScript(
    ([s, fp]) => {
      if (!sessionStorage.getItem('vx-e2e-seeded')) {
        sessionStorage.setItem('vx-e2e-seeded', '1');
        localStorage.setItem('vinax.settings.v1', JSON.stringify({ state: { theme: 'dark', pinnedLanguages: ['telugu'], ...s }, version: 7 }));
      }
      localStorage.setItem('vinax.onboarded.v1', 'true');
      localStorage.setItem('vinax.user-name', JSON.stringify('Tester'));
      localStorage.setItem('vinax.analytics-consent', 'false');
      localStorage.setItem('vinax.usage-sharing-default-on.v1', 'true');
      localStorage.setItem('vinax.last-seen-version', JSON.stringify(fp));
    },
    [settings, latestNotesFingerprint()] as const,
  );
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (!url.origin.startsWith('http://localhost')) return route.abort();
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: {} });
    return route.continue();
  });
}

const snow = (page: Page) => page.locator('canvas[data-testid="snowfall"]');

test.describe('with motion', () => {
  test.use({ contextOptions: { reducedMotion: 'no-preference' } });

  test('falls in the Christmas style after the first tap, and stops when switched off', async ({ page }) => {
    await seed(page, { template: 'christmas' });
    await page.goto('/settings#appearance');
    await expect(page.locator('html')).toHaveAttribute('data-template', 'christmas');
    const row = page.getByRole('radiogroup', { name: 'Snowfall' });
    await expect(row).toBeVisible({ timeout: 15_000 });
    await page.waitForLoadState('load');
    // Not before the listener touches the page.
    await expect(snow(page)).toHaveCount(0);
    await page.keyboard.press('Shift');
    await expect(snow(page)).toHaveCount(1, { timeout: 10_000 });
    await expect(snow(page)).toHaveCSS('pointer-events', 'none');
    await row.getByRole('radio', { name: 'Off' }).click();
    await expect(snow(page)).toHaveCount(0);
    await row.getByRole('radio', { name: 'Every style' }).click();
    await expect(snow(page)).toHaveCount(1);
  });

  test('stays away in another style unless asked for everywhere', async ({ page }) => {
    await seed(page, { template: 'vinax' });
    await page.goto('/settings#appearance');
    await expect(page.getByRole('radiogroup', { name: 'Snowfall' })).toBeVisible({ timeout: 15_000 });
    await page.waitForLoadState('load');
    await page.keyboard.press('Shift');
    await page.waitForTimeout(1500);
    await expect(snow(page)).toHaveCount(0);
    await page.getByRole('radiogroup', { name: 'App style' }).getByRole('radio', { name: /Christmas/ }).click();
    await expect(snow(page)).toHaveCount(1, { timeout: 10_000 });
  });
});

test.describe('with reduced motion', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });

  test('never falls', async ({ page }) => {
    await seed(page, { template: 'christmas', snowfall: 'always' });
    await page.goto('/settings#appearance');
    await expect(page.getByRole('radiogroup', { name: 'Snowfall' })).toBeVisible({ timeout: 15_000 });
    await page.waitForLoadState('load');
    await page.keyboard.press('Shift');
    await page.waitForTimeout(1500);
    await expect(snow(page)).toHaveCount(0);
  });
});
