/**
 * The player's motion (styles/pages/player.css, components/SongCanvas.tsx,
 * 2026-12-15 liquid glass: the overlay's shared layout, drag to close, the
 * queue drawer's swipe). Checks what moves, when it moves, and that nothing
 * moves under reduced motion.
 */
import { expect, test, type Page } from './support/test';
import { latestNotesFingerprint } from '../src/constants/changelog';

const song = (base: string, i: number) => ({
  kind: 'song', id: `pm${i}`, title: `Motion song ${i}`, subtitle: `Artist ${i}`, artists: [{ id: `a${i}`, name: `Artist ${i}` }], album: { id: `al${i}`, name: `Album ${i}` },
  images: [{ quality: '500x500', url: `${base}/icons/icon-512.png?${i}` }], audio: [{ quality: '160kbps', url: `${base}/x.mp4` }],
  duration: 200, language: 'telugu', year: '2020', explicit: false, hasLyrics: false, playCount: 1,
});

async function seed(page: Page, baseURL: string, reduce = false) {
  const queue = [0, 1, 2, 3].map((i) => song(baseURL, i));
  await page.addInitScript(
    ([fp, q, r]) => {
      localStorage.setItem('vinax.settings.v1', JSON.stringify({ state: { theme: 'dark', pinnedLanguages: ['telugu'], reduceMotion: r, dottedPlayer: false }, version: 11 }));
      localStorage.setItem('vinax.onboarded.v1', 'true');
      localStorage.setItem('vinax.analytics-consent', 'true');
      localStorage.setItem('vinax.last-seen-version', JSON.stringify(fp));
      localStorage.setItem('vinax.player.v1', JSON.stringify({ state: { queue: q, index: 0, repeat: 'off', shuffle: false, volume: 1, muted: false, rate: 1 }, version: 1 }));
    },
    [latestNotesFingerprint(), queue, reduce] as const,
  );
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (!url.origin.startsWith('http://localhost') && !url.origin.startsWith('http://127.0.0.1')) return route.abort();
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: {} });
    return route.continue();
  });
}

// A row the Up next refill has just replaced reads empty styles, so a detached element answers null and every read is polled.
const anim = (page: Page, selector: string) => page.locator(selector).first().evaluate((el) => (el.isConnected ? getComputedStyle(el).animationName : null));

test('Now Playing: the cover eases in on a new song (not on open), panels cross-fade, Up next is a drawer', async ({ page, baseURL }) => {
  await seed(page, baseURL!);
  await page.goto('/now-playing');
  const art = page.locator('.vx-np-art-img');
  await expect(art).toBeVisible({ timeout: 15_000 });
  // Opening Now Playing: the shared-element move covers the cover, so no second animation.
  await expect(art).not.toHaveClass(/\bis-swap\b/);

  await page.getByRole('button', { name: 'Next' }).first().click();
  await expect(page.locator('.vx-np-art-img.is-swap')).toHaveCount(1);
  await expect.poll(() => anim(page, '.vx-np-art-img')).toBe('vx-art-in');
  await expect.poll(() => anim(page, '.vx-np-tabpanel')).toBe('vx-np-fade');

  // 2026-12-15 — Up next slides up as a drawer of its own.
  await page.getByRole('button', { name: 'Up next' }).click();
  const drawer = page.getByRole('dialog', { name: 'Up next' });
  await expect(drawer.getByRole('listitem').first()).toBeVisible();
});

test('Now Playing grows out of the player bar and shrinks back into it (shared layout)', async ({ page, baseURL }) => {
  await seed(page, baseURL!);
  await page.goto('/library');
  await expect(page.getByRole('button', { name: /Open full screen player/ })).toBeVisible({ timeout: 15_000 });
  // Motion's layout features arrive just after first paint (motion/features.ts); before that it opens without the morph.
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(1500);
  // Sample the cover's scale for a few frames after the tap: it starts at the thumbnail's size.
  const scales = await page.evaluate(async () => {
    (document.querySelector('.vx-pb-art') as HTMLElement).click();
    const out: number[] = [];
    for (let i = 0; i < 40 && out.length < 12; i++) {
      await new Promise((r) => requestAnimationFrame(r));
      const a = document.querySelector('.vx-np-art');
      if (a) out.push(new DOMMatrix(getComputedStyle(a).transform).a);
    }
    return out;
  });
  expect(Math.min(...scales)).toBeLessThan(0.5);
  await expect(page).toHaveURL(/\/now-playing$/);
  await expect.poll(() => page.locator('.vx-np-art').evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).a)).toBe(1);
  // The page it opened from is still there underneath, but out of reach.
  await expect(page.locator('.vx-frame')).toHaveAttribute('inert', '');
  await expect(page.locator('#main-content')).toHaveCount(1);
  await page.getByRole('button', { name: 'Close player' }).click();
  await expect(page).toHaveURL(/\/library$/);
  await expect(page.locator('.vx-pb')).toBeVisible();
  await expect(page.locator('.vx-np-layer')).toHaveCount(0);
});

test('Now Playing closes when dragged down from its top', async ({ page, baseURL }) => {
  await seed(page, baseURL!);
  await page.goto('/library');
  await page.getByRole('button', { name: /Open full screen player/ }).click({ timeout: 15_000 });
  const grab = page.locator('.vx-np-grab');
  await expect(grab).toBeVisible();
  const box = (await grab.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + 320, { steps: 12 });
  await page.mouse.up();
  await expect(page).toHaveURL(/\/library$/);
});

test('a song swiped left in the Up next drawer leaves the queue; the song playing stays', async ({ page, baseURL }) => {
  await seed(page, baseURL!);
  await page.goto('/now-playing');
  await page.getByRole('button', { name: 'Up next' }).click({ timeout: 15_000 });
  const drawer = page.getByRole('dialog', { name: 'Up next' });
  const row = drawer.locator('.vx-drawer-row', { hasText: 'Motion song 2' }).locator('.vx-drawer-slide');
  await expect(row).toBeVisible();
  const box = (await row.boundingBox())!;
  await page.mouse.move(box.x + box.width - 60, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 260, box.y + box.height / 2, { steps: 10 });
  await page.mouse.up();
  await expect(drawer.locator('.vx-drawer-row', { hasText: 'Motion song 2' })).toHaveCount(0);
  await expect(page.locator('.vx-np-title')).toContainText('Motion song 0');
});

test('Queue: rows arrive in a stagger', async ({ page, baseURL }) => {
  await seed(page, baseURL!);
  await page.goto('/queue');
  const row = page.locator('.vx-queue-list > li.vx-queue-row').first();
  await expect(row).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => anim(page, '.vx-queue-list > li.vx-queue-row')).toBe('vx-np-rise');
});

test('reduced motion: none of it moves', async ({ page, baseURL }) => {
  await seed(page, baseURL!, true);
  await page.goto('/now-playing');
  await expect(page.locator('.vx-np-art-img')).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Next' }).first().click();
  await expect(page.locator('.vx-np-art-img.is-swap')).toHaveCount(1);
  for (const sel of ['.vx-np-art-img', '.vx-np-tabpanel']) {
    await expect.poll(() => anim(page, sel), { message: sel }).toBe('none');
  }
  // Nothing can be dragged: Now Playing does not follow the pointer down.
  expect(await page.locator('.vx-np-grab').count()).toBe(1);
});
