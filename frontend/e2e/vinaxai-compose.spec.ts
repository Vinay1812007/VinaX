/**
 * VinaX AI composer and chat management in a real browser, against the
 * built app, with every /api/ai/* call answered by the test: the + menu,
 * the model and thinking picker (search, keys, thinking footer, sheet), attaching and removing a file, a long
 * paste, a draft that survives a reload, rename / star / delete, bulk
 * delete on the Chats page, the search dialog, and accessibility scans.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from './support/test';
import { latestNotesFingerprint } from '../src/constants/changelog';

const CONV = '0b6c2f6e-1c1e-4b51-9a57-3d1f3e2a9b10';
const OTHER = '7d1e0f4a-2b3c-4d5e-8f90-1a2b3c4d5e6f';
const GPT = 'groq:openai/gpt-oss-120b';
const FLAGS = { vision: false, web: false, thinking: true, code: false };
const MODELS = {
  enabled: true, configured: true, search: true, research: true,
  images: { enabled: true, perDay: 5, maxPrompt: 1000 },
  connectors: { enabled: true, custom: false, builtin: [{ id: 'weather', name: 'Weather', description: 'Forecasts for a place', tools: ['forecast'] }] },
  groups: ['balanced', 'claude'],
  autoThinking: ['fast', 'standard', 'extended'],
  models: [
    { id: GPT, name: 'GPT-OSS 120B', provider: 'Groq', group: 'balanced', description: 'Strong all-rounder', flags: FLAGS, available: true, thinkingLevels: ['standard', 'extended'] },
    { id: 'claude:haiku', name: 'Claude Haiku', provider: 'Anthropic', group: 'claude', description: '', flags: { ...FLAGS, vision: true }, available: false, locked: true, reason: 'locked' },
  ],
};
/** Enough models to scroll, with a busy one, a locked one and one without thinking. */
const MANY = {
  ...MODELS,
  groups: ['fast', 'balanced', 'code', 'claude', 'more'],
  models: [
    { id: 'f1', name: 'Fast Model 1', provider: 'Groq', group: 'fast', description: 'Quick replies', flags: { ...FLAGS, thinking: false }, available: true },
    { id: 'busy', name: 'Busy Model', provider: 'Groq', group: 'fast', description: 'Quick replies', flags: FLAGS, available: false, reason: 'busy' },
    { id: 'f2', name: 'Fast Model 2', provider: 'Groq', group: 'fast', description: 'Short answers', flags: FLAGS, available: true },
    MODELS.models[0],
    ...Array.from({ length: 8 }, (_, i) => ({ id: `b${i}`, name: `Balanced Model ${i + 1}`, provider: 'Groq', group: 'balanced', description: 'Everyday questions', flags: FLAGS, available: true })),
    ...[1, 2, 3].map((i) => ({ id: `c${i}`, name: `Coder ${i}`, provider: 'Groq', group: 'code', description: 'Writes and fixes code', flags: FLAGS, available: true })),
    MODELS.models[1],
    { id: 'notes', name: 'Notes Model', provider: 'Groq', group: 'more', description: 'Résumés and notes', flags: FLAGS, available: true },
  ],
};
const BARE = { enabled: true, configured: true, groups: ['balanced'], models: [MODELS.models[0]] };
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const sse = (events: Array<[string, unknown]>): string => events.map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`).join('');
const REPLY = sse([
  ['meta', { conversationId: CONV, userMessageId: '11111111-1111-4111-8111-111111111111', assistantMessageId: '22222222-2222-4222-8222-222222222222', model: { id: GPT, name: 'GPT-OSS 120B', provider: 'Groq' } }],
  ['title', { title: 'Raga Yaman' }],
  ['text', { delta: 'Yaman is an evening raga.' }],
  ['done', { stopReason: 'end', usage: { input: 10, output: 20 } }],
]);

interface Sent { method: string; path: string; body: unknown }

async function setup(page: Page, o: { models?: unknown; theme?: 'dark' | 'light' } = {}) {
  const chats = [
    { id: OTHER, title: 'Goa trip in March', starred: true, activeLeafId: null, createdAt: '2026-12-01T10:00:00Z', updatedAt: '2026-12-18T10:00:00Z' },
    { id: CONV, title: 'Raga Yaman', starred: false, activeLeafId: null, createdAt: '2026-12-01T10:00:00Z', updatedAt: '2026-12-17T10:00:00Z' },
  ];
  const sent: Sent[] = [];
  await page.addInitScript(([theme, fp]) => {
    localStorage.setItem('vinax.settings.v1', JSON.stringify({ state: { theme, pinnedLanguages: ['telugu'] }, version: 2 }));
    localStorage.setItem('vinax.onboarded.v1', 'true');
    localStorage.setItem('vinax.analytics-consent', 'false');
    localStorage.setItem('vinax.last-seen-version', JSON.stringify(fp));
  }, [o.theme ?? 'dark', latestNotesFingerprint()] as const);
  await page.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (!url.origin.startsWith('http://localhost')) return route.abort();
    const method = req.method();
    const record = () => sent.push({ method, path: url.pathname, body: (() => { try { return req.postDataJSON(); } catch { return null; } })() });
    if (url.pathname === '/api/ai/models') return route.fulfill({ json: o.models ?? MODELS });
    if (url.pathname === '/api/ai/skills') return route.fulfill({ json: { items: [], builtin: [{ id: 'docs', name: 'Document writer', description: 'Clear documents', triggers: ['document'] }] } });
    if (url.pathname === '/api/ai/chat') { record(); return route.fulfill({ status: 200, contentType: 'text/event-stream', body: REPLY }); }
    if (url.pathname === '/api/ai/attachments' && method === 'POST') {
      record();
      const name = url.searchParams.get('name') ?? 'file';
      return route.fulfill({ json: { id: `att-${name}`, name, mime: 'text/plain', size: 12, kind: 'text' } });
    }
    if (url.pathname.startsWith('/api/ai/attachments/')) { record(); return route.fulfill({ json: { ok: true } }); }
    if (url.pathname === '/api/ai/conversations') {
      if (method === 'DELETE') {
        record();
        const ids = (req.postDataJSON() as { ids: string[] }).ids;
        for (const id of ids) chats.splice(chats.findIndex((c) => c.id === id), 1);
        return route.fulfill({ json: { ok: true, deleted: ids.length } });
      }
      const q = (url.searchParams.get('q') ?? '').toLowerCase();
      return route.fulfill({ json: { items: chats.filter((c) => !q || c.title.toLowerCase().includes(q)), nextCursor: null } });
    }
    const one = /^\/api\/ai\/conversations\/([\w-]+)$/.exec(url.pathname);
    if (one) {
      const chat = chats.find((c) => c.id === one[1]);
      if (method === 'PATCH') {
        record();
        Object.assign(chat ?? {}, req.postDataJSON());
        return route.fulfill({ json: { conversation: chat } });
      }
      if (method === 'DELETE') { record(); chats.splice(chats.findIndex((c) => c.id === one[1]), 1); return route.fulfill({ json: { ok: true } }); }
      if (!chat) return route.fulfill({ status: 404, json: { error: 'not_found' } });
      return route.fulfill({ json: { conversation: chat, messages: [
        { id: 'u1', parentId: null, role: 'user', content: [{ type: 'text', text: `About ${chat.title}` }], thinking: null, thinkingMs: null, model: null, stopReason: null, createdAt: chat.createdAt },
        { id: 'a1', parentId: 'u1', role: 'assistant', content: [{ type: 'text', text: 'Here is what I know.' }], thinking: null, thinkingMs: null, model: null, stopReason: 'end', createdAt: chat.createdAt },
      ] } });
    }
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: {} });
    return route.continue();
  });
  return { sent, chats, posts: () => sent.filter((s) => s.path === '/api/ai/chat').map((s) => s.body as Record<string, unknown>) };
}

const box = (page: Page) => page.getByRole('textbox', { name: 'Message VinaX AI' });
const plus = (page: Page) => page.getByRole('button', { name: 'Add files and more' });
const pickerDialog = (page: Page) => page.getByRole('dialog', { name: 'Model and thinking' });
const plusMenu = (page: Page) => page.getByRole('menu', { name: 'Add to your message' });

async function scan(page: Page): Promise<string[]> {
  const r = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  return r.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`);
}

