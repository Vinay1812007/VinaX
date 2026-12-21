// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { projectNotice, shareNotice } from '../../engine/api';
import { resetChat, sendMessage, useChatStore } from '../../engine/store';
import type { Project } from '../../engine/types';
import { blocksOf } from '../SharedChat';
import { formatSize, sortProjects, startChatInProject } from './common';
import { chatToMarkdown, markdownFileName } from './exportChat';
import { knowledgeError, knowledgeRefusal } from './knowledge';

beforeEach(() => resetChat());
afterEach(() => vi.unstubAllGlobals());

const sse = (events: Array<[string, unknown]>): string => events.map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`).join('');
const OK = sse([['meta', { conversationId: 'c1', userMessageId: 'u1', assistantMessageId: 'a1', model: { id: 'm', name: 'M', provider: 'P' } }], ['done', { stopReason: 'end' }]]);

describe('a new chat in a project', () => {
  it('starts in the project it was opened from, and only the first message says so', async () => {
    const bodies: Array<Record<string, unknown>> = [];
    vi.stubGlobal('fetch', vi.fn(async (_u: string, init: RequestInit) => { bodies.push(JSON.parse(String(init.body))); return new Response(OK, { status: 200 }); }));
    startChatInProject('p1');
    expect(useChatStore.getState().projectId).toBe('p1');
    await sendMessage('Plan my revision');
    expect(bodies[0]).toMatchObject({ conversationId: null, projectId: 'p1' });
    expect(useChatStore.getState().projectId).toBe('p1');
    await sendMessage('And the next week');
    expect(bodies[1].projectId).toBeUndefined();
  });

  it('an ordinary new chat sends no project, and leaving the project before the first message drops it', async () => {
    const bodies: Array<Record<string, unknown>> = [];
    vi.stubGlobal('fetch', vi.fn(async (_u: string, init: RequestInit) => { bodies.push(JSON.parse(String(init.body))); return new Response(OK, { status: 200 }); }));
    await sendMessage('Hi');
    expect(bodies[0].projectId).toBeUndefined();
    resetChat();
    startChatInProject('p2');
    useChatStore.getState().dispatch({ type: 'project', projectId: null });
    await sendMessage('Hi again');
    expect(bodies[1].projectId).toBeUndefined();
  });

  it('starting again resets whatever chat was open', () => {
    useChatStore.setState({ conversationId: 'old', title: 'Old chat' });
    startChatInProject('p3');
    expect(useChatStore.getState()).toMatchObject({ conversationId: null, title: null, projectId: 'p3' });
  });
});

describe('download as Markdown', () => {
  const thread = [
    { role: 'user' as const, text: 'What is raga Yaman?', files: [{ id: 'f1', name: 'notes.pdf', mime: 'application/pdf', size: 10, kind: 'pdf' as const }], model: null, sources: null },
    { role: 'assistant' as const, text: 'An evening raga.\n\n```text\nSa Re Ga\n```', model: { id: 'm', name: 'GPT-OSS 120B', provider: 'Groq' }, sources: { via: 'search' as const, items: [{ n: 1, url: 'https://example.com/yaman', title: 'Yaman [raga]', site: 'example.com' }] } },
    { role: 'assistant' as const, text: '   ', model: null, sources: null },
  ];

  it('has the title, each speaker, files by name, the text as written and sources as links', () => {
    const md = chatToMarkdown('Raga Yaman', thread, new Date('2026-12-21T10:00:00Z'));
    expect(md).toBe([
      '# Raga Yaman', '', '_Exported from VinaX AI on 2026-12-21_', '',
      '## You', '', '- File: notes.pdf', '', 'What is raga Yaman?', '',
      '## VinaX AI (GPT-OSS 120B)', '', 'An evening raga.\n\n```text\nSa Re Ga\n```', '', 'Sources:', '', '1. [Yaman raga](https://example.com/yaman)', '',
    ].join('\n'));
  });

  it('an untitled chat still gets a heading and a file name', () => {
    expect(chatToMarkdown(null, [], new Date('2026-12-21T00:00:00Z'))).toContain('# New chat');
    expect(markdownFileName(null)).toBe('vinax-ai-chat.md');
    expect(markdownFileName('Goa trip: March / April!')).toBe('goa-trip-march-april.md');
    expect(markdownFileName('తెలుగు పాటలు')).toMatch(/\.md$/);
  });
});

describe('knowledge files', () => {
  it('takes text, code, PDFs and images, within the limits', () => {
    expect(knowledgeRefusal({ name: 'notes.md', type: 'text/markdown', size: 100 }, 0)).toBeNull();
    expect(knowledgeRefusal({ name: 'paper.pdf', type: 'application/pdf', size: 1_000 }, 3)).toBeNull();
    expect(knowledgeRefusal({ name: 'photo.png', type: 'image/png', size: 1_000 }, 3)).toBeNull();
    expect(knowledgeRefusal({ name: 'song.mp3', type: 'audio/mpeg', size: 1_000 }, 0)).toMatch(/can’t be added/);
    expect(knowledgeRefusal({ name: 'notes.md', type: 'text/markdown', size: 100 }, 20)).toMatch(/20 files at most/);
    expect(knowledgeRefusal({ name: 'big.txt', type: 'text/plain', size: 3 * 1024 * 1024 }, 0)).toMatch(/over 2 MB/);
  });

  it('says what went wrong in plain words', () => {
    expect(knowledgeError('knowledge_full', 'a.txt')).toMatch(/too long/);
    expect(knowledgeError('network', 'a.txt')).toBe('a.txt couldn’t be sent. Check your connection.');
    expect(knowledgeError('whatever', 'a.txt')).toBe('a.txt couldn’t be added. Try again.');
  });

  it('sizes read short', () => {
    expect(formatSize(820)).toBe('820 B');
    expect(formatSize(14 * 1024)).toBe('14 KB');
    expect(formatSize(2.4 * 1024 * 1024)).toBe('2.4 MB');
  });
});

describe('notices and order', () => {
  it('project and share notices are short and never a raw code', () => {
    for (const code of ['too_many_projects', 'too_many_files', 'knowledge_full', 'not_found', 'rate_limited', 'signed_out', 'bad_request', 'network', 'x']) {
      const n = projectNotice(code);
      expect(n.length).toBeLessThan(90);
      expect(n).not.toMatch(/_/);
    }
    for (const code of ['too_large', 'empty', 'not_found', 'rate_limited', 'signed_out', 'network', 'x']) expect(shareNotice(code)).not.toMatch(/_/);
  });

  it('projects: starred first, then the most recently changed', () => {
    const p = (id: string, starred: boolean, updatedAt: string): Project => ({ id, name: id, description: null, instructions: null, starred, createdAt: updatedAt, updatedAt });
    expect(sortProjects([p('a', false, '2026-12-01'), p('b', true, '2026-11-01'), p('c', false, '2026-12-10')]).map((x) => x.id)).toEqual(['b', 'c', 'a']);
  });
});

describe('the shared page’s safe rendering', () => {
  it('splits paragraphs and fenced code, and keeps markup as text', () => {
    expect(blocksOf('One\n\nTwo <b>bold</b>\n\n```js\nconst a = 1;\n```\n\nThree')).toEqual([
      { kind: 'text', text: 'One' },
      { kind: 'text', text: 'Two <b>bold</b>' },
      { kind: 'code', lang: 'js', code: 'const a = 1;' },
      { kind: 'text', text: 'Three' },
    ]);
  });

  it('an unclosed fence runs to the end', () => {
    expect(blocksOf('Look:\n\n```\nline')).toEqual([{ kind: 'text', text: 'Look:' }, { kind: 'code', lang: '', code: 'line' }]);
  });
});
