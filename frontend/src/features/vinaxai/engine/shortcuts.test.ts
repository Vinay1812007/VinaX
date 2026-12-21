/** VinaX AI — the keyboard shortcuts Settings lists are the ones the page answers. */
import { describe, expect, it } from 'vitest';
import { matchShortcut, SHORTCUTS } from './shortcuts';

const press = (key: string, o: { mod?: boolean; shift?: boolean; alt?: boolean } = {}, mac = false) =>
  matchShortcut({ key, metaKey: mac && !!o.mod, ctrlKey: !mac && !!o.mod, shiftKey: !!o.shift, altKey: !!o.alt }, mac);

describe('matchShortcut', () => {
  it('answers every listed shortcut, with ⌘ on a Mac and Ctrl elsewhere', () => {
    expect(press('k', { mod: true })).toBe('search-chats');
    expect(press('K', { mod: true, shift: true })).toBe('search-chats');
    expect(press('o', { mod: true, shift: true })).toBe('new-chat');
    expect(press('s', { mod: true, shift: true })).toBe('toggle-sidebar');
    expect(press('c', { mod: true, shift: true })).toBe('copy-last');
    expect(press(',', { mod: true })).toBe('settings');
    expect(press('/', { mod: true })).toBe('help');
    expect(press('Escape', { shift: true })).toBe('focus-composer');
    expect(press('k', { mod: true }, true)).toBe('search-chats');
    expect(SHORTCUTS.find((s) => s.id === 'search-chats')?.keys).toEqual(['Mod', 'K']);
  });

  it('ignores plain keys, Alt, and the other platform\'s modifier', () => {
    expect(press('k')).toBeNull();
    expect(press('k', { mod: true, alt: true })).toBeNull();
    expect(matchShortcut({ key: 'k', metaKey: true, ctrlKey: false, shiftKey: false, altKey: false }, false)).toBeNull();
  });
});
