// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Song } from '@/types';

const suggestions = vi.fn(async (_id: string): Promise<Song[]> => []);
const artistSongs = vi.fn(async (_id: string, _page: number, _order: string): Promise<Song[]> => []);
const similarAlbums = vi.fn(async (_id: string): Promise<Array<{ id: string }>> => []);
const album = vi.fn(async (_id: string): Promise<{ songs: Song[] }> => ({ songs: [] }));
const searchPage = vi.fn(async (_q: string, _page: number, _limit: number): Promise<Song[]> => []);
vi.mock('@/services/api', () => ({
  getSongSuggestions: (id: string) => suggestions(id),
  getArtistTopSongs: (id: string, page: number, order: string) => artistSongs(id, page, order),
  getSimilarAlbums: (id: string) => similarAlbums(id),
  getAlbum: (id: string) => album(id),
  searchSongsPage: (q: string, page: number, limit: number) => searchPage(q, page, limit),
}));

import { ARTIST_DEEP_PAGES, BANK_CAP, BANK_TTL_MS, ERA_PAGES, artistDeep, bankCandidates, bankedCandidates, bankSize, draw, eraSearch, lovedSeeds, resetWalk, secondStep, similarAlbumSongs, suggestionsOf, walkRng } from './walk';

const song = (id: string, over: Partial<Song> = {}): Song => ({
  kind: 'song', id, title: `Song ${id}`, subtitle: `Artist ${id}`, artists: [{ id: `ar-${id}`, name: `Artist ${id}` }], album: null,
  images: [], audio: [], duration: 200, language: 'telugu', year: '2020', explicit: false, hasLyrics: false, playCount: null, ...over,
} as Song);
const ids = (songs: Song[]) => songs.map((s) => s.id);

beforeEach(() => {
  for (const m of [suggestions, artistSongs, similarAlbums, album, searchPage]) m.mockReset();
  suggestions.mockResolvedValue([]);
  artistSongs.mockResolvedValue([]);
  similarAlbums.mockResolvedValue([]);
  album.mockResolvedValue({ songs: [] });
  searchPage.mockResolvedValue([]);
  resetWalk();
});

