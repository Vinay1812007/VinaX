import { describe, expect, it, vi } from 'vitest';
import type { Song } from '@/types';
import { makeSong } from '@/__fixtures__/songs';

vi.mock('@/services/api', () => ({ searchSongs: vi.fn() }));
import { searchSongs } from '@/services/api';
import { findSongs, withSecondLook } from './findSongs';
import { queryVariants, wordMatches } from './fuzzy';

const by = (id: string, title: string, artist: string, playCount: number | null = null): Song => makeSong(id, { title, subtitle: artist, artists: [{ id: artist, name: artist }], playCount });
const cover = by('cover', 'Starboy The Weeknd', 'Blue Pink', 900);
const real = by('real', 'Starboy', 'The Weeknd', 40_000_000);

describe('findSongs', () => {
  it('asks again in other words when the first answer is only a cover, and leads with the real song', async () => {
    const catalogue: Record<string, Song[]> = { 'starboy the weeknd': [cover], starboy: [real, by('other', 'Starboy', 'Someone', 10)] };
    vi.mocked(searchSongs).mockImplementation(async (q) => catalogue[q] ?? []);
    expect((await findSongs('starboy the weeknd')).map((s) => s.id)).toEqual(['real', 'cover']);
  });

  it('does not ask twice when the answer is plain, and survives a failed second look', async () => {
    const ask = vi.fn(async () => [] as Song[]);
    expect(await withSecondLook([real, cover], 'starboy the weeknd', ask)).toEqual([real, cover]);
    expect(await withSecondLook([real], 'starboy', ask)).toEqual([real]);
    expect(ask).not.toHaveBeenCalled();
    expect(await withSecondLook([cover], 'starboy the weeknd', async () => Promise.reject(new Error('down')))).toEqual([cover]);
  });

  it('reads slips, starts and shortenings, but not any word for any other', () => {
    for (const [a, b] of [['wek', 'weeknd'], ['arjit', 'arijit'], ['ariji', 'arijit'], ['samajavargamana', 'samajavaragamana']]) expect(wordMatches(a, b)).toBe(true);
    for (const [a, b] of [['boy', 'bombay'], ['tu', 'tum'], ['love', 'life'], ['star', 'boy']]) expect(wordMatches(a, b)).toBe(false);
    expect(queryVariants('star boy')).toEqual(['starboy', 'star']);
    expect(queryVariants('starboy the weeknd')).toEqual(['starboy the', 'starboy']);
    expect(queryVariants('starboy')).toEqual([]);
  });
});
