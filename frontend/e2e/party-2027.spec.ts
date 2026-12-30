import AxeBuilder from '@axe-core/playwright';
import { test, expect, type Page } from './support/test';
import { latestNotesFingerprint } from '../src/constants/changelog';

/**
 * Listen Together for the New Year: the introduction after the boot sign
 * (features/together/PartyIntro), the button beside Shuffle whose word turns
 * every second, and the way back into a room this phone left open.
 */
async function setup(page: Page, base: string, o: { at?: string; human?: boolean; notes?: boolean } = {}): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  if (o.at) await page.clock.setFixedTime(new Date(o.at));
  await page.addInitScript(({ human, base: b, snooze, seen }) => {
    if (human) Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });
    if (localStorage.getItem('vinax.onboarded.v1')) return;
    const put = (k: string, v: unknown) => localStorage.setItem(k, JSON.stringify(v));
    put('vinax.onboarded.v1', true);
    put('vinax.account.v1', { session: 'vx1.e2e.test', user: { name: 'Tester', email: 't@example.com', picture: null, username: 'tester' } });
    put('vinax.analytics-consent', false);
    put('vinax.perm-ask.snooze.v1', snooze);
    put('vinax.last-seen-version', seen);
    put('vinax.settings.v1', { state: { theme: 'dark', uiLanguage: 'en', pinnedLanguages: ['telugu'], autoplay: false }, version: 11 });
    const queue = ['one', 'two'].map((id) => ({
      kind: 'song', id, title: `Song ${id}`, subtitle: 'Artist', artists: [{ id: 'a', name: 'Artist' }], album: { id: 'al', name: 'Album' },
      images: [{ quality: '500x500', url: `${b}/icons/icon-512.png` }], audio: [], duration: 200, language: 'telugu', year: '2024', explicit: false, hasLyrics: false, playCount: 1,
    }));
    put('vinax.player.v1', { state: { queue, index: 0 }, version: 1 });
    // `notes`: an older version's, so What's New has something to open with.
  }, { human: !!o.human, base, seen: o.notes ? '1.0.0' : latestNotesFingerprint(), snooze: new Date(o.at ?? Date.now()).getTime() + 86_400_000 });
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (!url.origin.startsWith('http://localhost')) return route.abort();
    if (url.pathname === '/api/room') {
      const post = route.request().method() === 'POST';
      if (post && (route.request().postDataJSON() as { action?: string }).action === 'create') return route.fulfill({ json: { code: 'ABC234', hostToken: 'tok' } });
      if (!post && url.searchParams.get('code')) {
        const now = new Date().toISOString();
        return route.fulfill({ json: { room: { host_name: 'Tester', song: null, position: 0, playing: false, updated_at: now, queue: [], requests: [], messages: [] }, people: [{ h: 'me', name: 'Tester' }], me: 'me', memberCount: 1, reactions: [], now: Date.now(), took: 0 } });
      }
      return route.fulfill({ json: { ok: true, rooms: [] } });
    }
    if (url.pathname.startsWith('/api/cat/')) return route.fulfill({ json: { data: { results: [] } } });
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: {} });
    return route.continue();
  });
  return errors;
}

const TITLE = 'Vibe the new year with VinaX';
const intro = (page: Page) => page.getByRole('dialog', { name: TITLE });

