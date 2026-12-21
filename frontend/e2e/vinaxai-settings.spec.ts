/**
 * VinaX AI settings (/vinaxai/settings/<section>) in a real browser against
 * the built app, every /api/ai/* call answered by the test: each section
 * loads, preferences and a custom style save to the account, memory adds and
 * deletes, switches switch, an old section address moves, a phone goes from
 * the list to a section and back, incognito is a toggle on a new chat, and
 * accessibility scans in both themes.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from './support/test';
import { latestNotesFingerprint } from '../src/constants/changelog';

const MODELS = { enabled: true, configured: true, groups: ['balanced'], models: [{ id: 'groq:openai/gpt-oss-120b', name: 'GPT-OSS 120B', provider: 'Groq', group: 'balanced', description: '', flags: { vision: false, web: false, thinking: true, code: false }, available: true }] };
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const M1 = '3f1c2a4b-5d6e-4f70-8a9b-0c1d2e3f4a5b';

interface State {
  settings: { preferences: string; style: string; customStyles: Array<{ id: string; name: string; text: string }> };
  memory: { enabled: boolean; prefs: { use: boolean; learn: boolean; referenceChats: boolean }; items: Array<{ id: string; text: string; origin: string; createdAt: string }>; max: number };
  puts: unknown[];
  prefPuts: unknown[];
  chats: unknown[];
}

async function setup(page: Page, o: { theme?: 'dark' | 'light' } = {}): Promise<State> {
  const st: State = {
    settings: { preferences: '', style: 'normal', customStyles: [] },
    memory: { enabled: true, prefs: { use: true, learn: true, referenceChats: false }, items: [{ id: M1, text: 'Is learning the veena', origin: 'chat', createdAt: '2026-12-01T10:00:00Z' }], max: 50 },
    puts: [], prefPuts: [], chats: [],
  };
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
    const p = url.pathname;
    if (p === '/api/ai/models') return route.fulfill({ json: MODELS });
    if (p === '/api/ai/settings') {
      if (req.method() === 'PUT') {
        const body = req.postDataJSON() as Partial<State['settings']>;
        st.puts.push(body);
        if (body.customStyles) st.settings.customStyles = body.customStyles.map((c, i) => ({ ...c, id: c.id || `cs_${i + 1}` }));
        if (typeof body.preferences === 'string') st.settings.preferences = body.preferences;
        if (typeof body.style === 'string') st.settings.style = body.style;
      }
      return route.fulfill({ json: { ...st.settings, builtinStyles: ['normal', 'concise', 'explanatory', 'formal', 'learning'] } });
    }
    if (p === '/api/ai/memories') {
      if (req.method() === 'POST') {
        const { text } = req.postDataJSON() as { text: string };
        const item = { id: `0000000${st.memory.items.length}-0000-4000-8000-000000000000`, text, origin: 'user', createdAt: '2026-12-21T10:00:00Z' };
        st.memory.items.push(item);
        return route.fulfill({ status: 201, json: { item } });
      }
      return route.fulfill({ json: st.memory });
    }
    if (p === '/api/ai/memories/prefs') {
      const body = req.postDataJSON() as Partial<State['memory']['prefs']>;
      st.prefPuts.push(body);
      st.memory.prefs = { ...st.memory.prefs, ...body };
      return route.fulfill({ json: { prefs: st.memory.prefs } });
    }
    if (p.startsWith('/api/ai/memories/')) {
      const id = p.split('/').pop();
      st.memory.items = st.memory.items.filter((i) => i.id !== id);
      return route.fulfill({ json: { ok: true } });
    }
    if (p === '/api/ai/skills') return route.fulfill({ json: { max: 50, limits: { name: 64, description: 300, instructions: 20000 }, builtin: [{ id: 'lyrics', name: 'Song lyrics', description: 'Writes lyrics that scan.', triggers: [] }], items: [] } });
    if (p === '/api/ai/connectors') return route.fulfill({ json: { enabled: true, custom: true, max: 10, builtin: [{ id: 'web', name: 'The web', description: 'Searches and reads pages.', tools: ['search'] }], items: [] } });
    if (p === '/api/ai/conversations') return route.fulfill({ json: { items: [], nextCursor: null } });
    if (p === '/api/ai/chat') { st.chats.push(req.postDataJSON()); return route.fulfill({ status: 503, json: { error: 'ai_disabled' } }); }
    if (p.startsWith('/api/')) return route.fulfill({ json: {} });
    return route.continue();
  });
  return st;
}

async function scan(page: Page): Promise<string[]> {
  const r = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  return r.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`);
}

const SECTIONS: Array<[string, string, string]> = [
  ['general', 'General', 'What should VinaX AI call you?'],
  ['personalization', 'Personalization', 'Your preferences'],
  ['memory', 'Memory', 'Saved memories'],
  ['capabilities', 'Capabilities', 'Connectors'],
  // This spec's model list has no voice info, so the section says voice isn't available.
  ['voice', 'Voice', 'Voice isn’t available right now. Try again later.'],
  ['data', 'Data', 'Delete all chats'],
  ['shortcuts', 'Shortcuts', 'Keyboard shortcuts'],
];

test('each section loads from the list beside it', async ({ page }) => {
  await setup(page);
  await page.goto('/vinaxai/settings/general');
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
  const nav = page.getByRole('navigation', { name: 'Settings sections' });
  for (const [id, title, inside] of SECTIONS) {
    await nav.getByRole('link', { name: title }).click();
    await expect(page).toHaveURL(new RegExp(`/vinaxai/settings/${id}$`));
    await expect(page.getByRole('heading', { level: 2, name: title })).toBeVisible();
    await expect(page.getByText(inside, { exact: true }).first()).toBeVisible();
    await expect(nav.getByRole('link', { name: title })).toHaveAttribute('aria-current', 'page');
  }
});

test('preferences save to the account', async ({ page }) => {
  const st = await setup(page);
  await page.goto('/vinaxai/settings/personalization');
  const box = page.getByRole('textbox', { name: 'Your preferences' });
  await box.fill('I teach Carnatic music. Keep answers short.');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  expect(st.puts).toEqual([{ preferences: 'I teach Carnatic music. Keep answers short.' }]);
  await page.reload();
  await expect(page.getByRole('textbox', { name: 'Your preferences' })).toHaveValue('I teach Carnatic music. Keep answers short.');
});

test('a custom style is created, picked and deleted', async ({ page }) => {
  const st = await setup(page);
  await page.goto('/vinaxai/settings/personalization');
  await page.getByRole('button', { name: 'Create a style' }).click();
  await page.getByRole('textbox', { name: 'Style name' }).fill('Plain');
  await page.getByRole('textbox', { name: 'How should replies sound?' }).fill('Short sentences, no lists.');
  await page.getByRole('button', { name: 'Save style' }).click();
  const plain = page.getByRole('radio', { name: /Plain/ });
  await expect(plain).toBeVisible();
  await plain.click();
  await expect(plain).toBeChecked();
  expect(st.puts.at(-1)).toEqual({ style: 'cs_1' });
  await page.getByRole('button', { name: 'Edit Plain' }).click();
  await page.getByRole('button', { name: 'Delete style' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByRole('radio', { name: /Plain/ })).toHaveCount(0);
  expect(st.puts.at(-1)).toEqual({ customStyles: [], style: 'normal' });
});

test('memory: add one, delete one, and the switches save', async ({ page }) => {
  const st = await setup(page);
  await page.goto('/vinaxai/settings/memory');
  const list = page.getByRole('list', { name: 'Saved memories' });
  await expect(list.getByText('Is learning the veena')).toBeVisible();
  await page.getByRole('textbox', { name: 'New memory' }).fill('Prefers answers in Telugu');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(list.getByText('Prefers answers in Telugu')).toBeVisible();
  await page.getByRole('button', { name: 'Delete memory: Is learning the veena' }).click();
  await expect(list.getByText('Is learning the veena')).toHaveCount(0);
  expect(st.memory.items.map((i) => i.text)).toEqual(['Prefers answers in Telugu']);

  const ref = page.getByRole('switch', { name: 'Reference past chats' });
  await expect(ref).toHaveAttribute('aria-checked', 'false');
  await ref.click();
  await expect(ref).toHaveAttribute('aria-checked', 'true');
  const learn = page.getByRole('switch', { name: 'Learn from chats' });
  await learn.click();
  await expect(learn).toHaveAttribute('aria-checked', 'false');
  expect(st.prefPuts).toEqual([{ referenceChats: true }, { learn: false }]);
});

test('capabilities: artifacts and a built-in connector switch on this device', async ({ page }) => {
  await setup(page);
  await page.goto('/vinaxai/settings/capabilities');
  const art = page.getByRole('switch', { name: 'Artifacts' });
  await expect(art).toHaveAttribute('aria-checked', 'true');
  await art.click();
  await expect(art).toHaveAttribute('aria-checked', 'false');
  const web = page.getByRole('switch', { name: 'The web' });
  await web.click();
  await expect(web).toHaveAttribute('aria-checked', 'true');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('vinax.vxai.prefs.v1') ?? '{}') as { artifacts?: boolean; connectors?: string[] });
  expect(saved).toMatchObject({ artifacts: false, connectors: ['web'] });
});

test('an old section address moves to where it lives now', async ({ page }) => {
  await setup(page);
  await page.goto('/vinaxai/settings/privacy');
  await expect(page).toHaveURL(/\/vinaxai\/settings\/memory$/);
  await page.goto('/vinaxai/settings/chats');
  await expect(page).toHaveURL(/\/vinaxai\/settings\/data$/);
  await expect(page.getByRole('heading', { level: 2, name: 'Data' })).toBeVisible();
  await page.goto('/vinaxai/settings/connectors');
  await expect(page).toHaveURL(/\/vinaxai\/settings\/capabilities$/);
  await page.goto('/vinaxai/settings/whatever');
  await expect(page).toHaveURL(/\/vinaxai\/settings\/general$/);
});

test('on a phone: the list, a section, and back', async ({ page }) => {
  await setup(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/vinaxai/settings');
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
  await page.getByRole('link', { name: /Memory/ }).click();
  await expect(page).toHaveURL(/\/vinaxai\/settings\/memory$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Memory' })).toBeVisible();
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await expect(page).toHaveURL(/\/vinaxai\/settings$/);
  await expect(page.getByRole('navigation', { name: 'Settings sections' })).toBeVisible();
});

test('incognito: a toggle on a new chat, and the message says so', async ({ page }) => {
  const st = await setup(page);
  await page.goto('/vinaxai');
  const toggle = page.getByRole('button', { name: 'Incognito' });
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('Incognito chat. It won’t use or change your memory.')).toBeVisible();
  const box = page.getByRole('textbox', { name: 'Message VinaX AI' });
  await box.fill('Hello');
  await box.press('Enter');
  await expect.poll(() => st.chats.length).toBe(1);
  expect(st.chats[0]).toMatchObject({ incognito: true });
});

for (const theme of ['dark', 'light'] as const) {
  test(`settings have no WCAG A/AA violations (${theme})`, async ({ page }) => {
    await setup(page, { theme });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const id of ['general', 'personalization', 'memory', 'capabilities', 'data', 'shortcuts']) {
      await page.goto(`/vinaxai/settings/${id}`);
      await expect(page.getByRole('heading', { level: 2 })).toBeVisible();
      await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
      expect(await scan(page), id).toEqual([]);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/vinaxai/settings');
    await expect(page.getByRole('navigation', { name: 'Settings sections' })).toBeVisible();
    expect(await scan(page)).toEqual([]);
  });
}
