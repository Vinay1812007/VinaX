/**
 * QA 2026-12-21 — fixes from the humanised QA run, as a signed-out visitor:
 * an unknown address is "Page not found" (it used to be the sign-in page),
 * and Radio, Flow, VinaX AI and Library open the in-app sign-in sheet worded
 * for the place instead of leaving the app for /login.
 */
import { expect, test, type Page } from './support/test';

async function browseAsGuest(page: Page): Promise<void> {
  await page.route('**/accounts.google.com/**', (r) => r.abort());
  await page.addInitScript(() => {
    try {
      localStorage.removeItem('vinax.account.v1');
      sessionStorage.setItem('vinax.guest-browse', '1');
    } catch {
      /* storage blocked */
    }
  });
}

test('signed out, an unknown address is Page not found, not the sign-in page', async ({ page }) => {
  await browseAsGuest(page);
  await page.goto('/this-page-does-not-exist-qa');
  await expect(page.getByText('Page not found')).toBeVisible();
  await expect(page).toHaveURL(/\/this-page-does-not-exist-qa$/);
  await expect(page.locator('main.vx-auth')).toHaveCount(0);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  // A personal page still asks to sign in.
  await page.goto('/library');
  await expect(page).toHaveURL(/\/login\?next=%2Flibrary/);
});

test('signed out, Radio in the sidebar opens the sign-in sheet and stays put', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await browseAsGuest(page);
  await page.goto('/discover');
  const nav = page.getByRole('navigation', { name: 'Main navigation' });
  await nav.getByRole('link', { name: 'Radio', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Sign in to start Radio' });
  await expect(sheet).toBeVisible();
  await expect(page).toHaveURL(/\/discover$/);
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toBeHidden();
  // Browse destinations still just open.
  await nav.getByRole('link', { name: 'Search', exact: true }).click();
  await expect(page).toHaveURL(/\/search$/);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
