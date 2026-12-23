/**
 * VinaX AI (/vinaxai): the shell and the conversation in a real browser,
 * against the built app, with every /api/ai/* call answered by the test.
 * The sign-in gate, a new chat, a reply streaming in, Stop, refusals, the
 * page's own states, the phone drawer, search, the collapsed rail, the old
 * /VinaXAI address, and accessibility scans in both themes and on a phone.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type Route } from './support/test';
import { latestNotesFingerprint } from '../src/constants/changelog';

const CONV = '0b6c2f6e-1c1e-4b51-9a57-3d1f3e2a9b10';
const OTHER = '7d1e0f4a-2b3c-4d5e-8f90-1a2b3c4d5e6f';
const MODELS = { enabled: true, configured: true, groups: ['balanced'], models: [{ id: 'groq:openai/gpt-oss-120b', name: 'GPT-OSS 120B', provider: 'Groq', group: 'balanced', description: '', flags: { vision: false, web: false, thinking: true, code: false }, available: true }] };
const CHATS = [
  { id: OTHER, title: 'Goa trip in March', starred: true, activeLeafId: null, createdAt: '2026-12-01T10:00:00Z', updatedAt: '2026-12-18T10:00:00Z' },
  { id: CONV, title: 'Raga Yaman', starred: false, activeLeafId: null, createdAt: '2026-12-01T10:00:00Z', updatedAt: '2026-12-17T10:00:00Z' },
];
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const sse = (events: Array<[string, unknown]>): string => events.map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`).join('');
const REPLY = sse([
  ['meta', { conversationId: CONV, userMessageId: '11111111-1111-4111-8111-111111111111', assistantMessageId: '22222222-2222-4222-8222-222222222222', model: { id: 'groq:openai/gpt-oss-120b', name: 'GPT-OSS 120B', provider: 'Groq' } }],
  ['title', { title: 'Raga Yaman' }],
  ['text', { delta: 'Yaman is an evening raga of the Kalyan thaat.\n\n' }],
  ['text', { delta: 'It uses a sharp fourth.' }],
  ['done', { stopReason: 'end', usage: { input: 10, output: 20 } }],
]);

interface Options { models?: unknown; modelsOffline?: boolean; chat?: (route: Route) => Promise<void> | void; theme?: 'dark' | 'light' }

async function setup(page: Page, o: Options = {}) {
  const posted: unknown[] = [];
  await page.addInitScript(([theme, fp]) => {
    localStorage.setItem('vinax.settings.v1', JSON.stringify({ state: { theme, pinnedLanguages: ['telugu'] }, version: 2 }));
    localStorage.setItem('vinax.onboarded.v1', 'true');
    localStorage.setItem('vinax.analytics-consent', 'false');
    localStorage.setItem('vinax.last-seen-version', JSON.stringify(fp));
  }, [o.theme ?? 'dark', latestNotesFingerprint()] as const);
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (!url.origin.startsWith('http://localhost')) return route.abort();
    if (url.pathname === '/api/ai/models') return o.modelsOffline ? route.abort('internetdisconnected') : route.fulfill({ json: o.models ?? MODELS });
    if (url.pathname === '/api/ai/chat') {
      posted.push(route.request().postDataJSON());
      return (o.chat ?? ((r) => r.fulfill({ status: 200, contentType: 'text/event-stream', body: REPLY })))(route);
    }
    if (url.pathname === '/api/ai/conversations') {
      const q = (url.searchParams.get('q') ?? '').toLowerCase();
      return route.fulfill({ json: { items: CHATS.filter((c) => !q || c.title.toLowerCase().includes(q)), nextCursor: null } });
    }
    if (url.pathname === `/api/ai/conversations/${CONV}`) return route.fulfill({ json: { conversation: { id: CONV, title: 'Raga Yaman', starred: false, activeLeafId: null, createdAt: '', updatedAt: '' }, messages: [] } });
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: {} });
    return route.continue();
  });
  return posted;
}

const box = (page: Page) => page.getByRole('textbox', { name: 'Message VinaX AI' });
const conv = (page: Page) => page.getByRole('region', { name: 'Conversation' });

async function scan(page: Page): Promise<string[]> {
  const r = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  return r.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`);
}

test('signed out, /vinaxai sends you to sign in, not to the chat', async ({ page }) => {
  await setup(page);
  await page.goto('/vinaxai?e2e-signed-out');
  await expect(page).toHaveURL(/\/login\?next=%2Fvinaxai/);
  await expect(box(page)).toHaveCount(0);
});

test('a new chat greets you by name; a starting point fills the box and never sends', async ({ page }) => {
  const posted = await setup(page);
  await page.goto('/vinaxai');
  await expect(page.getByRole('heading', { level: 1, name: /Good (morning|afternoon|evening), Tester/ })).toBeVisible();
  await expect(box(page)).toBeFocused();
  await page.getByRole('button', { name: 'Learn' }).click();
  await expect(box(page)).toHaveValue('Explain simply how ');
  await expect(box(page)).toBeFocused();
  expect(posted).toHaveLength(0);
  await expect(page.getByRole('button', { name: 'Send' })).toBeEnabled();
});

test('Enter sends, the reply streams in, and the chat gets its own address', async ({ page }) => {
  const posted = await setup(page);
  await page.goto('/vinaxai');
  await box(page).fill('Tell me about raga Yaman');
  await box(page).press('Enter');
  await expect(conv(page).getByText('Tell me about raga Yaman')).toBeVisible();
  await expect(conv(page).getByText('Yaman is an evening raga of the Kalyan thaat.')).toBeVisible();
  await expect(conv(page).getByText('It uses a sharp fourth.')).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/vinaxai/c/${CONV}$`));
  await expect(page).toHaveTitle(/Raga Yaman/);
  expect(posted[0]).toMatchObject({ conversationId: null, mode: 'auto', content: [{ type: 'text', text: 'Tell me about raga Yaman' }] });
  await expect(box(page)).toHaveValue('');
  await expect(page.getByRole('textbox', { name: 'Message VinaX AI' })).toHaveAttribute('placeholder', 'Reply to VinaX AI');
});

test('lists in a reply keep their numbers and bullets', async ({ page }) => {
  const body = REPLY.replace('It uses a sharp fourth.', '1. Aroha\\n2. Avaroha\\n\\n- Evening\\n- Calm');
  await setup(page, { chat: (r) => r.fulfill({ status: 200, contentType: 'text/event-stream', body }) });
  await page.goto('/vinaxai');
  await box(page).fill('Tell me about raga Yaman');
  await box(page).press('Enter');
  await expect(conv(page).getByRole('listitem').filter({ hasText: 'Avaroha' })).toHaveCSS('list-style-type', 'decimal');
  await expect(conv(page).getByRole('listitem').filter({ hasText: 'Calm' })).toHaveCSS('list-style-type', 'disc');
});

test('Shift+Enter starts a new line instead of sending', async ({ page }) => {
  const posted = await setup(page);
  await page.goto('/vinaxai');
  await box(page).fill('First line');
  await box(page).press('Shift+Enter');
  await box(page).pressSequentially('Second line');
  await expect(box(page)).toHaveValue('First line\nSecond line');
  expect(posted).toHaveLength(0);
});

test('Stop ends a reply that has not started, gives the text back, and never sends it again', async ({ page }) => {
  const posted = await setup(page, { chat: () => new Promise<void>(() => undefined) });
  await page.goto('/vinaxai');
  await box(page).fill('A slow question');
  await page.getByRole('button', { name: 'Send' }).click();
  const stop = page.getByRole('button', { name: 'Stop' });
  await expect(stop).toBeVisible();
  await stop.click();
  await expect(page.getByRole('button', { name: 'Send' })).toBeVisible();
  await expect(box(page)).toHaveValue('A slow question');
  await page.waitForTimeout(300);
  expect(posted).toHaveLength(1);
});

test('a refusal before the reply shows a calm notice and keeps the text', async ({ page }) => {
  await setup(page, { chat: (r) => r.fulfill({ status: 429, json: { error: 'daily_limit' } }) });
  await page.goto('/vinaxai');
  await box(page).fill('Hello');
  await box(page).press('Enter');
  await expect(page.getByRole('alert')).toContainText('You’ve used today’s messages. They reset tomorrow.');
  await expect(box(page)).toHaveValue('Hello');
  await page.getByRole('button', { name: 'Dismiss' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('switched off by the owner, the page says so calmly', async ({ page }) => {
  await setup(page, { models: { ...MODELS, enabled: false } });
  await page.goto('/vinaxai');
  await expect(page.getByRole('heading', { name: 'VinaX AI is switched off for now' })).toBeVisible();
  await expect(box(page)).toHaveCount(0);
});

test('unavailable, the page offers to try again', async ({ page }) => {
  await setup(page, { models: { enabled: true, configured: false, groups: [], models: [] } });
  await page.goto('/vinaxai');
  await expect(page.getByRole('heading', { name: 'VinaX AI isn’t available right now' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
});

test('with no connection, the page says you are offline and offers to try again', async ({ page }) => {
  await setup(page, { modelsOffline: true });
  await page.goto('/vinaxai');
  await expect(page.getByRole('heading', { level: 1, name: 'You’re offline' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
});

test('Escape in the box stops a reply, and the box keeps focus through the first send', async ({ page }) => {
  await setup(page, { chat: () => new Promise<void>(() => undefined) });
  await page.goto('/vinaxai');
  await box(page).fill('A slow question');
  await box(page).press('Enter');
  await expect(page.getByRole('button', { name: 'Stop' })).toBeVisible();
  await expect(box(page)).toBeFocused();
  await box(page).press('Escape');
  await expect(page.getByRole('button', { name: 'Send' })).toBeVisible();
});

test('on a phone, a link in the drawer closes it', async ({ page }) => {
  await setup(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/vinaxai');
  await page.getByRole('button', { name: 'Open menu' }).click();
  await page.getByRole('dialog', { name: 'VinaX AI menu' }).getByRole('link', { name: 'Settings' }).click();
  await expect(page.getByRole('dialog', { name: 'VinaX AI menu' })).toHaveCount(0);
  await expect(page).toHaveURL(/\/vinaxai\/settings\/general$/);
});

test('the sidebar lists starred and recent chats and opens one', async ({ page }) => {
  await setup(page);
  await page.goto('/vinaxai');
  const starred = page.getByRole('region', { name: 'Starred' });
  await expect(starred.getByRole('link', { name: 'Goa trip in March' })).toBeVisible();
  await page.getByRole('region', { name: 'Recent' }).getByRole('link', { name: 'Raga Yaman' }).click();
  await expect(page).toHaveURL(new RegExp(`/vinaxai/c/${CONV}$`));
});

test('VinaX Music in the sidebar goes back to the music app', async ({ page }) => {
  await setup(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/vinaxai');
  const music = page.getByRole('navigation', { name: 'VinaX AI' }).getByRole('link', { name: 'VinaX Music' });
  await expect(music).toHaveAttribute('href', '/');
  await music.click();
  await expect(page).toHaveURL(/\/$/);
});

test('Ctrl+K opens the chat search; the Chats page search narrows the list', async ({ page }) => {
  await setup(page);
  await page.goto('/vinaxai');
  // The page's shortcut handler mounts with the lazy VinaX AI page: press only once it is there.
  await expect(box(page)).toBeVisible();
  await page.keyboard.press('ControlOrMeta+k');
  await expect(page.getByRole('dialog', { name: 'Search chats' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.goto('/vinaxai/chats?search=1');
  const search = page.getByRole('searchbox', { name: 'Search chats' });
  await expect(search).toBeFocused();
  await expect(page.getByRole('region', { name: 'Chats' }).getByRole('link', { name: /Raga Yaman/ })).toBeVisible();
  await search.fill('goa');
  await expect(page.getByRole('region', { name: 'Chats' }).getByRole('link', { name: /Raga Yaman/ })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Chats' }).getByRole('link', { name: /Goa trip in March/ })).toBeVisible();
});

test('the listed keyboard shortcuts work: new chat, settings, the shortcuts list', async ({ page }) => {
  await setup(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/vinaxai/c/${CONV}`);
  // The page's shortcut handler mounts with the lazy VinaX AI page: press only once it is there.
  await expect(box(page)).toBeVisible();
  await page.keyboard.press('ControlOrMeta+Shift+O');
  await expect(page).toHaveURL(/\/vinaxai$/);
  await page.keyboard.press('ControlOrMeta+,');
  await expect(page).toHaveURL(/\/vinaxai\/settings\/general$/);
  await page.keyboard.press('ControlOrMeta+/');
  await expect(page).toHaveURL(/\/vinaxai\/settings\/shortcuts$/);
});

test('the sidebar collapses to a rail and comes back', async ({ page }) => {
  await setup(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/vinaxai');
  await page.getByRole('button', { name: 'Collapse sidebar' }).click();
  await expect(page.getByRole('button', { name: 'Open sidebar' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Starred' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Open sidebar' }).click();
  await expect(page.getByRole('region', { name: 'Starred' })).toBeVisible();
});

test('on a phone the sidebar is a drawer: it opens from the menu and closes with Escape', async ({ page }) => {
  await setup(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/vinaxai');
  await expect(page.getByRole('region', { name: 'Starred' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Open menu' }).click();
  const drawer = page.getByRole('dialog', { name: 'VinaX AI menu' });
  await expect(drawer.getByRole('link', { name: 'Goa trip in March' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(drawer).toHaveCount(0);
  await expect(box(page)).toBeVisible();
});

test('the old /VinaXAI address lands on /vinaxai', async ({ page }) => {
  await setup(page);
  await page.goto('/VinaXAI');
  await expect(page).toHaveURL(/\/vinaxai$/);
  await expect(box(page)).toBeVisible();
});

for (const theme of ['dark', 'light'] as const) {
  test(`a new chat and a finished reply have no WCAG A/AA violations (${theme})`, async ({ page }) => {
    await setup(page, { theme });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/vinaxai');
    await expect(box(page)).toBeVisible();
    expect(await scan(page)).toEqual([]);
    await box(page).fill('Tell me about raga Yaman');
    await box(page).press('Enter');
    await expect(conv(page).getByText('It uses a sharp fourth.')).toBeVisible();
    expect(await scan(page)).toEqual([]);
  });
}

test('on a phone, the conversation and the open drawer have no WCAG A/AA violations', async ({ page }) => {
  await setup(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/vinaxai');
  await box(page).fill('Tell me about raga Yaman');
  await box(page).press('Enter');
  await expect(conv(page).getByText('It uses a sharp fourth.')).toBeVisible();
  expect(await scan(page)).toEqual([]);
  await page.getByRole('button', { name: 'Open menu' }).click();
  await expect(page.getByRole('dialog', { name: 'VinaX AI menu' })).toBeVisible();
  expect(await scan(page)).toEqual([]);
});
