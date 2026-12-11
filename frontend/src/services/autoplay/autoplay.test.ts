// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Song } from '@/types';

const recommendFromSeeds = vi.fn(async (_seeds: Song[], _opts?: unknown): Promise<Song[]> => []);
vi.mock('@/services/recs/similar', () => ({
  recommendFromSeeds: (seeds: Song[], opts?: unknown) => recommendFromSeeds(seeds, opts),
}));
const suggestions = vi.fn(async (_id: string): Promise<Song[]> => []);
const artistSongs = vi.fn(async (_id: string): Promise<Song[]> => []);
const search = vi.fn(async (_q: string): Promise<Song[]> => []);
vi.mock('@/services/api/saavn', () => ({
  getSongSuggestions: (id: string) => suggestions(id),
  getArtistTopSongs: (id: string) => artistSongs(id),
  searchSongs: (q: string) => search(q),
}));

// 1.27 — the taste plan (the on-device engine). Mocked here: these tests are
// about Autoplay's own choices; the engine has its own suites.
const planNextSongs = vi.fn(async (_seed: Song, _ctx: unknown, _opts?: unknown) => plan([]));
const commit = vi.fn();
function plan(songs: Song[], sources: Record<string, string[]> = {}) {
  return { songs, picker: 'local' as const, fallback: null, latencyMs: 1, alg: 'test', relaxed: [], discoveryIds: new Set<string>(), language: null, sources: new Map(Object.entries(sources)), commit, topUp: () => [] };
}
vi.mock('@/services/recommendation/engine', () => ({
  planNextSongs: (seed: Song, ctx: unknown, opts?: unknown) => planNextSongs(seed, ctx, opts),
}));

import { AUTOPLAY_BATCH, BATCH_ARTIST_CAP, autoplaySeeds, findAutoplaySongs, pickAutoplay, resetAutoplay } from './index';
import { noteSessionEvent, resetSessionIntent } from '@/services/personalization/sessionIntent';
import { emitPlaybackEvent } from '@/services/playback/session';
import { armStats, resetArms } from '@/services/recommendation/arms';
import { useSettingsStore } from '@/store/settingsStore';
import { useLibraryStore } from '@/store/libraryStore';
import { useHistoryStore } from '@/store/historyStore';

const song = (id: string, over: Partial<Song> = {}): Song => ({
  kind: 'song', id, title: `Song ${id}`, subtitle: `Artist ${id}`, artists: [{ id: `ar-${id}`, name: `Artist ${id}` }], album: null,
  images: [], audio: [{ quality: '320kbps', url: `https://x/${id}.mp4` }], duration: 200, language: 'telugu', year: '2024',
  explicit: false, hasLyrics: false, playCount: null, ...over,
} as unknown as Song);
const ids = (songs: Song[]) => songs.map((s) => s.id);
const played = (...songs: Song[]) => useHistoryStore.setState({ entries: songs.map((s, i) => ({ song: s, ts: 100 - i, completed: true })) });

beforeEach(() => {
  for (const m of [recommendFromSeeds, suggestions, artistSongs, search]) m.mockReset().mockResolvedValue([]);
  planNextSongs.mockReset().mockImplementation(async () => plan([]));
  commit.mockReset();
  resetAutoplay();
  resetSessionIntent();
  resetArms();
  useSettingsStore.setState({ kidMode: false, mutedLanguages: [] });
  useLibraryStore.setState({ hiddenSongIds: [], hiddenArtists: [] });
  useHistoryStore.setState({ entries: [] });
});

