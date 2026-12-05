/**
 * VinaX AI's settings (General, Personalisation) and live previews in
 * replies, against the built app with /api/ai/* answered by the test: the
 * theme changes the whole app, Personalisation goes with each message, the
 * Artifacts switch reaches the request, a finished html artifact shows a
 * preview in the reply (and none with the switch off), and the panel passes
 * an accessibility scan in dark and light.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from './support/test';
import { latestNotesFingerprint } from '../src/constants/changelog';

const C1 = '0b6c2f6e-1c1e-4b51-9a57-3d1f3e2a9b10';
const MODEL = { id: 'groq:openai/gpt-oss-120b', name: 'GPT-OSS 120B', provider: 'Groq' };
const MODELS = {
  enabled: true, configured: true, search: false, groups: ['balanced'],
  models: [{ ...MODEL, group: 'balanced', description: 'Strong all-rounder', flags: { vision: false, web: false, thinking: true, code: false }, available: true }],
};
const sse = (events: Array<[string, unknown]>): string => events.map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`).join('');
const PAGE = '<artifact id="bar-chart" type="html" title="Plays by month"><!doctype html><html><body><h1>Plays</h1></body></html></artifact>';

async function setup(page: Page, theme: 'dark' | 'light' = 'dark'): Promise<Array<Record<string, unknown>>> {
  const posted: Array<Record<string, unknown>> = [];
  await page.addInitScript(({ fp, theme }) => {
    localStorage.setItem('vinax.settings.v1', JSON.stringify({ state: { theme, pinnedLanguages: ['telugu'] }, version: 5 }));
    localStorage.setItem('vinax.onboarded.v1', 'true');
    localStorage.setItem('vinax.analytics-consent', 'false');
    localStorage.setItem('vinax.last-seen-version', JSON.stringify(fp));
  }, { fp: latestNotesFingerprint(), theme });
  await page.route('**/*', async (route) => {
    const r = route.request();
    const url = new URL(r.url());
    if (!url.origin.startsWith('http://localhost')) return route.abort();
    if (url.pathname === '/api/ai/models') return route.fulfill({ json: MODELS });
    if (url.pathname === '/api/ai/conversations') return route.fulfill({ json: { items: [], nextCursor: null } });
    if (url.pathname === '/api/ai/chat') {
      posted.push(r.postDataJSON() as Record<string, unknown>);
      return route.fulfill({
        status: 200,
        contentType: 'text/event-stream',
        body: sse([['meta', { conversationId: C1, userMessageId: crypto.randomUUID(), assistantMessageId: crypto.randomUUID(), model: MODEL }], ['text', { delta: `Here is a chart. ${PAGE}` }], ['done', { stopReason: 'end' }]]),
      });
    }
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: {} });
    return route.continue();
  });
  return posted;
}

/** Settings is a page (/vinaxai/settings/<section>): the gear opens General; the left list opens the rest. */
const openSettings = async (page: Page, section?: string) => {
  await page.getByRole('button', { name: 'VinaX AI settings' }).click();
  const settings = page.locator('.vx-ai-setpage');
  await expect(settings.getByRole('navigation', { name: 'Settings' })).toBeVisible();
  if (section) await settings.getByRole('link', { name: section, exact: true }).click();
  return settings;
};

