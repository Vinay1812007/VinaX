import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Song } from '@/types';

const h = vi.hoisted(() => ({ getSong: vi.fn(), searchSongs: vi.fn() }));
vi.mock('./saavn', () => ({ getSong: h.getSong, searchSongs: h.searchSongs }));
const { findTwins, isTwin } = await import('./twin');

// The entry App Errors named on 2026-12-21, and its working twin.
const song = (over: Partial<Song> = {}): Song =>
  ({
    kind: 'song', id: 'dead', title: 'Perilla Raajyathe (From "Bodyguard")', subtitle: '', artists: [{ id: '1', name: 'Ouseppachan' }],
    duration: 298, language: 'malayalam', explicit: false, audio: [{ quality: '320kbps', url: 'https://aac.saavncdn.com/x_320.mp4' }], ...over,
  }) as unknown as Song;
const twin = (over: Partial<Song> = {}): Song => song({ id: 'live', title: 'Perilla Raajyathe', ...over });

beforeEach(() => {
  h.getSong.mockReset();
  h.searchSongs.mockReset();
});

describe('isTwin', () => {
  it('accepts the same recording under another id', () => {
    expect(isTwin(song(), twin())).toBe(true);
    expect(isTwin(song(), twin({ duration: 299 }))).toBe(true);
  });
  it.each([
    ['itself', { id: 'dead' }],
    ['a karaoke cut', { title: 'Perilla Raajyathe (Karaoke Version)' }],
    ['another artist', { artists: [{ id: '2', name: 'Someone Else' }] }],
    ['another length', { duration: 167 }],
    ['an unknown length', { duration: null }],
    ['a dub', { language: 'tamil' }],
    ['an explicit copy of a clean song', { explicit: true }],
    ['a copy with no audio', { audio: [] }],
  ])('refuses %s', (_name, over) => {
    expect(isTwin(song(), twin(over as Partial<Song>))).toBe(false);
  });
});

describe('findTwins', () => {
  it('searches by bare title and lead artist, and remembers the answer', async () => {
    h.searchSongs.mockResolvedValue([song(), twin({ id: 'other', duration: 100 }), twin()]);
    expect((await findTwins(song({ id: 'dead' }))).map((s) => s.id)).toEqual(['live']);
    expect(h.searchSongs.mock.calls[0][0]).toBe('Perilla Raajyathe Ouseppachan');
    await findTwins(song({ id: 'dead' }));
    expect(h.searchSongs).toHaveBeenCalledTimes(1);
  });
  it('looks up the length a saved list left out', async () => {
    h.getSong.mockResolvedValue(song({ id: 'bare' }));
    h.searchSongs.mockResolvedValue([twin()]);
    expect(await findTwins(song({ id: 'bare', duration: null }))).toHaveLength(1);
  });
  it('gives [] for a podcast episode, and when the search fails', async () => {
    expect(await findTwins(song({ id: 'ep', audio: [{ quality: 'original', url: 'https://p.test/a.mp3' }] } as Partial<Song>))).toEqual([]);
    expect(h.searchSongs).not.toHaveBeenCalled();
    h.searchSongs.mockRejectedValue(new Error('down'));
    expect(await findTwins(song({ id: 'dead2' }))).toEqual([]);
  });
});
