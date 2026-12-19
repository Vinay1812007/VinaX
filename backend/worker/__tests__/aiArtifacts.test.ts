/** VinaX AI — the artifact parser, the prompt switch, and artifacts saved with a reply. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { artifactsInThread, artifactsOf, mayHaveArtifacts, parseArtifacts } from '../functions/_lib/ai/artifacts';
import { onRequestPost } from '../functions/api/ai/chat';
import { issueSession } from '../functions/_lib/googleAuth';
import { resetSettingsMemo } from '../functions/_lib/settings';
import { _resetRateLimitsForTests } from '../functions/_lib/ratelimit';
import { _resetCooldowns } from '../functions/_lib/ai/cooldown';
import { DB_ENV, fakeDb } from './helpers/fakeDb';
import { openAiSse, readEvents, sseResponse } from './helpers/aiStreams';

describe('parseArtifacts', () => {
  it('splits text and artifacts, reading attributes in any order and either quotes', () => {
    const segs = parseArtifacts('Here is a page.\n<artifact title=\'Hello page\' type="html" id="hello-page">\n<h1>Hi</h1>\n</artifact>\nEnjoy.');
    expect(segs.map((s) => s.kind)).toEqual(['text', 'artifact', 'text']);
    expect(segs[1]).toEqual({ kind: 'artifact', artifact: { id: 'hello-page', type: 'html', title: 'Hello page', language: null, content: '<h1>Hi</h1>', incomplete: false } });
  });

  it('closes an artifact the reply never closed, dropping a half-written </artifact>', () => {
    const a = artifactsOf('<artifact id="x" type="code" language="python" title="Script">\nprint(1)\n</artifa');
    expect(a).toEqual([{ id: 'x', type: 'code', title: 'Script', language: 'python', content: 'print(1)', incomplete: true }]);
  });

  it('a tag still arriving is a placeholder; an unknown type is code; ids come from titles when missing', () => {
    expect(parseArtifacts('Making it <artifact id="a" ty')[1]).toMatchObject({ kind: 'artifact', artifact: { incomplete: true, content: '' } });
    expect(artifactsOf('<artifact type="docx" title="My Notes!">x</artifact>')[0]).toMatchObject({ id: 'my-notes', type: 'code' });
  });

  it('leaves tags inside code fences and look-alike tags alone', () => {
    const text = 'Use it like this:\n```html\n<artifact id="a" type="html">x</artifact>\n```\n<artifacts> is not a tag.';
    expect(artifactsOf(text)).toEqual([]);
    expect(parseArtifacts(text)).toEqual([{ kind: 'text', text }]);
  });

  it('keeps several artifacts in order', () => {
    expect(artifactsOf('<artifact id="a" type="svg" title="A"><svg/></artifact> and <artifact id="b" type="mermaid" title="B">graph TD</artifact>').map((a) => a.id)).toEqual(['a', 'b']);
  });
});

describe('fenced visual blocks', () => {
  const PAGE = '<!DOCTYPE html>\n<html><head><title>Ohm&#39;s Law 3D</title></head><body><script>1</script></body></html>';
  it('an html page, an svg and a mermaid diagram become artifacts named by their titles', () => {
    const text = `A 3D scene:\n\`\`\`html\n${PAGE}\n\`\`\`\nA picture:\n\`\`\`svg\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><title>Sun</title><circle r="4"/></svg>\n\`\`\`\n\`\`\`mermaid\n---\ntitle: Request flow\n---\nflowchart TD\n  A --> B\n\`\`\`\nDone.`;
    const segs = parseArtifacts(text);
    expect(segs.map((s) => s.kind)).toEqual(['text', 'artifact', 'text', 'artifact', 'artifact', 'text']);
    expect(artifactsOf(text).map((a) => [a.id, a.type, a.title, a.incomplete])).toEqual([
      ['ohm-s-law-3d', 'html', "Ohm's Law 3D", false],
      ['sun', 'svg', 'Sun', false],
      ['request-flow', 'mermaid', 'Request flow', false],
    ]);
    expect(artifactsOf(text)[0].content).toBe(PAGE);
  });

  it('a short html snippet and other languages stay code; untitled visuals get a kind name', () => {
    const text = 'Markup:\n```html\n<div class="card">Hi</div>\n```\n```js\nconsole.log(1)\n```\n```mermaid\ngraph TD\n  A-->B\n```';
    expect(artifactsOf(text).map((a) => [a.id, a.title])).toEqual([['diagram', 'Diagram']]);
    expect(parseArtifacts(text)[0]).toEqual({ kind: 'text', text: 'Markup:\n```html\n<div class="card">Hi</div>\n```\n```js\nconsole.log(1)\n```\n' });
  });

  it('a block still being written is an incomplete artifact; the same title makes a new version', () => {
    expect(artifactsOf('Here:\n```html\n<!DOCTYPE html>\n<title>Galaxy</title>\n<canv')).toEqual([{ id: 'galaxy', type: 'html', title: 'Galaxy', language: null, content: '<!DOCTYPE html>\n<title>Galaxy</title>\n<canv', incomplete: true }]);
    expect(artifactsOf('```html\n<!DOC')[0]).toMatchObject({ type: 'html', incomplete: true, title: 'Page' });
    expect(artifactsOf('```html\n<p')).toEqual([]);
  });

  it('a fence inside another fence is left alone; tags and blocks mix in order', () => {
    expect(artifactsOf('````md\n```svg\n<svg/>\n```\n````')).toEqual([]);
    const mixed = artifactsOf('<artifact id="a" type="code" title="A">x</artifact>\n```svg\n<svg><title>B</title></svg>\n```');
    expect(mixed.map((a) => a.id)).toEqual(['a', 'b']);
  });

  it('mayHaveArtifacts spots a visual block, not other code', () => {
    expect(mayHaveArtifacts('```mermaid\ngraph TD\n```')).toBe(true);
    expect(mayHaveArtifacts('```python\nprint(1)\n```')).toBe(false);
  });
});

describe('artifacts in the chat', () => {
  const ENV = { GOOGLE_CLIENT_ID: 'x.apps.googleusercontent.com', AUTH_SECRET: 'auth-secret', GROQ_API_KEY: 'gsk', ...DB_ENV };
  let ip = 0;
  let pending: Array<Promise<unknown>> = [];
  beforeEach(() => { resetSettingsMemo(); _resetRateLimitsForTests(); _resetCooldowns(); pending = []; });
  afterEach(() => vi.unstubAllGlobals());

  async function send(body: Record<string, unknown>, reply: string) {
    let system = '';
    const fake = fakeDb({
      accounts: [{ id: '1001', name: 'Asha' }],
      settings: [{ key: 'vinax-ai', value: { enabled: true }, updated_at: 'x', updated_by: 'o' }],
    }, (_url, init) => {
      const b = JSON.parse(String(init?.body)) as { messages: Array<{ content: string }> };
      if (!b.messages[0].content.includes('Name a chat.')) system = b.messages[0].content;
      return sseResponse(openAiSse(reply));
    });
    const token = await issueSession(ENV, '1001');
    const res = await onRequestPost({
      request: new Request('https://x/api/ai/chat', { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', 'cf-connecting-ip': `203.0.113.${++ip}` }, body: JSON.stringify({ conversationId: null, mode: 'model', model: 'groq:openai/gpt-oss-120b', content: [{ type: 'text', text: 'Make a page' }], ...body }) }),
      env: ENV as never,
      waitUntil: (p) => { pending.push(p); },
    });
    await readEvents(res);
    await Promise.all(pending);
    return { fake, system };
  }

  it('capable models get the artifacts contract; the page can turn it off', async () => {
    expect((await send({}, 'ok')).system).toContain('## Artifacts');
    expect((await send({ artifacts: false }, 'ok')).system).not.toContain('## Artifacts');
  });

  it('a reply\'s fenced diagram is saved as an artifact', async () => {
    const { fake } = await send({}, 'The flow:\n```mermaid\ngraph TD\n  A-->B\n```');
    expect(fake.rows('ai_messages')[1].artifacts).toEqual([{ id: 'diagram', type: 'mermaid', title: 'Diagram', language: null, content: 'graph TD\n  A-->B', incomplete: false }]);
  });

  it('a reply\'s artifacts are saved with it', async () => {
    const { fake } = await send({}, 'A page. <artifact id="page" type="html" title="Page"><p>Hi</p></artifact>');
    expect(fake.rows('ai_messages')[1].artifacts).toEqual([{ id: 'page', type: 'html', title: 'Page', language: null, content: '<p>Hi</p>', incomplete: false }]);
  });
});

describe('the shared artifact contract (shared/artifact-vectors.json)', () => {
  const file = fileURLToPath(new URL('../../../shared/artifact-vectors.json', import.meta.url));
  const vectors = JSON.parse(readFileSync(file, 'utf8')) as { cases: Array<{ why: string; text: string; artifacts: Array<{ id: string; type: string; title: string; language: string | null; first: string; incomplete: boolean }> }> };
  for (const c of vectors.cases) {
    it(c.why, () => {
      const got = artifactsOf(c.text).map((a) => ({ id: a.id, type: a.type, title: a.title, language: a.language, first: a.content.split('\n')[0], incomplete: a.incomplete }));
      expect(got).toEqual(c.artifacts);
    });
  }

  it('lists a thread\'s artifacts, newest version of each, with the version count', () => {
    const list = artifactsInThread([
      { artifacts: [{ id: 'a', type: 'html', title: 'A' }] },
      { artifacts: null },
      { artifacts: [{ id: 'b', type: 'code', language: 'python', title: 'B' }, { id: 'a', type: 'html', title: 'A v2' }] },
    ]);
    expect(list).toEqual([{ id: 'b', type: 'python', title: 'B', versions: 1 }, { id: 'a', type: 'html', title: 'A v2', versions: 2 }]);
  });

  it('spots the new format as well as the older shapes', () => {
    expect(mayHaveArtifacts('```python id=x title="X"\nprint(1)\n```')).toBe(true);
  });
});
