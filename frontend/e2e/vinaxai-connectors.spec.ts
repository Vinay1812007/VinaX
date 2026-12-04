/**
 * VinaX AI connectors in a real browser, against the built app with every
 * /api/ai/* call answered by the test: the + menu's connector switches, a
 * message that carries the connectors it has on, the tool-call rows a reply
 * shows (running, then done, opening to the answer), and Settings →
 * Connectors adding a custom MCP server.
 */
import { expect, test, type Page } from './support/test';
import { latestNotesFingerprint } from '../src/constants/changelog';

const CONV = '0b6c2f6e-1c1e-4b51-9a57-3d1f3e2a9b10';
const C1 = '11111111-1111-4111-8111-111111111111';
const MODELS = {
  enabled: true, configured: true, groups: ['balanced'],
  models: [{ id: 'groq:openai/gpt-oss-120b', name: 'GPT-OSS 120B', provider: 'Groq', group: 'balanced', description: '', flags: { vision: false, web: false, thinking: true, code: false, tools: true }, available: true }],
  connectors: { enabled: true, custom: true, builtin: [{ id: 'vinax-music', name: 'VinaX Music', description: 'Search VinaX’s catalogue and control what is playing.', tools: ['search_songs', 'play_music'] }, { id: 'web', name: 'Web', description: 'Search the web and read pages.', tools: ['read_page'] }] },
};
const sse = (events: Array<[string, unknown]>): string => events.map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`).join('');
const CALL = { id: 'c1', connector: 'vinax-music', connectorName: 'VinaX Music', name: 'search_songs', input: '{"query":"raavana"}', output: '', status: 'calling', ms: 0 };
const REPLY = sse([
  ['meta', { conversationId: CONV, userMessageId: '11111111-1111-4111-8111-111111111112', assistantMessageId: '22222222-2222-4222-8222-222222222222', model: { id: 'groq:openai/gpt-oss-120b', name: 'GPT-OSS 120B', provider: 'Groq' }, connectors: ['vinax-music'] }],
  ['title', { title: 'Raavana' }],
  ['tool', CALL],
  ['tool', { ...CALL, status: 'done', output: '1. Raavana — Divya Kumar · Jai Lava Kusa', ms: 410 }],
  ['text', { delta: 'Raavana is sung by **Divya Kumar**.' }],
  ['done', { stopReason: 'end', saved: true }],
]);

async function setup(page: Page) {
  const posted: unknown[] = [];
  const connectors = { enabled: true, custom: true, max: 10, builtin: MODELS.connectors.builtin, items: [] as unknown[] };
  await page.addInitScript((fp) => {
    localStorage.setItem('vinax.settings.v1', JSON.stringify({ state: { theme: 'dark', pinnedLanguages: ['telugu'] }, version: 2 }));
    localStorage.setItem('vinax.onboarded.v1', 'true');
    localStorage.setItem('vinax.analytics-consent', 'false');
    localStorage.setItem('vinax.last-seen-version', JSON.stringify(fp));
  }, latestNotesFingerprint());
  await page.route('**/*', async (route) => {
    const r = route.request();
    const url = new URL(r.url());
    if (!url.origin.startsWith('http://localhost')) return route.abort();
    if (url.pathname === '/api/ai/models') return route.fulfill({ json: MODELS });
    if (url.pathname === '/api/ai/chat') {
      posted.push(r.postDataJSON());
      return route.fulfill({ status: 200, contentType: 'text/event-stream', body: REPLY });
    }
    if (url.pathname === '/api/ai/connectors' && r.method() === 'GET') return route.fulfill({ json: connectors });
    if (url.pathname === '/api/ai/connectors' && r.method() === 'POST') {
      const body = r.postDataJSON() as { name?: string; url: string; auth?: unknown };
      posted.push({ connector: body });
      if (body.url.includes('dead')) return route.fulfill({ status: 422, json: { error: 'cannot_connect', reason: 'http' } });
      const item = { id: C1, name: body.name ?? 'notes.example.com', url: body.url, hasAuth: !!body.auth, authKind: body.auth ? 'bearer' : null, enabled: true, tools: [{ name: 'lookup', description: 'Look a thing up' }], toolsAt: '2026-12-03T00:00:00Z', lastError: null, createdAt: '2026-12-03T00:00:00Z', updatedAt: '2026-12-03T00:00:00Z' };
      connectors.items = [item];
      return route.fulfill({ status: 201, json: { connector: item } });
    }
    if (url.pathname === `/api/ai/conversations/${CONV}`) return route.fulfill({ json: { conversation: { id: CONV, title: 'Raavana', starred: false, activeLeafId: null, createdAt: '', updatedAt: '' }, messages: [] } });
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { items: [], nextCursor: null } });
    return route.continue();
  });
  return posted;
}

test('a connector switched on in the + menu goes with the message; the reply shows the tool call and opens it', async ({ page }) => {
  const posted = await setup(page);
  await page.goto('/vinaxai');
  await page.getByRole('button', { name: 'More options' }).click();
  const music = page.getByRole('menuitemcheckbox', { name: /VinaX Music/ });
  await expect(music).toHaveAttribute('aria-checked', 'false');
  await music.click();
  await expect(music).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('Escape');
  await expect(page.locator('.vx-ai-pill-conn')).toHaveText('VinaX Music');
  const box = page.getByRole('textbox', { name: 'Message VinaX AI' });
  await box.fill('Who sang Raavana?');
  await box.press('Enter');
  await expect(page.locator('.vx-ai-md strong')).toHaveText('Divya Kumar');
  expect(posted[0]).toMatchObject({ connectors: ['vinax-music'] });
  const row = page.getByRole('button', { name: /Searched VinaX Music/ });
  await expect(row).toBeVisible();
  await row.click();
  await expect(page.getByText('1. Raavana — Divya Kumar · Jai Lava Kusa')).toBeVisible();
  await expect(page.getByRole('heading', { name: /1 tool call/ })).toBeVisible();
  // The switch is remembered on this device.
  await page.reload();
  await page.getByRole('button', { name: 'More options' }).click();
  await expect(page.getByRole('menuitemcheckbox', { name: /VinaX Music/ })).toHaveAttribute('aria-checked', 'true');
});

test('Settings → Connectors adds a custom MCP server (and says when one cannot be reached)', async ({ page }) => {
  const posted = await setup(page);
  await page.goto('/vinaxai');
  await page.getByRole('button', { name: 'More options' }).click();
  await page.getByRole('menuitem', { name: 'Manage connectors…' }).click();
  await expect(page).toHaveURL(/\/vinaxai\/settings\/connectors$/);
  const dialog = page.locator('.vx-ai-setpage');
  await expect(dialog.getByRole('heading', { name: 'Connectors', exact: true })).toBeVisible();
  await expect(dialog.getByRole('switch', { name: /^VinaX Music/ })).toBeVisible();
  await dialog.getByRole('button', { name: 'Add custom connector' }).click();
  const form = dialog.getByRole('form', { name: 'Add custom connector' });
  await form.getByLabel('Remote MCP server URL').fill('https://dead.example.com/mcp');
  await form.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(form.getByRole('alert')).toContainText('Couldn’t reach that server');
  await form.getByLabel('Name').fill('Notes');
  await form.getByLabel('Remote MCP server URL').fill('https://notes.example.com/mcp');
  await form.getByLabel('Authentication').selectOption('token');
  await form.getByLabel('Token').fill('tok-123');
  await form.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(dialog.getByText('Notes', { exact: true })).toBeVisible();
  await expect(dialog.getByText(/1 tool: lookup/)).toBeVisible();
  const sent = posted.find((p) => (p as { connector?: unknown }).connector && String((p as { connector: { url: string } }).connector.url).includes('notes')) as { connector: { name: string; auth: { token: string } } };
  expect(sent.connector).toMatchObject({ name: 'Notes', auth: { token: 'tok-123' } });
  // A connector just added is on for new messages, and listed in the + menu.
  await page.goto('/vinaxai');
  await page.getByRole('button', { name: 'More options' }).click();
  await expect(page.getByRole('menuitemcheckbox', { name: /Notes/ })).toHaveAttribute('aria-checked', 'true');
});
