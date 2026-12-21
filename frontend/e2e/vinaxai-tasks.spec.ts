/**
 * VinaX AI scheduled tasks (/vinaxai/tasks) in a real browser, against the
 * built app, with /api/ai/tasks answered by the test: the sidebar row,
 * creating a task, pausing and resuming it, deleting it, the empty, limit,
 * switched-off and VinaX-AI-off states, and accessibility in both themes.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from './support/test';
import { latestNotesFingerprint } from '../src/constants/changelog';

const MODELS = { enabled: true, configured: true, groups: ['balanced'], models: [{ id: 'groq:openai/gpt-oss-120b', name: 'GPT-OSS 120B', provider: 'Groq', group: 'balanced', description: '', flags: { vision: false, web: false, thinking: true, code: false }, available: true }] };
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const CONV = '0b6c2f6e-1c1e-4b51-9a57-3d1f3e2a9b10';

interface Task { id: string; title: string; prompt: string; schedule: Record<string, unknown>; enabled: boolean; nextRunAt: string | null; lastRunAt: string | null; lastStatus: string | null; conversationId: string | null; createdAt: string }
const task = (n: number, over: Partial<Task> = {}): Task => ({
  id: `00000000-0000-4000-8000-00000000000${n}`, title: `Task ${n}`, prompt: `Do thing ${n}`, schedule: { kind: 'daily', time: '08:00', tz: 'Asia/Kolkata' },
  enabled: true, nextRunAt: '2030-01-02T02:30:00.000Z', lastRunAt: null, lastStatus: null, conversationId: null, createdAt: '2026-12-20T00:00:00Z', ...over,
});

interface Options { tasks?: Task[]; enabled?: boolean; aiOff?: boolean; theme?: 'dark' | 'light' }

async function setup(page: Page, o: Options = {}) {
  const items = [...(o.tasks ?? [])];
  const posted: Array<Record<string, unknown>> = [];
  const patched: Array<Record<string, unknown>> = [];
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
    if (url.pathname === '/api/ai/models') return route.fulfill({ json: MODELS });
    if (url.pathname === '/api/ai/conversations') return route.fulfill({ json: { items: [], nextCursor: null } });
    if (url.pathname === '/api/ai/tasks') {
      if (o.aiOff) return route.fulfill({ status: 503, json: { error: 'ai_disabled' } });
      if (req.method() === 'POST') {
        const body = req.postDataJSON() as Record<string, unknown>;
        posted.push(body);
        const made = task(items.length + 5, { title: String(body.title), prompt: String(body.prompt), schedule: body.schedule as Record<string, unknown> });
        items.push(made);
        return route.fulfill({ status: 201, json: { task: made } });
      }
      return route.fulfill({ json: { enabled: o.enabled ?? true, max: 3, items } });
    }
    const one = /^\/api\/ai\/tasks\/([^/]+)$/.exec(url.pathname);
    if (one) {
      const i = items.findIndex((t) => t.id === one[1]);
      if (req.method() === 'DELETE') { items.splice(i, 1); return route.fulfill({ json: { ok: true } }); }
      const body = req.postDataJSON() as Record<string, unknown>;
      patched.push(body);
      items[i] = { ...items[i], ...body, nextRunAt: body.enabled === false ? items[i].nextRunAt : '2030-01-03T02:30:00.000Z' } as Task;
      return route.fulfill({ json: { task: items[i] } });
    }
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: {} });
    return route.continue();
  });
  return { posted, patched };
}

async function scan(page: Page): Promise<string[]> {
  const r = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  return r.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`);
}

test('the sidebar opens Tasks; an empty list says what tasks are for', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await setup(page);
  await page.goto('/vinaxai');
  await page.getByRole('link', { name: 'Tasks' }).click();
  await expect(page).toHaveURL(/\/vinaxai\/tasks$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Tasks' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'No tasks yet' })).toBeVisible();
  await expect(page).toHaveTitle(/Tasks/);
});

test('create a weekly task: it is sent with this device’s time zone and appears in the list', async ({ page }) => {
  const { posted } = await setup(page);
  await page.goto('/vinaxai/tasks');
  await page.getByRole('button', { name: 'New task' }).click();
  await page.getByLabel('Title').fill('Cricket news');
  await page.getByLabel('What should VinaX AI do?').fill('Give me the cricket news in three lines.');
  await page.getByLabel('Repeat').selectOption('weekly');
  await page.getByLabel('Day').selectOption('1');
  await page.getByLabel('Time').fill('07:30');
  await page.getByRole('button', { name: 'Save task' }).click();
  await expect(page.getByText('Cricket news', { exact: true })).toBeVisible();
  await expect(page.getByText('Every Monday at 07:30')).toBeVisible();
  expect(posted[0]).toMatchObject({ title: 'Cricket news', prompt: 'Give me the cricket news in three lines.', schedule: { kind: 'weekly', weekday: 1, time: '07:30', tz: expect.any(String) } });
});

test('pause, resume and delete a task', async ({ page }) => {
  const { patched } = await setup(page, { tasks: [task(1, { title: 'Morning news', conversationId: CONV, lastStatus: 'ok', lastRunAt: '2026-12-20T02:30:00.000Z' })] });
  await page.goto('/vinaxai/tasks');
  await expect(page.getByRole('link', { name: 'Open chat' })).toHaveAttribute('href', `/vinaxai/c/${CONV}`);
  await page.getByRole('button', { name: 'Pause “Morning news”' }).click();
  await expect(page.getByText('Paused', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Resume “Morning news”' }).click();
  await expect(page.getByText(/^Next run /)).toBeVisible();
  expect(patched).toEqual([{ enabled: false }, { enabled: true }]);
  await page.getByRole('button', { name: 'Delete “Morning news”' }).click();
  await expect(page.getByText('Morning news')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'No tasks yet' })).toBeVisible();
});

test('at the limit, New task is off and says why; switched off by the owner, the list stays without New task', async ({ page }) => {
  await setup(page, { tasks: [task(1), task(2), task(3)] });
  await page.goto('/vinaxai/tasks');
  await expect(page.getByRole('button', { name: 'New task' })).toBeDisabled();
  await expect(page.getByText('You have 3 tasks, the most you can keep. Delete one to add another.')).toBeVisible();
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await setup(page, { tasks: [task(1)], enabled: false });
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Scheduled tasks are off' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'New task' })).toHaveCount(0);
  await expect(page.getByText('Task 1')).toBeVisible();
});

test('VinaX AI closed to this account: the off state', async ({ page }) => {
  await setup(page, { aiOff: true });
  await page.goto('/vinaxai/tasks');
  await expect(page.getByRole('heading', { name: 'VinaX AI is switched off for now' })).toBeVisible();
});

for (const theme of ['dark', 'light'] as const) {
  test(`the tasks page, with a task and the form open, has no WCAG A/AA violations (${theme})`, async ({ page }) => {
    await setup(page, { theme, tasks: [task(1, { lastStatus: 'error' }), task(2, { enabled: false })] });
    await page.goto('/vinaxai/tasks');
    await expect(page.getByText('Task 1')).toBeVisible();
    expect(await scan(page)).toEqual([]);
    await page.getByRole('button', { name: 'New task' }).click();
    await expect(page.getByLabel('Title')).toBeFocused();
    expect(await scan(page)).toEqual([]);
  });
}
