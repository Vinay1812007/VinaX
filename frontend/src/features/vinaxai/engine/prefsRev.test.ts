// @vitest-environment jsdom
/**
 * The Claude-style round's defaults (prefs.ts PREFS_REV 2): artifacts open in
 * the side panel with only a card in the chat, and replies read in a serif.
 * Saved prefs from before get them once; a choice made after is kept.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

const load = async () => {
  vi.resetModules();
  return (await import('./prefs')).usePrefs.getState();
};

afterEach(() => localStorage.clear());

describe('prefs rev 2', () => {
  it('starts new devices with the serif and no live previews in replies', async () => {
    const p = await load();
    expect(p.font).toBe('serif');
    expect(p.inlinePreviews).toBe(false);
  });

  it('moves older saved prefs to the new defaults once, keeping a face that was picked', async () => {
    localStorage.setItem('vinax.vxai.prefs.v1', JSON.stringify({ font: 'default', inlinePreviews: true, model: 'auto' }));
    let p = await load();
    expect([p.font, p.inlinePreviews]).toEqual(['serif', false]);
    localStorage.setItem('vinax.vxai.prefs.v1', JSON.stringify({ font: 'system', inlinePreviews: true }));
    p = await load();
    expect([p.font, p.inlinePreviews]).toEqual(['system', false]);
  });

  it('keeps choices made after the move', async () => {
    localStorage.setItem('vinax.vxai.prefs.v1', JSON.stringify({ font: 'default', inlinePreviews: true, rev: 2 }));
    const p = await load();
    expect([p.font, p.inlinePreviews]).toEqual(['default', true]);
  });
});