test('the + menu offers what the server has, and its choices go with the next message', async ({ page }) => {
  const api = await setup(page);
  await page.goto('/vinaxai');
  await plus(page).click();
  const menu = plusMenu(page);
  await expect(menu.getByRole('menuitem', { name: 'Add files and photos' })).toBeFocused();
  await expect(menu.getByRole('menuitemcheckbox', { name: /Create image/ })).toBeVisible();
  // Web search: a submenu with Auto / On / Off.
  await menu.getByRole('menuitem', { name: /Web search/ }).click();
  await page.getByRole('menuitemradio', { name: /^On/ }).click();
  await expect(menu).toHaveCount(0);
  await expect(plus(page)).toBeFocused();
  // Style for this chat, by keyboard: a submenu opens with the right arrow; the saved style is the default.
  await plus(page).click();
  await plusMenu(page).getByRole('menuitem', { name: /Style/ }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('menuitemradio', { name: /Default \(Normal\)/ })).toBeFocused();
  await page.getByRole('menuitemradio', { name: /Concise/ }).click();
  // Research stays on until it is turned off; it shows as a chip.
  await plus(page).click();
  await plusMenu(page).getByRole('menuitemcheckbox', { name: /Research/ }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: /Research ?, turn off/ })).toBeVisible();
  // A connector switched on.
  await plus(page).click();
  await plusMenu(page).getByRole('menuitem', { name: /Connectors/ }).click();
  await page.getByRole('menuitemcheckbox', { name: /Weather/ }).click();
  await expect(page.getByRole('menuitemcheckbox', { name: /Weather/ })).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menuitem', { name: /Connectors/ })).toBeFocused();
  await page.keyboard.press('Escape');
  await box(page).fill('What is new in Goa');
  await box(page).press('Enter');
  await expect.poll(() => api.posts().length).toBe(1);
  expect(api.posts()[0]).toMatchObject({ webSearch: 'on', research: true, connectors: ['weather'], personal: { style: 'concise', styleSet: true } });
  // Research and Style belong to that chat: another chat starts without them (the saved style applies).
  await page.getByRole('link', { name: /Goa trip in March/ }).first().click();
  await expect(page.getByText('About Goa trip in March')).toBeVisible();
  await expect(page.getByRole('button', { name: /Research ?, turn off/ })).toHaveCount(0);
  await box(page).fill('And the beaches');
  await box(page).press('Enter');
  await expect.poll(() => api.posts().length).toBe(2);
  expect(api.posts()[1].research).toBeUndefined();
  expect((api.posts()[1].personal as { styleSet?: boolean } | undefined)?.styleSet).toBeUndefined();
});

