// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { KEYS } from '@/constants/storage-keys';
import { DRAFT_CHARS, DRAFTS_MAX, clearDraft, loadDraft, saveDraft, useComposerDraft } from './drafts';
import { LONG_PASTE_CHARS, filesOf, isLongPaste, pastedTextFile } from './paste';
import { chatStyleName, savedStyleName } from './PlusMenu';

describe('composer drafts', () => {
  beforeEach(() => localStorage.clear());

  it('keeps one draft per chat and gives it back', () => {
    saveDraft('new', 'Plan a trip');
    saveDraft('c1', 'Explain ragas');
    expect(loadDraft('new')).toBe('Plan a trip');
    expect(loadDraft('c1')).toBe('Explain ragas');
    expect(loadDraft('c2')).toBe('');
  });

  it('empty text (or only spaces) removes the draft', () => {
    saveDraft('c1', 'x');
    saveDraft('c1', '   ');
    expect(loadDraft('c1')).toBe('');
    saveDraft('c2', 'y');
    clearDraft('c2');
    expect(JSON.parse(localStorage.getItem(KEYS.vxaiDrafts)!)).toEqual({});
  });

  it('keeps only the newest drafts, each capped', () => {
    for (let i = 0; i < DRAFTS_MAX + 5; i++) saveDraft(`c${i}`, `draft ${i}`, 1_000 + i);
    const kept = Object.keys(JSON.parse(localStorage.getItem(KEYS.vxaiDrafts)!));
    expect(kept).toHaveLength(DRAFTS_MAX);
    expect(loadDraft('c0')).toBe('');
    expect(loadDraft(`c${DRAFTS_MAX + 4}`)).toBe(`draft ${DRAFTS_MAX + 4}`);
    saveDraft('long', 'a'.repeat(DRAFT_CHARS + 10));
    expect(loadDraft('long')).toHaveLength(DRAFT_CHARS);
  });

  it('a broken stored value reads as no drafts', () => {
    localStorage.setItem(KEYS.vxaiDrafts, '[1,2]');
    expect(loadDraft('new')).toBe('');
    localStorage.setItem(KEYS.vxaiDrafts, JSON.stringify({ c1: { text: 5 }, c2: { text: 'ok', at: 1 } }));
    expect(loadDraft('c1')).toBe('');
    expect(loadDraft('c2')).toBe('ok');
  });

  describe('useComposerDraft', () => {
    afterEach(() => localStorage.clear());

    it('reads the chat’s draft, saves typing, and switches with the chat', () => {
      saveDraft('c1', 'kept');
      const { result, rerender, unmount } = renderHook(({ k }) => useComposerDraft(k), { initialProps: { k: 'c1' } });
      expect(result.current[0]).toBe('kept');
      act(() => result.current[1]('kept and more'));
      rerender({ k: 'c2' });
      // Switching chats writes the first chat's draft at once.
      expect(loadDraft('c1')).toBe('kept and more');
      expect(result.current[0]).toBe('');
      act(() => result.current[1]((d) => `${d}hello`));
      unmount();
      expect(loadDraft('c2')).toBe('hello');
    });
  });
});

describe('long paste', () => {
  it('only text longer than the limit becomes an attachment', () => {
    expect(isLongPaste('a'.repeat(LONG_PASTE_CHARS))).toBe(false);
    expect(isLongPaste('a'.repeat(LONG_PASTE_CHARS + 1))).toBe(true);
  });

  it('the attachment is a plain text file with a numbered name', () => {
    const f = pastedTextFile('hello');
    expect(f.name).toBe('Pasted text.txt');
    expect(f.type).toBe('text/plain');
    expect(f.size).toBe(5);
    expect(pastedTextFile('x', 3).name).toBe('Pasted text 3.txt');
  });

  it('reads files from a paste or a drop, and none from plain text', () => {
    expect(filesOf(null)).toEqual([]);
    const img = new File(['x'], 'a.png', { type: 'image/png' });
    expect(filesOf({ files: [img] as unknown as FileList, items: [] as unknown as DataTransferItemList } as DataTransfer)).toEqual([img]);
    const items = [{ kind: 'string', getAsFile: () => null }, { kind: 'file', getAsFile: () => img }];
    expect(filesOf({ files: [] as unknown as FileList, items: items as unknown as DataTransferItemList } as DataTransfer)).toEqual([img]);
  });
});

describe('the + menu\u2019s Style for this chat', () => {
  const t = (k: string, v?: Record<string, string>) => k.replace(/\{(\w+)\}/g, (_m, n: string) => v?.[n] ?? '');
  const settings = { preferences: '', style: 's1', customStyles: [{ id: 's1', name: 'Plain words', text: 'Short.' }] };

  it('names the saved style as the default, built-in or the account\u2019s own', () => {
    expect(chatStyleName(null, settings, t)).toBe('Default (Plain words)');
    expect(chatStyleName(null, { ...settings, style: 'concise' }, t)).toBe('Default (Concise)');
    expect(chatStyleName(null, undefined, t)).toBe('Default (Normal)');
    expect(savedStyleName({ ...settings, style: 'gone' }, t)).toBe('Normal');
  });

  it('names a style picked for the chat', () => {
    expect(chatStyleName({ kind: 'builtin', id: 'formal' }, settings, t)).toBe('Formal');
    expect(chatStyleName({ kind: 'custom', id: 's1', name: 'Plain words', text: 'Short.' }, settings, t)).toBe('Plain words');
  });
});