describe('1.27 — the taste walk', () => {
  it('one salt is one walk; another salt is another', () => {
    const a = Array.from({ length: 5 }, walkRng(7));
    expect(Array.from({ length: 5 }, walkRng(7))).toEqual(a);
    expect(Array.from({ length: 5 }, walkRng(8))).not.toEqual(a);
    expect(draw([1, 2, 3, 4, 5], 3, walkRng(1))).toHaveLength(3);
    expect(new Set(draw([1, 2, 3, 4, 5], 9, walkRng(1))).size).toBe(5);
  });

  it('the catalogue is asked once for "songs like X" however many sources want it; a failure is not kept', async () => {
    suggestions.mockResolvedValue([song('n1')]);
    await Promise.all([suggestionsOf('x'), suggestionsOf('x'), suggestionsOf('x')]);
    expect(suggestions).toHaveBeenCalledTimes(1);
    suggestions.mockRejectedValueOnce(new Error('down'));
    expect(await suggestionsOf('y')).toEqual([]);
    suggestions.mockResolvedValue([song('n2')]);
    expect(ids(await suggestionsOf('y'))).toEqual(['n2']);
  });

  it('the second step leaves out the seed and its own neighbours, and differs from walk to walk', async () => {
    const first = Array.from({ length: 8 }, (_, i) => song(`f${i}`));
    suggestions.mockImplementation(async (id: string) => (id === 'seed' ? first : [song('seed'), song('f0'), song(`${id}-a`), song(`${id}-b`)]));
    const one = await secondStep(song('seed'), walkRng(1));
    expect(one.length).toBe(6);
    expect(one.every((s) => /^f\d-[ab]$/.test(s.id))).toBe(true);
    const walks = new Set<string>();
    for (let salt = 1; salt <= 12; salt += 1) walks.add(ids(await secondStep(song('seed'), walkRng(salt))).sort().join());
    expect(walks.size).toBeGreaterThan(3);
  });

  it('a seed with no neighbours has no second step', async () => {
    expect(await secondStep(song('lonely'), walkRng(1))).toEqual([]);
  });

  it('the deep artist source never reads the page every other source reads (popularity, page 0)', async () => {
    artistSongs.mockResolvedValue([song('d1')]);
    for (let salt = 1; salt <= 60; salt += 1) await artistDeep('ar', walkRng(salt));
    for (const [, page, order] of artistSongs.mock.calls) {
      expect(page).toBeGreaterThanOrEqual(0);
      expect(page).toBeLessThan(ARTIST_DEEP_PAGES);
      expect(order === 'popularity' && page === 0).toBe(false);
    }
    expect(new Set(artistSongs.mock.calls.map(([, page, order]) => `${order}${page}`)).size).toBeGreaterThan(4);
  });

  it('past the end of a short catalogue it falls back to the newest songs', async () => {
    artistSongs.mockImplementation(async (_id, page, order) => (page === 0 && order === 'latest' ? [song('new')] : []));
    for (let salt = 1; salt <= 10; salt += 1) expect(ids(await artistDeep('ar', walkRng(salt)))).toEqual(['new']);
  });

  it('similar albums: a couple are opened, never the seed album itself', async () => {
    similarAlbums.mockResolvedValue([{ id: 'own' }, { id: 'al1' }, { id: 'al2' }, { id: 'al3' }]);
    album.mockImplementation(async (id: string) => ({ songs: [song(`${id}-1`), song(`${id}-2`)] }));
    const out = await similarAlbumSongs('own', walkRng(2));
    expect(out).toHaveLength(4);
    expect(album.mock.calls.map(([id]) => id)).not.toContain('own');
  });

  it('the years search stays near the seed\'s year, never in the future, and needs a language and a year', () => {
    for (let salt = 1; salt <= 80; salt += 1) {
      const s = eraSearch(song('x', { year: '2025' }), walkRng(salt), 2026)!;
      const year = Number(/\d{4}/.exec(s.query)![0]);
      expect(year).toBeGreaterThanOrEqual(2023);
      expect(year).toBeLessThanOrEqual(2026);
      expect(s.query).toContain('telugu');
      expect(s.page).toBeGreaterThanOrEqual(1);
      expect(s.page).toBeLessThanOrEqual(ERA_PAGES);
    }
    expect(eraSearch(song('x', { year: null }), walkRng(1))).toBeNull();
    expect(eraSearch(song('x', { language: 'unknown' }), walkRng(1))).toBeNull();
    expect(eraSearch(song('x', { year: 'soon' }), walkRng(1))).toBeNull();
  });

  it('loved seeds: favourites and songs finished twice, not the seed, nothing just played, nothing muted', () => {
    const entry = (s: Song, completed = true) => ({ song: s, ts: 1, completed });
    const history = [entry(song('justnow')), ...Array.from({ length: 10 }, (_, i) => entry(song(`r${i}`))), entry(song('twice')), entry(song('twice')), entry(song('once')), entry(song('half'), false), entry(song('half'), false)];
    const ctx = { favorites: [song('fav'), song('seed'), song('hindi', { language: 'hindi' }), song('justnow')], history, mutedLanguages: ['hindi'], seedSong: song('seed') };
    const got = new Set<string>();
    for (let salt = 1; salt <= 40; salt += 1) for (const s of lovedSeeds(ctx, walkRng(salt), 2)) got.add(s.id);
    expect([...got].sort()).toEqual(['fav', 'twice']);
  });

  it('the bank keeps what plans found, marks it as banked, caps itself and forgets stale rows', () => {
    const t0 = 1_000_000;
    bankCandidates([{ song: song('a'), source: 'related' }, { song: song('b'), source: 'era' }], t0);
    expect(bankedCandidates(t0 + 1).map((c) => [c.song.id, c.source, c.banked])).toEqual([['a', 'related', true], ['b', 'era', true]]);
    bankCandidates(Array.from({ length: BANK_CAP + 50 }, (_, i) => ({ song: song(`n${i}`), source: 'related' as const })), t0 + 2);
    expect(bankSize()).toBe(BANK_CAP);
    expect(bankedCandidates(t0 + 3).some((c) => c.song.id === 'a')).toBe(false);
    expect(bankedCandidates(t0 + 2 + BANK_TTL_MS + 1)).toEqual([]);
  });
});

describe('1.27 — sampled ranking', () => {
  it('close scores trade places from plan to plan; a clearly better song still leads', async () => {
    const { sampleScores } = await import('./scoring');
    const item = (id: string, score: number) => ({ candidate: { song: song(id), source: 'related' as const }, score, reasons: [] });
    const list = [item('best', 0.9), item('b', 0.52), item('c', 0.5), item('d', 0.48), item('weak', 0.05)];
    const firsts = new Map<string, number>();
    const seconds = new Set<string>();
    for (let salt = 1; salt <= 200; salt += 1) {
      const out = sampleScores(list, salt, 0.05);
      firsts.set(out[0].candidate.song.id, (firsts.get(out[0].candidate.song.id) ?? 0) + 1);
      seconds.add(out[1].candidate.song.id);
      expect(out[out.length - 1].candidate.song.id).toBe('weak');
    }
    expect(firsts.get('best')).toBe(200);
    expect([...seconds].sort()).toEqual(['b', 'c', 'd']);
    expect(sampleScores(list, 5, 0.05).map((x) => x.candidate.song.id)).toEqual(sampleScores(list, 5, 0.05).map((x) => x.candidate.song.id));
  });
});