test('in the season it opens after the boot sign, once, and What’s New waits for the next start', async ({ page, baseURL }) => {
  const errors = await setup(page, baseURL!, { at: '2026-12-30T19:00:00+05:30', human: true, notes: true });
  await page.goto('/');
  await expect(intro(page)).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.vxb:not(.out)')).toHaveCount(0);
  await intro(page).getByRole('button', { name: 'Maybe later' }).click();
  await expect(intro(page)).toHaveCount(0);
  await page.waitForTimeout(3000);
  await expect(page.locator('#whats-new-title')).toHaveCount(0);
  await page.reload();
  await expect(page.locator('#whats-new-title')).toBeVisible({ timeout: 20_000 });
  await expect(intro(page)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('out of season nothing opens and the button keeps its name', async ({ page, baseURL }) => {
  await setup(page, baseURL!, { at: '2027-02-10T19:00:00+05:30', human: true });
  await page.goto('/now-playing');
  await expect(page.getByRole('button', { name: 'Listen Together', exact: true })).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.vx-np-turn')).toHaveCount(0);
  await expect(intro(page)).toHaveCount(0);
});

for (const [name, width, height] of [['phone', 360, 640], ['phone on its side', 740, 360], ['computer', 1280, 800]] as const) {
  test(`${name}: the introduction fits, reads well, and starts the party on its QR`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width, height });
    const errors = await setup(page, baseURL!);
    await page.goto('/?party=2027');
    await expect(intro(page)).toBeVisible({ timeout: 20_000 });
    await expect.poll(() => intro(page).evaluate((el) => el.getAnimations({ subtree: true }).filter((a) => a.playState === 'running').length)).toBe(0);
    for (const button of ['Start the 2027 party', 'Join a room', 'Maybe later']) await expect(intro(page).getByRole('button', { name: button })).toBeInViewport({ ratio: 1 });
    expect(await intro(page).evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    const scan = await new AxeBuilder({ page }).include('.vx-party').withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(scan.violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
    await intro(page).getByRole('button', { name: 'Start the 2027 party' }).click();
    await expect(page.getByAltText('QR code to join room ABC234')).toBeInViewport({ ratio: 0.9, timeout: 15_000 });
    expect(errors).toEqual([]);
  });
}

test('“Join a room” lands on the code field', async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setup(page, baseURL!);
  await page.goto('/?party=2027');
  await intro(page).getByRole('button', { name: 'Join a room' }).click();
  await expect(page.getByLabel('Room code')).toBeFocused();
  await expect(page.getByLabel('Room code')).toBeInViewport({ ratio: 1 });
});

test('phone: the button is left of Shuffle, its word turns every second, and it opens the room', async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await setup(page, baseURL!, { at: '2026-12-31T20:00:00+05:30' });
  await page.goto('/now-playing');
  const button = page.getByRole('button', { name: 'Listen Together, 2027 party' });
  await expect(button).toBeVisible({ timeout: 20_000 });
  const [mine, shuffle, repeat] = await Promise.all([button, page.getByRole('button', { name: 'Shuffle off' }), page.getByRole('button', { name: 'Repeat: off' })].map((b) => b.boundingBox()));
  expect(mine!.x).toBeGreaterThanOrEqual(0);
  expect(mine!.x + mine!.width).toBeLessThanOrEqual(shuffle!.x);
  expect(repeat!.x + repeat!.width).toBeLessThanOrEqual(360);
  const turn = page.locator('.vx-np-turn');
  // Asked of the animation itself, so a busy machine cannot blur it: the name for the first second, the party for the next.
  const shown = (ms: number) => turn.evaluate((el, t) => {
    const a = el.getAnimations()[0];
    a.pause();
    a.currentTime = t;
    const view = el.parentElement!.getBoundingClientRect();
    return [...el.children].find((c) => Math.abs(c.getBoundingClientRect().top - view.top) < 1)?.textContent;
  }, ms);
  expect([await shown(300), await shown(1300), await shown(2300), await shown(3300)]).toEqual(['Listen Together', '2027 party', 'Listen Together', '2027 party']);
  // Starting a room redraws the shell: the player must be the same one after it, not a new one without its sheet.
  await page.locator('.vx-np-dots-modes').evaluate((el) => el.setAttribute('data-same', ''));
  await button.click();
  const sheet = page.getByRole('dialog', { name: 'Listen Together' });
  await sheet.getByRole('button', { name: /^Start a room/ }).click();
  await expect(sheet.getByText('ABC234')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Listen Together, 2027 party, Live' })).toBeVisible();
  await expect(page.locator('.vx-np-dots-modes[data-same]')).toHaveCount(1);
});

test('reduced motion: the word stays still', async ({ page, baseURL }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await setup(page, baseURL!, { at: '2026-12-31T20:00:00+05:30' });
  await page.goto('/now-playing');
  await expect(page.locator('.vx-np-turn')).toHaveCSS('animation-name', 'none', { timeout: 20_000 });
});

test('computer: the button opens the Together tab', async ({ page, baseURL }) => {
  await setup(page, baseURL!, { at: '2026-12-31T20:00:00+05:30' });
  await page.goto('/now-playing');
  await page.getByRole('button', { name: 'Listen Together, 2027 party' }).click();
  await expect(page.getByRole('tab', { name: /Together/ })).toHaveAttribute('aria-selected', 'true');
});

test('a room left open is offered back', async ({ page, baseURL }) => {
  await setup(page, baseURL!);
  await page.goto('/?party=2027');
  await intro(page).getByRole('button', { name: 'Start the 2027 party' }).click();
  await expect(page.getByAltText('QR code to join room ABC234')).toBeVisible({ timeout: 15_000 });
  // The app is closed and opened again: the tab's own session is gone, the host's key is not.
  await page.evaluate(() => { window.addEventListener('pagehide', () => sessionStorage.clear()); });
  await page.goto('/library');
  await page.evaluate(() => sessionStorage.clear());
  await page.goto('/together');
  await expect(page.getByRole('heading', { name: 'Your room ABC234 is still open' })).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Go back in' }).click();
  await expect(page.getByAltText('QR code to join room ABC234')).toBeVisible({ timeout: 15_000 });
});