test('without search, research, images or connectors on the server, the + menu leaves them out', async ({ page }) => {
  await setup(page, { models: BARE });
  await page.goto('/vinaxai');
  await plus(page).click();
  const menu = plusMenu(page);
  await expect(menu.getByRole('menuitem', { name: 'Add files and photos' })).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: /Style/ })).toBeVisible();
  for (const name of [/Web search/, /Connectors/]) await expect(menu.getByRole('menuitem', { name })).toHaveCount(0);
  for (const name of [/Research/, /Create image/]) await expect(menu.getByRole('menuitemcheckbox', { name })).toHaveCount(0);
});

test('the model picker: Auto first, locked models say why, thinking follows the model', async ({ page }) => {
  const api = await setup(page);
  await page.goto('/vinaxai');
  const picker = page.getByRole('button', { name: /^Model: Auto/ });
  await picker.click();
  const dialog = pickerDialog(page);
  await expect(dialog.getByRole('combobox', { name: 'Search models' })).toBeFocused();
  await expect(dialog.getByRole('option').first()).toHaveAccessibleName(/^Auto/);
  await expect(dialog.getByRole('option', { name: /^Auto/ })).toHaveAttribute('aria-selected', 'true');
  const locked = dialog.getByRole('option', { name: /Claude Haiku/ });
  await expect(locked).toHaveAttribute('aria-disabled', 'true');
  await expect(locked).toContainText('Not open to your account');
  await locked.click({ force: true });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('option', { name: /GPT-OSS 120B/ }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Model: GPT-OSS 120B/ })).toBeFocused();
  await page.getByRole('button', { name: /^Model: GPT-OSS 120B/ }).click();
  const think = pickerDialog(page).getByRole('radiogroup', { name: 'Thinking' });
  await expect(think.getByRole('radio')).toHaveText(['Auto', 'Standard', 'Extended']);
  await think.getByRole('radio', { name: 'Extended' }).click();
  await expect(think.getByRole('radio', { name: 'Extended' })).toHaveAttribute('aria-checked', 'true');
  await expect(pickerDialog(page)).toContainText('Thinks longer on hard questions');
  await page.keyboard.press('Escape');
  await expect(pickerDialog(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Model: GPT-OSS 120B ?, Thinking: Extended/ })).toBeVisible();
  await box(page).fill('Hello');
  await box(page).press('Enter');
  await expect.poll(() => api.posts().length).toBe(1);
  expect(api.posts()[0]).toMatchObject({ mode: 'model', model: GPT, thinking: 'extended' });
});

