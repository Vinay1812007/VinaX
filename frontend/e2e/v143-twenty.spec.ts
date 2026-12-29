/**
 * 1.43: planned parties, passkeys and devices in Settings, friend
 * notifications, playlist covers and folders, earlier Daily Puzzles and
 * friends' scores, on a phone (light) and a computer (dark).
 */
import { expect, test, type Page } from './support/test';
import { latestNotesFingerprint } from '../src/constants/changelog';

const SIZES = [
  { name: 'phone', width: 390, height: 844, theme: 'light' },
  { name: 'computer', width: 1280, height: 900, theme: 'dark' },
] as const;
type Size = (typeof SIZES)[number];
type Answers = Record<string, (method: string, body: Record<string, unknown> | null) => unknown>;

/** Every /api call is answered here: the named ones as asked, the rest `{}`. */
async function open(page: Page, size: Size, answers: Answers = {}): Promise<void> {
  await page.setViewportSize(size);
  await page.addInitScript(
    ({ fp, theme }) => {
      if (localStorage.getItem('v143-seeded')) return;
      localStorage.setItem('v143-seeded', '1');
      localStorage.setItem('vinax.onboarded.v1', 'true');
      localStorage.setItem('vinax.analytics-consent', 'false');
      localStorage.setItem('vinax.last-seen-version', JSON.stringify(fp));
      localStorage.setItem('vinax.settings.v1', JSON.stringify({ state: { theme }, version: 10 }));
      const list = (id: string, name: string, createdAt: number) => ({ id, name, createdAt, songs: [] });
      localStorage.setItem('vinax.library.v1', JSON.stringify({ state: { favorites: [], saved: [], hiddenSongIds: [], later: [], hiddenArtists: [], trash: [], collections: [list('c1', 'Road trip', 2), list('c2', 'Morning run', 1)] }, version: 0 }));
    },
    { fp: latestNotesFingerprint(), theme: size.theme },
  );
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (!url.origin.startsWith('http://localhost')) return route.abort();
    const answer = answers[url.pathname];
    if (answer) return route.fulfill({ json: answer(route.request().method(), route.request().postDataJSON() as Record<string, unknown> | null) as object });
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: {} });
    return route.continue();
  });
}
const shot = (page: Page, name: string) => page.screenshot({ path: test.info().outputPath(`${name}.png`) });
const noSideways = (page: Page) => page.evaluate(() => {
  const main = document.getElementById('main-content');
  return document.documentElement.scrollWidth <= window.innerWidth && (!main || main.scrollWidth <= main.clientWidth + 1);
});

