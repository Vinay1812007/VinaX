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

import { AUTOPLAY_BATCH, SHORT_STRETCH, belongsTo, findAutoplaySongs, mostlyNew, pickAutoplay, resetAutoplay, sittingSoFar } from './index';
import { PULL, drawAnchors } from './sitting';
import { ARTIST_GAP, FILM_GAP, artistRecord, leadOf, mix } from './mixer';
import { noteSessionEvent, resetSessionIntent } from '@/services/personalization/sessionIntent';
import { emitPlaybackEvent } from '@/services/playback/session';
import { armStats, resetArms } from '@/services/recommendation/arms';
import { useSettingsStore } from '@/store/settingsStore';
import { rememberSounds, resetSounds } from '@/services/sound/store';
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

describe('the mixer hears the songs', () => {
  const plans = (...songs: Song[]) => [{ songs, weight: 1 }];
  const order = (energy: number | null) => ids(mix(plans(song('loud'), song('calm')), { limit: 2, before: [], energy, rand: () => 0 }));
  beforeEach(() => {
    resetSounds();
    rememberSounds([['loud', { energy: 0.95, tempo: 130 }], ['calm', { energy: 0.1, tempo: 70 }]]);
  });

  it('1.45 — a calm sitting is not followed by a dance song only because it ranks a little higher', () => {
    expect(order(null)).toEqual(['loud', 'calm']);
    expect(order(0.1)).toEqual(['calm', 'loud']);
    expect(order(0.9)).toEqual(['loud', 'calm']);
  });
});

