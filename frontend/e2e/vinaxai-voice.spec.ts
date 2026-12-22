/**
 * VinaX AI voice in a real browser against the built app: dictation with a
 * fake microphone (Chromium's test tone), and Live voice against a stand-in
 * for the Live WebSocket that speaks the real protocol (setup →
 * setupComplete, mic audio in, transcriptions and audio out). Every
 * /api/ai/* call is answered by the test; no provider is contacted.
 * Start, captions, minimise to the slim bar while browsing, open again, end
 * (saved and the chat opens), and accessibility scans in both themes and on
 * a phone.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from './support/test';
import { latestNotesFingerprint } from '../src/constants/changelog';

test.use({
  launchOptions: { args: ['--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] },
  permissions: ['microphone'],
});

const C1 = '0b6c2f6e-1c1e-4b51-9a57-3d1f3e2a9b10';
const MODEL = { id: 'groq:openai/gpt-oss-120b', name: 'GPT-OSS 120B', provider: 'Groq' };
const VOICE = {
  dictation: true, readAloud: true, live: true, voices: ['troy', 'hannah'], liveVoices: ['Kore', 'Puck'], liveSearch: true,
  liveModels: [{ id: 'live-model-a', name: 'Live Model A' }],
  liveLanguages: [{ code: 'en', name: 'English', native: 'English' }, { code: 'te', name: 'Telugu', native: 'తెలుగు' }],
};
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const LIVE_URL = 'wss://live.voice.test/socket';
const USER_TURN = 'What is a raga?';
const AI_TURN = 'A raga is a melodic framework.';

/** Some 24 kHz 16-bit PCM: the voice's audio. */
function pcm(seconds = 0.3, rate = 24_000): string {
  const n = Math.round(seconds * rate);
  const data = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i += 1) data.writeInt16LE(Math.round(Math.sin(i / 8) * 3000), i * 2);
  return data.toString('base64');
}

interface Server { transcribe: number; chats: number; saved: Array<Record<string, unknown>>; tokens: Array<Record<string, unknown>> }

async function setup(page: Page, o: { voice?: typeof VOICE | null; theme?: 'dark' | 'light' } = {}): Promise<Server> {
  const server: Server = { transcribe: 0, chats: 0, saved: [], tokens: [] };
  await page.addInitScript(([theme, fp]) => {
    localStorage.setItem('vinax.settings.v1', JSON.stringify({ state: { theme, pinnedLanguages: ['telugu'] }, version: 2 }));
    localStorage.setItem('vinax.onboarded.v1', 'true');
    localStorage.setItem('vinax.analytics-consent', 'false');
    localStorage.setItem('vinax.last-seen-version', JSON.stringify(fp));
  }, [o.theme ?? 'dark', latestNotesFingerprint()] as const);
  await page.route('**/*', async (route) => {
    const r = route.request();
    const url = new URL(r.url());
    if (!url.origin.startsWith('http://localhost')) return route.abort();
    if (url.pathname === '/api/ai/models') {
      return route.fulfill({ json: { enabled: true, configured: true, groups: ['balanced'], models: [{ ...MODEL, group: 'balanced', description: '', flags: { vision: false, web: false, thinking: true, code: false }, available: true }], ...(o.voice === null ? {} : { voice: o.voice ?? VOICE }) } });
    }
    if (url.pathname === '/api/ai/conversations') return route.fulfill({ json: { items: [], nextCursor: null } });
    if (url.pathname === '/api/ai/transcribe') { server.transcribe += 1; return route.fulfill({ json: { text: 'Say OK' } }); }
    if (url.pathname === '/api/ai/chat') { server.chats += 1; return route.fulfill({ status: 500, json: {} }); }
    if (url.pathname === '/api/ai/live-token') {
      server.tokens.push(r.postDataJSON() as Record<string, unknown>);
      return route.fulfill({ json: { token: 'auth_tokens/test', url: LIVE_URL, setup: { model: 'models/live-model-a', generationConfig: { responseModalities: ['AUDIO'] } }, model: { id: 'live-model-a', name: 'Live Model A' }, search: false, expiresAt: '2099-01-01T00:00:00Z' } });
    }
    if (url.pathname === '/api/ai/live-transcript') {
      server.saved.push(r.postDataJSON() as Record<string, unknown>);
      return route.fulfill({ json: { conversationId: C1, messageIds: ['b1111111-1111-4111-8111-111111111111', 'b2222222-2222-4222-8222-222222222222'] } });
    }
    if (url.pathname === `/api/ai/conversations/${C1}`) {
      return route.fulfill({ json: {
        conversation: { id: C1, title: USER_TURN, starred: false, activeLeafId: 'b2222222-2222-4222-8222-222222222222', createdAt: '', updatedAt: '' },
        messages: [
          { id: 'b1111111-1111-4111-8111-111111111111', parentId: null, role: 'user', content: [{ type: 'text', text: USER_TURN }], createdAt: '2026-12-20T10:00:00Z' },
          { id: 'b2222222-2222-4222-8222-222222222222', parentId: 'b1111111-1111-4111-8111-111111111111', role: 'assistant', content: [{ type: 'text', text: AI_TURN }], model: { id: 'live:live-model-a', name: 'Live Model A', provider: 'Live' }, stopReason: 'end', createdAt: '2026-12-20T10:00:01Z' },
        ],
      } });
    }
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: {} });
    return route.continue();
  });
  return server;
}

