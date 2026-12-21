import { describe, expect, it } from 'vitest';
import { copyableText, durationText, modelLabel, progressText, searchedText, statusText, streamBlocks, thoughtSeconds, toolLine } from './text';
import type { ToolCall } from '../../engine/types';

describe('streamBlocks: a reply being written, cut where it is safe', () => {
  it('cuts at blank lines', () => {
    expect(streamBlocks('One.\n\nTwo.\n\nThree')).toEqual(['One.\n', 'Two.\n', 'Three']);
  });
  it('never cuts inside a fenced block, even across blank lines', () => {
    const md = 'Look:\n\n```js\nconst a = 1;\n\nconst b = 2;\n```\n\nDone';
    const blocks = streamBlocks(md);
    expect(blocks).toContain('```js\nconst a = 1;\n\nconst b = 2;\n```\n');
    expect(blocks.join('\n')).toBe(md);
  });
  it('keeps an unclosed fence (still streaming) in one block', () => {
    expect(streamBlocks('Hi\n\n```py\nx = 1\n\ny = 2')).toEqual(['Hi\n', '```py\nx = 1\n\ny = 2']);
  });
  it('never cuts inside $$ maths or before an indented continuation', () => {
    expect(streamBlocks('$$\na\n\nb\n$$')).toHaveLength(1);
    expect(streamBlocks('- item\n\n    more of the item')).toHaveLength(1);
  });
  it('joins back to the same text', () => {
    const md = '# Title\n\nPara one\nline two\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n1. x\n2. y';
    expect(streamBlocks(md).join('\n')).toBe(md);
  });
});

describe('copyableText', () => {
  it('leaves plain replies alone', () => {
    expect(copyableText('  Hello **there**  ')).toBe('Hello **there**');
  });
  it('turns an artifact into a titled code block without id or title attributes', () => {
    const md = 'Here it is.\n\n```html id=page title="My page"\n<!doctype html><p>Hi</p>\n```\n\nEnjoy.';
    const out = copyableText(md);
    expect(out).toContain('**My page**');
    expect(out).toContain('```xml\n<!doctype html><p>Hi</p>\n```');
    expect(out).not.toMatch(/id=|title=/);
    expect(out.startsWith('Here it is.')).toBe(true);
    expect(out.endsWith('Enjoy.')).toBe(true);
  });
});

describe('labels', () => {
  it('names the model and its provider', () => {
    expect(modelLabel({ id: 'x', name: 'GPT-OSS 120B', provider: 'Groq' })).toBe('GPT-OSS 120B · Groq');
    expect(modelLabel(null)).toBeNull();
  });
  it('rounds thinking time to whole seconds, at least one', () => {
    expect(thoughtSeconds(null)).toBeNull();
    expect(thoughtSeconds(200)).toBe(1);
    expect(thoughtSeconds(12_400)).toBe(12);
  });
  it('describes search, files and tools in short lines', () => {
    expect(statusText({ step: 'searching', query: 'raga yaman' })).toBe('Searching the web for “raga yaman”');
    expect(statusText({ step: 'searched', count: 0, sites: [] })).toBe('No useful results; answering without them');
    expect(statusText({ step: 'researching', queries: ['a', 'b', 'c'], done: 1 })).toBe('Researching: 1 of 3 searches done');
    expect(progressText({ step: 'reading', count: 3, names: ['report.pdf'] })).toBe('Reading report.pdf and 2 more');
    expect(progressText({ step: 'reading', count: 1, names: ['a.txt'] })).toBe('Reading a.txt');
    expect(searchedText({ via: 'search', items: [{ n: 1, url: 'https://a', title: 'A', site: 'a' }] })).toBe('Searched the web · 1 sources');
    const call: ToolCall = { id: '1', connector: 'c', connectorName: 'Library', name: 'search_songs', input: '{}', output: '', status: 'done', ms: 1400 };
    expect(toolLine(call)).toBe('Used Library · search_songs');
    expect(toolLine({ ...call, status: 'calling' })).toBe('Using Library · search_songs');
    expect(toolLine({ ...call, connector: 'skills', connectorName: 'Poems' })).toBe('Used the Poems skill');
    expect(durationText(1400)).toBe('1.4 s');
    expect(durationText(820)).toBe('820 ms');
  });
});