describe('Autoplay', () => {
  it('1.28 — the whole sitting has a say, newest first, weighted by how each song went', () => {
    useHistoryStore.setState({ entries: [{ song: song('c'), ts: 9, completed: false }, { song: song('skip'), ts: 8, completed: false, skipped: true }, { song: song('half'), ts: 7, completed: false }, { song: song('done'), ts: 6, completed: true }] });
    useLibraryStore.getState().restoreFavorites([song('loved')]);
    const q = ['loved', 'done', 'half', 'skip', 'done', 'c'].map((id) => song(id));
    const sitting = sittingSoFar(q, 5, [song('later')]);
    expect(sitting.map((s) => s.song.id)).toEqual(['c', 'done', 'skip', 'half', 'loved', 'later']);
    const pull = Object.fromEntries(sitting.map((s) => [s.song.id, s.pull]));
    expect(pull.skip).toBe(0);
    expect(pull.loved).toBeGreaterThan(pull.done);
    expect(pull.half).toBeLessThan(pull.done);
    expect(pull.later).toBe(PULL.chosen);
    useLibraryStore.getState().clearFavorites();
  });

  it('1.28 — the newest song not skipped leads, and anchors by different artists are drawn beside it', () => {
    const by = (id: string, name: string, pull: number) => ({ song: song(id, { artists: [{ id: name, name }] } as Partial<Song>), pull });
    const sitting = [by('skipped', 'Z', 0), by('now', 'X', 1), by('same', 'X', 1.8), by('other', 'Y', 0.5)];
    for (const r of [0, 0.5, 0.99]) {
      const out = drawAnchors(sitting, 2, () => r, leadOf).map((s) => s.song.id);
      expect(out).toEqual(['now', 'other']);
    }
    expect(drawAnchors([by('only', 'X', 0)], 3, () => 0, leadOf).map((s) => s.song.id)).toEqual(['only']);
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
      // The mixer may trade neighbours of equal worth, never the shape of the order.
      expect(ids(out).sort()).toEqual(ids(many('t', AUTOPLAY_BATCH)).sort());
      expect(ids(out).slice(0, 3)).toContain('t0');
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

    it('spaces one artist’s songs out while others can fill the stretch', async () => {
      const same = Array.from({ length: 6 }, (_, i) => song(`same${i}`, { artists: [{ id: 'ar-one', name: 'One Artist' }] } as Partial<Song>));
      planNextSongs.mockResolvedValue(plan([...same, ...many('o', 11)]));
      const out = await findAutoplaySongs([song('a')], 0);
      expect(out).toHaveLength(AUTOPLAY_BATCH);
      const at = out.flatMap((s, i) => (s.artists[0].name === 'One Artist' ? [i] : []));
      expect(at.length).toBeLessThanOrEqual(2);
      if (at.length === 2) expect(at[1] - at[0]).toBeGreaterThan(ARTIST_GAP);
      // With nobody else to play, the same artist still plays, for a short stretch: the next one may find others.
      planNextSongs.mockResolvedValue(plan(same));
      expect(await findAutoplaySongs([song('a')], 0)).toHaveLength(SHORT_STRETCH);
    });

    it('grows from several songs of the sitting, not only the last one', async () => {
      played(song('c'), song('b'), song('a'));
      planNextSongs.mockImplementation(async (seed: Song) => plan(many(`${seed.id}-`, 12)));
      const out = await findAutoplaySongs([song('a'), song('b'), song('c')], 2);
      expect(planNextSongs.mock.calls.map((c) => c[0].id).sort()).toEqual(['a', 'b', 'c']);
      expect(new Set(out.map((s) => s.id.split('-')[0])).size).toBeGreaterThan(1);
      // Every plan is told only about its own songs, and no song twice.
      const told = commit.mock.calls.flatMap((c) => ids(c[0]));
      expect([...told].sort()).toEqual(ids(out).sort());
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

describe('1.28 — the mixer', () => {
  const by = (id: string, name: string, over: Partial<Song> = {}) => song(id, { artists: [{ id: name, name }], subtitle: name, ...over } as Partial<Song>);
  const rand = () => 0;

  it('counts an artist’s turns across what was heard, not only this batch', () => {
    const before = [by('p1', 'X'), by('p2', 'A'), by('p3', 'B')];
    const out = mix([{ weight: 1, songs: [by('x', 'X'), by('c', 'C'), by('d', 'D'), by('e', 'E'), by('f', 'F')] }], { limit: 5, before, rand });
    // X played three songs ago: everyone else goes first.
    expect(out.map((s) => s.id).indexOf('x')).toBe(4);
  });

  it('lets an artist the listener is playing on purpose keep coming, never back to back while others wait', () => {
    const songs = [...Array.from({ length: 6 }, (_, i) => by(`x${i}`, 'X')), ...Array.from({ length: 6 }, (_, i) => by(`o${i}`, `O${i}`))];
    const out = mix([{ weight: 1, songs }], { limit: 8, before: [], focus: 'x', rand });
    expect(out.filter((s) => leadOf(s) === 'x').length).toBeGreaterThanOrEqual(4);
    expect(out.some((s, i) => i > 0 && leadOf(s) === leadOf(out[i - 1]))).toBe(false);
  });

  it('a pushed-away artist comes last, or not at all; a song two lists agree on comes first', () => {
    const a = [by('bad', 'Bad'), by('a1', 'A'), by('both', 'C')];
    const b = [by('b1', 'B'), by('both', 'C')];
    const out = mix([{ weight: 1, songs: a }, { weight: 1, songs: b }], { limit: 3, before: [], skipped: new Map([['bad', 2]]), rand });
    expect(out[0].id).toBe('both');
    expect(out.map((s) => s.id)).not.toContain('bad');
  });

  it('keeps to one language rather than hopping between two', () => {
    const songs = [by('h1', 'A', { language: 'hindi' }), by('t1', 'B'), by('h2', 'C', { language: 'hindi' }), by('t2', 'D'), by('t3', 'E')];
    const out = mix([{ weight: 1, songs }], { limit: 5, before: [by('now', 'N')], rand });
    expect(out.slice(0, 3).map((s) => s.language)).toEqual(['telugu', 'telugu', 'telugu']);
  });

  it('remembers how an artist has gone over', () => {
    const record = artistRecord([
      ...Array.from({ length: 4 }, () => ({ song: by('y', 'Yes'), completed: true })),
      ...Array.from({ length: 4 }, () => ({ song: by('n', 'No'), skipped: true })),
      { song: by('o', 'Once'), skipped: true },
    ], []);
    expect(record('yes')).toBeGreaterThan(0.7);
    expect(record('no')).toBeLessThan(-0.7);
    expect(record('once')).toBeCloseTo(-0.5);
    expect(record('nobody')).toBe(0);
  });
});

describe('1.35 — new songs first', () => {
  const list = (from: number, n: number) => Array.from({ length: n }, (_, i) => song(`s${from + i}`));

  it('keeps every unheard song and only a few heard ones, shared between the starting points', () => {
    const heard = new Set(list(0, 12).map((s) => s.id));
    const out = mostlyNew([{ weight: 1, songs: list(0, 18) }, { weight: 1, songs: [...list(6, 6), ...list(30, 16)] }], (s) => heard.has(s.id), 0.25, 20);
    const all = [...new Set(out.flatMap((p) => ids([...p.songs])))];
    expect(all.filter((id) => heard.has(id)).length).toBe(5);
    expect(all.filter((id) => !heard.has(id)).length).toBe(22);
    expect(out[0].songs.some((s) => heard.has(s.id)) && out[1].songs.some((s) => heard.has(s.id))).toBe(true);
  });

  it('never leaves the queue short: with few new songs the heard ones come back', () => {
    const songs = list(0, 20);
    expect(mostlyNew([{ weight: 1, songs }], (s) => Number(s.id.slice(1)) < 17, 0.1, 20)[0].songs).toHaveLength(20);
  });

  it('a song from the last 150 plays is left out while enough others are there', () => {
    const recent = list(0, 120);
    played(...recent);
    const out = pickAutoplay([...recent.slice(80, 100), ...list(500, 20)], [], 20);
    expect(ids(out).some((id) => Number(id.slice(1)) < 120)).toBe(false);
  });
});

describe('1.44 — a pick never decides what the listener wants', () => {
  const tamil = (id: string, over: Partial<Song> = {}) => song(id, { language: 'tamil', ...over } as Partial<Song>);
  const chalisa = song('chalisa', { title: 'Shree Hanuman Chalisa' } as Partial<Song>);

  beforeEach(() => useSettingsStore.setState({ pinnedLanguages: [] }));

  it('the ladder keeps to the languages of the songs the listener chose', async () => {
    recommendFromSeeds.mockResolvedValue([song('te1'), song('te2'), song('te3'), song('te4')]);
    search.mockResolvedValue([tamil('ta1'), tamil('ta2'), tamil('ta3')]);
    const chosen = [tamil('a')];
    expect(ids(await findAutoplaySongs(chosen, 0, undefined, { chosen, auto: new Set() }))).toEqual(['ta1', 'ta2', 'ta3']);
  });

  it('but never stops for want of them', async () => {
    recommendFromSeeds.mockResolvedValue([song('te1'), song('te2'), song('te3')]);
    const chosen = [tamil('a')];
    expect(ids(await findAutoplaySongs(chosen, 0, undefined, { chosen, auto: new Set() }))).toEqual(['te1', 'te2', 'te3']);
  });

  it('a pick that strayed is not grown from; the listener\'s own songs set the style', async () => {
    planNextSongs.mockResolvedValue(plan([tamil('n1'), tamil('n2'), tamil('n3'), { ...chalisa, language: 'tamil' }, song('te1')]));
    const own = tamil('own');
    const out = await findAutoplaySongs([own, song('stray')], 1, undefined, { chosen: [own], auto: new Set(['stray']) });
    expect(planNextSongs.mock.calls.map((c) => c[0].id)).toEqual(['own']);
    expect((planNextSongs.mock.calls[0][1] as { styleStarters: Song[] }).styleStarters.every((s) => s.id === 'own')).toBe(true);
    expect(ids(out).sort()).toEqual(['n1', 'n2', 'n3']);
  });

  it('devotional songs belong once the listener plays one, or likes the one that came', () => {
    expect(belongsTo([song('love')])(chalisa)).toBe(false);
    expect(belongsTo([song('love'), chalisa])(song('b', { title: 'Sai Bhajan' } as Partial<Song>))).toBe(true);
    // Nobody said which songs were Autoplay's: nothing is held back.
    expect(belongsTo(undefined)(chalisa)).toBe(true);
  });
});

describe('1.44 — the mixer keeps films and artists apart', () => {
  const by = (id: string, name: string, film: string) => song(id, { artists: [{ id: name, name }], album: { id: film, name: film } } as Partial<Song>);
  const rand = () => 0;

  it('songs of one film wait their turn while others can play', () => {
    const songs = [by('f1', 'A', 'Ikkis'), by('f2', 'B', 'Ikkis'), by('f3', 'C', 'Ikkis'), ...Array.from({ length: 8 }, (_, i) => by(`o${i}`, `O${i}`, `Film ${i}`))];
    const out = mix([{ weight: 1, songs }], { limit: 8, before: [], rand });
    const at = out.flatMap((s, i) => (s.album?.name === 'Ikkis' ? [i] : []));
    expect(at.length).toBeGreaterThan(0);
    at.slice(1).forEach((x, i) => expect(x - at[i]).toBeGreaterThan(FILM_GAP));
  });

  it('gives the film rule up before it brings an artist back too soon', () => {
    const songs = [by('x2', 'X', 'Other'), by('f2', 'B', 'Ikkis')];
    const out = mix([{ weight: 1, songs }], { limit: 1, before: [by('x1', 'X', 'One'), by('f1', 'A', 'Ikkis')], rand });
    expect(ids(out)).toEqual(['f2']);
  });

  it('ends a stretch early rather than circle one artist', () => {
    const songs = [...Array.from({ length: 9 }, (_, i) => by(`x${i}`, 'X', `Film ${i}`)), ...Array.from({ length: 5 }, (_, i) => by(`o${i}`, `O${i}`, `Else ${i}`))];
    const out = mix([{ weight: 1, songs }], { limit: 12, enough: 5, before: [], rand });
    expect(out).toHaveLength(6);
    expect(out.filter((s) => leadOf(s) === 'x')).toHaveLength(1);
  });
});
