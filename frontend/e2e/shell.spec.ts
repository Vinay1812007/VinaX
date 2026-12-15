/**
 * The shell (README.md › Design system › Shell) drives the real app: the
 * sidebar folds and remembers it, Your Library filters and finds, the player
 * bar's controls move the player's own state and stay while pages change,
 * and its switches open the Now playing panel and the queue.
 */
import { test, expect, type Page } from './support/test';
import { latestNotesFingerprint } from '../src/constants/changelog';

const song = (base: string, n: number) => ({
  kind: 'song', id: `sh${n}`, title: `Shell song ${n}`, subtitle: 'Shell Artist', artists: [{ id: 'sa1', name: 'Shell Artist' }], album: { id: 'sal', name: 'Shell Album' },
  images: [{ quality: '500x500', url: `${base}/icons/icon-512.png` }], audio: [{ quality: '160kbps', url: `${base}/x.mp4` }],
  duration: 200, language: 'telugu', year: '2024', explicit: false, hasLyrics: false, playCount: 1,
});

async function seed(page: Page, base: string, theme: 'dark' | 'light' = 'dark'): Promise<void> {
  const songs = [1, 2, 3, 4].map((n) => song(base, n));
  await page.addInitScript(([fp, queue, theme]) => {
    const put = (k: string, v: unknown) => { if (localStorage.getItem(k) === null) localStorage.setItem(k, JSON.stringify(v)); };
    put('vinax.settings.v1', { state: { theme, pinnedLanguages: ['telugu'] }, version: 7 });
    put('vinax.onboarded.v1', true);
    put('vinax.analytics-consent', false);
    put('vinax.usage-sharing-default-on.v1', true);
    put('vinax.last-seen-version', fp);
    put('vinax.player.v1', { state: { queue, index: 0, repeat: 'off', shuffle: false, volume: 0.5, muted: false, rate: 1 }, version: 1 });
    put('vinax.library.v1', { state: { favorites: [], later: [], hiddenSongIds: [], hiddenArtists: [], trash: [], collections: [{ id: 'c1', name: 'Night Drive', createdAt: 1, songs: queue }], saved: [{ id: 'al1', kind: 'album', title: 'Saved Album', subtitle: 'Someone', image: null, savedAt: 2 }] }, version: 0 });
  }, [latestNotesFingerprint(), songs, theme] as const);
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (!url.origin.startsWith('http://localhost')) return route.abort();
    if (url.pathname.startsWith('/api/cat/')) return route.fulfill({ json: { data: { results: [] } } });
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: {} });
    return route.continue();
  });
}
const player = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('vinax.player.v1')!).state as { index: number; shuffle: boolean; repeat: string; volume: number; muted: boolean });

test('the sidebar folds to a rail and stays folded; Your Library filters and finds', async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await seed(page, baseURL!);
  await page.goto('/settings');
  const side = page.getByRole('complementary', { name: 'Sidebar' });
  await expect(side.getByRole('link', { name: /Night Drive/ })).toBeVisible();
  await side.getByRole('button', { name: 'Albums' }).click();
  await expect(side.getByRole('link', { name: /Saved Album/ })).toBeVisible();
  await expect(side.getByRole('link', { name: /Night Drive/ })).toHaveCount(0);
  await side.getByRole('button', { name: 'Show everything' }).click();
  await side.getByRole('button', { name: 'Search in Your Library' }).click();
  await side.getByRole('textbox', { name: 'Search in Your Library' }).fill('night');
  await expect(side.getByRole('link', { name: /Saved Album/ })).toHaveCount(0);
  await expect(side.getByRole('link', { name: /Night Drive/ })).toBeVisible();

  await side.getByRole('button', { name: 'Collapse the sidebar' }).click();
  await expect.poll(async () => (await side.boundingBox())!.width).toBeLessThan(80);
  // Folded, every destination and list still has its name.
  await expect(side.getByRole('link', { name: 'Radio' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Expand the sidebar' })).toBeVisible();
});

test('the player bar drives the player and stays while pages change', async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await seed(page, baseURL!);
  await page.goto('/settings');
  const bar = page.locator('.vx-pb');
  await expect(bar.getByText('Shell song 1')).toBeVisible();
  // Nothing has loaded yet: the song's own length, not 0:00.
  await expect(bar.getByText('3:20')).toBeVisible();
  await bar.getByRole('button', { name: 'Shuffle off' }).click();
  await expect(bar.getByRole('button', { name: 'Shuffle on' })).toHaveAttribute('aria-pressed', 'true');
  await bar.getByRole('button', { name: 'Repeat: off' }).click();
  await expect(bar.getByRole('button', { name: 'Repeat: all' })).toBeVisible();
  await bar.getByRole('slider', { name: 'Volume' }).fill('0.25');
  await bar.getByRole('button', { name: 'Mute' }).click();
  await expect(bar.getByRole('button', { name: 'Unmute' })).toBeVisible();
  await expect.poll(() => player(page)).toMatchObject({ shuffle: true, repeat: 'all', volume: 0.25, muted: true });
  await bar.getByRole('button', { name: 'Next', exact: true }).click();
  await expect.poll(async () => (await player(page)).index).toBe(1);

  // The same bar, not a new one, on the next page.
  await bar.evaluate((el) => el.setAttribute('data-same', '1'));
  await page.getByRole('complementary', { name: 'Sidebar' }).getByRole('link', { name: 'Podcasts' }).click();
  await expect(page).toHaveURL(/\/podcasts$/);
  await expect(page.locator('.vx-pb[data-same="1"]')).toBeVisible();
});

test('the switches open the Now playing panel and the queue, and a row there jumps to its song', async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await seed(page, baseURL!);
  await page.goto('/settings');
  const bar = page.locator('.vx-pb');
  await bar.getByRole('button', { name: 'Now playing view' }).click();
  const now = page.getByRole('complementary', { name: 'Now playing' });
  await expect(now.getByRole('link', { name: 'Shell Artist' }).first()).toBeVisible();
  await bar.getByRole('button', { name: 'Queue' }).click();
  const queue = page.getByRole('complementary', { name: 'Queue' });
  await queue.getByRole('button', { name: /Shell song 3/ }).click();
  await expect(bar.getByText('Shell song 3')).toBeVisible();
  await queue.getByRole('button', { name: 'Close the queue' }).click();
  await expect(queue).toHaveCount(0);
});

/* The light theme's card fill once covered the lyrics card's: white words on pale grey. */
test('the lyrics card keeps a dark ground under its white words in the light theme, on any cover', async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await seed(page, baseURL!, 'light');
  await page.goto('/settings');
  await page.locator('.vx-pb').getByRole('button', { name: 'Now playing view' }).click();
  await expect(page.locator('html')).toHaveClass(/light/);
  const look = await page.locator('.vx-now-panel').evaluate((panel) => {
    const card = document.createElement('a');
    card.className = 'vx-now-card is-lyrics';
    panel.append(card);
    const s = getComputedStyle(card);
    return { shade: s.backgroundImage, ground: s.backgroundColor, color: s.color, art: `rgb(${getComputedStyle(card).getPropertyValue('--art').trim().split(/\s+/).join(', ')})` };
  });
  expect(look.shade).toContain('rgba(0, 0, 0, 0.6)');
  expect(look.ground).toBe(look.art);
  expect(look.color).toBe('rgb(255, 255, 255)');
});
