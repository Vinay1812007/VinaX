import { expect, test, type Page } from './support/test';
import { latestNotesFingerprint } from '../src/constants/changelog';

/**
 * 1.42 — Karaoke, Disco lights and Drive Mode keep the screen on: the lock is
 * taken on opening, taken again after the page was out of sight, and given
 * back on leaving. A stand-in lock counts them (a headless browser has no
 * screen to keep on). Also: the scene button, and no sideways scroll.
 */
const song = (n: number) => ({
  id: `s${n}`, title: `Song ${n}`, subtitle: 'Singer', artists: [{ id: 'a1', name: 'Singer' }], album: { id: 'al', name: 'Album' },
  images: [{ quality: '500x500', url: '/icons/icon-512.png' }], audio: [{ quality: '160kbps', url: '/x.mp4' }], duration: 200, language: 'telugu',
});
interface Counts { taken: number; held: number }

async function seed(page: Page, disco: Record<string, unknown> = {}): Promise<void> {
  await page.addInitScript(([queue, fp, look]) => {
    const w = window as unknown as { __lock: Counts; __drop: () => void };
    w.__lock = { taken: 0, held: 0 };
    const live = new Set<EventTarget & { released: boolean }>();
    const drop = (l: EventTarget & { released: boolean }) => {
      if (l.released) return;
      l.released = true;
      live.delete(l);
      w.__lock.held -= 1;
      l.dispatchEvent(new Event('release'));
    };
    w.__drop = () => [...live].forEach(drop);
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async () => {
      const l = Object.assign(new EventTarget(), { released: false, release: async () => drop(l) }) as EventTarget & { released: boolean };
      live.add(l);
      w.__lock.taken += 1;
      w.__lock.held += 1;
      return l;
    } } });
    localStorage.setItem('vinax.settings.v1', JSON.stringify({ state: { theme: 'dark', pinnedLanguages: ['telugu'] }, version: 9 }));
    localStorage.setItem('vinax.onboarded.v1', 'true');
    localStorage.setItem('vinax.user-name', JSON.stringify('Tester'));
    localStorage.setItem('vinax.analytics-consent', 'false');
    localStorage.setItem('vinax.usage-sharing-default-on.v1', 'true');
    localStorage.setItem('vinax.last-seen-version', JSON.stringify(fp));
    localStorage.setItem('vinax.player.v1', JSON.stringify({ state: { queue, index: 0, repeat: 'off', shuffle: false, volume: 1, muted: false, rate: 1 }, version: 1 }));
    localStorage.setItem('vinax.disco.v1', JSON.stringify({ state: look, version: 1 }));
  }, [[song(1), song(2)], latestNotesFingerprint(), disco] as const);
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (!url.origin.startsWith('http://localhost')) return route.abort();
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: {} });
    return route.continue();
  });
}
const lock = (page: Page): Promise<Counts> => page.evaluate(() => (window as unknown as { __lock: Counts }).__lock);
/** The page goes out of sight (the browser drops the lock) and comes back. */
const awayAndBack = (page: Page) => page.evaluate(() => {
  const see = (v: string) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v });
    document.dispatchEvent(new Event('visibilitychange'));
  };
  (window as unknown as { __drop: () => void }).__drop();
  see('hidden');
  see('visible');
});

for (const [path, name, exit] of [['/karaoke', /Karaoke/, 'Close karaoke'], ['/disco', /Disco lights/, 'Exit disco lights'], ['/drive', /Drive Mode/, 'Exit Drive Mode']] as const) {
  test(`${path} keeps the screen on until it closes`, async ({ page }) => {
    await seed(page);
    await page.goto('/library');
    await page.goto(path);
    await expect(page.getByRole('dialog', { name })).toBeVisible();
    await expect.poll(() => lock(page)).toEqual({ taken: 1, held: 1 });
    await awayAndBack(page);
    await expect.poll(() => lock(page)).toEqual({ taken: 2, held: 1 });
    await page.getByRole('button', { name: exit }).click();
    await expect(page.getByRole('dialog', { name })).toHaveCount(0);
  });
}

test('the lock is given back when the lights close inside the app', async ({ page }) => {
  await seed(page);
  await page.goto('/library');
  await page.evaluate(() => {
    history.pushState({}, '', '/disco');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  await expect(page.getByRole('dialog', { name: 'Disco lights' })).toBeVisible();
  await expect.poll(async () => (await lock(page)).held).toBe(1);
  await page.getByRole('button', { name: 'Exit disco lights' }).click();
  await expect(page.getByRole('dialog', { name: 'Disco lights' })).toHaveCount(0);
  await expect.poll(async () => (await lock(page)).held).toBe(0);
});

test('the scene button walks through the scenes; flashing lights start off; it fits a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await seed(page);
  await page.goto('/disco');
  await expect(page.getByRole('button', { name: 'Scene: Mix · Mirror ball. Change it' })).toBeVisible();
  await page.getByRole('button', { name: /^Scene: Mix/ }).click();
  await expect(page.getByRole('button', { name: 'Scene: Party. Change it' })).toBeVisible();
  await page.getByRole('button', { name: 'Adjust lights' }).click();
  await expect(page.getByRole('switch', { name: /Strobe lamps/ })).not.toBeChecked();
  await expect(page.getByRole('switch', { name: /Flash on strong beats/ })).not.toBeChecked();
  await expect(page.getByRole('switch', { name: /Confetti/ })).toBeChecked();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
