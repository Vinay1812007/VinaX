import { test, expect, type Page } from './support/test';
import { mockConsole, signedIn, watchErrors } from './support/consoleMocks';

/**
 * Console rebuild — every page and tab of the owner console against the
 * shared mocks (e2e/support/console-mocks), with full data, with empty
 * answers and with a failing server. Checks the done-list of the rebuild:
 * no page errors, every stat card explains itself (ⓘ), the spec's plain
 * words only (no Publish, App default, Device only, d_ ids, undefined, NaN),
 * a phone width without sideways scrolling, and viewers cannot change
 * anything. All non-localhost network is aborted.
 */

interface Route { hash: string; where: string }

async function routes(page: Page): Promise<Route[]> {
  return page.evaluate(() => {
    const vx = (window as unknown as { VX: { pages: () => Array<{ id: string; tabs?: Array<{ id: string }> }> } }).VX;
    const out: Array<{ hash: string; where: string }> = [];
    for (const p of vx.pages()) {
      if (p.tabs && p.tabs.length > 1) for (const t of p.tabs) out.push({ hash: `#/${p.id}/${t.id}`, where: `${p.id}/${t.id}` });
      else out.push({ hash: `#/${p.id}`, where: p.id });
    }
    return out;
  });
}

const BANNED = /\b(Publish|App default|Device only|devices sharing usage|undefined|NaN)\b|\[object Object\]|\bd_[a-f0-9]{8,}/;

async function settle(page: Page): Promise<void> {
  await page.waitForLoadState('networkidle').catch(() => undefined);
  await expect(page.locator('#pageBody .state.loading, #pageBody .skeleton')).toHaveCount(0, { timeout: 8000 }).catch(() => undefined);
}

