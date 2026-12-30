import AxeBuilder from '@axe-core/playwright';
import { test, expect, type Page } from './support/test';
import { latestNotesFingerprint } from '../src/constants/changelog';

/**
 * The 3D greetings (features/greetings): Christmas, New Year and the maker's
 * birthday. Previews (?wish=…) open on any day; the real thing opens once on
 * its day, and stays away from automated browsers, so these tests say they
 * are not one when they want to meet it.
 */
async function setup(page: Page, at: string, o: { human?: boolean; lang?: string; asked?: boolean } = {}): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.text().includes('greeting')) errors.push(m.text());
  });
  await page.clock.setFixedTime(new Date(at));
  await page.addInitScript(
    ({ fp, human, lang, snooze }) => {
      if (human) Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });
      if (localStorage.getItem('wish-seeded')) return;
      localStorage.setItem('wish-seeded', '1');
      localStorage.setItem('vinax.onboarded.v1', 'true');
      if (snooze) localStorage.setItem('vinax.perm-ask.snooze.v1', snooze);
      localStorage.setItem('vinax.analytics-consent', 'false');
      localStorage.setItem('vinax.last-seen-version', JSON.stringify(fp));
      localStorage.setItem('vinax.settings.v1', JSON.stringify({ state: { uiLanguage: lang ?? 'en', pinnedLanguages: ['telugu'] }, version: 11 }));
    },
    { fp: latestNotesFingerprint(), human: !!o.human, lang: o.lang, snooze: o.asked ? String(new Date(at).getTime() + 86_400_000) : '' },
  );
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (!url.origin.startsWith('http://localhost')) return route.abort();
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: {} });
    return route.continue();
  });
  return errors;
}

const wish = (page: Page) => page.locator('.vx-wish');

for (const [id, name] of [
  ['christmas', 'Merry Christmas'],
  ['new-year', 'Happy New Year'],
  ['birthday', 'Happy 20th Birthday SIRIMILLA VINAY'],
] as const) {
  test(`${id}: the greeting opens, draws its scene, reads well and closes`, async ({ page }) => {
    const errors = await setup(page, '2026-12-23T12:00:00+05:30');
    await page.goto(`/?wish=${id}`);
    const dialog = page.getByRole('dialog', { name });
    await expect(dialog).toBeVisible({ timeout: 20_000 });
    await expect(dialog.locator('canvas')).toBeAttached();
    await expect(dialog.getByRole('button', { name: 'Continue', exact: true })).toBeFocused();
    // The words have finished arriving: a scan mid-fade reads half-shown colours.
    await expect.poll(() => dialog.evaluate((el) => el.getAnimations({ subtree: true }).filter((a) => a.playState === 'running').length), { timeout: 20_000 }).toBe(0);
    const scan = await new AxeBuilder({ page }).include('.vx-wish').withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(scan.violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
    const box = await dialog.locator('.vx-wish-copy').boundingBox();
    expect(box && box.y >= 0 && box.y + box.height <= (page.viewportSize()?.height ?? 0)).toBe(true);
    await page.keyboard.press('Escape');
    await expect(wish(page)).toHaveCount(0);
    expect(new URL(page.url()).search).toBe('');
    expect(errors).toEqual([]);
  });
}

test('on Christmas Day it opens by itself, after the start-up sheet, once', async ({ page }) => {
  await setup(page, '2026-12-25T09:00:00+05:30', { human: true });
  await page.goto('/');
  // Not an automated browser, so the "Allow access" sheet comes first; the greeting waits for it.
  const ask = page.getByRole('dialog', { name: 'Allow access' });
  await expect(ask).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(4000);
  await expect(wish(page)).toHaveCount(0);
  await ask.getByRole('button', { name: 'Not now' }).last().click();
  await expect(page.getByRole('dialog', { name: 'Merry Christmas' })).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(wish(page)).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('vinax.greeting-seen.v1'))).toBe('"christmas-2026"');
  await page.reload();
  await expect(page.locator('#main-content')).toBeVisible();
  await page.waitForTimeout(5000);
  await expect(wish(page)).toHaveCount(0);
});

test('an ordinary day stays ordinary', async ({ page }) => {
  await setup(page, '2026-12-24T21:00:00+05:30', { human: true, asked: true });
  await page.goto('/');
  await expect(page.locator('#main-content')).toBeVisible();
  await page.waitForTimeout(5000);
  await expect(wish(page)).toHaveCount(0);
});