test('the model search narrows by name, description and group, says when nothing matches, and Clear brings all back', async ({ page }) => {
  await setup(page, { models: MANY });
  await page.goto('/vinaxai');
  await page.getByRole('button', { name: /^Model: Auto/ }).click();
  const dialog = pickerDialog(page);
  const search = dialog.getByRole('combobox', { name: 'Search models' });
  const options = dialog.getByRole('option');
  await expect(options).toHaveCount(MANY.models.length + 1);
  await search.fill('gpt oss');
  await expect(options).toHaveCount(1);
  await expect(options.first()).toHaveAccessibleName(/GPT-OSS 120B/);
  await expect(search).toHaveAttribute('aria-activedescendant', (await options.first().getAttribute('id'))!);
  await search.fill('FIXES');
  await expect(options).toHaveText([/Coder 1/, /Coder 2/, /Coder 3/]);
  await search.fill('code');
  await expect(dialog.getByRole('group', { name: 'Code' })).toBeVisible();
  await expect(options).toHaveCount(3);
  await search.fill('résumé');
  await expect(options).toHaveText([/Notes Model/]);
  await search.fill('nothing like this');
  await expect(options).toHaveCount(0);
  await expect(dialog.getByRole('status')).toHaveText('No models match “nothing like this”');
  await expect(dialog.getByRole('listbox')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Clear search' }).click();
  await expect(search).toHaveValue('');
  await expect(search).toBeFocused();
  await expect(options).toHaveCount(MANY.models.length + 1);
});

test('the model picker by keyboard: arrows skip what cannot be picked, Enter picks, Tab reaches thinking, Escape gives focus back', async ({ page }) => {
  const api = await setup(page, { models: MANY });
  await page.goto('/vinaxai');
  await expect(box(page)).toBeVisible();
  const picker = page.getByRole('button', { name: /^Model: Auto/ });
  await picker.focus();
  await page.keyboard.press('Enter');
  const dialog = pickerDialog(page);
  const search = dialog.getByRole('combobox', { name: 'Search models' });
  await expect(search).toBeFocused();
  const active = async () => (await dialog.locator(`[id="${await search.getAttribute('aria-activedescendant')}"]`).textContent()) ?? '';
  expect(await active()).toMatch(/^Auto/);
  // Fast group: Busy Model (busy) is skipped on the way down and up.
  await page.keyboard.press('ArrowDown');
  expect(await active()).toMatch(/^Fast Model 1/);
  await page.keyboard.press('ArrowDown');
  expect(await active()).toMatch(/^Fast Model 2/);
  await page.keyboard.press('ArrowDown');
  expect(await active()).toMatch(/^GPT-OSS 120B/);
  await page.keyboard.press('ArrowUp');
  expect(await active()).toMatch(/^Fast Model 2/);
  await page.keyboard.press('End');
  expect(await active()).toMatch(/^Notes Model/);
  await page.keyboard.press('Home');
  expect(await active()).toMatch(/^Auto/);
  // Escape closes and gives focus back to the button.
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(picker).toBeFocused();
  // Type, Enter picks the first match.
  await page.keyboard.press('ArrowDown');
  await expect(search).toBeFocused();
  await page.keyboard.type('gpt');
  await page.keyboard.press('Enter');
  await expect(dialog).toHaveCount(0);
  const gpt = page.getByRole('button', { name: /^Model: GPT-OSS 120B/ });
  await expect(gpt).toBeFocused();
  // Tab moves from the search box to the thinking choices; arrows change them.
  await page.keyboard.press('Enter');
  await expect(search).toBeFocused();
  await page.keyboard.press('Tab');
  const radios = dialog.getByRole('radiogroup', { name: 'Thinking' }).getByRole('radio');
  await expect(radios.first()).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(radios.nth(2)).toBeFocused();
  await expect(radios.nth(2)).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('Shift+Tab');
  await expect(search).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: /^Model: GPT-OSS 120B ?, Thinking: Extended/ })).toBeFocused();
  await box(page).fill('Hello');
  await box(page).press('Enter');
  await expect.poll(() => api.posts().length).toBe(1);
  expect(api.posts()[0]).toMatchObject({ model: GPT, thinking: 'extended' });
});

