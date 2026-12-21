/**
 * VinaX AI artifacts in a real browser, against the built app. The sandbox
 * site is the real sandbox/index.html with its real headers, served at
 * https://sandbox.vinaxmusic.online/ by the test; everything else off
 * localhost is blocked (so CDN-backed work shows its error path). Cards,
 * the panel beside the chat (versions, Preview and Code, Download), the
 * document kinds the page draws itself, Run code, the phone sheet, links
 * that open an artifact, the gallery, and accessibility in both themes.
 */
import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from './support/test';
import { latestNotesFingerprint } from '../src/constants/changelog';

const SANDBOX = 'https://sandbox.vinaxmusic.online';
const RUNNER = readFileSync(new URL('../../sandbox/index.html', import.meta.url), 'utf8');
const RUNNER_CSP = /Content-Security-Policy: (.+)/.exec(readFileSync(new URL('../../sandbox/_headers', import.meta.url), 'utf8'))![1];
const CONV = '0b6c2f6e-1c1e-4b51-9a57-3d1f3e2a9b10';
const MODEL = { id: 'groq:openai/gpt-oss-120b', name: 'GPT-OSS 120B', provider: 'Groq' };
const MODELS = { enabled: true, configured: true, groups: ['balanced'], models: [{ ...MODEL, group: 'balanced', description: '', flags: { vision: false, web: false, thinking: true, code: false }, available: true }] };
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const sse = (events: Array<[string, unknown]>): string => events.map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`).join('');
const answer = (text: string, n: number) => sse([
  ['meta', { conversationId: CONV, userMessageId: `0000000${n}-1111-4111-8111-111111111111`, assistantMessageId: `0000000${n}-2222-4222-8222-222222222222`, model: MODEL }],
  ['text', { delta: text }],
  ['done', { stopReason: 'end' }],
]);

const PAGE_V1 = 'Here is your page.\n\n```html id=hello-page title="Hello page"\n<!doctype html><h1 id="t">Hello from the sandbox</h1><script>var t = document.getElementById("t"); try { t.dataset.top = String(window.top.document.title); } catch (e) { t.dataset.top = "blocked"; }</script>\n```\n\nOpen it to see it.';
const PAGE_V2 = 'Updated.\n\n```html id=hello-page title="Hello page"\n<!doctype html><h1>Version two</h1>\n```';
const DOCS = [
  'Notes:\n\n```markdown id=trip-notes title="Trip notes"\n# Goa in March\n\nPack **light** and bring [a map](https://example.com).\n\n| Day | Plan |\n|---|---|\n| 1 | Beach |\n```',
  'A table:\n\n```csv id=plays title="Plays by raga"\nraga,plays\n"Yaman, evening",12\nBhairav,7\n```',
  'Slides:\n\n```slides id=talk title="Ragas 101"\n# Ragas 101\n\nAn introduction\n\n---\n\n## Yaman\n\n- Evening\n- Sharp fourth\n```',
].join('\n\n');
const CODE = 'Try it:\n\n```javascript id=sum title="Sum"\nconst xs = [1, 2, 3];\nconsole.log("total", xs.reduce((a, b) => a + b, 0));\n```';

interface Options { replies?: string[]; theme?: 'dark' | 'light'; conversation?: string; gallery?: { items: unknown[]; artifact?: unknown } }

