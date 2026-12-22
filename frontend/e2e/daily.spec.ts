/**
 * Daily Puzzle (/daily): a shared result opens the puzzle itself for somebody
 * with no account, tries are kept over a reload, and the end shows the song.
 */
import { expect, test, type Page } from './support/test';

const signedOut = (page: Page) => page.addInitScript(() => localStorage.removeItem('vinax.account.v1'));

test('a shared link opens the puzzle signed out, and it can be played to the end', async ({ page }) => {
  await signedOut(page);
  // The static host adds the trailing slash.
  await page.goto('/daily/?lang=tamil');
  await expect(page.getByRole('heading', { level: 1, name: 'Daily Puzzle' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tamil', exact: true })).toHaveAttribute('aria-pressed', 'true');
  const box = page.getByRole('combobox', { name: 'Which song is it?' });
  await box.fill('a');
  await expect(page.getByRole('option')).toHaveCount(6);
  await page.keyboard.press('Escape');
  await box.fill('');
  await page.getByRole('button', { name: /^Skip/ }).click();
  await expect(page.locator('.vx-daily-tries [data-mark=skipped]')).toHaveCount(1);
  await page.reload();
  await expect(page.locator('.vx-daily-tries [data-mark=skipped]')).toHaveCount(1);
  for (let i = 0; i < 4; i += 1) await page.getByRole('button', { name: /^Skip/ }).click();
  await page.getByRole('button', { name: 'Give up' }).click();
  await expect(page.getByRole('heading', { name: 'Today’s song was' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Share result' })).toBeVisible();
  // Another language is another puzzle.
  await page.getByRole('button', { name: 'Hindi', exact: true }).click();
  await expect(page.locator('.vx-daily-tries [data-mark=now]')).toHaveCount(1);
});

test('Home leads to the puzzle', async ({ page }) => {
  await signedOut(page);
  await page.goto('/');
  await page.getByRole('link', { name: /Daily Puzzle #\d+/ }).click();
  await expect(page).toHaveURL(/\/daily\/?$/);
});