test('midnight brings the New Year to an open app', async ({ page }) => {
  await setup(page, '2026-12-31T23:59:57+05:30', { human: true, asked: true });
  await page.clock.setSystemTime(new Date('2026-12-31T23:59:57+05:30')); // a clock that runs
  await page.goto('/');
  // If the party introduction (party-2027.spec.ts) is still open by then, it steps aside.
  await expect(page.getByRole('dialog', { name: 'Happy New Year' })).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.vx-party')).toHaveCount(0);
  expect(await page.evaluate(() => new Date().getFullYear())).toBe(2027);
});

test('Telugu, reduced motion, a small phone: a still scene and words that fit', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const errors = await setup(page, '2027-01-18T10:00:00+05:30', { lang: 'te' });
  await page.goto('/?wish=birthday');
  const title = wish(page).getByRole('heading', { name: /20వ పుట్టినరోజు శుభాకాంక్షలు SIRIMILLA VINAY/ });
  await expect(title).toBeVisible({ timeout: 20_000 });
  const fits = await wish(page).evaluate((el) => {
    const b = el.querySelector('.vx-wish-copy')!.getBoundingClientRect();
    const stage = el.querySelector('.vx-wish-stage')!.getBoundingClientRect();
    return { inside: b.top >= 0 && b.bottom <= innerHeight && b.left >= 0 && b.right <= innerWidth, stage: stage.height };
  });
  expect(fits.inside).toBe(true);
  expect(fits.stage).toBeGreaterThan(200);
  expect(errors).toEqual([]);
});

for (const [id, at] of [
  ['christmas', '2026-12-25T15:00:00+05:30'],
  ['new-year', '2027-01-01T15:00:00+05:30'],
  ['birthday', '2027-01-18T15:00:00+05:30'],
] as const) {
  test(`${id}: the app is dressed all day, Home brings the greeting back, and one switch undresses it`, async ({ page }) => {
    const errors = await setup(page, at, { human: true, asked: true });
    // Met earlier today: the greeting itself stays shut.
    await page.addInitScript((key) => {
      localStorage.setItem('vinax.greeting-seen.v1', JSON.stringify(key));
      // …and so was the New Year party introduction (party-2027.spec.ts).
      localStorage.setItem('vinax.party-intro.v1', '2027');
    }, `${id}-${at.slice(0, 4)}`);
    await page.goto('/');
    const day = page.locator(`canvas.vx-day[data-day="${id}"]`);
    await expect(day).toBeAttached({ timeout: 20_000 });
    // It moves, and taps go through it.
    const ink = () => day.evaluate((c: HTMLCanvasElement) => c.toDataURL().length);
    const first = await ink();
    await expect.poll(ink).not.toBe(first);
    expect(await day.evaluate((c) => getComputedStyle(c).pointerEvents)).toBe('none');
    const card = page.locator('.vx-daycard-copy');
    await expect(card).toBeVisible();
    await expect(wish(page)).toHaveCount(0);
    await card.getByRole('button', { name: 'See the 3D greeting' }).click();
    await expect(wish(page)).toBeVisible({ timeout: 20_000 });
    await expect(day).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(wish(page)).toHaveCount(0);
    await expect(day).toBeAttached({ timeout: 20_000 });
    await page.goto('/settings');
    await expect(day).toBeAttached({ timeout: 20_000 });
    await page.getByRole('switch', { name: 'Festival effects' }).click();
    await expect(day).toHaveCount(0);
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    await expect(page.locator('.vx-daycard')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

test('reduced motion: the card stays, nothing moves over the app', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await setup(page, '2026-12-25T15:00:00+05:30', { human: true, asked: true });
  await page.addInitScript(() => localStorage.setItem('vinax.greeting-seen.v1', '"christmas-2026"'));
  await page.goto('/');
  await expect(page.locator('.vx-daycard-copy')).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(4000);
  await expect(page.locator('.vx-day')).toHaveCount(0);
});

test('a preview, once closed, stays closed and does not use up the real day', async ({ page }) => {
  await setup(page, '2026-12-23T12:00:00+05:30', { human: true, asked: true });
  await page.goto('/?wish=christmas');
  await expect(wish(page)).toBeVisible({ timeout: 20_000 });
  await page.keyboard.press('Escape');
  await expect(wish(page)).toHaveCount(0);
  // The app stays dressed for a look around; the greeting does not come back by itself.
  await expect(page.locator('.vx-day')).toBeAttached({ timeout: 20_000 });
  await page.waitForTimeout(3000);
  await expect(wish(page)).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('vinax.greeting-seen.v1'))).toBeNull();
});
