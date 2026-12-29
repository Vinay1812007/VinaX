// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Song } from '@/types';

vi.mock('@/services/api', () => ({ getRadioStations: vi.fn(async () => [{ name: 'Retro Spin', language: 'hindi', kind: 'featured', images: [] }]), getSong: vi.fn(async (id: string) => ({ id })) }));
vi.mock('@/features/radio/stations', () => ({ playFeaturedStation: vi.fn(async () => []) }));

const { browse, playPicked } = await import('./browse');
const { useLibraryStore } = await import('@/store/libraryStore');
const { usePlayerStore } = await import('@/store/playerStore');
const { useHistoryStore } = await import('@/store/historyStore');
const { playFeaturedStation } = await import('@/features/radio/stations');

const song = (id: string): Song => ({ id, title: `T${id}`, subtitle: `A${id}`, images: [], artists: [] } as unknown as Song);

describe('browsing from a car', () => {
  const playQueue = vi.fn();
  const playSong = vi.fn();
  const playAt = vi.fn();
  beforeEach(() => {
    vi.clearAllMocks();
    useLibraryStore.setState({ favorites: [song('f1'), song('f2')], collections: [{ id: 'c1', name: 'Drive', createdAt: 1, songs: [song('p1'), song('p2')] }, { id: 'c2', name: 'Pinned', createdAt: 0, pinned: true, songs: [] }] });
    useHistoryStore.setState({ entries: [{ song: song('h1'), ts: 2, completed: true }, { song: song('h2'), ts: 1, completed: true }, { song: song('h1'), ts: 0, completed: true }] });
    usePlayerStore.setState({ queue: [song('q0'), song('q1'), song('q2')], index: 1, playQueue, playSong, playAt });
  });

  it('has four folders at the top, the most a car shows', async () => {
    const top = await browse('vinax_root');
    expect(top.map((i) => i.title)).toEqual(['Queue', 'Recent', 'Library', 'Radio']);
    expect(top.every((i) => !i.playable)).toBe(true);
  });

  it('the library holds liked songs, downloads and every playlist, pinned first', async () => {
    expect((await browse('cat_library')).map((i) => i.title)).toEqual(['Liked songs', 'Downloads', 'Pinned', 'Drive']);
    expect((await browse('list_c1')).map((i) => i.title)).toEqual(['Tp1', 'Tp2']);
  });

  it('recent lists each song once, newest first; the queue starts at the playing song', async () => {
    expect((await browse('cat_recent')).map((i) => i.title)).toEqual(['Th1', 'Th2']);
    expect((await browse('cat_nowplaying')).map((i) => i.title)).toEqual(['Tq1', 'Tq2']);
  });

  it('a song picked in a playlist plays that playlist from there', async () => {
    const items = await browse('list_c1');
    await playPicked(items[1].id);
    expect(playQueue).toHaveBeenCalledWith([expect.objectContaining({ id: 'p1' }), expect.objectContaining({ id: 'p2' })], 1, { from: null });
  });

  it('a song picked in the queue moves to it, and an id from an earlier version still plays', async () => {
    await playPicked('in|cat_nowplaying|q2');
    expect(playAt).toHaveBeenCalledWith(2);
    await playPicked('song_zz');
    expect(playSong).toHaveBeenCalledWith({ id: 'zz' });
  });

  it('starts a station', async () => {
    const [station] = await browse('cat_radio');
    await playPicked(station.id);
    expect(playFeaturedStation).toHaveBeenCalledWith(expect.objectContaining({ name: 'Retro Spin' }));
  });
});