test.describe('console pages', () => {
  test('every page and tab works with data: no errors, ⓘ on every stat card, plain words', async ({ page }) => {
    test.setTimeout(240_000);
    const errors = watchErrors(page);
    await mockConsole(page);
    await signedIn(page);
    await page.goto('/admin/#/dashboard');
    await expect(page.locator('#app')).toBeVisible();
    const list = await routes(page);
    expect(list.length).toBeGreaterThanOrEqual(40);
    for (const r of list) {
      await page.goto('/admin/' + r.hash);
      await settle(page);
      await expect(page.getByText('Page not found'), r.where).toHaveCount(0);
      const text = (await page.locator('#main').innerText()) ?? '';
      expect(text.match(BANNED)?.[0] ?? null, `${r.where} shows banned text`).toBeNull();
      const stats = page.locator('#pageBody .stat-wrap');
      const n = await stats.count();
      for (let i = 0; i < n; i++) await expect(stats.nth(i).locator('.info-btn'), `${r.where} stat card ${i + 1} has an ⓘ`).toHaveCount(1);
      await expect(page.locator('#pageBody .state.error'), `${r.where} failed to load`).toHaveCount(0);
    }
    expect(errors).toEqual([]);
  });

  test('every page and tab survives empty answers and a failing server', async ({ page }) => {
    test.setTimeout(240_000);
    for (const mode of ['empty', 'fail'] as const) {
      const p = await page.context().newPage();
      const errors = watchErrors(p);
      const { sent } = await mockConsole(p, { mode });
      await signedIn(p);
      await p.goto('/admin/#/dashboard');
      await expect(p.locator('#app')).toBeVisible();
      for (const r of await routes(p)) {
        const before = sent.length;
        await p.goto('/admin/' + r.hash);
        await settle(p);
        const loaded = sent.slice(before).some((s) => s.method === 'GET' && s.path.startsWith('/api/admin/') && !s.path.startsWith('/api/admin/session'));
        const text = (await p.locator('#main').innerText()) ?? '';
        expect(text.match(BANNED)?.[0] ?? null, `${mode}: ${r.where}`).toBeNull();
        if (mode === 'fail' && loaded) {
          // A failure says so with a way to try again; it never shows zeros as if real.
          const shown = await p.locator('#pageBody .state.error, #pageBody .notice.bad').count();
          expect(shown, `${mode}: ${r.where} shows an error state`).toBeGreaterThan(0);
        }
      }
      expect(errors, mode).toEqual([]);
      await p.close();
    }
  });

  test('Database Maintenance copies a group to its new database, repairs what changed and says both sides match', async ({ page }) => {
    const errors = watchErrors(page);
    await mockConsole(page);
    await signedIn(page);
    const sent: Array<Record<string, unknown>> = [];
    let repaired = false;
    let down = true;
    await page.route('**/api/admin/database', async (route) => {
      const json = (body: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
      if (route.request().method() === 'GET') return json({ configured: true, reachable: true, schema: { version: 32 }, schemaWanted: 32, tables: [], missing: [], jobs: [], retention: { eventsDays: 90 }, copies: ['blobs'] });
      const b = route.request().postDataJSON() as Record<string, unknown>;
      sent.push(b);
      if (down) return json({ error: 'shard_copy_failed', reason: 'write account_backups at 0: unavailable' }, 502);
      if (b.action === 'shard_copy') return json({ ok: true, copied: b.table === 'shared_playlists' ? 3 : 20, next: !b.table ? { table: 'account_backups', offset: 20 } : b.table === 'account_backups' ? { table: 'shared_playlists', offset: 0 } : null });
      if (b.action === 'shard_repair') { repaired = true; return json({ ok: true, copied: 1 }); }
      return json({ ok: true, tables: [{ table: 'account_backups', old: 40, new: 40, differ: repaired ? [] : ['a1'] }, { table: 'shared_playlists', old: 3, new: 3 }] });
    });
    await page.goto('/admin/#/db-maintenance');
    const card = page.locator('.card', { hasText: 'Copy library backups and shared playlists' });
    const go = card.getByRole('button', { name: 'Copy now' });
    await go.click();
    await expect(card.getByRole('status')).toContainText('Stopped: write account_backups at 0: unavailable');
    down = false;
    sent.length = 0;
    await go.click();
    await expect(card.getByRole('status')).toContainText('Both sides match.');
    await expect(card.getByRole('status')).toContainText('40 and 40');
    expect(sent.map((b) => `${String(b.action)} ${String(b.table ?? '')} ${String(b.offset ?? '')}`.trim())).toEqual([
      'shard_copy  0', 'shard_copy account_backups 20', 'shard_copy shared_playlists 0', 'shard_verify', 'shard_repair account_backups', 'shard_verify']);
    expect(errors.filter((e) => !/502/.test(e))).toEqual([]);
  });

  test('the Dashboard shows what loaded when a piece of it did not, with a Retry', async ({ page }) => {
    const errors = watchErrors(page);
    await mockConsole(page);
    await signedIn(page);
    // The server answers 200 with `partial` naming the pieces that failed (overview.ts).
    let partial: string[] = ['timeline'];
    let asked = 0;
    await page.route('**/api/admin/overview*', async (route) => {
      asked += 1;
      const days = Array.from({ length: 7 }, (_, i) => ({ day: `2026-12-0${i + 1}`, plays: 40 + i, listeners: 5, newListeners: 1, errors: 2, searches: 9 }));
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
        configured: true, schema: { version: 30, appliedAt: 'x' }, days: 7, partial,
        kpis: partial.includes('kpis') ? {} : { activeNow: 4, playingNow: 3, users: 15, playsToday: 148, playsYesterday: 131, dau: 9, dauPrev: 8, wau: 13, wauPrev: 12, mau: 15, mauPrev: 11, errors24h: 3, feedbackNew: 0, pushDevices: 4, pushPeople: 3, roomsActive: 0 },
        timeline: partial.includes('timeline') ? [] : days,
        platforms: partial.includes('platforms') ? [] : [{ platform: 'android', users: 9 }, { platform: 'web', users: 6 }],
        versions: [],
        attention: [{ id: 'database-size', level: 'bad', text: 'The database is over its size allowance: 564 MB of 500 MB. The host can stop saving new data until it is smaller.', action: 'See sizes', page: 'db-tables' }],
        database: { bytes: 564 * 1024 * 1024, allowanceBytes: 500 * 1024 * 1024, readOnly: false },
      }) });
    });
    await page.goto('/admin/#/dashboard?range=7');
    await settle(page);
    const card = (id: string) => page.locator(`.dash-w[data-widget="${id}"]`);
    // The numbers and the platform chart are there; the three timeline charts say they did not load.
    await expect(card('today').locator('.stat-wrap')).toHaveCount(4);
    await expect(card('today')).toContainText('148');
    await expect(card('platforms').locator('.donut')).toBeVisible();
    for (const id of ['plays', 'newUsers', 'searches']) {
      await expect(card(id).locator('.dash-unloaded')).toContainText('This chart did not load this time');
      await expect(card(id).getByRole('button', { name: 'Retry' })).toBeVisible();
    }
    await expect(page.locator('#pageBody .state.error')).toHaveCount(0);
    await expect(card('attention')).toContainText('over its size allowance: 564 MB of 500 MB');
    // Retry asks again; this time everything loads.
    partial = [];
    const before = asked;
    await card('plays').getByRole('button', { name: 'Retry' }).click();
    await expect(page.locator('.dash-unloaded')).toHaveCount(0);
    await expect(card('plays').locator('.chart-svg')).toBeVisible();
    expect(asked).toBeGreaterThan(before);
    // Without the key numbers: no zeros shown as if real, and never "All clear".
    partial = ['kpis'];
    await page.reload();
    await settle(page);
    for (const id of ['today', 'usage', 'watch']) {
      await expect(card(id).locator('.dash-unloaded')).toContainText('These numbers did not load this time');
      await expect(card(id).locator('.stat-wrap')).toHaveCount(0);
    }
    await expect(card('plays').locator('.chart-svg')).toBeVisible();
    await expect(card('attention')).toContainText('Some checks were skipped');
    await expect(card('attention')).not.toContainText('All clear');
    // The size notice opens Database Tables, which shows the size against the allowance.
    await card('attention').getByRole('button', { name: 'See sizes' }).click();
    await expect(page).toHaveURL(/#\/db-tables/);
    await settle(page);
    await expect(page.locator('#pageBody .stat-wrap').first()).toContainText('88% of 500 MB');
    expect(errors).toEqual([]);
  });

  test('pages fit a phone: no sideways scrolling', async ({ page }) => {
    test.setTimeout(240_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await mockConsole(page);
    await signedIn(page);
    await page.goto('/admin/#/dashboard');
    for (const r of await routes(page)) {
      await page.goto('/admin/' + r.hash);
      await settle(page);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, `${r.where} scrolls sideways by ${overflow}px`).toBeLessThanOrEqual(1);
    }
  });

  test('a viewer can look but not change settings', async ({ page }) => {
    const errors = watchErrors(page);
    await mockConsole(page, { role: 'viewer' });
    await signedIn(page);
    await page.goto('/admin/#/app-settings/maintenance');
    await settle(page);
    await expect(page.getByText('view-only access').first()).toBeVisible();
    const saves = page.getByRole('button', { name: 'Save & apply' });
    expect(await saves.count()).toBeGreaterThan(0);
    for (let i = 0; i < (await saves.count()); i++) await expect(saves.nth(i)).toBeDisabled();
    expect(errors).toEqual([]);
  });

  test('saving a setting asks first and posts the setting', async ({ page }) => {
    const errors = watchErrors(page);
    const { sent } = await mockConsole(page);
    await signedIn(page);
    await page.goto('/admin/#/notification-rules');
    await settle(page);
    const card = page.locator('#setting-push');
    await expect(card.locator('.status-chip')).toHaveText("Using app's built-in setting");
    await card.locator('select').first().selectOption({ index: 1 });
    await expect(card.locator('.status-chip')).toHaveText('Unsaved changes');
    await card.getByRole('button', { name: 'Save & apply' }).click();
    await expect(page.getByText('Users will see this change within 1 minute. Continue?')).toBeVisible();
    await page.locator('.modal').getByRole('button', { name: 'Save & apply' }).click();
    await expect(page.getByText('Saved ✓')).toBeVisible();
    const post = sent.find((s) => s.method === 'POST' && s.path === '/api/admin/settings');
    expect(post?.body).toMatchObject({ key: 'push' });
    await expect(card.locator('.status-chip')).toHaveText('Live in app');
    expect(errors).toEqual([]);
  });

  test('the weekly summary email: switch, recipients, last send and a test', async ({ page }) => {
    const errors = watchErrors(page);
    const { sent } = await mockConsole(page);
    await signedIn(page);
    await page.goto('/admin/#/notification-rules');
    await settle(page);
    const card = page.locator('#setting-email');
    await expect(card.getByText('Weekly summary to you')).toBeVisible();
    await expect(card.getByText(/Last sent .* to owner@example\.com\./)).toBeVisible();
    await expect(card.getByText(/Goes to owner@example\.com \(every Owner\)/)).toBeVisible();
    await expect(card.getByText('12 people waiting for it now. Last 90 days: 30 sent, 7 came back. 1 asked for none.')).toBeVisible();
    const to = card.getByLabel('Who gets the weekly summary');
    await to.fill('Me@Example.com, not-an-email, me@example.com, two@example.in');
    await to.blur();
    await expect(to).toHaveValue('me@example.com, two@example.in');
    await expect(card.locator('.status-chip')).toHaveText('Unsaved changes');
    await card.getByRole('button', { name: 'Send a test now' }).click();
    await expect(page.getByText('Test weekly summary sent to owner@example.com ✓')).toBeVisible();
    expect(sent.find((s) => s.method === 'POST' && s.path === '/api/admin/email')?.body).toMatchObject({ action: 'weekly-test' });
    await card.getByRole('button', { name: 'Save & apply' }).click();
    await page.locator('.modal').getByRole('button', { name: 'Save & apply' }).click();
    await expect(page.getByText('Saved ✓')).toBeVisible();
    const post = sent.find((s) => s.method === 'POST' && s.path === '/api/admin/settings');
    expect(post?.body).toMatchObject({ key: 'email', value: { weeklySummary: true, weeklyTo: ['me@example.com', 'two@example.in'] } });
    expect(errors).toEqual([]);
  });

  test('Send Notification: who gets it by device, tags and email, with a live count; history shows the group and reach', async ({ page }) => {
    const errors = watchErrors(page);
    const { sent } = await mockConsole(page);
    await signedIn(page);
    await page.goto('/admin/#/send-notification');
    await settle(page);
    const who = page.locator('.compose-main').filter({ hasText: 'Who gets it' });
    await expect(who.getByText(/Will reach about 15 people/)).toBeVisible();
    // Device: the kinds reachable people use carry their counts; the wide groups come first.
    const device = who.getByLabel('Device', { exact: true });
    await expect(device.locator('option', { hasText: 'Any web browser' })).toHaveCount(1);
    await expect(device.locator('option', { hasText: 'Android app (9)' })).toHaveCount(1);
    await expect(device.locator('option', { hasText: 'iPhone web (3)' })).toHaveCount(1);
    await device.selectOption('android-app');
    await expect(who.getByText(/Will reach about 8 people/)).toBeVisible();
    // Tags from the profiles, any of them.
    await who.getByLabel('tester (4)').check();
    await expect(who.getByText(/Will reach about 3 people/)).toBeVisible();
    // Emails: typed or pasted; the ones nobody signed in with are named.
    await who.getByLabel('Email addresses').fill('one@example.com, nobody@example.com\nTwo@Example.com');
    await expect(who.getByText('3 addresses')).toBeVisible();
    await expect(who.getByText(/Nobody signed in with 1 of these addresses: nobody@example\.com/)).toBeVisible();
    const dry = sent.filter((s) => s.method === 'POST' && s.path === '/api/admin/push').pop()?.body as { filter: Record<string, unknown>; dryRun: boolean };
    expect(dry.dryRun).toBe(true);
    expect(dry.filter).toMatchObject({ device: 'android-app', tags: ['tester'], emails: ['one@example.com', 'nobody@example.com', 'two@example.com'] });
    // History: the group it went to and how many it reached, and "Send again to this group" opens Compose with only that group.
    await page.goto('/admin/#/sent-notifications');
    await settle(page);
    const row = page.locator('tr', { hasText: 'New Telugu hits are here' });
    await expect(row.getByText('Telugu · Android app · Andhra Pradesh · tester')).toBeVisible();
    await expect(row.getByText('7 people · 9 devices')).toBeVisible();
    await row.getByRole('button', { name: /More|Actions|⋯/ }).first().click();
    await page.getByRole('menuitem', { name: 'Send again to this group' }).click();
    await expect(page).toHaveURL(/#\/send-notification$/);
    await settle(page);
    await expect(page.getByLabel('Device', { exact: true })).toHaveValue('android-app');
    await expect(page.getByLabel('tester (4)')).toBeChecked();
    await expect(page.getByLabel('Title', { exact: true })).toHaveValue('');
    expect(errors).toEqual([]);
  });

  test('Send Email: people from Users and typed addresses, a preview, a test to yourself, then a confirmed send', async ({ page }) => {
    const errors = watchErrors(page);
    const { sent } = await mockConsole(page);
    await signedIn(page);
    await page.goto('/admin/#/send-email?users=101,102');
    await settle(page);
    const form = page.locator('.compose-main');
    await expect(form.getByText('User 2')).toBeVisible();
    await form.getByRole('button', { name: 'Send email' }).click();
    await expect(form.getByRole('alert')).toHaveText('Write a subject first.');
    await form.getByLabel('Subject').fill('About your feedback');
    await form.getByLabel('Message').fill('Hello,\n\nThe skipping you told us about is fixed.');
    await form.getByLabel('Button opens').selectOption('/library');
    const preview = page.getByRole('group', { name: 'How the email will look' });
    await expect(preview).toContainText('About your feedback');
    await expect(preview).toContainText('Open Library');
    // A typo is named, never dropped in silence.
    await form.getByLabel('Or type email addresses').fill('Third@Example.com, oops');
    await expect(form.getByText('Goes to 3 people. Not an address: oops.')).toBeVisible();
    await form.getByRole('button', { name: 'Send email' }).click();
    await expect(form.getByRole('alert')).toContainText('Not an address: oops');
    await form.getByLabel('Or type email addresses').fill('Third@Example.com');

    const posts = () => sent.filter((s) => s.method === 'POST' && s.path === '/api/admin/email').map((s) => s.body as Record<string, unknown>).filter((b) => !b.dryRun);
    await form.getByRole('button', { name: 'Send me a test' }).click();
    await expect(page.getByText('Test sent to owner@example.com ✓')).toBeVisible();
    expect(posts()).toEqual([expect.objectContaining({ test: true, users: [], emails: [] })]);

    // Nothing goes out before the yes.
    await form.getByRole('button', { name: 'Send email' }).click();
    await expect(page.locator('.modal')).toContainText('Send this email to 3 people?');
    expect(posts()).toHaveLength(1);
    await page.locator('.modal').getByRole('button', { name: 'Send email' }).click();
    await expect(page.getByText('Sent to 3 people ✓')).toBeVisible();
    expect(posts()[1]).toMatchObject({ action: 'send', subject: 'About your feedback', users: ['101', '102'], emails: ['third@example.com'], button: { label: 'Open Library', link: '/library' }, dedupeKey: expect.any(String) });
    await expect(form.getByLabel('Subject')).toHaveValue('');
    expect(errors).toEqual([]);
  });

  test('the Dashboard leads with what needs you, then the jobs; Feedback can be answered from its card', async ({ page }) => {
    const errors = watchErrors(page);
    await mockConsole(page);
    await signedIn(page);
    await page.goto('/admin/#/dashboard');
    await settle(page);
    const order = await page.locator('.dash-w').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.widget));
    expect(order.slice(0, 3)).toEqual(['attention', 'quick', 'today']);
    // Every alert is in view: the card has no scroll of its own.
    expect(await page.locator('.dash-attention .card-body').evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
    await page.locator('.dash-quick').getByRole('button', { name: 'Write an email' }).click();
    await expect(page).toHaveURL(/#\/send-email$/);
    await page.goto('/admin/#/feedback');
    await settle(page);
    await page.locator('.fb-card').filter({ hasText: 'Priya S' }).getByRole('button', { name: 'Reply by email' }).click();
    await expect(page).toHaveURL(/#\/send-email\?users=\d+$/);
    expect(errors).toEqual([]);
  });

  test('on a phone a chart position is not a title, and table filters fold behind one button', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockConsole(page);
    await signedIn(page);
    await page.goto('/admin/#/top-songs');
    await settle(page);
    const first = page.locator('#pageBody .dt tbody tr').first();
    await expect(first.locator('.cell-primary')).toContainText('Naatu Naatu');
    await expect(first.locator('.cell-rank')).toHaveText('1');
    await page.goto('/admin/#/app-errors');
    await settle(page);
    const category = page.locator('.tbl-filters').getByLabel('Category');
    await expect(category).toBeHidden();
    await page.getByRole('button', { name: 'Filters' }).click();
    await expect(category).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  });

  test('Users lists signed-in people only and opens a profile', async ({ page }) => {
    const errors = watchErrors(page);
    await mockConsole(page);
    await signedIn(page);
    await page.goto('/admin/#/users');
    await settle(page);
    await expect(page.getByText('Users · signed in with Google')).toBeVisible();
    await expect(page.locator('#pageBody th').filter({ hasText: /^Account$/ })).toHaveCount(0);
    // Who was here last comes right after the name, so no screen cuts it off.
    await expect(page.locator('#pageBody th').nth(2)).toContainText('Last active');
    // Schema 13: people by device (the Android app first) and listening time.
    const cards = page.locator('#pageBody .users-stats .kpi-label');
    await expect(cards.filter({ hasText: /^Listening today$/ })).toHaveCount(1);
    const devices = page.locator('#pageBody .device-chip');
    await expect(devices.first()).toContainText('Android app');
    await expect(devices.filter({ hasText: /^(Android|Web|iOS)\d/ })).toHaveCount(0);
    await expect(page.locator('#pageBody th').filter({ hasText: /^Listening \(30 d\)$/ })).toHaveCount(1);
    await expect(page.locator('#pageBody tbody').getByText('Mac web · Chrome')).toBeVisible();
    await devices.filter({ hasText: 'Mac web' }).click();
    await expect(page).toHaveURL(/platform=macos-web/);
    await expect(page.locator('#pageBody tbody tr')).toHaveCount(1);
    // The filter in force is named, and its × takes it off again.
    await page.getByRole('button', { name: 'Remove Mac web' }).click();
    await expect(page).not.toHaveURL(/platform=/);
    await page.goto('/admin/#/users');
    await settle(page);
    // Schema 15: tags show as chips and filter the list.
    await expect(page.locator('#pageBody tbody .tag-chips').first()).toBeVisible();
    await expect(page.locator('#pageBody select[aria-label="Tag"]')).toBeHidden();
    await page.getByRole('button', { name: 'Filters' }).click();
    await page.locator('#pageBody select[aria-label="Tag"]').selectOption('tester');
    await expect(page.locator('#pageBody .filter-toggle')).toContainText('1');
    await expect(page).toHaveURL(/tag=tester/);
    await expect(page.locator('#pageBody tbody tr')).toHaveCount(2);
    await page.goto('/admin/#/users');
    await settle(page);
    await page.locator('#pageBody tbody tr').first().click();
    // The profile is its own page, with a way back to the list.
    await expect(page).toHaveURL(/#\/user\?id=\d+$/);
    await expect(page.locator('#pageTitle')).toHaveText('User Profile');
    const body = page.locator('#pageBody');
    await expect(body.getByRole('tab', { name: 'Devices' })).toBeVisible();
    await expect(body.locator('.kpi-label').filter({ hasText: /^Listening time$/ })).toHaveCount(1);
    await expect(body.getByText('Time spent each day')).toBeVisible();
    // Schema 15: notes and tags, when they listen, skips and replays, searches.
    await expect(body.locator('.profile-notes')).toContainText('Early tester from the Telugu group.');
    await expect(body.getByText('When they listen')).toBeVisible();
    await expect(body.getByText(/Most often 9 pm–10 pm/)).toBeVisible();
    await body.locator('.profile-notes').getByRole('button', { name: 'Edit', exact: true }).click();
    await page.getByLabel('New tag').fill('Family');
    await page.getByLabel('New tag').press('Enter');
    await page.locator('.modal').getByRole('button', { name: 'Save' }).click();
    await expect(body.locator('.profile-notes .tag-chips')).toContainText('family');
    await body.getByRole('tab', { name: 'Skips & replays' }).click();
    await expect(body.getByText('Skipped most')).toBeVisible();
    await expect(body.getByText('Comes back to')).toBeVisible();
    await body.getByRole('tab', { name: /Searches/ }).click();
    await expect(body.getByText('old telugu devotional 1980')).toBeVisible();
    await expect(body.getByText('No results').first()).toBeVisible();
    await body.getByRole('tab', { name: 'Overview' }).click();
    // Schema 12: the sign-in history, with the IP address and a chip for a new device.
    await body.getByRole('tab', { name: /Sign-ins/ }).click();
    await expect(body.getByText('203.0.113.7')).toBeVisible();
    await expect(body.getByText('Chrome on Windows')).toBeVisible();
    await expect(body.getByText('New device')).toBeVisible();
    await expect(body.getByText('First sign-in')).toBeVisible();
    await body.getByRole('button', { name: 'Back to All Users' }).click();
    await expect(page).toHaveURL(/#\/users$/);
    expect(errors).toEqual([]);
  });

  test('Top Listeners, At Risk, When They Listen and Do They Come Back show their data', async ({ page }) => {
    const errors = watchErrors(page);
    await mockConsole(page);
    await signedIn(page);
    const body = page.locator('#pageBody');
    // Schema 14: ranked by listening time, with a Today / 7 days / 30 days switch.
    await page.goto('/admin/#/top-listeners');
    await settle(page);
    await expect(body.locator('tbody tr').first()).toContainText('Asha Rao');
    await body.getByRole('radio', { name: '30 days' }).click();
    await expect(page).toHaveURL(/days=30/);
    await expect(body.getByText('Top listeners in the last 30 days')).toBeVisible();
    await body.locator('tbody tr').first().click();
    await expect(page).toHaveURL(/#\/user\?id=\d+$/);
    await page.goto('/admin/#/at-risk');
    await settle(page);
    await expect(body.getByText('Regular listeners who went quiet')).toBeVisible();
    await expect(body.locator('tbody tr')).toHaveCount(5);
    await page.goto('/admin/#/listening-hours');
    await settle(page);
    await expect(body.locator('.heat-cell').first()).toBeVisible();
    await expect(body.getByText('Friday 21:00')).toBeVisible();
    // A list answer reaches the page (it used to be turned into {} and the page looked empty).
    await page.goto('/admin/#/coming-back');
    await settle(page);
    await expect(body.locator('table.cohort-grid tbody tr')).toHaveCount(8);
    await expect(body.getByText('Not yet').first()).toBeVisible();
    await page.goto('/admin/#/signup-journey');
    await settle(page);
    await expect(body.locator('.funnel-step')).toHaveCount(4);
    await page.goto('/admin/#/skipped-songs');
    await settle(page);
    await expect(body.locator('tbody tr').first()).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('Automatic Notifications: the runs, who got the newest one, the switches and a preview (schema 18)', async ({ page }) => {
    const errors = watchErrors(page);
    const { sent } = await mockConsole(page);
    await signedIn(page);
    await page.goto('/admin/#/automatic-notifications');
    await settle(page);
    const body = page.locator('#pageBody');
    await expect(body.locator('.kpi-label').filter({ hasText: /^Messages sent$/ })).toHaveCount(1);
    // Delivered counts devices, never "people minus devices".
    await expect(body.locator('.kpi-label').filter({ hasText: /^Delivered$/ })).toHaveCount(1);
    await expect(body.locator('.kpi-sub').filter({ hasText: /^of 22 devices · 3 missed$/ })).toHaveCount(1);
    await expect(body.locator('.outreach-kinds .card')).toHaveCount(3);
    await expect(body.getByText('Sent each day')).toBeVisible();
    await expect(body.locator('.chart-wrap .legend-item')).toHaveCount(3);
    await expect(body.getByText('Who got the newest run')).toBeVisible();
    await expect(body.getByText('Your week in VinaX').first()).toBeVisible();
    await body.getByRole('radio', { name: '30 days' }).click();
    await expect(page).toHaveURL(/days=30/);
    await body.locator('.outreach-kinds .card').first().getByRole('button', { name: 'Send me a preview' }).click();
    await expect(page.getByText(/Weekly recap preview sent to 2 devices ✓/)).toBeVisible();
    expect(sent.find((s) => s.method === 'POST' && s.path === '/api/admin/outreach')?.body).toEqual({ action: 'preview', kind: 'recap' });
    // The switches live on Notification Rules, with their own previews.
    await page.goto('/admin/#/notification-rules');
    await settle(page);
    const card = page.locator('#setting-outreach');
    await expect(card.getByRole('switch', { name: 'Win-back' })).toBeVisible();
    await expect(card.getByRole('button', { name: 'Send me a preview' })).toHaveCount(3);
    await card.getByRole('switch', { name: 'Win-back' }).click({ force: true });
    await expect(card.locator('.status-chip')).toHaveText('Unsaved changes');
    await card.getByRole('button', { name: 'Save & apply' }).click();
    await page.locator('.modal').getByRole('button', { name: 'Save & apply' }).click();
    await expect(page.getByText('Saved ✓')).toBeVisible();
    expect(sent.find((s) => s.method === 'POST' && s.path === '/api/admin/settings' && (s.body as { key?: string })?.key === 'outreach')?.body).toMatchObject({ key: 'outreach', value: { recap: true, winback: false, release: true } });
    expect(errors).toEqual([]);
  });

  test('Phones & Browsers and time in the app (schema 16)', async ({ page }) => {
    const errors = watchErrors(page);
    await mockConsole(page);
    await signedIn(page);
    await page.goto('/admin/#/phones-browsers');
    await settle(page);
    await expect(page.locator('#pageTitle')).toHaveText('Phones & Browsers');
    const body = page.locator('#pageBody');
    await expect(body.locator('.kpi-label').filter({ hasText: /^On the home screen$/ })).toHaveCount(1);
    await expect(body.getByText('Web app on the home screen')).toBeVisible();
    await expect(body.getByText('SM-A536E')).toBeVisible();
    await expect(body.getByText('Android 14', { exact: true })).toBeVisible();
    // All Users: a time-in-app column beside listening.
    await page.goto('/admin/#/users');
    await settle(page);
    // Hidden until chosen from the Columns picker (the table is wide already).
    await expect(body.locator('th').filter({ hasText: /^Time in app \(30 d\)$/ })).toHaveCount(0);
    await body.getByRole('button', { name: 'Show or hide columns' }).click();
    await page.getByRole('menuitem', { name: /Time in app \(30 d\)/ }).click();
    await expect(body.locator('th').filter({ hasText: /^Time in app \(30 d\)$/ })).toHaveCount(1);
    await expect(body.locator('tbody').getByText('25 h 33 min')).toBeVisible();
    // A profile: the card, and the phone model on the Devices tab.
    await page.locator('#pageBody tbody tr').first().click();
    await expect(page).toHaveURL(/#\/user\?id=\d+$/);
    await expect(body.locator('.kpi-label').filter({ hasText: /^Time in app$/ })).toHaveCount(1);
    await body.getByRole('tab', { name: /Devices/ }).click();
    await expect(body.getByText('Samsung SM-S918B · Android 14')).toBeVisible();
    expect(errors).toEqual([]);
  });
});