/** The Live socket's stand-in: completes the setup, and answers the first mic audio with a spoken turn (`answer`). */
async function fakeLive(page: Page, answer = true): Promise<Array<Record<string, unknown>>> {
  const fromPage: Array<Record<string, unknown>> = [];
  await page.routeWebSocket(/live\.voice\.test/, (ws) => {
    let answered = !answer;
    ws.onMessage((raw) => {
      const msg = JSON.parse(String(raw)) as Record<string, unknown>;
      fromPage.push(msg);
      if (msg.setup) { ws.send(JSON.stringify({ setupComplete: {} })); return; }
      if ((msg.realtimeInput as { audio?: unknown } | undefined)?.audio && !answered) {
        answered = true;
        ws.send(JSON.stringify({ serverContent: { inputTranscription: { text: USER_TURN } } }));
        ws.send(JSON.stringify({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: pcm() } }] }, outputTranscription: { text: AI_TURN } } }));
        ws.send(JSON.stringify({ serverContent: { turnComplete: true } }));
      }
    });
  });
  return fromPage;
}

const box = (page: Page) => page.getByRole('textbox', { name: 'Message VinaX AI' });
const liveDialog = (page: Page) => page.getByRole('dialog', { name: 'Live voice' });

async function scan(page: Page): Promise<string[]> {
  // Colours are read at rest: mid fade-in, the white on End's red (4.56:1) dips under 4.5.
  await page.evaluate(() => Promise.all(document.getAnimations()
    .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
    .map((a) => a.finished.catch(() => undefined))));
  const r = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  return r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(', ')}`);
}

/** Moves inside the app without reloading it (as a link would), so an open call goes on. */
async function goInApp(page: Page, path: string): Promise<void> {
  await page.evaluate((p) => { history.pushState(null, '', p); window.dispatchEvent(new PopStateEvent('popstate')); }, path);
}

test('dictation: the words land in the draft to edit, and nothing is sent', async ({ page }) => {
  const server = await setup(page);
  await page.goto('/vinaxai');
  await box(page).fill('Please');
  await page.getByRole('button', { name: 'Dictate' }).click();
  const bar = page.getByRole('group', { name: 'Dictation' });
  await expect(bar.getByRole('status')).toHaveText('Recording');
  const finish = page.getByRole('button', { name: 'Finish dictation' });
  await expect(finish).toBeEnabled();
  await page.waitForTimeout(1200);
  await expect(bar).toContainText(/0:0[1-9]/);
  await finish.click();
  await expect(box(page)).toHaveValue('Please Say OK');
  await expect(box(page)).toBeFocused();
  expect(server.transcribe).toBe(1);
  expect(server.chats).toBe(0);
  await expect(page.getByRole('button', { name: 'Dictate' })).toBeVisible();
});

test('dictation can be cancelled; nothing is uploaded', async ({ page }) => {
  const server = await setup(page);
  await page.goto('/vinaxai');
  await page.getByRole('button', { name: 'Dictate' }).click();
  await expect(page.getByRole('button', { name: 'Finish dictation' })).toBeEnabled();
  await page.getByRole('button', { name: 'Cancel dictation' }).click();
  await expect(page.getByRole('button', { name: 'Dictate' })).toBeVisible();
  await expect(box(page)).toHaveValue('');
  expect(server.transcribe).toBe(0);
});

test('Live voice: talks, shows captions, minimises while you browse, and ends into the chat', async ({ page }) => {
  const server = await setup(page);
  const fromPage = await fakeLive(page);
  await page.goto('/vinaxai');
  // Live voice is offered only while the box is empty.
  await box(page).fill('x');
  await expect(page.getByRole('button', { name: 'Start Live voice' })).toHaveCount(0);
  await box(page).fill('');
  await page.getByRole('button', { name: 'Start Live voice' }).click();
  const live = liveDialog(page);
  await expect(live).toBeVisible();
  await expect(live.getByText(AI_TURN)).toBeVisible({ timeout: 10_000 });
  await expect(live.getByText(USER_TURN)).toBeVisible();
  await expect(live.getByText('Live Model A')).toBeVisible();
  // The orb follows the sound.
  await expect.poll(() => live.locator('.axv-orb').evaluate((el) => Number((el as HTMLElement).style.getPropertyValue('--axv-level') || 0))).toBeGreaterThan(0.1);
  // The setup went first, then mic audio in the format Live reads.
  expect(fromPage[0]).toMatchObject({ setup: { model: 'models/live-model-a' } });
  const audio = fromPage.find((m) => (m.realtimeInput as { audio?: unknown } | undefined)?.audio) as { realtimeInput: { audio: { mimeType: string } } };
  expect(audio.realtimeInput.audio.mimeType).toBe('audio/pcm;rate=16000');
  expect(server.tokens[0]).toMatchObject({ voice: 'Kore' });

  // Captions hide and show, and the choice is remembered.
  const cc = live.getByRole('button', { name: 'Captions' });
  await expect(cc).toHaveAttribute('aria-pressed', 'true');
  await cc.click();
  await expect(cc).toHaveAttribute('aria-pressed', 'false');
  await expect(live.getByText(AI_TURN)).toBeHidden();
  await cc.click();
  await expect(live.getByText(AI_TURN)).toBeVisible();

  // Minimise: a slim bar while browsing VinaX; the call goes on.
  await live.getByRole('button', { name: 'Keep talking while you browse' }).click();
  await expect(live).toHaveCount(0);
  const bar = page.getByRole('region', { name: 'Live voice' });
  await expect(bar).toBeVisible();
  await goInApp(page, '/');
  await expect(page).toHaveURL(/\/$/);
  await expect(bar).toBeVisible();
  await expect(bar.getByRole('status')).toHaveText(/Listening|VinaX AI is speaking/);
  await goInApp(page, '/vinaxai');
  // A notice shown during the call sits above the bar, never on it (the usage-sharing one comes a few seconds in).
  const notice = page.locator('.vx-snack').first();
  await expect(notice).toBeVisible({ timeout: 15_000 });
  await expect.poll(async () => {
    const [n, b] = [await notice.boundingBox(), await bar.boundingBox()];
    return !!n && !!b && n.y + n.height <= b.y;
  }).toBe(true);
  await bar.getByRole('button', { name: /^Live voice/ }).click();
  await expect(live).toBeVisible();

  // End: what was said is saved and the chat opens.
  await live.getByRole('button', { name: 'End' }).click();
  await expect(live).toHaveCount(0);
  expect(server.saved[0]).toEqual({ conversationId: null, model: 'live-model-a', turns: [{ role: 'user', text: USER_TURN }, { role: 'assistant', text: AI_TURN }] });
  await expect(page).toHaveURL(new RegExp(`/vinaxai/c/${C1}$`));
  await expect(page.getByRole('region', { name: 'Conversation' })).toContainText(AI_TURN);
  expect(server.chats).toBe(0);
});

test('Live voice: Escape ends a call where nothing was said, and nothing is saved', async ({ page }) => {
  const server = await setup(page);
  await fakeLive(page, false);
  await page.goto('/vinaxai');
  await page.getByRole('button', { name: 'Start Live voice' }).click();
  const live = liveDialog(page);
  await expect(live.getByRole('status').first()).toHaveText('Listening', { timeout: 10_000 });
  // The options: model, voice, language, web search.
  await live.getByRole('button', { name: 'Voice options' }).click();
  await expect(live.getByRole('combobox', { name: 'Voice' })).toBeVisible();
  await expect(live.getByRole('switch', { name: /Search the web/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(live).toHaveCount(0);
  expect(server.saved).toHaveLength(0);
  await expect(page).toHaveURL(/\/vinaxai$/);
});

test('without voice from the server there is no mic and no Live voice', async ({ page }) => {
  await setup(page, { voice: null });
  await page.goto('/vinaxai');
  await expect(box(page)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Dictate' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Start Live voice' })).toHaveCount(0);
});

for (const theme of ['dark', 'light'] as const) {
  test(`the dictation bar and the Live voice view pass WCAG A/AA (${theme})`, async ({ page }) => {
    await setup(page, { theme });
    await fakeLive(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/vinaxai');
    await page.getByRole('button', { name: 'Dictate' }).click();
    await expect(page.getByRole('button', { name: 'Finish dictation' })).toBeEnabled();
    expect(await scan(page)).toEqual([]);
    await page.getByRole('button', { name: 'Cancel dictation' }).click();
    await page.getByRole('button', { name: 'Start Live voice' }).click();
    const live = liveDialog(page);
    await expect(live.getByText(AI_TURN)).toBeVisible({ timeout: 10_000 });
    await live.getByRole('button', { name: 'Voice options' }).click();
    expect(await scan(page)).toEqual([]);
    await live.getByRole('button', { name: 'Keep talking while you browse' }).click();
    await expect(page.getByRole('region', { name: 'Live voice' })).toBeVisible();
    expect(await scan(page)).toEqual([]);
  });
}

test('on a phone (390px): every Live control fits and is a full touch target; the bar passes WCAG', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setup(page);
  await fakeLive(page, false);
  await page.goto('/vinaxai');
  await page.getByRole('button', { name: 'Dictate' }).click();
  await expect(page.getByRole('button', { name: 'Finish dictation' })).toBeEnabled();
  const group = await page.getByRole('group', { name: 'Dictation' }).boundingBox();
  expect(group!.x + group!.width).toBeLessThanOrEqual(390);
  expect(await scan(page)).toEqual([]);
  await page.getByRole('button', { name: 'Cancel dictation' }).click();
  await page.getByRole('button', { name: 'Start Live voice' }).click();
  const live = liveDialog(page);
  await expect(live.getByRole('button', { name: 'End' })).toBeVisible();
  await expect(live.getByRole('status').first()).toHaveText('Listening', { timeout: 10_000 });
  const boxes = await live.locator('.axv-controls button').evaluateAll((els) => els.map((el) => el.getBoundingClientRect()).map((r) => ({ l: r.left, r: r.right, w: r.width, h: r.height })));
  expect(boxes.length).toBeGreaterThanOrEqual(4);
  for (const b of boxes) {
    expect(b.l).toBeGreaterThanOrEqual(0);
    expect(b.r).toBeLessThanOrEqual(390);
    expect(b.w).toBeGreaterThanOrEqual(44);
    expect(b.h).toBeGreaterThanOrEqual(44);
  }
  expect(await scan(page)).toEqual([]);
});