test('thinking in the footer follows the picked model; busy and locked models cannot be picked', async ({ page }) => {
  await setup(page, { models: MANY });
  await page.goto('/vinaxai');
  await page.getByRole('button', { name: /^Model: Auto/ }).click();
  let dialog = pickerDialog(page);
  await expect(dialog.getByRole('radiogroup', { name: 'Thinking' }).getByRole('radio')).toHaveText(['Auto', 'Fast', 'Standard', 'Extended']);
  const busy = dialog.getByRole('option', { name: /Busy Model/ });
  await expect(busy).toHaveAttribute('aria-disabled', 'true');
  await expect(busy).toContainText('Busy right now');
  await busy.click({ force: true });
  await expect(dialog).toBeVisible();
  await expect(busy).toHaveAttribute('aria-selected', 'false');
  await expect(dialog.getByRole('option', { name: /Claude Haiku/ }).locator('svg').first()).toBeVisible();
  await dialog.getByRole('radio', { name: 'Extended' }).click();
  await dialog.getByRole('option', { name: /Fast Model 1/ }).click();
  // Fast Model 1 has no thinking levels: thinking goes back to Auto and the footer says so.
  await expect(page.getByRole('button', { name: /^Model: Fast Model 1$/ })).toBeVisible();
  await page.getByRole('button', { name: /^Model: Fast Model 1/ }).click();
  dialog = pickerDialog(page);
  await expect(dialog.getByRole('radiogroup')).toHaveCount(0);
  await expect(dialog).toContainText('This model has no thinking levels');
});

