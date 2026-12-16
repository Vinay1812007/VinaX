/**
 * The look (README.md › The look): one, "Liquid glass", in light and dark.
 * There is no style picker and no snow; a device that had a retired style
 * opens in the look; and the pages a listener lives in pass the WCAG A/AA
 * scan (colour contrast included) in both themes.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from './support/test';
import { latestNotesFingerprint } from '../src/constants/changelog';
import { CANVAS, LOOK } from '../src/utils/theme';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
test.use({ contextOptions: { reducedMotion: 'reduce' } });

const song = (n: number) => ({
  kind: 'song', id: `s${n}`, title: `Song ${n}`, subtitle: `Singer ${n}`, artists: [{ id: `a${n}`, name: `Singer ${n}` }], album: { id: 'al', name: 'Album' },
  images: [{ quality: '500x500', url: '/icons/icon-512.png' }], audio: [{ quality: '160kbps', url: '/x.mp4' }],
  duration: 200, language: 'telugu', year: '2024', explicit: false, hasLyrics: false, playCount: 1,
});

async function seed(page: Page, state: Record<string, unknown>) {
  await page.addInitScript(
    ([settings, queue, fp]) => {
      localStorage.setItem('vinax.settings.v1', JSON.stringify({ state: { pinnedLanguages: ['telugu'], ...(settings as object) }, version: 'dottedPlayer' in (settings as object) ? 11 : 9 }));
      localStorage.setItem('vinax.onboarded.v1', 'true');
      localStorage.setItem('vinax.user-name', JSON.stringify('Tester'));
      localStorage.setItem('vinax.analytics-consent', 'false');
      localStorage.setItem('vinax.usage-sharing-default-on.v1', 'true');
      localStorage.setItem('vinax.last-seen-version', JSON.stringify(fp));
      localStorage.setItem('vinax.player.v1', JSON.stringify({ state: { queue, index: 0, repeat: 'off', shuffle: true, volume: 1, muted: false, rate: 1 }, version: 1 }));
    },
    [state, [1, 2, 3].map(song), latestNotesFingerprint()] as const,
  );
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (!url.origin.startsWith('http://localhost')) return route.abort();
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: {} });
    return route.continue();
  });
}

test('a device on a retired style opens in the look, and Settings offers only the theme', async ({ page }) => {
  await seed(page, { theme: 'dark', template: 'paper-moss', snowfall: 'always' });
  await page.goto('/settings#appearance');
  await expect(page.getByRole('radiogroup', { name: 'Theme' })).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('html')).toHaveAttribute('data-template', LOOK);
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', CANVAS.dark);
  await expect(page.getByText('App style')).toHaveCount(0);
  await expect(page.getByText('Snowfall')).toHaveCount(0);
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('vinax.settings.v1') ?? '{}').state as Record<string, unknown>);
  expect(Object.keys(stored)).not.toContain('template');
});

test('with the dotted player off, Now Playing is the liquid player: a waveform scrubber, and its keys drive the app’s player', async ({ page }) => {
  await seed(page, { theme: 'dark', dottedPlayer: false });
  await page.goto('/now-playing');
  const deck = page.locator('.vx-np-deck');
  await expect(deck.getByRole('button', { name: 'Play', exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(deck.getByRole('slider', { name: 'Seek' })).toBeVisible();
  // The waveform: the same shape for the same song, bars drawn by transform.
  expect(await deck.locator('.vx-scrub-bars.is-rest > i').count()).toBe(56);
  await expect(deck.getByRole('heading', { level: 1 })).toContainText('Song 1');
  await deck.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(deck.getByRole('heading', { level: 1 })).toContainText(/Song [23]/);
  // Nothing in the deck brings its own sound.
  expect(await page.evaluate(() => document.querySelectorAll('.vx-np-deck audio').length)).toBe(0);
});

for (const theme of ['dark', 'light'] as const) {
  test(`${theme}: the main pages pass the accessibility scan`, async ({ page }) => {
    test.setTimeout(180_000);
    await seed(page, { theme });
    const problems: string[] = [];
    for (const path of ['/', '/search', '/library', '/queue', '/now-playing', '/settings', '/discover', '/radio', '/together']) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({ timeout: 15_000 });
      await page.waitForLoadState('networkidle');
      const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
      for (const v of results.violations) problems.push(`${path} ${v.id}: ${v.nodes.slice(0, 4).map((n) => `${n.target.join(' ')} ${(n.any[0]?.data as { contrastRatio?: number } | null)?.contrastRatio ?? ''}`).join(', ')}`);
    }
    expect(problems).toEqual([]);
  });
}
