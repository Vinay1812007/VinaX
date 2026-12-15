/**
 * The dotted player (Player tools › Dotted player): chosen once, kept, and
 * driving VinaX's own player: its dots are the scrubber, its buttons the
 * transport. Real audio (a silent wav), so the clock really moves.
 */
import { AxeBuilder } from '@axe-core/playwright';
import { test, expect, type Page } from './support/test';
import { latestNotesFingerprint } from '../src/constants/changelog';

const SECONDS = 60;
const WAV = (() => {
  const rate = 8000, size = rate * SECONDS;
  const b = Buffer.alloc(44 + size, 128);
  b.write('RIFF', 0); b.writeUInt32LE(36 + size, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate, 28);
  b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(size, 40);
  return b;
})();

async function open(page: Page, base: string, theme: 'dark' | 'light' = 'dark') {
  const songs = [1, 2, 3].map((n) => ({
    kind: 'song', id: `dp${n}`, title: `Dotted song ${n}`, subtitle: 'Dotted Artist', artists: [{ id: 'da1', name: 'Dotted Artist' }], album: { id: 'dal', name: 'Dotted Album' },
    images: [{ quality: '500x500', url: `${base}/icons/icon-512.png` }], audio: [{ quality: '160kbps', url: `${base}/t-${n}.wav` }],
    duration: SECONDS, language: 'telugu', year: '2024', explicit: false, hasLyrics: false, playCount: 1,
  }));
  await page.addInitScript(([fp, queue, look]) => {
    const put = (k: string, v: unknown) => { if (localStorage.getItem(k) === null) localStorage.setItem(k, JSON.stringify(v)); };
    put('vinax.settings.v1', { state: { theme: look, pinnedLanguages: ['telugu'], autoplay: false }, version: 7 });
    put('vinax.onboarded.v1', true);
    put('vinax.analytics-consent', false);
    put('vinax.usage-sharing-default-on.v1', true);
    put('vinax.last-seen-version', fp);
    put('vinax.player.v1', { state: { queue, index: 0, repeat: 'off', shuffle: false, volume: 0.5, muted: false, rate: 1 }, version: 1 });
  }, [latestNotesFingerprint(), songs, theme] as const);
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (!url.origin.startsWith('http://localhost')) return route.abort();
    if (url.pathname.endsWith('.wav')) {
      const m = /bytes=(\d+)-(\d*)/.exec(route.request().headers()['range'] ?? '');
      if (!m) return route.fulfill({ body: WAV, contentType: 'audio/wav', headers: { 'accept-ranges': 'bytes' } });
      const from = Number(m[1]);
      const to = m[2] ? Math.min(Number(m[2]), WAV.length - 1) : WAV.length - 1;
      return route.fulfill({ status: 206, body: WAV.subarray(from, to + 1), contentType: 'audio/wav', headers: { 'accept-ranges': 'bytes', 'content-range': `bytes ${from}-${to}/${WAV.length}` } });
    }
    if (url.pathname.startsWith('/api/cat/')) return route.fulfill({ json: { data: { results: [] } } });
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: {} });
    return route.continue();
  });
  await page.goto('/now-playing');
}
const card = (page: Page) => page.getByRole('region', { name: 'Dotted player' });
const turnOn = async (page: Page) => {
  await page.getByRole('button', { name: 'Player tools' }).click();
  await page.getByRole('button', { name: 'Dotted player off' }).click();
  await expect(card(page)).toBeVisible();
};
const at = async (page: Page) => Number(await card(page).getByRole('slider', { name: 'Seek' }).getAttribute('aria-valuenow'));

test('turned on in Player tools, it plays, seeks and skips on VinaX’s own player, and stays chosen', async ({ page, baseURL }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1366, height: 768 });
  await open(page, baseURL!);
  await expect(page.locator('.vx-np-art')).toBeVisible();
  await turnOn(page);
  // It takes the place of the cover and the deck: one play button, one scrubber.
  await expect(page.locator('.vx-np-art')).toHaveCount(0);
  await expect(page.getByRole('slider', { name: 'Seek' })).toHaveCount(1);

  await card(page).getByRole('button', { name: 'Play', exact: true }).click();
  await expect(card(page).getByRole('button', { name: 'Pause' })).toBeVisible();
  await expect.poll(() => at(page)).toBeGreaterThan(0);

  // The line of dots is the scrubber, for the pointer and the keyboard.
  const seek = card(page).getByRole('slider', { name: 'Seek' });
  const box = (await seek.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height - 6);
  await expect.poll(() => at(page)).toBeGreaterThanOrEqual(28);
  expect(await at(page)).toBeLessThan(40);
  await seek.press('Home');
  await expect.poll(() => at(page)).toBeLessThan(5);

  await card(page).getByRole('button', { name: 'Next' }).click();
  await expect(card(page).getByRole('heading', { name: 'Dotted song 2' })).toBeVisible();
  await card(page).getByRole('button', { name: 'Pause' }).click();
  await expect(card(page).getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  // Shuffle and repeat stay in reach.
  await page.getByRole('button', { name: 'Repeat: off' }).click();
  await expect(page.getByRole('button', { name: 'Repeat: all' })).toBeVisible();

  await page.reload();
  await expect(card(page)).toBeVisible();
  await page.getByRole('button', { name: 'Player tools' }).click();
  await page.getByRole('button', { name: 'Dotted player on' }).click();
  await expect(page.locator('.vx-np-art')).toBeVisible();
  expect(errors).toEqual([]);
});

for (const theme of ['dark', 'light'] as const) {
  test(`on a small phone it fits, and has no WCAG A/AA violations (${theme})`, async ({ page, baseURL }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 360, height: 740 });
    await open(page, baseURL!, theme);
    await turnOn(page);
    const box = (await card(page).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(360);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    const { violations } = await new AxeBuilder({ page }).include('.vx-np-main').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([]);
  });
}
