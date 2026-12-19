import { test, expect, type Page } from './support/test';
import { latestNotesFingerprint } from '../src/constants/changelog';

/**
 * VinaX Recap: the Home card in season (the clock is fixed to 10 Dec 2026),
 * the full-screen story at /recap/2026 driven by keys, taps and its own
 * timer, the summary's Play and Share, hiding the card for the year, the
 * empty state, a phone in light mode with reduced motion — and no AI or
 * personal-engine call anywhere (the music side has no AI).
 */
interface Song {
  kind: 'song'; id: string; title: string; subtitle: string; artists: { id: string; name: string }[];
  album: { id: string; name: string }; images: { quality: string; url: string }[]; audio: { quality: string; url: string }[];
  duration: number; language: string; year: string; explicit: boolean; hasLyrics: boolean; playCount: number;
}
const mk = (base: string, i: number): Song => ({
  kind: 'song', id: `r${i}`, title: `Song ${i}`, subtitle: `Artist ${i % 5}`, artists: [{ id: `a${i % 5}`, name: `Artist ${i % 5}` }],
  album: { id: 'al1', name: 'Album One' }, images: [{ quality: '500x500', url: `${base}/icons/icon.svg` }], audio: [{ quality: '160kbps', url: `${base}/x.mp4` }],
  duration: 200, language: i % 3 === 0 ? 'hindi' : 'telugu', year: '2024', explicit: false, hasLyrics: false, playCount: 5,
});

const NOW = new Date('2026-12-10T12:00:00+05:30');

async function setup(page: Page, baseURL: string, o: { plays: number; theme: 'dark' | 'light' }): Promise<string[]> {
  const songs = Array.from({ length: 10 }, (_, i) => mk(baseURL, i));
  // Song 0 every fourth play: the clear favourite. Spread over the year, newest first.
  const entries = Array.from({ length: o.plays }, (_, i) => ({
    song: i % 4 === 0 ? songs[0] : songs[(i % 9) + 1],
    ts: new Date(2026, i % 12, 1 + (i % 27), 8 + (i % 14)).getTime(),
    completed: true,
  })).sort((a, b) => b.ts - a.ts);
  await page.clock.setFixedTime(NOW);
  await page.addInitScript(
    ({ entries, theme, fp }) => {
      if (localStorage.getItem('recap-seeded')) return;
      localStorage.setItem('recap-seeded', '1');
      localStorage.setItem('vinax.settings.v1', JSON.stringify({ state: { theme, pinnedLanguages: ['telugu'] }, version: 3 }));
      localStorage.setItem('vinax.history.v1', JSON.stringify({ state: { entries }, version: 0 }));
      localStorage.setItem('vinax.onboarded.v1', 'true');
      localStorage.setItem('vinax.user-name', JSON.stringify('Tester'));
      localStorage.setItem('vinax.user-handle', JSON.stringify('tester'));
      localStorage.setItem('vinax.analytics-consent', 'false');
      localStorage.setItem('vinax.last-seen-version', JSON.stringify(fp));
    },
    { entries, theme: o.theme, fp: latestNotesFingerprint() },
  );
  // No OS share sheet in the test browser: Share saves the picture instead.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true });
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
  });
  const aiCalls: string[] = [];
  page.on('request', (r) => {
    const p = new URL(r.url()).pathname;
    if (p.startsWith('/api/ai/') || p.startsWith('/api/personal/') || p === '/api/vinaxai') aiCalls.push(p);
  });
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (!url.origin.startsWith('http://localhost')) return route.abort();
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: {} });
    return route.continue();
  });
  return aiCalls;
}

const story = (page: Page) => page.getByRole('dialog', { name: 'VinaX Recap 2026' });
const screen = (page: Page) => story(page).locator('[aria-roledescription="slide"]');
/** How many screens the story has, from the first screen's "1 of N". */
const screens = async (page: Page) => Number(/ of (\d+)/.exec((await screen(page).getAttribute('aria-label')) ?? '')?.[1] ?? 0);