describe('Autoplay', () => {
  it('seeds from the playing song and the ones before it, newest first, no repeats', () => {
    const q = [song('a'), song('b'), song('a'), song('c')];
    expect(ids(autoplaySeeds(q, 3))).toEqual(['c', 'a', 'b']);
  });

  it('keeps only songs that may play: not queued, not recently played, not hidden, muted or explicit under Kid mode', () => {
    useSettingsStore.setState({ kidMode: true, mutedLanguages: ['hindi'] });
    useLibraryStore.setState({ hiddenSongIds: ['hidden'], hiddenArtists: [] });
    played(song('recent'));
    const picked = pickAutoplay(
      [song('ok'), song('inq'), song('recent'), song('hidden'), song('rude', { explicit: true }), song('hi', { language: 'hindi' }), song('ok')],
      [song('inq')],
    );
    expect(ids(picked)).toEqual(['ok']);
  });

  it('two versions of one song are one pick', () => {
    const picked = pickAutoplay([song('v1', { title: 'Yeshanagula (From "The Paradise") (Telugu)' }), song('v2', { title: 'Yeshanagula' }), song('o', { title: 'Other' })], []);
    expect(ids(picked)).toEqual(['v1', 'o']);
  });

  it('asks the Worker first and stops there when it finds enough', async () => {
    recommendFromSeeds.mockResolvedValue([song('w1'), song('w2'), song('w3')]);
    const out = await findAutoplaySongs([song('a'), song('b')], 1);
    expect(ids(recommendFromSeeds.mock.calls[0][0])).toEqual(['b', 'a']);
    expect(ids(out)).toEqual(['w1', 'w2', 'w3']);
    expect(suggestions).not.toHaveBeenCalled();
  });

  it('widens to the catalogue’s suggestions, then the artist’s songs, then popular songs in the language', async () => {
    suggestions.mockResolvedValue([song('s1')]);
    artistSongs.mockResolvedValue([song('ar1')]);
    search.mockResolvedValue([song('pop1'), song('pop2')]);
    const out = await findAutoplaySongs([song('a')], 0);
    expect(ids(out)).toEqual(['s1', 'ar1', 'pop1', 'pop2']);
    expect(artistSongs).toHaveBeenCalledWith('ar-a');
    expect(search.mock.calls[0][0]).toMatch(/telugu/);
  });

  it('songs not heard lately come first, from any source, before a recent one is let back in', async () => {
    const similar = ['r1', 'r2', 'r3'].map((id) => song(id));
    played(...similar);
    suggestions.mockResolvedValue(similar);
    search.mockResolvedValue([song('new1'), song('new2'), song('new3')]);
    expect(ids(await findAutoplaySongs([song('a')], 0))).toEqual(['new1', 'new2', 'new3']);
  });

  it('1.20.1 — when every similar song was played lately, it still plays some rather than stop', async () => {
    const similar = ['r1', 'r2', 'r3', 'r4'].map((id) => song(id));
    played(...Array.from({ length: 12 }, (_, i) => song(`x${i}`)), ...similar);
    suggestions.mockResolvedValue(similar);
    // Played more than 10 plays ago: the second step lets them back.
    expect(ids(await findAutoplaySongs([song('a')], 0))).toEqual(['r1', 'r2', 'r3', 'r4']);
    // Played just now: the last step still does, but never a song waiting in the queue.
    played(...similar);
    expect(ids(await findAutoplaySongs([song('r1'), song('a')], 1))).toEqual(['r2', 'r3', 'r4']);
  });

  it('gives nothing for a queue of podcast episodes', async () => {
    const ep = song('ep', { audio: [{ quality: 'original', url: 'https://x/ep.mp3' }] } as Partial<Song>);
    expect(await findAutoplaySongs([ep], 0)).toEqual([]);
    expect(recommendFromSeeds).not.toHaveBeenCalled();
  });

  describe('1.27 — the taste plan', () => {
    const many = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => song(`${prefix}${i}`));

    it('plays the engine\'s order and never asks the catalogue ladder when the plan has enough', async () => {
      planNextSongs.mockResolvedValue(plan(many('t', 12)));
      const out = await findAutoplaySongs([song('a'), song('b')], 1);
      expect(ids(out)).toEqual(ids(many('t', AUTOPLAY_BATCH)));
      expect(planNextSongs.mock.calls[0][0].id).toBe('b');
      expect(recommendFromSeeds).not.toHaveBeenCalled();
      expect(suggestions).not.toHaveBeenCalled();
      // Reasons and memories are published only for what went in.
      expect(ids(commit.mock.calls[0][0])).toEqual(ids(out));
    });

    it('tells the engine what is queued and what played lately, and walks a new way every plan', async () => {
      played(song('old1'), song('old2'));
      planNextSongs.mockResolvedValue(plan(many('t', 5)));
      await findAutoplaySongs([song('a')], 0);
      await findAutoplaySongs([song('a')], 0);
      const [, ctx1, opts1] = planNextSongs.mock.calls[0] as [Song, { salt: number; walk: boolean; temperature: number }, { excludeIds: string[]; limit: number }];
      const [, ctx2] = planNextSongs.mock.calls[1] as [Song, { salt: number }];
      expect(opts1.excludeIds).toEqual(expect.arrayContaining(['a', 'old1', 'old2']));
      expect(opts1.limit).toBeGreaterThan(AUTOPLAY_BATCH);
      expect(ctx1.walk).toBe(true);
      expect(ctx1.temperature).toBeGreaterThan(0);
      expect(ctx2.salt).not.toBe(ctx1.salt);
    });

    it('a song skipped this sitting is never the seed', async () => {
      const skipped = song('skipped');
      noteSessionEvent('skip', skipped);
      planNextSongs.mockResolvedValue(plan(many('t', 4)));
      await findAutoplaySongs([song('liked'), skipped], 1);
      expect(planNextSongs.mock.calls[0][0].id).toBe('liked');
    });

    it(`keeps one artist to ${BATCH_ARTIST_CAP} songs in a batch while others can fill it`, async () => {
      const same = Array.from({ length: 6 }, (_, i) => song(`same${i}`, { artists: [{ id: 'ar-one', name: 'One Artist' }] } as Partial<Song>));
      planNextSongs.mockResolvedValue(plan([...same, ...many('o', 10)]));
      const out = await findAutoplaySongs([song('a')], 0);
      expect(out).toHaveLength(AUTOPLAY_BATCH);
      expect(out.filter((s) => s.artists[0].name === 'One Artist')).toHaveLength(BATCH_ARTIST_CAP);
      // With nobody else to play, the same artist still fills the batch.
      planNextSongs.mockResolvedValue(plan(same));
      expect(await findAutoplaySongs([song('a')], 0)).toHaveLength(same.length);
    });

    it('a short plan is topped up from the catalogue, the plan\'s songs first', async () => {
      planNextSongs.mockResolvedValue(plan([song('t1')]));
      recommendFromSeeds.mockResolvedValue([song('w1'), song('w2'), song('w3')]);
      expect(ids(await findAutoplaySongs([song('a')], 0))).toEqual(['t1', 'w1', 'w2', 'w3']);
    });

    it('an engine that fails or runs out of time never stops the music', async () => {
      planNextSongs.mockRejectedValue(new Error('boom'));
      recommendFromSeeds.mockResolvedValue([song('w1'), song('w2'), song('w3')]);
      expect(ids(await findAutoplaySongs([song('a')], 0))).toEqual(['w1', 'w2', 'w3']);
    });

    it('urgent: the plan and the ladder run side by side', async () => {
      planNextSongs.mockResolvedValue(plan([]));
      recommendFromSeeds.mockResolvedValue([song('w1'), song('w2'), song('w3')]);
      expect(ids(await findAutoplaySongs([song('a')], 0, undefined, { urgent: true }))).toEqual(['w1', 'w2', 'w3']);
      expect((planNextSongs.mock.calls[0][2] as { deadlineMs: number }).deadlineMs).toBeLessThan(3_000);
    });

    it('learns which sources this listener hears through', async () => {
      const pick = song('t0');
      planNextSongs.mockResolvedValue(plan([pick, ...many('u', 4)], { t0: ['second-step', 'era'] }));
      await findAutoplaySongs([song('a')], 0);
      // The outcome listener attaches on a later tick.
      await vi.waitFor(async () => {
        emitPlaybackEvent({ kind: 'end', instanceId: `i${Math.random()}`, song: pick, from: null, heardSec: 200, durationSec: 200, reason: 'ended', run: { id: `run${Math.random()}` }, auto: { alg: 'autoplay', picker: 'local', batch: 1, pos: 0 } } as never);
        expect(armStats().map((a) => a.source).sort()).toEqual(['era', 'second-step']);
      });
      expect(armStats().every((a) => a.rate > 0.5)).toBe(true);
    });
  });
});