test('on the new-chat page the picker opens below its button, in a chat above it, always inside the window', async ({ page }) => {
  await setup(page, { models: MANY });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/vinaxai');
  const button = page.getByRole('button', { name: /^Model: Auto/ });
  await button.click();
  const dialog = pickerDialog(page);
  await expect(dialog.getByRole('option', { name: /^Auto/ })).toBeVisible();
  let b = (await button.boundingBox())!;
  let d = (await dialog.boundingBox())!;
  expect(d.y).toBeGreaterThan(b.y + b.height - 1);
  expect(d.y + d.height).toBeLessThanOrEqual(900);
  expect(d.width).toBeGreaterThan(340);
  expect(d.width).toBeLessThanOrEqual(360);
  // The list scrolls inside; the footer stays in view.
  await expect(dialog.getByRole('radiogroup', { name: 'Thinking' })).toBeInViewport();
  await page.keyboard.press('Escape');
  await page.goto(`/vinaxai/c/${CONV}`);
  await expect(page.getByText('Here is what I know.')).toBeVisible();
  await button.click();
  await expect(dialog.getByRole('option', { name: /^Auto/ })).toBeVisible();
  b = (await button.boundingBox())!;
  d = (await dialog.boundingBox())!;
  expect(d.y + d.height).toBeLessThanOrEqual(b.y + 1);
  expect(d.y).toBeGreaterThanOrEqual(0);
  // A press outside closes it.
  await page.mouse.click(20, 450);
  await expect(dialog).toHaveCount(0);
});

for (const theme of ['dark', 'light'] as const) {
  test(`the open model picker with search and thinking has no WCAG A/AA violations (${theme})`, async ({ page }) => {
    await setup(page, { models: MANY, theme });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/vinaxai');
    await page.getByRole('button', { name: /^Model: Auto/ }).click();
    const dialog = pickerDialog(page);
    await expect(dialog.getByRole('option', { name: /Busy Model/ })).toBeVisible();
    expect(await scan(page)).toEqual([]);
    await dialog.getByRole('combobox', { name: 'Search models' }).fill('zzz');
    await expect(dialog.getByRole('status')).toBeVisible();
    expect(await scan(page)).toEqual([]);
  });
}

test('on a phone the model picker is a full-width bottom sheet that passes WCAG A/AA', async ({ page }) => {
  await setup(page, { models: MANY });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/vinaxai');
  await page.getByRole('button', { name: /^Model: Auto/ }).click();
  const sheet = pickerDialog(page);
  await expect(sheet.getByRole('option', { name: /^Auto/ })).toBeVisible();
  const r = (await sheet.boundingBox())!;
  expect(Math.round(r.x)).toBe(0);
  expect(Math.round(r.width)).toBe(390);
  expect(Math.round(r.y + r.height)).toBeGreaterThanOrEqual(843);
  expect(r.y).toBeGreaterThan(0);
  const opt = (await sheet.getByRole('option', { name: /^Auto/ }).boundingBox())!;
  expect(opt.height).toBeGreaterThanOrEqual(44);
  expect(await scan(page)).toEqual([]);
  await sheet.getByRole('option', { name: /GPT-OSS 120B/ }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Model: GPT-OSS 120B/ })).toBeVisible();
});

test('a file is attached, removed, attached again and sent with the message', async ({ page }) => {
  const api = await setup(page);
  await page.goto('/vinaxai');
  const input = page.locator('input[type="file"][multiple]');
  await input.setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello there') });
  const files = page.getByRole('list', { name: 'Attached files' });
  await expect(files.getByText('notes.txt')).toBeVisible();
  await page.getByRole('button', { name: 'Remove notes.txt' }).click();
  await expect(files).toHaveCount(0);
  await expect.poll(() => api.sent.some((s) => s.method === 'DELETE' && s.path === '/api/ai/attachments/att-notes.txt')).toBe(true);
  await input.setInputFiles({ name: 'plan.md', mimeType: 'text/markdown', buffer: Buffer.from('# plan') });
  await expect(files.getByText('Text')).toBeVisible();
  // A file alone can be sent.
  await page.getByRole('button', { name: 'Send' }).click();
  await expect.poll(() => api.posts().length).toBe(1);
  expect(api.posts()[0]).toMatchObject({ content: [{ type: 'attachment', id: 'att-plan.md' }] });
  await expect(files).toHaveCount(0);
});