test('Home card opens the recap; keys, the timer, pause, Play, Share and Close all work', async ({ page, baseURL }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const aiCalls = await setup(page, baseURL!, { plays: 60, theme: 'dark' });

  await page.goto('/');
  const card = page.getByRole('link', { name: /Your VinaX Recap 2026 is here/ });
  await expect(card).toBeVisible({ timeout: 15_000 });
  await card.click();
  await expect(page).toHaveURL(/\/recap\/2026$/);
  await expect(story(page)).toBeVisible();
  await expect(screen(page)).toHaveAttribute('aria-label', /^1 of \d+: VinaX Recap 2026$/);
  await expect(screen(page)).toContainText('so far');

  // It moves on by itself…
  await expect(screen(page)).toContainText('minutes of music', { timeout: 20_000 });
  // …and holds still while paused.
  await page.getByRole('button', { name: 'Pause the recap' }).click();
  await expect(page.getByRole('button', { name: 'Resume the recap' })).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(8_000);
  await expect(screen(page)).toContainText('minutes of music');
  await expect(screen(page)).toContainText('60 plays');

  // Arrow keys walk the screens.
  await page.keyboard.press('ArrowRight');
  await expect(screen(page)).toContainText('Your first song of 2026');
  await expect(screen(page)).toContainText('Song 0');
  await page.keyboard.press('ArrowRight');
  await expect(screen(page)).toContainText('Your top songs');
  await expect(screen(page).locator('li').first()).toContainText('Song 0');
  await expect(screen(page).locator('li').first()).toContainText('15 plays');
  // 1.35.9 — number one gets a screen of its own, Wrapped style.
  await page.keyboard.press('ArrowRight');
  await expect(screen(page)).toContainText('Your song of 2026');
  await expect(screen(page)).toContainText('You played it 15 times');
  await expect(story(page).locator('.vxr-stage')).toHaveAttribute('data-palette', 'orange');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(screen(page)).toContainText('Your first song of 2026');

  // The last screen is the summary.
  await page.keyboard.press('End');
  await expect(screen(page)).toContainText('Your 2026 at a glance');
  await expect(screen(page)).toContainText('Hindi');

  await page.getByRole('button', { name: 'Play my top songs' }).click();
  await expect(page.getByText(/Playing your top 10 songs of 2026/)).toBeVisible();

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Share' }).click();
  expect((await download).suggestedFilename()).toBe('vinax-recap-2026.png');

  // 1.35.9 — Save as playlist, as YouTube Music keeps its Recap.
  await page.getByRole('button', { name: 'Save as playlist' }).click();
  await expect(page.getByText('Saved “VinaX Recap 2026” to your library')).toBeVisible();

  // Escape closes, back to Home.
  await page.keyboard.press('Escape');
  await expect(story(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/$/);

  // Hidden for the year, also after a reload.
  await page.getByRole('button', { name: 'Hide the Recap 2026 card' }).click();
  await expect(card).toHaveCount(0);
  await page.reload();
  await expect(page.locator('.vx-home')).toBeVisible();
  await expect(card).toHaveCount(0);

  expect(aiCalls).toEqual([]);
  expect(errors).toEqual([]);
});

/** Where a cover stands on screen, rounded. */
const coverAt = (page: Page, i: number) => page.locator('[data-hero-card]').nth(i).evaluate((el) => {
  const r = el.getBoundingClientRect();
  return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
});

test('the opening: covers close into a ring, a wheel takes over and holds the clock, a click on a cover goes on', async ({ page, baseURL }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await setup(page, baseURL!, { plays: 60, theme: 'dark' });
  await page.goto('/recap/2026');
  const pause = page.getByRole('button', { name: 'Pause the recap' });
  const resume = page.getByRole('button', { name: 'Resume the recap' });

  // The ring: the first cover above the year, the seventh of twelve below it.
  const year = story(page).getByRole('heading', { name: '2026' });
  await expect.poll(async () => {
    const [a, b, y] = [await coverAt(page, 0), await coverAt(page, 6), await year.boundingBox()];
    return !!y && Math.abs(a.x - b.x) < 6 && a.y < y.y && b.y > y.y + y.height;
  }, { timeout: 8_000 }).toBe(true);

  // The wheel opens the arc and the clock waits.
  await page.mouse.move(640, 450);
  await page.mouse.wheel(0, 1200);
  await expect(resume).toBeVisible();
  await expect(story(page).getByText('Your year in covers')).toBeVisible();
  await page.waitForTimeout(13_000);
  await expect(screen(page)).toHaveAttribute('aria-label', /^1 of /);
  // At the last cover it runs on.
  await page.mouse.wheel(0, 3000);
  await expect(pause).toBeVisible();

  // A cover is under the mouse now: clicking it goes on, like a tap anywhere.
  await page.waitForTimeout(1_500);
  const c = await coverAt(page, 11);
  expect(await page.evaluate(({ x, y }) => !!document.elementFromPoint(x, y)?.closest('[data-hero-card]'), c)).toBe(true);
  await page.mouse.click(c.x, c.y);
  await expect(screen(page)).toContainText('minutes of music');
  await expect(pause).toBeVisible();
  expect(errors).toEqual([]);
});

test('the opening on a touch screen: a drag moves it without turning the page', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await setup(page, baseURL!, { plays: 60, theme: 'dark' });
  await page.goto('/recap/2026');
  await expect(screen(page)).toHaveAttribute('aria-label', /^1 of /);
  const cdp = await context.newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', y?: number) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: y === undefined ? [] : [{ x: 250, y }] });
  await touch('touchStart', 700);
  for (let y = 680; y >= 300; y -= 20) await touch('touchMove', y);
  await touch('touchEnd');
  await expect(page.getByRole('button', { name: 'Resume the recap' })).toBeVisible();
  await expect(story(page).getByText('Your year in covers')).toBeVisible();
  await expect(screen(page)).toHaveAttribute('aria-label', /^1 of /);
  await page.touchscreen.tap(330, 300);
  await expect(screen(page)).toContainText('minutes of music');
  await context.close();
});

