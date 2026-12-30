import { test, expect, type Page } from './support/test';
import { latestNotesFingerprint } from '../src/constants/changelog';

/**
 * VinaX Recap: the Home card in season (the clock is fixed to 10 Dec 2026),
 * the full-screen story at /recap/2026 driven by keys, taps and its own
 * timer, the listener's songs behind it, the guess, the summary's Play and
 * Share, hiding the card for the year, the empty state, a phone in light mode
 * with reduced motion — and no AI or personal-engine call anywhere (VinaX has
 * no AI).
 */
interface Song {
  kind: 'song'; id: string; title: string; subtitle: string; artists: { id: string; name: string }[];
  album: { id: string; name: string }; images: { quality: string; url: string }[]; audio: { quality: string; url: string }[];
  duration: number; language: string; year: string; explicit: boolean; hasLyrics: boolean; playCount: number;
}
const mk = (base: string, i: number): Song => ({
  kind: 'song', id: `r${i}`, title: `Song ${i}`, subtitle: `Artist ${i % 5}`, artists: [{ id: `a${i % 5}`, name: `Artist ${i % 5}` }],
  album: { id: `al${i % 3}`, name: `Album ${i % 3}` }, images: [{ quality: '500x500', url: `${base}/icons/icon.svg` }], audio: [{ quality: '160kbps', url: `${base}/tone-${i}.wav` }],
  duration: 200, language: i % 3 === 0 ? 'hindi' : 'telugu', year: String(1996 + i * 3), explicit: false, hasLyrics: false, playCount: 5,
});

/** Twenty seconds of a quiet 220 Hz tone with a beat in it: something real to play and to measure. */
const TONE = (() => {
  const rate = 8000;
  const n = rate * 20;
  const b = Buffer.alloc(44 + n);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40);
  for (let i = 0; i < n; i += 1) b[44 + i] = 128 + Math.round(Math.sin((i / rate) * 2 * Math.PI * 220) * 90 * (1 - ((i / rate) * 2) % 1));
  return b;
})();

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
  // Every audio element the app makes, for heard() below. The recap's two loop; the player's does not.
  await page.addInitScript(() => {
    const Real = window.Audio;
    const made: HTMLAudioElement[] = [];
    (window as unknown as { made: HTMLAudioElement[] }).made = made;
    window.Audio = function Audio(src?: string) { const el = new Real(src); made.push(el); return el; } as unknown as typeof window.Audio;
  });
  const aiCalls: string[] = [];
  page.on('request', (r) => {
    const p = new URL(r.url()).pathname;
    if (p.startsWith('/api/ai/') || p.startsWith('/api/personal/') || p === '/api/vinaxai') aiCalls.push(p);
  });
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (!url.origin.startsWith('http://localhost')) return route.abort();
    if (/^\/tone-\d+\.wav$/.test(url.pathname)) return route.fulfill({ contentType: 'audio/wav', body: TONE });
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: {} });
    return route.continue();
  });
  return aiCalls;
}

const story = (page: Page) => page.getByRole('dialog', { name: 'VinaX Recap 2026' });
const screen = (page: Page) => story(page).locator('[aria-roledescription="slide"]');
/** How many screens the story has, from the first screen's "1 of N". */
const screens = async (page: Page) => Number(/ of (\d+)/.exec((await screen(page).getAttribute('aria-label')) ?? '')?.[1] ?? 0);

/** The songs heard now, from the recap (`loop`) or from the player. */
const heard = (page: Page, recap = true) => page.evaluate((recap) => (window as unknown as { made: HTMLAudioElement[] }).made
  .filter((el) => el.loop === recap && !el.paused).map((el) => /tone-(\d+)/.exec(el.src)?.[1]), recap);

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
  await expect(screen(page)).toContainText('Your 2026 started with this song');
  await expect(screen(page)).toContainText('Song 0');
  await page.keyboard.press('ArrowRight');
  await expect(screen(page)).toContainText('One song beat all the others');
  await page.keyboard.press('ArrowRight');
  await expect(screen(page)).toContainText('Your song of 2026');
  await expect(screen(page)).toContainText('You played it 15 times');
  await expect(story(page).locator('.vxr-stage')).toHaveAttribute('data-palette', 'vermilion');
  await page.keyboard.press('ArrowRight');
  await expect(screen(page)).toContainText('Your top songs');
  await expect(screen(page).locator('li').first()).toContainText('Song 0');
  await expect(screen(page).locator('li').first()).toContainText('15 plays');
  for (let n = 0; n < 3; n += 1) await page.keyboard.press('ArrowLeft');
  await expect(screen(page)).toContainText('Your 2026 started with this song');

  // The last screen is the summary.
  await page.keyboard.press('End');
  await expect(screen(page)).toContainText('Your 2026 at a glance');
  await expect(screen(page)).toContainText('Hindi');

  await page.getByRole('button', { name: 'Play my top songs' }).click();
  await expect(page.getByText(/Playing your top 10 songs of 2026/)).toBeVisible();

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Share' }).click();
  expect((await download).suggestedFilename()).toBe('vinax-recap-2026.png');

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

