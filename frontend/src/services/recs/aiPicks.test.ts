// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Song } from '@/types';

const account = { current: { session: 'vx1.a' } as { session: string } | null };
vi.mock('@/services/auth/google', () => ({ currentAccount: () => account.current }));
const heard = new Set<string>();
vi.mock('@/services/recommendation/heardSet', () => ({ initHeardSet: async () => undefined, hasHeard: (s: Song) => heard.has(s.id) }));
const resolve = vi.fn();
vi.mock('@/features/vinaxai/engine/suggest', () => ({ createSongResolver: () => ({ resolve }) }));

import { useHistoryStore } from '@/store/historyStore';
import { useLibraryStore } from '@/store/libraryStore';
import { useSettingsStore } from '@/store/settingsStore';
import { PICKS_KEY, aiPicks, onAiPicks, resetAiPicks, tasteAsk } from './aiPicks';

const song = (id: string): Song => ({ kind: 'song', id, title: `T${id}`, subtitle: '', artists: [{ id: `a${id}`, name: `A${id}` }], album: null, images: [], audio: [], duration: 200, language: 'telugu', year: '2024', explicit: false, hasLyrics: false, playCount: null }) as unknown as Song;

describe('Picks by VinaX AI', () => {
  beforeEach(() => {
    localStorage.clear();
    heard.clear();
    resetAiPicks();
    account.current = { session: 'vx1.a' };
    resolve.mockReset();
    useSettingsStore.setState({ smartPicks: true, pinnedLanguages: ['telugu'], mutedLanguages: [], kidMode: false });
    useLibraryStore.setState({ favorites: [], hiddenSongIds: [], hiddenArtists: [] });
    useHistoryStore.setState({ entries: Array.from({ length: 8 }, (_, i) => ({ song: song(`h${i}`), ts: i + 1, completed: true })) });
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ picks: [{ title: 'New', artist: 'X', why: 'soft melody' }, { title: 'Gone', artist: 'Y' }, { title: 'Old', artist: 'Z' }] }))));
  });

  it('asks nobody while it is off', async () => {
    useSettingsStore.setState({ smartPicks: false });
    expect(await aiPicks()).toEqual([]);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('answers at once with what is here, and keeps only songs the catalogue has and the listener has not heard', async () => {
    heard.add('old');
    resolve.mockResolvedValue([song('new'), null, song('old')]);
    const arrived = new Promise<void>((r) => { onAiPicks(r); });
    expect(await aiPicks()).toEqual([]);
    await arrived;
    expect((await aiPicks()).map((s) => s.id)).toEqual(['new']);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(PICKS_KEY)).toContain('"new"');
  });

  it('sends taste only: no account, device or time, within the sizes the Privacy page names', async () => {
    const ask = tasteAsk()!;
    expect(Object.keys(ask).sort()).toEqual(['artists', 'avoid', 'languages', 'songs']);
    expect(ask.artists.length).toBeLessThanOrEqual(15);
    expect(ask.songs.length).toBeLessThanOrEqual(12);
    expect(ask.avoid.length).toBeLessThanOrEqual(60);
    useHistoryStore.setState({ entries: [] });
    expect(tasteAsk()).toBeNull();
  });
});
