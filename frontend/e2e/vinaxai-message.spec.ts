/**
 * VinaX AI replies (ui/message) in a real browser, against the built app,
 * with every /api/ai/* call answered by the test: Markdown, code, tables,
 * maths-free prices, citations and sources, the thinking fold, tool and
 * search steps, Copy, thumbs with a reason, Retry, Edit with ‹ n / m ›
 * versions, questions cards, and accessibility scans in both themes.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type Route } from './support/test';
import { latestNotesFingerprint } from '../src/constants/changelog';

const CONV = '0b6c2f6e-1c1e-4b51-9a57-3d1f3e2a9b10';
const MODEL = { id: 'groq:openai/gpt-oss-120b', name: 'GPT-OSS 120B', provider: 'Groq' };
const MODELS = { enabled: true, configured: true, groups: ['balanced'], models: [{ ...MODEL, group: 'balanced', description: '', flags: { vision: false, web: true, thinking: true, code: false }, available: true }] };
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const U1 = '11111111-1111-4111-8111-111111111111';
const R1 = '22222222-2222-4222-8222-222222222222';

const RICH = [
  '## Raga Yaman',
  '',
  'Yaman is an **evening** raga [1]. Tickets cost $5 and $10.',
  '',
  'A circle’s area is $\\pi r^2$.',
  '',
  '| Swara | Note |',
  '|---|---|',
  '| Ma | sharp, tivra |',
  '',
  '```python',
  'notes = ["Ni", "Re", "Ga"]',
  'print(notes)',
  '```',
  '',
  '<b>not bold</b>',
].join('\n');
const SOURCES = { via: 'search', queries: ['raga yaman'], items: [{ n: 1, url: 'https://music.example/yaman', title: 'About Yaman', site: 'music.example', snippet: 'An evening raga.' }] };

const sse = (events: Array<[string, unknown]>): string => events.map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`).join('');
const reply = (ids: { user: string; reply: string }, body: Array<[string, unknown]>) => sse([
  ['meta', { conversationId: CONV, userMessageId: ids.user, assistantMessageId: ids.reply, model: MODEL }],
  ...body,
  ['done', { stopReason: 'end' }],
]);

const serverMsg = (id: string, parentId: string | null, role: 'user' | 'assistant', text: string, extra: Record<string, unknown> = {}) => ({
  id, parentId, role, content: [{ type: 'text', text }], thinking: null, thinkingMs: null, model: role === 'assistant' ? MODEL : null, stopReason: role === 'assistant' ? 'end' : null, createdAt: `2026-12-20T10:00:0${role === 'user' ? 0 : 1}Z`, ...extra,
});
const SAVED = [
  serverMsg(U1, null, 'user', 'Tell me about Yaman'),
  serverMsg(R1, U1, 'assistant', RICH, {
    thinking: 'The listener wants the basics of Yaman.', thinkingMs: 4200, sources: SOURCES,
    tools: [{ id: 't1', connector: 'music', connectorName: 'Library', name: 'search_songs', input: '{"q":"yaman"}', output: '3 songs', status: 'done', ms: 640 }],
  }),
];

interface Options { chat?: (route: Route) => Promise<void> | void; theme?: 'dark' | 'light'; saved?: unknown[] | null }

async function setup(page: Page, o: Options = {}) {
  const posted: Array<{ path: string; body: unknown }> = [];
  await page.addInitScript(([theme, fp]) => {
    localStorage.setItem('vinax.settings.v1', JSON.stringify({ state: { theme, pinnedLanguages: ['telugu'] }, version: 2 }));
    localStorage.setItem('vinax.onboarded.v1', 'true');
    localStorage.setItem('vinax.analytics-consent', 'false');
    localStorage.setItem('vinax.last-seen-version', JSON.stringify(fp));
  }, [o.theme ?? 'dark', latestNotesFingerprint()] as const);
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (!url.origin.startsWith('http://localhost')) return route.abort();
    if (url.pathname === '/api/ai/models') return route.fulfill({ json: MODELS });
    if (url.pathname === '/api/ai/chat') {
      posted.push({ path: url.pathname, body: route.request().postDataJSON() });
      return (o.chat ?? ((r) => r.fulfill({ status: 200, contentType: 'text/event-stream', body: reply({ user: U1, reply: R1 }, [['text', { delta: 'Hello.' }]]) })))(route);
    }
    if (url.pathname === '/api/ai/feedback') {
      const body = route.request().postDataJSON() as { rating: string | null; reason?: string };
      posted.push({ path: url.pathname, body });
      return route.fulfill({ json: { ok: true, feedback: body.rating ? { rating: body.rating, ...(body.reason ? { reason: body.reason } : {}) } : null } });
    }
    if (url.pathname === '/api/ai/conversations') return route.fulfill({ json: { items: [], nextCursor: null } });
    if (url.pathname === `/api/ai/conversations/${CONV}` && route.request().method() === 'GET') {
      return route.fulfill({ json: { conversation: { id: CONV, title: 'Raga Yaman', starred: false, activeLeafId: null, createdAt: '', updatedAt: '' }, messages: o.saved ?? SAVED } });
    }
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: {} });
    return route.continue();
  });
  return posted;
}

const conv = (page: Page) => page.getByRole('region', { name: 'Conversation' });
const box = (page: Page) => page.getByRole('textbox', { name: 'Message VinaX AI' });

async function scan(page: Page): Promise<string[]> {
  const r = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  return r.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length}) ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
}

test('a saved reply renders Markdown, code, a table, citations and its sources safely', async ({ page }) => {
  await setup(page);
  await page.goto(`/vinaxai/c/${CONV}`);
  const c = conv(page);
  await expect(c.getByRole('heading', { name: 'Raga Yaman' })).toBeVisible();
  await expect(c.locator('strong', { hasText: 'evening' })).toBeVisible();
  // Prices stay prices; raw HTML shows as text.
  await expect(c.getByText('Tickets cost $5 and $10.')).toBeVisible();
  await expect(c.getByText('<b>not bold</b>')).toBeVisible();
  // Maths, drawn once KaTeX has loaded.
  await expect(c.locator('.axm-math .katex')).toBeVisible();
  // Code: its language, Wrap, Copy, and colours once the highlighter has loaded.
  await expect(c.locator('.axm-code-lang')).toHaveText('python');
  await expect(c.getByRole('button', { name: 'Copy code' })).toBeVisible();
  await expect(c.locator('.axm-code .hljs-string').first()).toBeVisible();
  await c.getByRole('button', { name: 'Wrap' }).click();
  await expect(c.getByRole('button', { name: 'Wrap' })).toHaveAttribute('aria-pressed', 'true');
  // Table with Copy as CSV.
  await expect(c.getByRole('cell', { name: 'sharp, tivra' })).toBeVisible();
  await expect(c.getByRole('button', { name: 'Copy as CSV' })).toBeVisible();
  // The citation chip shows its source on focus and links to it; the Sources row lists it.
  const chip = c.getByRole('link', { name: 'Source 1: About Yaman, music.example' });
  await chip.focus();
  await expect(page.getByRole('tooltip')).toContainText('An evening raga.');
  await expect(chip).toHaveAttribute('href', 'https://music.example/yaman');
  await expect(c.getByRole('region', { name: 'Sources' }).getByRole('link')).toHaveAttribute('href', 'https://music.example/yaman');
  // The model under the actions.
  await expect(c.getByText('GPT-OSS 120B · Groq')).toBeVisible();
});

test('thinking folds to "Thought for N seconds"; steps open to their details', async ({ page }) => {
  await setup(page);
  await page.goto(`/vinaxai/c/${CONV}`);
  const c = conv(page);
  const fold = c.getByRole('button', { name: 'Thought for 4 seconds' });
  await expect(fold).toHaveAttribute('aria-expanded', 'false');
  await fold.click();
  await expect(c.getByText('The listener wants the basics of Yaman.')).toBeVisible();
  await c.getByRole('button', { name: 'Searched the web · 1 sources' }).click();
  await expect(c.getByText('raga yaman', { exact: true })).toBeVisible();
  await c.getByRole('button', { name: /Used Library · search_songs/ }).click();
  await expect(c.getByText('3 songs')).toBeVisible();
});

test('a streaming reply says Thinking, then folds its thinking when the answer starts', async ({ page }) => {
  await setup(page, {
    saved: [],
    chat: (r) => r.fulfill({ status: 200, contentType: 'text/event-stream', body: reply({ user: U1, reply: R1 }, [['thinking', { delta: 'Working it out.' }], ['text', { delta: 'Done thinking.' }]]) }),
  });
  await page.goto('/vinaxai');
  await box(page).fill('Think first');
  await box(page).press('Enter');
  await expect(conv(page).getByText('Done thinking.')).toBeVisible();
  await expect(conv(page).getByRole('button', { name: /Thought for \d+ seconds/ })).toBeVisible();
});

test('thumbs down asks what went wrong and sends the reason', async ({ page }) => {
  const posted = await setup(page);
  await page.goto(`/vinaxai/c/${CONV}`);
  const c = conv(page);
  await c.getByRole('button', { name: 'Bad reply' }).click();
  await expect(c.getByText('What went wrong?')).toBeVisible();
  await c.getByRole('button', { name: 'Wrong', exact: true }).click();
  await c.getByRole('textbox', { name: 'Tell us more (optional)' }).fill('Ma is tivra, not shuddh');
  await c.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(c.getByText('Thanks for telling us.')).toBeVisible();
  await expect(c.getByRole('button', { name: 'Bad reply' })).toHaveAttribute('aria-pressed', 'true');
  expect(posted.filter((p) => p.path === '/api/ai/feedback').map((p) => p.body)).toEqual([
    { conversationId: CONV, messageId: R1, rating: 'down' },
    { conversationId: CONV, messageId: R1, rating: 'down', reason: 'wrong', note: 'Ma is tivra, not shuddh' },
  ]);
});

test('Copy puts the reply on the clipboard', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await setup(page);
  await page.goto(`/vinaxai/c/${CONV}`);
  await conv(page).getByRole('button', { name: 'Copy reply' }).click();
  await expect(page.getByText('Copied', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('## Raga Yaman');
});

test('editing your message sends a new version; ‹ n / m › moves between them', async ({ page }) => {
  const U2 = '33333333-3333-4333-8333-333333333333';
  const R2 = '44444444-4444-4444-8444-444444444444';
  const posted = await setup(page, {
    chat: (r) => r.fulfill({ status: 200, contentType: 'text/event-stream', body: reply({ user: U2, reply: R2 }, [['text', { delta: 'About Bhairav instead.' }]]) }),
  });
  await page.goto(`/vinaxai/c/${CONV}`);
  const c = conv(page);
  await expect(c.getByText('Tell me about Yaman')).toBeVisible();
  await c.getByRole('button', { name: 'Edit message' }).click();
  const edit = c.getByRole('textbox', { name: 'Edit your message' });
  await expect(edit).toBeFocused();
  await edit.fill('Tell me about Bhairav');
  await edit.press('Enter');
  await expect(c.getByText('About Bhairav instead.')).toBeVisible();
  expect(posted.find((p) => p.path === '/api/ai/chat')?.body).toMatchObject({ conversationId: CONV, parentMessageId: 'root', content: [{ type: 'text', text: 'Tell me about Bhairav' }] });
  await expect(c.getByText('2 / 2')).toBeVisible();
  await c.getByRole('button', { name: 'Previous version' }).click();
  await expect(c.getByText('Tell me about Yaman')).toBeVisible();
  await expect(c.getByText('1 / 2')).toBeVisible();
  await expect(c.getByText('About Bhairav instead.')).toHaveCount(0);
  await c.getByRole('button', { name: 'Next version' }).click();
  await expect(c.getByText('About Bhairav instead.')).toBeVisible();
});

test('Retry asks again for the same question and keeps both answers as versions', async ({ page }) => {
  const R2 = '55555555-5555-4555-8555-555555555555';
  const posted = await setup(page, {
    chat: (r) => r.fulfill({ status: 200, contentType: 'text/event-stream', body: reply({ user: U1, reply: R2 }, [['text', { delta: 'A second answer.' }]]) }),
  });
  await page.goto(`/vinaxai/c/${CONV}`);
  await conv(page).getByRole('button', { name: 'Retry' }).click();
  await expect(conv(page).getByText('A second answer.')).toBeVisible();
  expect(posted.find((p) => p.path === '/api/ai/chat')?.body).toMatchObject({ conversationId: CONV, parentMessageId: U1, content: [] });
  await expect(conv(page).getByText('2 / 2')).toBeVisible();
});

test('a questions card sends your answer as the next message', async ({ page }) => {
  const block = '```questions\n[{"question":"Which mood?","options":["Calm","Upbeat"]}]\n```';
  const posted = await setup(page, {
    saved: [SAVED[0], serverMsg(R1, U1, 'assistant', `A quick question first.\n\n${block}`)],
    chat: (r) => r.fulfill({ status: 200, contentType: 'text/event-stream', body: reply({ user: '66666666-6666-4666-8666-666666666666', reply: '77777777-7777-4777-8777-777777777777' }, [['text', { delta: 'Calm it is.' }]]) }),
  });
  await page.goto(`/vinaxai/c/${CONV}`);
  await conv(page).getByRole('button', { name: 'Calm' }).click();
  await expect(conv(page).getByText('Answers sent')).toBeVisible();
  await expect(conv(page).getByText('Calm it is.')).toBeVisible();
  await expect.poll(() => posted.filter((p) => p.path === '/api/ai/chat').length).toBe(1);
  expect(posted.find((p) => p.path === '/api/ai/chat')?.body).toMatchObject({ parentMessageId: R1, content: [{ type: 'text', text: 'Calm' }] });
});

for (const theme of ['dark', 'light'] as const) {
  test(`a rich reply with its steps open has no WCAG A/AA violations (${theme})`, async ({ page }) => {
    await setup(page, { theme });
    await page.goto(`/vinaxai/c/${CONV}`);
    const c = conv(page);
    await expect(c.locator('.axm-code .hljs-string').first()).toBeVisible();
    await expect(c.locator('.axm-math .katex')).toBeVisible();
    await c.getByRole('button', { name: 'Thought for 4 seconds' }).click();
    await c.getByRole('button', { name: /Used Library · search_songs/ }).click();
    await c.getByRole('button', { name: 'Bad reply' }).click();
    await expect(c.getByText('What went wrong?')).toBeVisible();
    expect(await scan(page)).toEqual([]);
  });
}