async function setup(page: Page, o: Options = {}) {
  const posted: Array<{ content?: Array<{ text?: string }>; model?: string; mode?: string }> = [];
  const galleryCalls: string[] = [];
  let i = 0;
  await page.addInitScript(([theme, fp]) => {
    localStorage.setItem('vinax.settings.v1', JSON.stringify({ state: { theme, pinnedLanguages: ['telugu'] }, version: 2 }));
    localStorage.setItem('vinax.onboarded.v1', 'true');
    localStorage.setItem('vinax.analytics-consent', 'false');
    localStorage.setItem('vinax.last-seen-version', JSON.stringify(fp));
  }, [o.theme ?? 'dark', latestNotesFingerprint()] as const);
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === SANDBOX) return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', headers: { 'content-security-policy': RUNNER_CSP }, body: RUNNER });
    if (!url.origin.startsWith('http://localhost')) return route.abort();
    if (url.pathname === '/api/ai/models') return route.fulfill({ json: MODELS });
    if (url.pathname === '/api/ai/chat') {
      posted.push(route.request().postDataJSON());
      i += 1;
      const replies = o.replies ?? [PAGE_V1];
      return route.fulfill({ status: 200, contentType: 'text/event-stream', body: answer(replies[Math.min(i, replies.length) - 1], i) });
    }
    if (url.pathname === '/api/ai/conversations') return route.fulfill({ json: { items: [], nextCursor: null } });
    if (url.pathname === `/api/ai/conversations/${CONV}` && o.conversation) {
      return route.fulfill({ json: {
        conversation: { id: CONV, title: 'Trip', starred: false, activeLeafId: 'a1', createdAt: '2026-12-01T10:00:00Z', updatedAt: '2026-12-01T10:00:00Z' },
        messages: [
          { id: 'u1', parentId: null, role: 'user', content: [{ type: 'text', text: 'Notes please' }], thinking: null, thinkingMs: null, model: null, stopReason: null, createdAt: '2026-12-01T10:00:00Z' },
          { id: 'a1', parentId: 'u1', role: 'assistant', content: [{ type: 'text', text: o.conversation }], thinking: null, thinkingMs: null, model: MODEL, stopReason: 'end', createdAt: '2026-12-01T10:00:01Z' },
        ],
      } });
    }
    if (url.pathname === '/api/ai/artifacts') {
      galleryCalls.push(url.search);
      const kind = url.searchParams.get('kind');
      const items = (o.gallery?.items ?? []).filter((it) => !kind || (it as { kind: string }).kind === kind);
      return route.fulfill({ json: { items, nextCursor: null } });
    }
    if (url.pathname.startsWith('/api/ai/artifacts/')) {
      galleryCalls.push(url.pathname + url.search);
      return route.fulfill({ json: { artifact: o.gallery?.artifact } });
    }
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: {} });
    return route.continue();
  });
  return { posted, galleryCalls };
}

const ask = async (page: Page, text: string) => {
  const box = page.getByRole('textbox', { name: 'Message VinaX AI' });
  await box.fill(text);
  await box.press('Enter');
};