for (const size of SIZES) {
  test(`a party is planned, and a guest says they are coming (${size.name})`, async ({ page }) => {
    let party = { id: 'abcd1234efgh', title: '', startsAt: '', host: 'Tester', picture: null, guests: 0, mine: true, going: false, cancelled: false, code: null as string | null };
    const asked: Array<Record<string, unknown> | null> = [];
    await open(page, size, {
      '/api/party': (method, body) => {
        if (method === 'GET') return { party, parties: party.title ? [party] : [] };
        asked.push(body);
        if (body?.action === 'going') party = { ...party, going: body.on === true, guests: party.guests + (body.on ? 1 : -1) };
        else party = { ...party, title: String(body?.title), startsAt: String(body?.startsAt) };
        return { party };
      },
    });
    await page.goto('/together');
    await page.getByRole('button', { name: 'Plan a party' }).click();
    await page.getByPlaceholder('Friday night songs').fill('New Year songs');
    await shot(page, 'plan');
    await page.getByRole('button', { name: 'Plan it' }).click();
    await expect.poll(() => asked.length).toBe(1);
    expect(Date.parse(String(asked[0]?.startsAt))).toBeGreaterThan(Date.now());

    // Somebody who opens the link.
    party = { ...party, mine: false, host: 'Asha' };
    await page.goto('/party/abcd1234efgh');
    await expect(page.getByRole('heading', { level: 1, name: 'New Year songs' })).toBeVisible();
    await shot(page, 'party');
    const coming = page.getByRole('button', { name: /coming/i });
    await coming.click();
    await expect(coming).toHaveAttribute('aria-pressed', 'true');
    expect(await noSideways(page)).toBe(true);
    // Once the host has opened the room, the way in is the first thing.
    party = { ...party, code: 'ABC123' };
    await page.reload();
    await expect(page.getByRole('link', { name: 'Join the party' })).toHaveAttribute('href', '/together?code=ABC123');
  });

  test(`Settings: sign-ins, sign out everywhere, a passkey, friend notifications (${size.name})`, async ({ page }) => {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('WebAuthn.enable');
    await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
    let passkeys: unknown[] = [];
    let off: unknown = [];
    await open(page, size, {
      '/api/auth/devices': (method) => (method === 'GET' ? { signIns: [{ at: new Date().toISOString(), browser: 'Chrome', platform: 'web', appVersion: '1.43.0', place: 'Hyderabad, India', newDevice: true }] } : { session: 'vx1.e2e.renewed' }),
      '/api/auth/passkey': (method, body) => {
        if (method === 'GET') return { passkeys };
        if (body?.action === 'add-start') return { challenge: 'AQIDBAUGBwgJCgsMDQ4PEA', rpId: 'localhost', user: { id: 'Z3Vlc3Q', name: 'tester@example.com', displayName: 'Tester' }, exclude: [] };
        if (body?.action === 'add') passkeys = [{ id: 'k1', name: body.name, createdAt: new Date().toISOString(), lastUsedAt: null }];
        if (body?.action === 'remove') passkeys = [];
        return { passkeys };
      },
      '/api/friend-alerts': (method, body) => { if (method === 'PUT') off = body?.off; return { off }; },
    });
    await page.goto('/settings');
    const devices = page.locator('[data-settings-row]', { hasText: 'Your devices' });
    await devices.getByRole('button').first().click();
    await expect(page.getByRole('list', { name: 'Recent sign-ins' })).toContainText('Hyderabad, India');
    await devices.scrollIntoViewIfNeeded();
    await shot(page, 'devices');
    await page.getByRole('button', { name: 'Sign out everywhere else' }).click();
    await expect(devices).toContainText('Sign out every other phone and computer?');
    await devices.getByRole('button', { name: 'Sign out everywhere else' }).click();
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('vinax.account.v1') ?? '{}').session as string)).toBe('vx1.e2e.renewed');

    await page.getByRole('button', { name: 'Manage passkeys' }).click();
    await page.getByRole('button', { name: /Add a passkey/ }).click();
    await expect(page.getByRole('list', { name: 'Your passkeys' }).getByRole('listitem')).toHaveCount(1);
    await page.getByRole('list', { name: 'Your passkeys' }).scrollIntoViewIfNeeded();
    await shot(page, 'passkeys');

    const followers = page.getByRole('switch', { name: /follow/i });
    await followers.scrollIntoViewIfNeeded();
    await followers.click();
    await expect.poll(() => off).toEqual(['followers']);
    await shot(page, 'friend-alerts');
    expect(await noSideways(page)).toBe(true);
  });

  test(`a playlist gets a cover and a folder (${size.name})`, async ({ page }) => {
    await open(page, size);
    await page.goto('/library');
    const menu = async (list: string, item: string) => {
      await page.getByRole('button', { name: `More actions for ${list}` }).click();
      await page.getByRole('menuitem', { name: item }).click();
    };
    await menu('Road trip', 'Move to folder');
    await page.getByRole('textbox', { name: 'New folder name' }).fill('Travel');
    await shot(page, 'folder-sheet');
    await page.getByRole('button', { name: 'Create', exact: true }).click();
    const folder = page.getByRole('button', { name: /^Travel/ }).first();
    await expect(folder).toBeVisible();
    await folder.click();
    await expect(page.getByText('Road trip').first()).toBeVisible();
    await shot(page, 'library');
    expect(await noSideways(page)).toBe(true);

    await page.goto('/collection/c1');
    await page.getByRole('main').getByRole('button', { name: /^More/ }).first().click();
    await page.getByRole('menuitem', { name: 'Change cover' }).click();
    const tones = page.getByRole('group', { name: 'Or a colour with a title' });
    await tones.getByRole('button').nth(2).click();
    await page.getByLabel('Title on the cover').fill('Long way home');
    await shot(page, 'cover-sheet');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('vinax.library.v1') ?? '{}').state.collections[0].cover as unknown)).toEqual({ tone: 2, title: 'Long way home' });
    await expect(page.locator('img[src^="data:image/svg+xml"]').first()).toBeVisible();
    await shot(page, 'cover');
  });

  test(`Daily Puzzle: an earlier day, then friends' scores (${size.name})`, async ({ page }) => {
    const sent: unknown[] = [];
    await open(page, size, {
      '/api/profile': () => ({ profile: { handle: 'tester', name: 'Tester', sharePuzzle: true } }),
      '/api/puzzle-scores': (method, body) => {
        if (method === 'POST') sent.push(body);
        return { share: true, friends: [{ handle: 'asha', name: 'Asha', picture: null, tries: 2, solved7: 5, played7: 6 }, { handle: 'ravi', name: 'Ravi', picture: null, tries: null, solved7: 1, played7: 3 }] };
      },
    });
    await page.goto('/daily/?lang=telugu');
    await expect(page.getByRole('heading', { name: 'Earlier puzzles' })).toBeVisible();
    await page.locator('.vx-daily-past button').first().click();
    await expect(page).toHaveURL(/day=\d+/);
    const giveUp = async () => {
      for (let i = 0; i < 5; i += 1) await page.getByRole('button', { name: /^Skip/ }).click();
      await page.getByRole('button', { name: 'Give up' }).click();
    };
    await giveUp();
    await shot(page, 'past');
    expect(sent).toEqual([]);
    await page.goto('/daily/?lang=telugu');
    await giveUp();
    await expect(page.getByRole('heading', { name: 'Friends today' })).toBeVisible();
    await expect(page.locator('.vx-daily-friends')).toContainText('Asha');
    await page.locator('.vx-daily-friends').scrollIntoViewIfNeeded();
    await shot(page, 'friends');
    expect(await noSideways(page)).toBe(true);
  });
}
