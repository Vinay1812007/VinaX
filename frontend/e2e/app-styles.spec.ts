/**
 * App styles (README.md › App styles): six looks, each in light and dark
 * (1.27: the Paper family of four, Aurora and Christmas).
 * Settings › Appearance › App style switches the look on the spot and it
 * survives a reload; every style passes the WCAG A/AA scan (colour contrast
 * included) on Home and Settings in both themes.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from './support/test';
import { latestNotesFingerprint } from '../src/constants/changelog';
import { TEMPLATE_OPTIONS } from '../src/constants/templates';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
test.use({ contextOptions: { reducedMotion: 'reduce' } });

async function seed(page: Page, theme: 'dark' | 'light', template: string) {
  await page.addInitScript(
    ([t, tpl, fp]) => {
      // Seeded once: a reload must show what the listener chose since.
      if (!sessionStorage.getItem('vx-e2e-seeded')) {
        sessionStorage.setItem('vx-e2e-seeded', '1');
        localStorage.setItem('vinax.settings.v1', JSON.stringify({ state: { theme: t, template: tpl, pinnedLanguages: ['telugu'] }, version: 9 }));
      }
      localStorage.setItem('vinax.onboarded.v1', 'true');
      localStorage.setItem('vinax.user-name', JSON.stringify('Tester'));
      localStorage.setItem('vinax.analytics-consent', 'false');
      localStorage.setItem('vinax.usage-sharing-default-on.v1', 'true');
      localStorage.setItem('vinax.last-seen-version', JSON.stringify(fp));
    },
    [theme, template, latestNotesFingerprint()] as const,
  );
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (!url.origin.startsWith('http://localhost')) return route.abort();
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: {} });
    return route.continue();
  });
}

test('Settings › Appearance › App style switches the look and keeps it', async ({ page }) => {
  await seed(page, 'dark', 'paper');
  await page.goto('/settings#appearance');
  const group = page.getByRole('radiogroup', { name: 'App style' });
  await expect(group).toBeVisible({ timeout: 15_000 });
  await expect(group.getByRole('radio')).toHaveCount(TEMPLATE_OPTIONS.length);
  await expect(group.getByRole('radio', { name: /Paper/ })).toHaveAttribute('aria-checked', 'true');
  await group.getByRole('radio', { name: /Indigo/ }).click();
  await expect(page.locator('html')).toHaveAttribute('data-template', 'paper-indigo');
  // The window canvas follows before the next paint too (the pre-paint script reads the setting).
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-template', 'paper-indigo');
  await expect(page.getByRole('radiogroup', { name: 'App style' }).getByRole('radio', { name: /Indigo/ })).toHaveAttribute('aria-checked', 'true');
});

for (const { id, label } of TEMPLATE_OPTIONS) {
  for (const theme of ['dark', 'light'] as const) {
    test(`${label} (${theme}) passes the accessibility scan on Home and Settings`, async ({ page }) => {
      await seed(page, theme, id);
      const problems: string[] = [];
      for (const path of ['/', '/settings']) {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({ timeout: 15_000 });
        await page.waitForLoadState('networkidle');
        await expect(page.locator('html')).toHaveAttribute('data-template', id);
        const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
        for (const v of results.violations) problems.push(`${path} ${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(', ')}`);
      }
      expect(problems).toEqual([]);
    });
  }
}