test('the gear opens Settings as a page with a section list, and each section has its own address', async ({ page }) => {
  await setup(page);
  await page.goto('/vinaxai');
  const settings = await openSettings(page);
  await expect(page).toHaveURL(/\/vinaxai\/settings\/general$/);
  await expect(settings.getByRole('link', { name: 'General', exact: true })).toHaveAttribute('aria-current', 'page');
  for (const [name, path] of [['Account', 'account'], ['Privacy', 'privacy'], ['Capabilities', 'capabilities']] as const) {
    await settings.getByRole('link', { name, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/vinaxai/settings/${path}$`));
  }
  await expect(settings.getByRole('heading', { name: 'Skills' })).toBeVisible();
  // An old section name still lands on the right page.
  await page.goto('/vinaxai/settings/memory');
  await expect(page.locator('.vx-ai-setpage').getByRole('heading', { name: 'Memory' })).toBeVisible();
});

test('a long Settings page scrolls with the mouse wheel', async ({ page }) => {
  await setup(page);
  await page.setViewportSize({ width: 1280, height: 480 });
  await page.goto('/vinaxai/settings/capabilities');
  const main = page.locator('.vx-ai-setpage-main');
  await expect(page.locator('.vx-ai-setpage').getByRole('heading', { name: 'Skills' })).toBeVisible();
  expect(await main.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  await page.locator('.vx-ai-setpage-col').hover();
  await page.mouse.wheel(0, 400);
  await expect.poll(() => main.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
});

test('Colour mode changes the whole app’s theme', async ({ page }) => {
  await setup(page);
  await page.goto('/vinaxai');
  const settings = await openSettings(page);
  await expect(settings.getByRole('heading', { name: 'Appearance' })).toBeVisible();
  await settings.getByRole('radio', { name: 'Light' }).click();
  await expect(page.locator('html')).toHaveClass(/\blight\b/);
  await settings.getByRole('radio', { name: 'Dark' }).click();
  await expect(page.locator('html')).not.toHaveClass(/\blight\b/);
  await expect(settings.getByRole('radio', { name: 'Dark' })).toHaveAttribute('aria-checked', 'true');
});

test('Profile, work and the Artifacts switch go with each message', async ({ page }) => {
  const posted = await setup(page);
  await page.goto('/vinaxai');
  const settings = await openSettings(page);
  await settings.getByLabel('What should VinaX AI call you?').fill('Ash');
  await settings.getByLabel('What best describes your work?').selectOption('Music and the arts');
  await settings.getByLabel('What should VinaX AI know about you?').fill('I play the sitar.');
  await settings.getByLabel('What personal preferences should VinaX AI consider in replies?').fill('Keep it short.');
  await settings.getByLabel('Reply style').selectOption('learning');
  await page.goto('/vinaxai');
  await page.getByRole('textbox', { name: 'Message VinaX AI' }).fill('Teach me a raga');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect.poll(() => posted.length).toBe(1);
  expect(posted[0]).toMatchObject({ artifacts: true, personal: { name: 'Ash', about: 'Work: Music and the arts. I play the sitar.', instructions: 'Keep it short.', style: 'learning' } });
  // Kept on this device across a fresh load.
  await page.goto('/vinaxai');
  const again = await openSettings(page);
  await expect(again.getByLabel('What should VinaX AI call you?')).toHaveValue('Ash');
  await again.getByRole('link', { name: 'Capabilities', exact: true }).click();
  await again.getByRole('switch', { name: /^Artifacts/ }).click();
  await expect(again.getByRole('switch', { name: /Live previews in replies/ })).toBeDisabled();
  await page.goto('/vinaxai');
  await page.getByRole('textbox', { name: 'Message VinaX AI' }).fill('Again');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect.poll(() => posted.length).toBe(2);
  expect(posted[1].artifacts).toBe(false);
});

test('a finished page or chart shows as a card that opens the panel; live previews in replies only when switched on', async ({ page }) => {
  await setup(page);
  await page.goto('/vinaxai');
  await page.getByRole('textbox', { name: 'Message VinaX AI' }).fill('Chart my plays');
  await page.getByRole('button', { name: 'Send message' }).click();
  // Claude style (2026-12-05): the card in the chat, the artifact in the panel beside it.
  await expect(page.getByRole('button', { name: /Plays by month/ })).toBeVisible();
  const preview = page.locator('.vx-ai-inline-preview');
  await expect(preview).toHaveCount(0);
  await page.goto('/vinaxai/settings/capabilities');
  await page.locator('.vx-ai-setpage').getByRole('switch', { name: /Live previews in replies/ }).click();
  await page.goto('/vinaxai');
  await page.getByRole('textbox', { name: 'Message VinaX AI' }).fill('Chart my plays');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(preview).toHaveCount(1);
  await expect(preview.locator('iframe[title="Preview: Plays by month (in the reply)"]')).toHaveAttribute('sandbox', 'allow-scripts allow-modals');
});

for (const theme of ['dark', 'light'] as const) {
  for (const section of ['general', 'account', 'privacy', 'capabilities'] as const) {
    test(`Settings → ${section} has no WCAG A/AA violations: ${theme}`, async ({ page }) => {
      await setup(page, theme);
      await page.goto(`/vinaxai/settings/${section}`);
      await expect(page.locator('.vx-ai-setpage-main h2')).toBeVisible();
      await page.waitForTimeout(300);
      const results = await new AxeBuilder({ page }).include('.vx-ai-setpage').withTags(['wcag2a', 'wcag2aa']).analyze();
      expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
    });
  }
}

test('Skills: create one in Settings → Capabilities, pick it in the + menu, and a message carries it; a matching message picks a built-in skill', async ({ page }) => {
  const posted = await setup(page);
  const items: Array<Record<string, unknown>> = [];
  const BUILTIN = [{ id: 'docs', name: 'Document writer', description: 'Reports and letters.', triggers: ['report', 'cover letter'] }];
  // Registered after setup, so it answers first.
  await page.route('**/api/ai/skills**', async (route) => {
    const r = route.request();
    if (r.method() === 'POST') {
      const b = r.postDataJSON() as { name: string; description: string; instructions: string; triggers?: string };
      const skill = { id: '22222222-2222-4222-8222-222222222222', name: b.name, description: b.description, instructions: b.instructions, triggers: (b.triggers ?? '').split(',').map((t) => t.trim()).filter(Boolean), enabled: true, createdAt: 'x', updatedAt: 'x' };
      items.push(skill);
      return route.fulfill({ status: 201, json: { skill } });
    }
    return route.fulfill({ json: { max: 30, limits: { name: 64, description: 300, instructions: 20000 }, builtin: BUILTIN, items } });
  });
  await page.goto('/vinaxai/settings/capabilities');
  const settings = page.locator('.vx-ai-setpage');
  await expect(settings.getByRole('switch', { name: /Document writer/ })).toHaveAttribute('aria-checked', 'true');
  await settings.getByRole('button', { name: 'Create skill' }).click();
  const form = settings.getByRole('form', { name: 'Create skill' });
  await form.getByLabel('Name').fill('Haiku Poet');
  await expect(form.getByText('In a chat, type /haiku-poet to use it.')).toBeVisible();
  await form.getByLabel('Description').fill('Answers as a haiku.');
  await form.getByLabel('When to use it').fill('haiku, poem');
  await form.getByLabel('Instructions').fill('Answer as a 5-7-5 haiku.');
  await form.getByRole('button', { name: 'Save skill' }).click();
  await expect(settings.getByText('Answers as a haiku.')).toBeVisible();

  await page.goto('/vinaxai');
  await page.getByRole('button', { name: 'More options' }).click();
  await page.getByRole('menuitemradio', { name: /Haiku Poet/ }).click();
  await expect(page.getByRole('group', { name: 'Skill for the next message: Haiku Poet' })).toBeVisible();
  await page.getByRole('textbox', { name: 'Message VinaX AI' }).fill('The monsoon');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect.poll(() => posted.length).toBe(1);
  expect(posted[0].skill).toBe('22222222-2222-4222-8222-222222222222');
  await expect(page.getByRole('group', { name: /Skill for the next message/ })).toHaveCount(0);

  // A message that names a built-in skill's task picks it by itself; a /command does too and is taken off.
  await page.goto('/vinaxai');
  await page.getByRole('textbox', { name: 'Message VinaX AI' }).fill('Write a report on our Q3 plays');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect.poll(() => posted.length).toBe(2);
  expect(posted[1].skill).toBe('docs');
  await page.goto('/vinaxai');
  await page.getByRole('textbox', { name: 'Message VinaX AI' }).fill('/haiku-poet first rain');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect.poll(() => posted.length).toBe(3);
  expect(posted[2]).toMatchObject({ skill: '22222222-2222-4222-8222-222222222222', content: [{ type: 'text', text: 'first rain' }] });
});

test('Skills: Add from GitHub fetches a SKILL.md, fills the form to read, and saves it', async ({ page }) => {
  await setup(page);
  const created: Array<Record<string, unknown>> = [];
  const sources: string[] = [];
  await page.route('**/api/ai/skills**', async (route) => {
    const r = route.request();
    const path = new URL(r.url()).pathname;
    if (path === '/api/ai/skills/import') {
      const { source } = r.postDataJSON() as { source: string };
      sources.push(source);
      if (source.includes('missing')) return route.fulfill({ status: 404, json: { error: 'skill_not_found' } });
      return route.fulfill({ json: { url: 'https://raw.githubusercontent.com/NVIDIA/skills/HEAD/skills/data-designer/SKILL.md', text: '---\nname: data-designer\ndescription: >\n  Use when the user wants to create a dataset\n  or generate synthetic data.\n---\n\n# Data Designer\n\n1. Ask what the data is for.\n' } });
    }
    if (r.method() === 'POST') {
      const b = r.postDataJSON() as Record<string, unknown>;
      created.push(b);
      return route.fulfill({ status: 201, json: { skill: { id: '44444444-4444-4444-8444-444444444444', triggers: [], enabled: true, createdAt: 'x', updatedAt: 'x', ...b } } });
    }
    return route.fulfill({ json: { max: 30, limits: { name: 64, description: 300, instructions: 20000 }, builtin: [], items: [] } });
  });
  await page.goto('/vinaxai/settings/capabilities');
  const settings = page.locator('.vx-ai-setpage');
  await settings.getByRole('button', { name: 'Add from GitHub' }).click();
  const gh = settings.getByRole('form', { name: 'Add a skill from GitHub' });
  await gh.getByLabel('GitHub link or install command').fill('npx skills add NVIDIA/skills --skill missing');
  await gh.getByRole('button', { name: 'Fetch skill' }).click();
  await expect(gh.getByRole('alert')).toContainText('No SKILL.md was found there');
  await gh.getByLabel('GitHub link or install command').fill('npx skills add NVIDIA/skills --skill data-designer');
  await gh.getByRole('button', { name: 'Fetch skill' }).click();
  const form = settings.getByRole('form', { name: 'Create skill' });
  await expect(form.getByLabel('Name')).toHaveValue('Data designer');
  await expect(form.getByLabel('Description')).toHaveValue('Use when the user wants to create a dataset or generate synthetic data.');
  await expect(form.getByLabel('Instructions')).toHaveValue(/# Data Designer[\s\S]*\(Added from https:\/\/raw\.githubusercontent\.com\/NVIDIA\/skills\/HEAD\/skills\/data-designer\/SKILL\.md\)$/);
  await form.getByRole('button', { name: 'Save skill' }).click();
  await expect.poll(() => created.length).toBe(1);
  expect(created[0]).toMatchObject({ name: 'Data designer', description: 'Use when the user wants to create a dataset or generate synthetic data.' });
  expect(sources).toEqual(['npx skills add NVIDIA/skills --skill missing', 'npx skills add NVIDIA/skills --skill data-designer']);
});