/** Every piece of the screen: where it is drawn and how visible it is. */
const pieces = (page: Page) => screen(page).evaluate((el) => [...el.querySelectorAll('*')].map((n) => {
  const s = getComputedStyle(n);
  return `${s.transform}|${s.opacity}`;
}));

test('every screen moves, not only the opening', async ({ page, baseURL }) => {
  await setup(page, baseURL!, { plays: 60, theme: 'dark' });
  await page.goto('/recap/2026');
  // Paused, so a slow machine cannot be overtaken by the story's own timer. Screens still make their entrance.
  await page.getByRole('button', { name: 'Pause the recap' }).click();
  await expect(screen(page)).toHaveAttribute('aria-label', /^1 of \d+/);
  const total = await screens(page);
  // 1.35.9 — the song of the year has its own screen (top albums too, with two or more albums).
  expect(total).toBe(11);
  for (let n = 2; n <= total; n += 1) {
    await page.keyboard.press('ArrowRight');
    await expect(screen(page)).toHaveAttribute('aria-label', new RegExp(`^${n} of ${total}`));
    const before = await pieces(page);
    await page.waitForTimeout(1_800);
    const after = await pieces(page);
    expect(after.filter((v, i) => v !== before[i]).length, `screen ${n}`).toBeGreaterThan(3);
  }
});

for (const size of [
  { name: 'phone', width: 390, height: 844, wide: false },
  { name: 'small phone', width: 360, height: 640, wide: false },
  { name: 'phone on its side', width: 800, height: 360, wide: true },
  { name: 'laptop', width: 1366, height: 650, wide: true },
  { name: 'desktop', width: 1920, height: 1080, wide: true },
]) {
  test(`the ${size.name} layout: ${size.wide ? 'words beside the picture' : 'stacked edge to edge'}, and every screen fits`, async ({ page, baseURL }) => {
    await page.setViewportSize(size);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await setup(page, baseURL!, { plays: 60, theme: 'dark' });
    await page.goto('/recap/2026');
    // An arrow pressed before the story is on screen goes nowhere.
    await expect(screen(page)).toHaveAttribute('aria-label', /^1 of \d+/);
    const total = await screens(page);
    for (let n = 2; n <= total; n += 1) {
      await page.keyboard.press('ArrowRight');
      await expect(screen(page)).toHaveAttribute('aria-label', new RegExp(`^${n} of ${total}`));
      const seen = await screen(page).evaluate((el) => {
        const box = (q: string) => el.querySelector(q)?.getBoundingClientRect();
        const stage = el.closest('.vxr-stage')!.getBoundingClientRect();
        const [copy, visual, more] = [box('.vxr-copy')!, box('.vxr-visual'), box('.vxr-more')];
        return {
          width: stage.width,
          beside: visual ? visual.left >= copy.right : null,
          below: visual ? visual.top >= copy.bottom : null,
          top: copy.top - stage.top,
          over: Math.max(copy.bottom, more?.bottom ?? 0) - stage.bottom,
        };
      });
      if (seen.beside !== null) expect(size.wide ? seen.beside : seen.below, `screen ${n}`).toBe(true);
      expect(seen.top, `screen ${n} starts under the top bar`).toBeGreaterThanOrEqual(56);
      expect(seen.over, `screen ${n} ends inside the stage`).toBeLessThanOrEqual(0);
      if (!size.wide) expect(seen.width).toBe(size.width);
    }
  });
}

test('a phone in light mode with reduced motion: taps move it, nothing moves by itself', async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const aiCalls = await setup(page, baseURL!, { plays: 40, theme: 'light' });

  await page.goto('/recap');
  await expect(story(page)).toBeVisible();
  await expect(screen(page)).toContainText('2026');
  // No timer, so no pause button; the stage fits the phone.
  await expect(page.getByRole('button', { name: /Pause the recap/ })).toHaveCount(0);
  await page.waitForTimeout(8_000);
  await expect(screen(page)).toHaveAttribute('aria-label', /^1 of /);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  // A tap on the right goes on, on the left goes back.
  await page.mouse.click(330, 500);
  await expect(screen(page)).toContainText('minutes of music');
  await page.mouse.click(40, 500);
  await expect(screen(page)).toHaveAttribute('aria-label', /^1 of /);

  await page.getByRole('button', { name: 'Close the recap' }).click();
  await expect(story(page)).toHaveCount(0);
  expect(aiCalls).toEqual([]);
  expect(errors).toEqual([]);
});

test('too few plays: no Home card and a plain empty state', async ({ page, baseURL }) => {
  await setup(page, baseURL!, { plays: 5, theme: 'dark' });
  await page.goto('/');
  await expect(page.locator('.vx-home')).toBeVisible();
  await expect(page.getByRole('link', { name: /Your VinaX Recap 2026/ })).toHaveCount(0);

  await page.goto('/recap/2026');
  await expect(story(page)).toContainText('Not enough listening yet');
  await expect(story(page)).toContainText('This device has 5 so far');
  // A year that cannot have a recap goes to this year's.
  await page.goto('/recap/1999');
  await expect(page).toHaveURL(/\/recap$/);
  await expect(story(page)).toContainText('Not enough listening yet');
});