test('a very long paste becomes a text file instead of filling the box', async ({ page }) => {
  const api = await setup(page);
  await page.goto('/vinaxai');
  await box(page).fill('Summarise this: ');
  await box(page).evaluate((el) => {
    const dt = new DataTransfer();
    dt.setData('text/plain', 'log line\n'.repeat(1200));
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  await expect(page.getByRole('list', { name: 'Attached files' }).getByText('Pasted text.txt')).toBeVisible();
  await expect(page.getByText('Your long paste was added as a text file.')).toBeVisible();
  await expect(box(page)).toHaveValue('Summarise this: ');
  await expect.poll(() => api.sent.some((s) => s.path === '/api/ai/attachments')).toBe(true);
});

test('an unsent message survives a reload, and sending clears it', async ({ page }) => {
  await setup(page);
  await page.goto('/vinaxai');
  await box(page).fill('A thought I was writing');
  await page.waitForTimeout(500);
  await page.reload();
  await expect(box(page)).toHaveValue('A thought I was writing');
  await box(page).press('Enter');
  await expect(page).toHaveURL(new RegExp(`/vinaxai/c/${CONV}$`));
  await page.goto('/vinaxai');
  await expect(box(page)).toHaveValue('');
});

test('the chat title menu renames, stars and deletes the chat', async ({ page }) => {
  const api = await setup(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`/vinaxai/c/${CONV}`);
  const title = page.getByRole('button', { name: /^Raga Yaman Chat options/ });
  await title.click();
  await page.getByRole('menuitem', { name: 'Rename' }).click();
  const dialog = page.getByRole('dialog', { name: 'Rename chat' });
  await expect(dialog.getByRole('textbox', { name: 'Chat name' })).toBeFocused();
  await dialog.getByRole('textbox', { name: 'Chat name' }).fill('Yaman notes');
  await dialog.getByRole('textbox', { name: 'Chat name' }).press('Enter');
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Yaman notes Chat options/ })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Recent' }).getByRole('link', { name: 'Yaman notes' })).toBeVisible();
  expect(api.sent.find((s) => s.method === 'PATCH')?.body).toEqual({ title: 'Yaman notes' });

  await page.getByRole('button', { name: /^Yaman notes Chat options/ }).click();
  await page.getByRole('menuitem', { name: 'Star', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Starred' }).getByRole('link', { name: 'Yaman notes' })).toBeVisible();
  expect(api.sent.filter((s) => s.method === 'PATCH').at(-1)?.body).toEqual({ starred: true });

  await page.getByRole('button', { name: /Yaman notes Chat options/ }).click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  const confirm = page.getByRole('dialog', { name: 'Delete this chat?' });
  await expect(confirm.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await confirm.getByRole('button', { name: 'Delete' }).click();
  await expect(page).toHaveURL(/\/vinaxai$/);
  expect(api.sent.some((s) => s.method === 'DELETE' && s.path === `/api/ai/conversations/${CONV}`)).toBe(true);
  await expect(page.getByRole('link', { name: 'Yaman notes' })).toHaveCount(0);
});

test('a chat in the sidebar has its own menu', async ({ page }) => {
  const api = await setup(page);
  await page.goto('/vinaxai');
  await page.getByRole('button', { name: 'Options for Goa trip in March' }).click();
  await page.getByRole('menuitem', { name: 'Unstar' }).click();
  await expect(page.getByRole('region', { name: 'Recent' }).getByRole('link', { name: 'Goa trip in March' })).toBeVisible();
  expect(api.sent.find((s) => s.method === 'PATCH')?.body).toEqual({ starred: false });
});

test('on the Chats page, Starred filters and Select deletes several chats at once', async ({ page }) => {
  const api = await setup(page);
  await page.goto('/vinaxai/chats');
  const list = page.getByRole('region', { name: 'Chats' });
  await page.getByRole('button', { name: 'Starred' }).click();
  await expect(list.getByRole('link', { name: /Raga Yaman/ })).toHaveCount(0);
  await expect(list.getByRole('link', { name: /Goa trip in March/ })).toBeVisible();
  await page.getByRole('button', { name: 'All' }).click();
  await page.getByRole('button', { name: 'Select' }).click();
  await page.getByRole('checkbox', { name: 'Select all' }).check();
  await expect(page.getByText('2 selected')).toBeVisible();
  await page.getByRole('checkbox', { name: /Goa trip in March/ }).uncheck();
  await page.getByRole('checkbox', { name: /Goa trip in March/ }).check();
  await page.getByRole('toolbar', { name: 'Selected chats' }).getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('dialog', { name: 'Delete 2 chats?' }).getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByRole('heading', { name: 'No chats yet' })).toBeVisible();
  const del = api.sent.find((s) => s.method === 'DELETE' && s.path === '/api/ai/conversations');
  expect((del?.body as { ids: string[] }).ids.sort()).toEqual([CONV, OTHER].sort());
});

test('Ctrl+K opens the search dialog: recent chats, live results, Enter opens, Escape closes', async ({ page }) => {
  await setup(page);
  await page.goto('/vinaxai');
  // The page's shortcut handler mounts with the lazy VinaX AI page: press only once it is there.
  await expect(box(page)).toBeVisible();
  await page.keyboard.press('ControlOrMeta+k');
  const dialog = page.getByRole('dialog', { name: 'Search chats' });
  const input = dialog.getByRole('combobox', { name: 'Search chats' });
  await expect(input).toBeFocused();
  await expect(dialog.getByRole('option')).toHaveCount(2);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await page.getByRole('navigation', { name: 'VinaX AI' }).getByRole('button', { name: /Search/ }).click();
  await expect(input).toBeFocused();
  await input.fill('goa');
  await expect(dialog.getByRole('option')).toHaveCount(1);
  await expect(dialog.getByRole('option', { name: /Goa trip in March/ })).toHaveAttribute('aria-selected', 'true');
  await input.press('Enter');
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`/vinaxai/c/${OTHER}$`));
});

