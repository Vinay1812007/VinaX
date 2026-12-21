/**
 * VinaX AI projects and sharing in a real browser, against the built app,
 * with every /api/ai/* call answered by the test (a small in-memory server):
 * making a project, its instructions and files, a new chat in it, deleting
 * it, the share and move dialogs, and the shared chat page signed out and in.
 * Accessibility scans in both themes and on a phone.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from './support/test';
import { latestNotesFingerprint } from '../src/constants/changelog';

const PID = '5a0c3e9b-7d21-4c8e-9f10-2b3c4d5e6f70';
const CONV = '0b6c2f6e-1c1e-4b51-9a57-3d1f3e2a9b10';
const COPY = '9e8d7c6b-5a49-4382-8170-6f5e4d3c2b1a';
const SHARE = 'Qm9vazEyMzQ1Njc4OTAxMg';
const NOW = '2026-12-20T10:00:00Z';
const MODELS = { enabled: true, configured: true, groups: ['balanced'], models: [{ id: 'groq:openai/gpt-oss-120b', name: 'GPT-OSS 120B', provider: 'Groq', group: 'balanced', description: '', flags: { vision: false, web: false, thinking: true, code: false }, available: true }] };
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const sse = (events: Array<[string, unknown]>): string => events.map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`).join('');
const REPLY = sse([
  ['meta', { conversationId: CONV, userMessageId: '11111111-1111-4111-8111-111111111111', assistantMessageId: '22222222-2222-4222-8222-222222222222', model: { id: 'groq:openai/gpt-oss-120b', name: 'GPT-OSS 120B', provider: 'Groq' } }],
  ['title', { title: 'Week one plan' }],
  ['text', { delta: 'Start with the hardest chapter.' }],
  ['done', { stopReason: 'end', usage: { input: 10, output: 20 } }],
]);

interface Call { method: string; path: string; search: string; body: unknown }
interface Options { theme?: 'dark' | 'light'; withProject?: boolean; shareGone?: boolean }

const project = (name: string, extra: Record<string, unknown> = {}) => ({ id: PID, name, description: 'Physics and maths', instructions: null as string | null, starred: false, chatCount: 1, fileCount: 0, createdAt: NOW, updatedAt: NOW, ...extra });
const CHAT = { id: CONV, title: 'Week one plan', starred: false, activeLeafId: null, projectId: PID, createdAt: NOW, updatedAt: NOW };

async function setup(page: Page, o: Options = {}) {
  const calls: Call[] = [];
  const state = {
    projects: o.withProject === false ? [] as ReturnType<typeof project>[] : [project('Exam revision')],
    files: [] as Array<Record<string, unknown>>,
    shares: [] as Array<Record<string, unknown>>,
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
    if (!p.startsWith('/api/')) return route.continue();
    const method = req.method();
    let body: unknown = null;
    try { body = req.postDataJSON(); } catch { body = null; }
    calls.push({ method, path: p, search: url.search, body });
    if (p === '/api/ai/models') return route.fulfill({ json: MODELS });
    if (p === '/api/ai/chat') return route.fulfill({ status: 200, contentType: 'text/event-stream', body: REPLY });
    if (p === '/api/ai/conversations') return route.fulfill({ json: { items: [CHAT], nextCursor: null } });
    if (p === `/api/ai/conversations/${CONV}`) {
      if (method === 'PATCH') return route.fulfill({ json: { conversation: { ...CHAT, ...(body as object) } } });
      return route.fulfill({ json: { conversation: CHAT, messages: [] } });
    }
    if (p === `/api/ai/conversations/${COPY}`) return route.fulfill({ json: { conversation: { ...CHAT, id: COPY, projectId: null }, messages: [] } });
    if (p === '/api/ai/projects') {
      if (method === 'POST') {
        const b = body as { name: string; description: string | null };
        const made = project(b.name, { description: b.description, chatCount: 0 });
        state.projects = [made];
        return route.fulfill({ status: 201, json: { project: made } });
      }
      return route.fulfill({ json: { items: state.projects } });
    }
    if (p === `/api/ai/projects/${PID}`) {
      const cur = state.projects[0];
      if (!cur) return route.fulfill({ status: 404, json: { error: 'not_found' } });
      if (method === 'PATCH') {
        state.projects = [{ ...cur, ...(body as object) }];
        return route.fulfill({ json: { project: state.projects[0] } });
      }
      if (method === 'DELETE') {
        state.projects = [];
        return route.fulfill({ json: { ok: true, chats: url.searchParams.get('chats') === 'delete' ? 1 : 0 } });
      }
      return route.fulfill({ json: { project: cur, files: state.files, chats: cur.chatCount ? [CHAT] : [], limits: { files: 20, chars: 200_000, usedChars: state.files.length * 1_000 } } });
    }
    if (p.startsWith('/api/ai/projects/')) return route.fulfill({ status: 404, json: { error: 'not_found' } });
    if (p === '/api/ai/attachments' && method === 'POST') {
      const name = url.searchParams.get('name') ?? 'file';
      const file = { id: `f${state.files.length + 1}`, name, mime: 'text/plain', kind: 'text', size: 1_200, chars: 1_000, createdAt: NOW };
      state.files.push(file);
      return route.fulfill({ status: 201, json: file });
    }
    if (p.startsWith('/api/ai/attachments/') && method === 'DELETE') {
      const id = p.split('/').pop();
      state.files = state.files.filter((f) => f.id !== id);
      return route.fulfill({ json: { ok: true } });
    }
    if (p === '/api/ai/shares') {
      if (method === 'POST') {
        const s = { id: SHARE, conversationId: CONV, title: 'Week one plan', messageCount: 2, createdAt: NOW, updatedAt: NOW };
        state.shares = [s];
        return route.fulfill({ json: { share: s } });
      }
      return route.fulfill({ json: { items: state.shares } });
    }
    if (p === `/api/ai/shares/${SHARE}/continue`) {
      if (!req.headers().authorization) return route.fulfill({ status: 401, json: { error: 'signed_out' } });
      return route.fulfill({ json: { conversationId: COPY } });
    }
    if (p === `/api/ai/shares/${SHARE}`) {
      if (method === 'DELETE') { state.shares = []; return route.fulfill({ json: { ok: true } }); }
      if (o.shareGone) return route.fulfill({ status: 404, json: { error: 'not_found' } });
      return route.fulfill({ json: { share: { id: SHARE, title: 'Week one plan', createdAt: NOW, updatedAt: NOW, messages: [
        { role: 'user', text: 'Plan my first week of revision', files: [{ name: 'syllabus.pdf', kind: 'pdf' }], createdAt: NOW },
        { role: 'assistant', text: 'Start with the hardest chapter.\n\n```text\nMon: optics\nTue: waves\n```\n\nKeep <b>Sunday</b> free.', createdAt: NOW },
      ] } } });
    }
    return route.fulfill({ json: {} });
  });
  return { calls, state };
}

async function scan(page: Page): Promise<string[]> {
  const r = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  return r.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.map((n) => `${n.target.join(' ')} ${n.failureSummary ?? ''}`).join('; ')})`);
}

test('with no projects, New project makes one and opens it', async ({ page }) => {
  const { calls } = await setup(page, { withProject: false });
  await page.goto('/vinaxai/projects');
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'No projects yet' })).toBeVisible();
  await page.getByRole('button', { name: 'New project' }).click();
  await expect(page.getByRole('button', { name: 'Create project' })).toBeDisabled();
  await page.getByLabel('Name').fill('Exam revision');
  await page.getByLabel('Description (optional)').fill('Physics and maths');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page).toHaveURL(new RegExp(`/vinaxai/project/${PID}$`));
  await expect(page.getByRole('heading', { level: 1, name: 'Exam revision' })).toBeVisible();
  expect(calls.find((c) => c.method === 'POST' && c.path === '/api/ai/projects')?.body).toEqual({ name: 'Exam revision', description: 'Physics and maths' });
});

test('the list stars a project; the project page edits its instructions and files', async ({ page }) => {
  const { calls } = await setup(page);
  await page.goto('/vinaxai/projects');
  const star = page.getByRole('button', { name: 'Star Exam revision' });
  await expect(star).toHaveAttribute('aria-pressed', 'false');
  await star.click();
  await expect(star).toHaveAttribute('aria-pressed', 'true');
  expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ starred: true });

  await page.getByRole('link', { name: /Exam revision/ }).click();
  const box = page.getByRole('textbox', { name: 'Project instructions' });
  await expect(page.getByRole('button', { name: 'Save instructions' })).toBeDisabled();
  await box.fill('Answer in short steps. Use SI units.');
  await expect(page.getByText('36 of 8,000 characters')).toBeVisible();
  await page.getByRole('button', { name: 'Save instructions' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Saved' })).toBeVisible();
  expect(calls.filter((c) => c.method === 'PATCH').pop()?.body).toEqual({ instructions: 'Answer in short steps. Use SI units.' });

  await page.locator('input[type=file]').setInputFiles({ name: 'formulas.md', mimeType: 'text/markdown', buffer: Buffer.from('# Optics\nn = c / v\n') });
  await expect(page.getByText('formulas.md')).toBeVisible();
  const upload = calls.find((c) => c.method === 'POST' && c.path === '/api/ai/attachments');
  expect(upload?.search).toContain(`projectId=${PID}`);
  expect(upload?.search).not.toContain('conversationId');
  await expect(page.getByText('1 of 20 files')).toBeVisible();
  await page.getByRole('button', { name: 'Remove formulas.md' }).click();
  await expect(page.getByText('formulas.md')).toHaveCount(0);
  expect(calls.some((c) => c.method === 'DELETE' && c.path === '/api/ai/attachments/f1')).toBe(true);
});

test('a file VinaX AI cannot read is refused before it uploads', async ({ page }) => {
  const { calls } = await setup(page);
  await page.goto(`/vinaxai/project/${PID}`);
  await page.locator('input[type=file]').setInputFiles({ name: 'song.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('ID3') });
  await expect(page.getByRole('alert')).toHaveText('song.mp3 can’t be added. Text, code, PDF and image files can.');
  expect(calls.some((c) => c.path === '/api/ai/attachments')).toBe(false);
});

test('New chat in this project starts the chat in the project', async ({ page }) => {
  const { calls } = await setup(page);
  await page.goto(`/vinaxai/project/${PID}`);
  await page.getByRole('button', { name: 'New chat in this project' }).click();
  await expect(page).toHaveURL(/\/vinaxai$/);
  await expect(page.getByText('In project')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Exam revision' })).toBeVisible();
  const box = page.getByRole('textbox', { name: 'Message VinaX AI' });
  await box.fill('Plan my first week');
  await box.press('Enter');
  await expect(page.getByRole('region', { name: 'Conversation' }).getByText('Start with the hardest chapter.')).toBeVisible();
  expect(calls.find((c) => c.path === '/api/ai/chat')?.body).toMatchObject({ conversationId: null, projectId: PID });
});

test('deleting a project asks about its chats, then goes back to the list', async ({ page }) => {
  const { calls } = await setup(page);
  await page.goto(`/vinaxai/project/${PID}`);
  await page.getByRole('button', { name: 'Delete project' }).click();
  const dialog = page.getByRole('dialog', { name: 'Delete this project?' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('radio', { name: 'Keep them as ordinary chats' })).toBeChecked();
  await dialog.getByRole('radio', { name: 'Delete them too' }).check();
  await dialog.getByRole('button', { name: 'Delete project' }).click();
  await expect(page).toHaveURL(/\/vinaxai\/projects$/);
  await expect(page.getByRole('heading', { name: 'No projects yet' })).toBeVisible();
  expect(calls.find((c) => c.method === 'DELETE' && c.path === `/api/ai/projects/${PID}`)?.search).toBe('?chats=delete');
});

test('a missing project says so calmly', async ({ page }) => {
  await setup(page);
  await page.goto('/vinaxai/project/00000000-0000-4000-8000-000000000000');
  await expect(page.getByRole('heading', { name: 'This project isn’t available' })).toBeVisible();
  await page.getByRole('link', { name: 'All projects' }).click();
  await expect(page).toHaveURL(/\/vinaxai\/projects$/);
});

test('the share dialog makes a link, updates it and stops sharing; Escape closes it', async ({ page }) => {
  const { calls } = await setup(page);
  await page.goto(`/vinaxai/project/${PID}`);
  const opener = page.getByRole('button', { name: 'Share Week one plan' });
  await opener.click();
  const dialog = page.getByRole('dialog', { name: 'Share chat' });
  await dialog.getByRole('button', { name: 'Create link' }).click();
  await expect(dialog.getByRole('textbox', { name: 'Link' })).toHaveValue(new RegExp(`/vinaxai/share/${SHARE}$`));
  expect(calls.find((c) => c.method === 'POST' && c.path === '/api/ai/shares')?.body).toEqual({ conversationId: CONV });
  await dialog.getByRole('button', { name: 'Update link' }).click();
  await expect(dialog.getByText('The link now shows the chat as it is.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Stop sharing' }).click();
  await expect(dialog.getByRole('button', { name: 'Create link' })).toBeVisible();
  expect(calls.some((c) => c.method === 'DELETE' && c.path === `/api/ai/shares/${SHARE}`)).toBe(true);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test('the move dialog takes a chat out of its project', async ({ page }) => {
  const { calls } = await setup(page);
  await page.goto(`/vinaxai/project/${PID}`);
  await page.getByRole('button', { name: 'Move Week one plan to another project' }).click();
  const dialog = page.getByRole('dialog', { name: 'Move to project' });
  await expect(dialog.getByRole('button', { name: /Exam revision/ })).toHaveAttribute('aria-current', 'true');
  await dialog.getByRole('button', { name: 'No project' }).click();
  await expect(dialog).toHaveCount(0);
  expect(calls.find((c) => c.method === 'PATCH' && c.path === `/api/ai/conversations/${CONV}`)?.body).toEqual({ projectId: null });
});

test('signed out, a shared chat reads in full and Continue asks you to sign in first', async ({ page }) => {
  await setup(page);
  await page.goto(`/vinaxai/share/${SHARE}?e2e-signed-out`);
  await expect(page.getByRole('heading', { level: 1, name: 'Week one plan' })).toBeVisible();
  const conv = page.getByRole('region', { name: 'Shared conversation' });
  await expect(conv.getByText('Plan my first week of revision')).toBeVisible();
  await expect(conv.getByText('syllabus.pdf')).toBeVisible();
  await expect(conv.getByText('Mon: optics')).toBeVisible();
  await expect(conv.getByText('Keep <b>Sunday</b> free.')).toBeVisible();
  await expect(page.getByText('Sign in to continue this chat as your own.')).toBeVisible();
  await page.getByRole('button', { name: 'Continue this chat' }).click();
  await expect(page).toHaveURL(/\/login\?next=%2Fvinaxai%2Fshare%2FQm9vazEyMzQ1Njc4OTAxMg/);
});

test('signed in, Continue this chat opens your own copy', async ({ page }) => {
  const { calls } = await setup(page);
  await page.goto(`/vinaxai/share/${SHARE}`);
  await page.getByRole('button', { name: 'Continue this chat' }).click();
  await expect(page).toHaveURL(new RegExp(`/vinaxai/c/${COPY}$`));
  expect(calls.some((c) => c.method === 'POST' && c.path === `/api/ai/shares/${SHARE}/continue`)).toBe(true);
});

test('a shared link that was turned off says so', async ({ page }) => {
  await setup(page, { shareGone: true });
  await page.goto(`/vinaxai/share/${SHARE}?e2e-signed-out`);
  await expect(page.getByRole('heading', { name: 'This shared chat isn’t available' })).toBeVisible();
});

for (const theme of ['dark', 'light'] as const) {
  test(`accessibility (${theme}): projects, a project, the share dialog and a shared chat`, async ({ page }) => {
    await setup(page, { theme });
    await page.goto('/vinaxai/projects');
    await expect(page.getByRole('button', { name: 'Star Exam revision' })).toBeVisible();
    expect(await scan(page)).toEqual([]);
    await page.goto(`/vinaxai/project/${PID}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Exam revision' })).toBeVisible();
    expect(await scan(page)).toEqual([]);
    await page.getByRole('button', { name: 'Share Week one plan' }).click();
    await page.getByRole('dialog', { name: 'Share chat' }).getByRole('button', { name: 'Create link' }).click();
    await expect(page.getByRole('textbox', { name: 'Link' })).toBeVisible();
    expect(await scan(page)).toEqual([]);
    await page.goto(`/vinaxai/share/${SHARE}?e2e-signed-out`);
    await expect(page.getByRole('heading', { level: 1, name: 'Week one plan' })).toBeVisible();
    expect(await scan(page)).toEqual([]);
  });
}

test('accessibility on a phone (390px): a project and the delete sheet', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setup(page);
  await page.goto(`/vinaxai/project/${PID}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Exam revision' })).toBeVisible();
  expect(await scan(page)).toEqual([]);
  const hasOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(hasOverflow).toBe(false);
  await page.getByRole('button', { name: 'Delete project' }).click();
  await expect(page.getByRole('dialog', { name: 'Delete this project?' })).toBeVisible();
  expect(await scan(page)).toEqual([]);
});
