// @vitest-environment jsdom
/**
 * Documents, tables and slides are read the same way by the page
 * (docs.ts, MiniMarkdown.tsx) and by the sandbox page (sandbox/index.html,
 * docs:start…docs:end, read out of the page itself so this tests the code
 * that ships). And the panel's state: which version, which tab, its width.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Artifact } from '../../engine/artifacts';
import type { ChatMessage } from '../../engine/types';
import { officeFile, officeName, parseCsv, runnable, splitSlides } from './docs';
import { mdBlocks } from './MiniMarkdown';
import { clampWidth, CHAT_MIN, firstTab, MIN_WIDTH, pickVersion, savedWidth, saveWidth, usePanel } from './panelStore';
import { threadVersions } from './ArtifactHost';

const page = readFileSync(resolve(__dirname, '../../../../../../sandbox/index.html'), 'utf8');
const body = /\/\* docs:start \*\/([\s\S]*?)\/\* docs:end \*\//.exec(page)![1];
const sandbox = new Function(`${body}; return { splitSlides, parseCsv, mdBlocks, mdToHtml };`)() as {
  splitSlides(s: string): string[]; parseCsv(s: string): string[][]; mdBlocks(s: string): unknown[]; mdToHtml(s: string): string;
};

const DECK = '# Plan\n\nIntro\n\n---\n\n## Step one\n\n- a\n- b\n\n---\n\n```js\nconst x = 1;\n---\n```\n\n---\n\n';
const CSV = 'name,notes,plays\n"Yaman, evening","said ""hi""",12\nBhairav,"two\nlines",7\n\n';
const DOC = '# Title\n\nSome **bold** and _it_ and `code` and [a link](https://vinaxmusic.online).\n\n1. one\n2. two\n\n> quoted\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n---\n\n```py\nprint(1)\n```';

describe('slides', () => {
  it('split on lines holding only ---, never inside fenced code, without empty slides', () => {
    const slides = splitSlides(DECK);
    expect(slides).toEqual(['# Plan\n\nIntro', '## Step one\n\n- a\n- b', '```js\nconst x = 1;\n---\n```']);
    expect(sandbox.splitSlides(DECK)).toEqual(slides);
  });
  it('a deck with no rule is one slide; an empty one has none', () => {
    expect(splitSlides('# Only')).toEqual(['# Only']);
    expect(splitSlides('---\n\n---')).toEqual([]);
  });
});

describe('csv', () => {
  it('keeps quoted commas, doubled quotes and line breaks; drops blank rows', () => {
    const rows = parseCsv(CSV);
    expect(rows).toEqual([['name', 'notes', 'plays'], ['Yaman, evening', 'said "hi"', '12'], ['Bhairav', 'two\nlines', '7']]);
    expect(sandbox.parseCsv(CSV)).toEqual(rows);
  });
  it('splits a tab-separated table on tabs, and handles CRLF', () => {
    expect(parseCsv('a\tb\r\n1\t2')).toEqual([['a', 'b'], ['1', '2']]);
    expect(sandbox.parseCsv('a\tb\r\n1\t2')).toEqual([['a', 'b'], ['1', '2']]);
  });
});

describe('documents', () => {
  it('the page and the sandbox read a document into the same blocks', () => {
    const blocks = mdBlocks(DOC);
    expect(blocks.map((b) => b.t)).toEqual(['h', 'p', 'ol', 'quote', 'table', 'hr', 'code']);
    expect(sandbox.mdBlocks(DOC)).toEqual(blocks);
  });
  it('the sandbox never passes markup or script links through', () => {
    const html = sandbox.mdToHtml('<script>alert(1)</script>\n\n[x](javascript:alert(1)) <img src=x onerror=alert(1)>');
    expect(html).not.toContain('<script');
    expect(html).not.toContain('<img');
    expect(html).not.toContain('javascript:');
    expect(html).toContain('&lt;script&gt;');
    expect(sandbox.mdToHtml('[ok](https://a.b/c?d="e")')).toBe('<p><a href="https://a.b/c?d=&quot;e&quot;" target="_blank" rel="noopener noreferrer">ok</a></p>');
  });
});

describe('downloads and Run code', () => {
  const art = (type: Artifact['type'], language: string | null = null) => ({ id: 'x', type, title: 'Sales by month', language });
  it('documents, tables and slides also download as office files named like the artifact', () => {
    expect(officeFile('markdown')?.format).toBe('docx');
    expect(officeFile('csv')?.format).toBe('xlsx');
    expect(officeFile('slides')?.format).toBe('pptx');
    expect(officeFile('html')).toBeNull();
    expect(officeName(art('csv'), 'xlsx')).toBe('sales-by-month.xlsx');
    expect(officeName(art('slides'), 'pptx')).toBe('sales-by-month.pptx');
  });
  it('only Python and JavaScript code runs', () => {
    expect(runnable(art('code', 'Python'))).toBe('python');
    expect(runnable(art('code', 'js'))).toBe('javascript');
    expect(runnable(art('code', 'rust'))).toBeNull();
    expect(runnable(art('react'))).toBeNull();
  });
});

describe('the panel', () => {
  afterEach(() => { usePanel.getState().close(); localStorage.clear(); });
  it('opens on an artifact and a version, keeps its tab, and closes', () => {
    usePanel.getState().show('page', 'm2', { tab: 'code', follow: 's1' });
    expect(usePanel.getState()).toMatchObject({ open: { id: 'page', messageId: 'm2' }, tab: 'code', follow: 's1' });
    usePanel.getState().setTab('preview');
    expect(usePanel.getState().tab).toBe('preview');
    usePanel.getState().close();
    expect(usePanel.getState()).toMatchObject({ open: null, follow: null });
  });
  it('shows the version a reply wrote, else the newest', () => {
    const vs = [{ messageId: 'a' }, { messageId: 'b' }, { messageId: 'c' }];
    expect(pickVersion(vs, 'b')).toBe(1);
    expect(pickVersion(vs, null)).toBe(2);
    expect(pickVersion(vs, 'gone')).toBe(2);
    expect(pickVersion([], null)).toBe(-1);
  });
  it('opens on Preview only for a finished artifact that has one', () => {
    expect(firstTab({ type: 'html', incomplete: false })).toBe('preview');
    expect(firstTab({ type: 'html', incomplete: true })).toBe('code');
    expect(firstTab({ type: 'code', incomplete: false })).toBe('code');
    expect(firstTab({ type: 'slides', incomplete: false })).toBe('preview');
  });
  it('keeps its width on this device, always leaving the chat room', () => {
    expect(clampWidth(100, 1400)).toBe(MIN_WIDTH);
    expect(clampWidth(5000, 1400)).toBe(1400 - CHAT_MIN);
    expect(savedWidth(1000)).toBe(480);
    saveWidth(700);
    expect(savedWidth(1400)).toBe(700);
    expect(savedWidth(900)).toBe(900 - CHAT_MIN);
  });
  it('numbers versions across the thread: writing an id again is a new version', () => {
    const msg = (id: string, role: 'user' | 'assistant', text: string) => ({ id, parentId: null, role, text, thinking: '', thinkingMs: null, model: null, stopReason: null, error: null, createdAt: '' }) as ChatMessage;
    const v = threadVersions([
      msg('u1', 'user', '```html id=page title="Page"\n<p>not mine</p>\n```'),
      msg('a1', 'assistant', 'Here.\n```markdown id=notes title="Notes"\n# Notes\n```'),
      msg('a2', 'assistant', 'Updated.\n```markdown id=notes title="Notes"\n# Notes v2\n```\n```csv id=t title="T"\na,b\n```'),
    ]);
    expect([...v.keys()]).toEqual(['notes', 't']);
    expect(v.get('notes')!.map((x) => x.messageId)).toEqual(['a1', 'a2']);
    expect(v.get('notes')![1].artifact.content).toBe('# Notes v2');
  });
});