for (const theme of ['dark', 'light'] as const) {
  test(`the + menu, model picker, rename dialog and search dialog have no WCAG A/AA violations (${theme})`, async ({ page }) => {
    await setup(page, { theme });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(`/vinaxai/c/${CONV}`);
    await expect(page.getByText('Here is what I know.')).toBeVisible();
    await page.locator('input[type="file"][multiple]').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hi') });
    await expect(page.getByText('notes.txt')).toBeVisible();
    await plus(page).click();
    await plusMenu(page).getByRole('menuitem', { name: /Style/ }).click();
    expect(await scan(page)).toEqual([]);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: /^Model: Auto/ }).click();
    expect(await scan(page)).toEqual([]);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: /Raga Yaman Chat options/ }).click();
    await page.getByRole('menuitem', { name: 'Rename' }).click();
    expect(await scan(page)).toEqual([]);
    await page.keyboard.press('Escape');
    await page.keyboard.press('ControlOrMeta+k');
    await expect(page.getByRole('dialog', { name: 'Search chats' }).getByRole('option')).toHaveCount(2);
    expect(await scan(page)).toEqual([]);
  });
}

test('on a phone the + menu is a bottom sheet, the title menu sits in the header, and both pass WCAG A/AA', async ({ page }) => {
  await setup(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`/vinaxai/c/${CONV}`);
  await expect(page.getByText('Here is what I know.')).toBeVisible();
  await plus(page).click();
  const sheet = plusMenu(page);
  await expect(sheet.getByRole('menuitem', { name: 'Take a photo' })).toBeVisible();
  const box1 = await sheet.boundingBox();
  expect(Math.round((box1?.y ?? 0) + (box1?.height ?? 0))).toBeGreaterThanOrEqual(843);
  expect(await scan(page)).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await page.locator('.ax-phone-head').getByRole('button', { name: /Raga Yaman Chat options/ }).click();
  await expect(page.getByRole('menu', { name: 'Chat options' }).getByRole('menuitem', { name: 'Rename' })).toBeVisible();
  expect(await scan(page)).toEqual([]);
});