async function scan(page: Page): Promise<string[]> {
  const r = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  return r.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`);
}

test('a reply with a page opens it beside the chat; Preview runs it in the cross-origin sandbox; Code and Download work', async ({ page }) => {
  await setup(page);
  await page.goto('/vinaxai');
  await ask(page, 'Make me a page');
  const panel = page.getByRole('complementary', { name: 'Artifact: Hello page' });
  // The reply opened the panel by itself (wide screen) and shows the preview once written.
  await expect(panel).toBeVisible();
  await expect(panel.getByRole('tab', { name: 'Preview' })).toHaveAttribute('aria-selected', 'true');
  const runner = page.frameLocator('iframe[title="Preview: Hello page"]');
  await expect(runner.frameLocator('iframe').locator('h1')).toHaveText('Hello from the sandbox');
  await expect(runner.frameLocator('iframe').locator('h1')).toHaveAttribute('data-top', 'blocked');
  expect(await page.locator('iframe[title="Preview: Hello page"]').getAttribute('sandbox')).toBe('allow-scripts allow-modals');
  // The card in the reply is the open one; pressing it closes the panel, pressing again opens it.
  const card = page.getByRole('button', { name: /^Hello page/ });
  await expect(card).toHaveAttribute('aria-pressed', 'true');
  await card.click();
  await expect(panel).toHaveCount(0);
  await card.click();
  await expect(panel).toBeVisible();
  await panel.getByRole('tab', { name: 'Code' }).click();
  await expect(panel.getByRole('region', { name: 'Code' })).toContainText('Hello from the sandbox');
  const download = page.waitForEvent('download');
  await panel.getByRole('button', { name: 'Download hello-page.html' }).click();
  expect((await download).suggestedFilename()).toBe('hello-page.html');
  // The column can be resized from the keyboard; Escape closes it.
  const sep = panel.getByRole('separator', { name: 'Resize the panel' });
  const before = Number(await sep.getAttribute('aria-valuenow'));
  await sep.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(sep).toHaveAttribute('aria-valuenow', String(before + 32));
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
});

test('a 3D scene in plain three.js runs: the preview maps the bare three import to r160', async ({ page }) => {
  const SCENE = 'Here it is.\n\n```html id=cube title="Spinning cube"\n<!doctype html><html><head></head><body><script type="module">import { REVISION } from \'three\'; document.body.dataset.rev = REVISION;</script></body></html>\n```';
  await setup(page, { replies: [SCENE] });
  // Registered after setup, so it answers first: a stand-in for three.js r160 on the CDN.
  const asked: string[] = [];
  await page.route('https://cdn.jsdelivr.net/npm/three@0.160.0/**', (route) => {
    asked.push(new URL(route.request().url()).pathname);
    return route.fulfill({ status: 200, contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: 'export const REVISION = "160";' });
  });
  await page.goto('/vinaxai');
  await ask(page, 'Make a 3D cube');
  const runner = page.frameLocator('iframe[title="Preview: Spinning cube"]');
  await expect(runner.frameLocator('iframe').locator('body')).toHaveAttribute('data-rev', '160');
  expect(asked).toContain('/npm/three@0.160.0/build/three.module.js');
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('writing an artifact again makes a new version; the picker steps between them', async ({ page }) => {
  await setup(page, { replies: [PAGE_V1, PAGE_V2] });
  await page.goto('/vinaxai');
  await ask(page, 'Make me a page');
  await expect(page.getByRole('button', { name: /^Hello page/ })).toBeVisible();
  await ask(page, 'Make it say version two');
  await expect(page.getByRole('button', { name: /^Hello page.*Version 2/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Hello page.*Version 1/ })).toBeVisible();
  const panel = page.getByRole('complementary', { name: 'Artifact: Hello page' });
  const picker = panel.getByRole('combobox', { name: 'Version' });
  await expect(picker).toHaveValue('1');
  await expect(page.frameLocator('iframe[title="Preview: Hello page"]').frameLocator('iframe').locator('h1')).toHaveText('Version two');
  await panel.getByRole('button', { name: 'Previous version' }).click();
  await expect(picker).toHaveValue('0');
  await expect(page.getByRole('button', { name: /^Hello page.*Version 1/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.frameLocator('iframe[title="Preview: Hello page"]').frameLocator('iframe').locator('h1')).toHaveText('Hello from the sandbox');
});

test('documents, tables and slides are drawn by the page, and offer their office file', async ({ page }) => {
  await setup(page, { replies: [DOCS] });
  await page.goto('/vinaxai');
  await ask(page, 'Notes, a table and slides');
  await page.getByRole('button', { name: /^Trip notes/ }).click();
  let panel = page.getByRole('complementary', { name: 'Artifact: Trip notes' });
  await expect(panel.getByRole('heading', { name: 'Goa in March' })).toBeVisible();
  await expect(panel.getByRole('link', { name: 'a map' })).toHaveAttribute('href', 'https://example.com');
  await expect(panel.getByRole('cell', { name: 'Beach' })).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Download as a document (.docx)' })).toBeVisible();

  await page.getByRole('button', { name: /^Plays by raga/ }).click();
  panel = page.getByRole('complementary', { name: 'Artifact: Plays by raga' });
  await expect(panel.getByRole('columnheader', { name: 'raga' })).toBeVisible();
  await expect(panel.getByRole('cell', { name: 'Yaman, evening' })).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Download as a spreadsheet (.xlsx)' })).toBeVisible();

  await page.getByRole('button', { name: /^Ragas 101/ }).click();
  panel = page.getByRole('complementary', { name: 'Artifact: Ragas 101' });
  await expect(panel.getByRole('region', { name: 'Slide 1 of 2' })).toContainText('An introduction');
  await panel.getByRole('button', { name: 'Next slide' }).click();
  await expect(panel.getByRole('region', { name: 'Slide 2 of 2' })).toContainText('Sharp fourth');
  await expect(panel.getByRole('button', { name: 'Download as slides (.pptx)' })).toBeVisible();
  expect(await scan(page)).toEqual([]);
});

test('JavaScript runs in the sandbox; what it printed can go to the chat, to the model that wrote it', async ({ page }) => {
  const { posted } = await setup(page, { replies: [CODE, 'Thanks.'] });
  await page.goto('/vinaxai');
  await ask(page, 'Sum some numbers');
  const panel = page.getByRole('complementary', { name: 'Artifact: Sum' });
  await expect(panel).toBeVisible();
  await panel.getByRole('button', { name: 'Run code' }).click();
  const output = panel.getByRole('region', { name: 'Output' });
  await expect(output).toContainText('total 6');
  await expect(output.getByRole('status')).toHaveText('Finished');
  await output.getByRole('button', { name: 'Send output to chat' }).click();
  await expect.poll(() => posted.length).toBe(2);
  expect(JSON.stringify(posted[1])).toContain('total 6');
  expect(posted[1]).toMatchObject({ mode: 'model', model: MODEL.id });
});

test('a link names an artifact: the chat opens with it in the panel', async ({ page }) => {
  await setup(page, { conversation: DOCS });
  await page.goto(`/vinaxai/c/${CONV}?a=plays`);
  const panel = page.getByRole('complementary', { name: 'Artifact: Plays by raga' });
  await expect(panel.getByRole('cell', { name: 'Bhairav' })).toBeVisible();
});

test('on a phone the panel is a full-screen sheet; Escape closes it', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setup(page, { replies: [DOCS] });
  await page.goto('/vinaxai');
  await ask(page, 'Notes');
  // Phones never open it by themselves.
  await expect(page.getByRole('dialog', { name: /^Artifact:/ })).toHaveCount(0);
  await page.getByRole('button', { name: /^Trip notes/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Artifact: Trip notes' });
  await expect(sheet).toBeVisible();
  const box = await sheet.boundingBox();
  expect(box?.width).toBe(390);
  await expect(sheet.getByRole('heading', { name: 'Goa in March' })).toBeVisible();
  expect(await scan(page)).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
});

const ITEMS = [
  { conversationId: CONV, conversationTitle: 'Trip', artifactId: 'trip-notes', messageId: 'a1', kind: 'markdown', title: 'Trip notes', language: null, incomplete: false, versions: 2, createdAt: new Date().toISOString() },
  { conversationId: CONV, conversationTitle: 'Trip', artifactId: 'plays', messageId: 'a1', kind: 'csv', title: 'Plays by raga', language: null, incomplete: false, versions: 1, createdAt: '2026-11-03T10:00:00Z' },
];
const ONE = { conversationId: CONV, conversationTitle: 'Trip', artifactId: 'trip-notes', versions: [
  { messageId: 'a0', createdAt: '2026-12-01T10:00:00Z', type: 'markdown', title: 'Trip notes', language: null, content: '# First draft', incomplete: false },
  { messageId: 'a1', createdAt: '2026-12-02T10:00:00Z', type: 'markdown', title: 'Trip notes', language: null, content: '# Goa in March', incomplete: false },
] };

for (const theme of ['dark', 'light'] as const) {
  test(`the gallery: search, kinds, a card opens the panel (${theme})`, async ({ page }) => {
    const { galleryCalls } = await setup(page, { theme, gallery: { items: ITEMS, artifact: ONE } });
    await page.goto('/vinaxai/artifacts');
    await expect(page.getByRole('heading', { level: 1, name: 'Artifacts' })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Trip notes/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Plays by raga/ })).toBeVisible();
    expect(galleryCalls[0]).toContain('v=2');
    await page.getByRole('group', { name: 'Kind' }).getByRole('button', { name: 'Tables' }).click();
    await expect(page.getByRole('button', { name: /^Trip notes/ })).toHaveCount(0);
    expect(galleryCalls.some((c) => c.includes('kind=csv'))).toBe(true);
    await page.getByRole('group', { name: 'Kind' }).getByRole('button', { name: 'All' }).click();
    await page.getByRole('button', { name: /^Trip notes/ }).click();
    const panel = page.getByRole('complementary', { name: 'Artifact: Trip notes' });
    await expect(panel.getByRole('heading', { name: 'Goa in March' })).toBeVisible();
    await expect(panel.getByRole('combobox', { name: 'Version' })).toHaveValue('1');
    await expect(panel.getByRole('link', { name: 'Open chat' })).toHaveAttribute('href', `/vinaxai/c/${CONV}?m=a1&a=trip-notes`);
    expect(galleryCalls.some((c) => c.startsWith(`/api/ai/artifacts/${CONV}/trip-notes`) && c.includes('v=2'))).toBe(true);
    expect(await scan(page)).toEqual([]);
  });
}

test('the gallery with nothing in it says so', async ({ page }) => {
  await setup(page, { gallery: { items: [] } });
  await page.goto('/vinaxai/artifacts');
  await expect(page.getByRole('heading', { name: 'No artifacts yet' })).toBeVisible();
  await page.getByRole('searchbox', { name: 'Search artifacts' }).fill('zzz');
  await expect(page.getByRole('heading', { name: 'Nothing matches' })).toBeVisible();
});
