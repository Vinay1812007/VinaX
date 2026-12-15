import { test, expect } from './support/test';
import { mockConsole, signedIn, watchErrors } from './support/consoleMocks';

/**
 * Console rebuild — the shell (/admin/, static files, not the React
 * app): sign-in, the sidebar (kit/menu.js: every job in view, its pages as
 * tabs), search, the router (old addresses redirect, unknown ones say "Page not found"), the top
 * bar (search, date range, theme, profile) and the phone menu. Each page's
 * own behaviour is in console-pages.spec.ts. All non-localhost network is
 * aborted; zero page or console errors allowed.
 */

test.describe('console shell', () => {
  test('the recovery password signs in; a wrong one is refused', async ({ page }) => {
    const errors = watchErrors(page);
    await mockConsole(page);
    await page.goto('/admin/');
    await expect(page.locator('#login')).toBeVisible();
    await expect(page.locator('#gsiBtn')).toContainText('Google sign-in is not set up');
    // Without Google sign-in set up, the recovery password box opens by itself.
    await expect(page.locator('#pwBox')).toHaveAttribute('open', '');
    await page.fill('#token', 'wrong');
    await page.click('#enter');
    await expect(page.locator('#loginErr')).toContainText('not right');
    expect(await page.evaluate(() => sessionStorage.getItem('vinax_admin_token'))).toBeNull();

    await page.fill('#token', 'owner-pass');
    await page.click('#enter');
    await expect(page.locator('#app')).toBeVisible();
    await expect(page).toHaveURL(/#\/dashboard$/);
    await expect(page.locator('#pageTitle')).toHaveText('Dashboard');

    await page.click('#profileBtn');
    await expect(page.locator('#profilePop')).toContainText('Owner');
    await page.locator('#profilePop').getByRole('button', { name: 'Sign out' }).click();
    await expect(page.locator('#login')).toBeVisible();
    await expect(page.locator('#loginErr')).toContainText('Signed out');
    expect(errors).toEqual([]);
  });

  test('the whole menu is in view: every job one click away, its other pages as tabs', async ({ page }) => {
    const errors = watchErrors(page);
    await mockConsole(page);
    await signedIn(page);
    await page.goto('/admin/');
    await expect(page).toHaveURL(/#\/dashboard$/);
    const nav = page.locator('#nav');
    await expect(nav.locator('.nav-group-label')).toHaveText(['People', 'Music', 'Messages', 'App', 'System']);
    await expect(nav.locator('.nav-link')).toHaveText([
      'Dashboard', 'Live', 'Smart Alerts', 'Users', 'Feedback', 'Habits & Places', 'Charts', 'Song Problems', 'Searches', 'Find & Block',
      'Notifications', 'Email', 'Rules & Setup', 'App Settings', 'Google Search', 'A/B Tests', 'App Errors', 'Health Checks', 'Database', 'Admins & Log',
    ]);
    // Nothing is folded away, and the Dashboard, a job with one page, has no tabs.
    for (const link of await nav.locator('.nav-link').all()) await expect(link).toBeVisible();
    await expect(page.locator('.page-tab')).toHaveCount(0);

    await nav.getByRole('link', { name: 'Users', exact: true }).click();
    await expect(page).toHaveURL(/#\/users$/);
    await expect(page.locator('#crumbs')).toHaveText('People/Users');
    await expect(page.locator('#pageTitle')).toHaveText('All Users');
    await expect(page.locator('#pageDesc')).toContainText('Everyone who signed in');
    const tabs = page.getByRole('navigation', { name: 'Users pages' });
    await expect(tabs.getByRole('link')).toHaveText(['All Users', 'Top Listeners', 'At Risk']);
    await tabs.getByRole('link', { name: 'At Risk' }).click();
    await expect(page).toHaveURL(/#\/at-risk$/);
    await expect(page.locator('#pageTitle')).toHaveText('At Risk');
    await expect(tabs.getByRole('link', { name: 'At Risk' })).toHaveAttribute('aria-current', 'page');
    // The menu still says where you are, and Back goes back.
    await expect(nav.locator('[aria-current="page"]')).toHaveText('Users');
    await page.goBack();
    await expect(page.locator('#pageTitle')).toHaveText('All Users');
    // A person's profile belongs to Users.
    await page.goto('/admin/#/user?id=1001');
    await expect(nav.locator('[aria-current="page"]')).toHaveText('Users');
    await expect(page.locator('#envChip')).toHaveText('Test site');
    expect(errors).toEqual([]);
  });

  test('a tab asks before it drops an unfinished message', async ({ page }) => {
    await mockConsole(page);
    await signedIn(page);
    await page.goto('/admin/#/send-notification');
    await page.getByLabel('Title', { exact: true }).fill('New songs');
    const tabs = page.getByRole('navigation', { name: 'Notifications pages' });
    await tabs.getByRole('link', { name: 'Sent History' }).click();
    await expect(page.locator('.modal')).toContainText('Leave without saving?');
    await page.locator('.modal').getByRole('button', { name: 'Cancel' }).click();
    await expect(page).toHaveURL(/#\/send-notification$/);
    await expect(page.getByLabel('Title', { exact: true })).toHaveValue('New songs');
  });

  test('search offers the pages opened last, then finds any page by what it does', async ({ page }) => {
    const errors = watchErrors(page);
    await mockConsole(page);
    await signedIn(page);
    await page.goto('/admin/#/rising-songs');
    await expect(page.locator('#pageTitle')).toHaveText('Rising Songs');
    await page.goto('/admin/#/dashboard');
    await expect(page.locator('#pageTitle')).toHaveText('Dashboard');
    await page.click('#paletteBtn');
    const list = page.locator('.palette-list');
    await expect(list.locator('.palette-group').first()).toHaveText('Recently opened');
    await expect(list.getByRole('option').first()).toContainText('Rising Songs');
    await page.keyboard.type('keys');
    await expect(list.getByRole('option').first()).toContainText('API Keys Status');
    await expect(list.getByRole('option').first()).toContainText('System › Health Checks');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#\/api-keys$/);
    expect(errors).toEqual([]);
  });

  test('old addresses redirect and unknown ones say Page not found', async ({ page }) => {
    const errors = watchErrors(page);
    await mockConsole(page);
    await signedIn(page);
    const cases: Array<[string, RegExp]> = [
      ['#/overview', /#\/dashboard$/],
      ['#/listeners', /#\/users$/],
      ['#/publish', /#\/app-settings\/home-screen$/],
      ['#/notify', /#\/send-notification$/],
      ['#/notify/push', /#\/notification-setup$/],
      ['#/analytics/errors', /#\/app-errors$/],
      ['#/analytics', /#\/top-songs$/],
      ['#/catalog', /#\/find-music$/],
      ['#/experiments', /#\/ab-tests$/],
      ['#/seo', /#\/google-search$/],
      // Every tab of the pages split up in the one-job-per-page rebuild.
      ['#/health/errors?range=1', /#\/app-errors\?range=1$/],
      ['#/health/checks', /#\/server-checks$/],
      ['#/health', /#\/app-errors$/],
      ['#/live/rooms', /#\/listen-together$/],
      ['#/song-stats/places', /#\/where-users-are$/],
      ['#/library/blocked', /#\/blocked-music$/],
      ['#/search-insights/nothing-found', /#\/search-no-results$/],
      ['#/notifications/history', /#\/sent-notifications$/],
      ['#/database/changes', /#\/change-log$/],
      ['#/google-search/pages', /#\/page-check$/],
      ['#/google-search', /#\/google-search$/],
      ['#/app-settings/notification-rules', /#\/notification-rules$/],
      ['#/users?user=1001', /#\/user\?id=1001$/],
    ];
    for (const [from, to] of cases) {
      await page.goto('/admin/' + from);
      await expect(page, from).toHaveURL(to);
    }
    await page.goto('/admin/#/send-notification');
    await expect(page.locator('#pageTitle')).toHaveText('Send Notification');
    await page.goto('/admin/#/no-such-page');
    await expect(page.getByText('Page not found').first()).toBeVisible();
    await page.getByRole('button', { name: 'Go to Dashboard' }).click();
    await expect(page).toHaveURL(/#\/dashboard$/);
    expect(errors).toEqual([]);
  });

  test('Ctrl+K searches pages and settings', async ({ page }) => {
    const errors = watchErrors(page);
    await mockConsole(page);
    await signedIn(page);
    await page.goto('/admin/#/dashboard');
    // The shortcut only works once the console is on screen (app.js ignores
    // it while the sign-in check is still running): wait for the page first.
    await expect(page.locator('#pageTitle')).toHaveText('Dashboard');
    await page.keyboard.press('Control+k');
    await expect(page.locator('.palette input')).toBeFocused();
    await page.keyboard.type('notification rules');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#\/notification-rules/);
    // A second press is ignored while the first palette is still closing.
    await expect(page.locator('.palette')).toHaveCount(0);
    await expect(page.locator('#pageTitle')).toHaveText('Notification Rules');
    await page.keyboard.press('Control+k');
    await expect(page.locator('.palette input')).toBeFocused();
    await page.keyboard.type('google search');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#\/google-search/);
    expect(errors).toEqual([]);
  });

  test('date range, theme and auto-refresh controls work', async ({ page }) => {
    const errors = watchErrors(page);
    await mockConsole(page);
    await signedIn(page);
    await page.goto('/admin/#/dashboard');
    const range = page.locator('#rangeHost select');
    await expect(range).toBeVisible();
    await range.selectOption('30');
    await expect(page).toHaveURL(/range=30/);
    // Theme lives in the profile menu.
    await page.click('#profileBtn');
    await page.locator('#profilePop #themeSel').selectOption('light');
    await expect(page.locator('html')).toHaveClass(/light/);
    await page.locator('#themeSel').selectOption('dark');
    await expect(page.locator('html')).not.toHaveClass(/light/);
    // Auto-refresh lives in the menu beside Refresh.
    await page.click('#autoBtn');
    await expect(page.locator('#autoPop')).toBeVisible();
    await expect(page.locator('#profilePop')).toBeHidden();
    await page.locator('#autoRefresh').check({ force: true });
    await expect(page.locator('#autoMs')).toBeEnabled();
    await expect(page.locator('#refreshGroup')).toHaveClass(/is-auto/);
    await page.keyboard.press('Escape');
    await expect(page.locator('#autoPop')).toBeHidden();
    await expect(page.locator('#updated')).toContainText('Last updated');
    await page.goto('/admin/#/users');
    await expect(page.locator('#rangeHost')).toBeHidden();
    expect(errors).toEqual([]);
  });

  test('on a phone the menu opens and closes', async ({ page }) => {
    const errors = watchErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await mockConsole(page);
    await signedIn(page);
    await page.goto('/admin/#/dashboard');
    await expect(page.locator('#sidebar')).not.toBeInViewport();
    await page.click('#menuBtn');
    await expect(page.locator('#sidebar')).toBeInViewport();
    await page.getByRole('link', { name: 'Feedback' }).click();
    await expect(page).toHaveURL(/#\/feedback/);
    await expect(page.locator('#sidebar')).not.toBeInViewport();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
  });

  test('on a phone: a bottom bar, two stat cards a row, tables as cards, no sideways scroll', async ({ page }) => {
    const errors = watchErrors(page);
    await page.setViewportSize({ width: 375, height: 812 });
    await mockConsole(page);
    await signedIn(page);
    await page.goto('/admin/#/users');
    const bar = page.locator('#bottomBar');
    await expect(bar).toBeVisible();
    await expect(bar.getByRole('link', { name: 'Users' })).toHaveAttribute('aria-current', 'page');
    // Each person is a card: no header row, the name spans the card.
    const row = page.locator('#pageBody .dt tbody tr').first();
    await expect(row).toBeVisible();
    await expect(page.locator('#pageBody .dt thead').first()).toBeHidden();
    const [cardBox, nameBox] = await Promise.all([row.boundingBox(), row.locator('td.cell-primary').boundingBox()]);
    expect(nameBox!.width).toBeGreaterThan(cardBox!.width * 0.7);
    // Stat cards: two to a row.
    const stats = page.locator('#pageBody .kpis.stats').first().locator('.stat-wrap');
    const [a, b, c] = await Promise.all([0, 1, 2].map((i) => stats.nth(i).boundingBox()));
    expect(Math.abs(a!.y - b!.y)).toBeLessThan(2);
    expect(c!.y).toBeGreaterThan(a!.y + 10);
    for (const path of ['users', 'feedback', 'dashboard', 'notification-rules']) {
      await page.goto(`/admin/#/${path}`);
      await page.waitForTimeout(300);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, path).toBeLessThanOrEqual(1);
    }
    // A page outside the bar lights up Menu; Menu opens the drawer.
    await expect(bar.getByRole('button', { name: 'Menu' })).toHaveClass(/\bon\b/);
    await bar.getByRole('button', { name: 'Menu' }).click();
    await expect(page.locator('#sidebar')).toBeInViewport();
    await page.locator('#scrimNav').click({ position: { x: 360, y: 400 } });
    await bar.getByRole('link', { name: 'Dashboard' }).click();
    await expect(page).toHaveURL(/#\/dashboard/);
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(bar).toBeHidden();
    expect(errors).toEqual([]);
  });

  test('an owner sees the database update banner while the database is behind', async ({ page }) => {
    await mockConsole(page, { schema: 7 });
    await signedIn(page);
    await page.goto('/admin/#/dashboard');
    await expect(page.locator('#dbBanner')).toContainText('database update');
  });
});