test('the listener’s songs play behind it: each screen its own, Pause and M stop them, and the choice is kept', async ({ page, baseURL }) => {
  await setup(page, baseURL!, { plays: 60, theme: 'dark' });
  await page.goto('/recap/2026');
  const track = story(page).locator('.vxr-track');
  await expect(track).toHaveText(/^Song \d · Artist \d$/, { timeout: 15_000 });
  const [opening] = await heard(page);
  await expect(track).toContainText(`Song ${opening}`);
  // Number one is kept for later.
  expect(opening).not.toBe('0');

  // Pause holds the music with the story.
  await page.getByRole('button', { name: 'Pause the recap' }).click();
  await expect.poll(() => heard(page)).toEqual([]);
  await page.getByRole('button', { name: 'Resume the recap' }).click();
  await expect.poll(() => heard(page)).toEqual([opening]);

  // The first song of the year comes in and the one before it goes out.
  await page.getByRole('button', { name: 'Next' }).focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(screen(page)).toContainText('started with this song');
  await expect(track).toContainText('Song 0');
  await expect.poll(() => heard(page)).toEqual(['0']);

  // The letters stand on the music: they move while it plays.
  await page.keyboard.press('Home');
  const heights = () => screen(page).locator('.vxr-letter span span').evaluateAll((els) => els.map((el) => (el as HTMLElement).style.transform).join());
  const before = await heights();
  await expect.poll(heights).not.toBe(before);

  await page.keyboard.press('m');
  await expect.poll(() => heard(page)).toEqual([]);
  await expect(page.getByRole('button', { name: 'Turn the music on' })).toBeVisible();
  await expect(track).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Turn the music on' })).toBeVisible();
  await page.waitForTimeout(1_000);
  expect(await heard(page)).toEqual([]);
});

test('a browser that wants a tap first: it says so, and any tap starts the music', async ({ page, baseURL }) => {
  await setup(page, baseURL!, { plays: 60, theme: 'dark' });
  await page.addInitScript(() => {
    let tapped = false;
    window.addEventListener('pointerdown', () => { tapped = true; }, true);
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () { return tapped ? play.call(this) : Promise.reject(new DOMException('tap first', 'NotAllowedError')); };
  });
  await page.goto('/recap/2026');
  const ask = page.getByRole('button', { name: 'Tap for sound' });
  await expect(ask).toBeVisible({ timeout: 15_000 });
  expect(await heard(page)).toEqual([]);
  await ask.click();
  await expect(ask).toHaveCount(0);
  await expect.poll(async () => (await heard(page)).length).toBe(1);
  // The tap was for the sound, not for the next screen.
  await expect(screen(page)).toHaveAttribute('aria-label', /^1 of /);
});

test('the player steps aside for the recap and picks up again after it', async ({ page, baseURL }) => {
  await setup(page, baseURL!, { plays: 60, theme: 'dark' });
  await page.goto('/');
  const card = page.getByRole('link', { name: /Your VinaX Recap 2026 is here/ });
  await card.click();
  await expect(screen(page)).toHaveAttribute('aria-label', /^1 of /);
  await page.keyboard.press('End');
  // Playing from the summary is the player's: the recap goes quiet.
  await page.getByRole('button', { name: 'Play my top songs' }).click();
  await expect.poll(() => heard(page, false)).toHaveLength(1);
  await expect.poll(() => heard(page)).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(story(page)).toHaveCount(0);
  expect(await heard(page, false)).toHaveLength(1);

  await card.click();
  await expect.poll(() => heard(page)).toHaveLength(1);
  await expect.poll(() => heard(page, false)).toEqual([]);
  await page.keyboard.press('Escape');
  await expect.poll(() => heard(page, false)).toHaveLength(1);
  await expect.poll(() => heard(page)).toEqual([]);
});

test('the guess: number one plays unnamed, an answer shows the right one and the story goes on', async ({ page, baseURL }) => {
  await setup(page, baseURL!, { plays: 60, theme: 'dark' });
  await page.goto('/recap/2026');
  await expect(screen(page)).toHaveAttribute('aria-label', /^1 of /);
  for (let n = 0; n < 3; n += 1) await page.keyboard.press('ArrowRight');
  await expect(screen(page)).toContainText('One song beat all the others');
  await expect(story(page).locator('.vxr-track')).toHaveText('Your number one is playing');
  await expect(screen(page)).toContainText('You are hearing it now');
  const options = screen(page).getByRole('button');
  await expect(options).toHaveCount(3);
  await options.filter({ hasNotText: 'Song 0' }).first().click();
  await expect(options.filter({ hasText: 'Song 0' })).toHaveClass(/is-right/);
  await expect(screen(page)).toContainText('Your song of 2026');
  await expect(screen(page)).toContainText('Not the one you picked');
  // Paused, nothing carries it on but the answer itself.
  await page.keyboard.press('Home');
  await page.getByRole('button', { name: 'Pause the recap' }).click();
  for (let n = 0; n < 3; n += 1) await page.keyboard.press('ArrowRight');
  await options.filter({ hasText: 'Song 0' }).click();
  await expect(screen(page)).toContainText('You knew it.');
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
  // Every screen there is: the seeded year has a race, three albums and four decades.
  expect(total).toBe(15);
  for (let n = 2; n <= total; n += 1) {
    await page.keyboard.press('ArrowRight');
    await expect(screen(page)).toHaveAttribute('aria-label', new RegExp(`^${n} of ${total}`));
    // The guess has the fewest: its three answers, once the words are in.
    const before = await pieces(page);
    await page.waitForTimeout(1_800);
    const after = await pieces(page);
    expect(after.filter((v, i) => v !== before[i]).length, `screen ${n}`).toBeGreaterThanOrEqual(3);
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
