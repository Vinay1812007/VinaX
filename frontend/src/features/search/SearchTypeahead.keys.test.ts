import { describe, expect, it } from 'vitest';
import type { Album, Artist, Song } from '@/types';
import { indexOfKey, itemKey, stepSelection, typeaheadItems, type TypeaheadItem } from './SearchTypeahead';

const song = (id: string, title: string) => ({ id, title, subtitle: 'x' }) as unknown as Song;
const artist = (id: string) => ({ id, name: id }) as unknown as Artist;
const album = (id: string) => ({ id, name: id }) as unknown as Album;
const q = (text: string) => ({ text, source: 'recent' as const });

describe('typeahead highlight follows the row, not the position (11.0.1)', () => {
  it('every kind of row has a stable key; queries are compared case-insensitively', () => {
    const items: TypeaheadItem[] = [
      { kind: 'query', text: ' Kesariya Lofi ', source: 'recent' },
      { kind: 'song', song: song('s1', 'Kesariya'), index: 0 },
      { kind: 'artist', artist: artist('ar1') },
      { kind: 'album', album: album('al1') },
    ];
    expect(items.map(itemKey)).toEqual(['q:kesariya lofi', 's:s1', 'ar:ar1', 'al:al1']);
    expect(indexOfKey(items, null)).toBe(-1);
    expect(indexOfKey(items, 's:s1')).toBe(1);
    expect(indexOfKey(items, 's:gone')).toBe(-1);
  });

  it('a late top result that lands above the highlighted song moves the highlight with the song', () => {
    const songs = [song('s0', 'Kesariya'), song('s4', 'Kesaria Balam')];
    const before = typeaheadItems([q('kesariya lofi')], { songs, artists: [], albums: [] });
    // The listener walks down to the second song…
    let sel = -1;
    for (let i = 0; i < 2; i += 1) sel = stepSelection(sel, 1, before.length);
    const key = itemKey(before[sel]);
    expect(key).toBe('s:s4');
    // …then the top result and an albums group arrive above the songs.
    const after = typeaheadItems([q('kesariya lofi')], {
      songs,
      artists: [],
      albums: [album('al1')],
      top: { kind: 'album', album: album('al0') },
      order: ['albums', 'songs', 'artists', 'playlists'],
    });
    // By position the old index would now be another row — the 10.x bug.
    expect(itemKey(after[sel])).not.toBe(key);
    // By identity it is still the same song.
    const now = indexOfKey(after, key);
    expect(after[now]).toMatchObject({ kind: 'song', song: { id: 's4' } });
  });

  it('a highlighted row that leaves the list loses the highlight instead of passing it on', () => {
    const before = typeaheadItems([], { songs: [song('s1', 'A'), song('s2', 'B')], artists: [], albums: [] });
    const after = typeaheadItems([], { songs: [song('s3', 'C'), song('s1', 'A')], artists: [], albums: [] });
    expect(indexOfKey(after, itemKey(before[1]))).toBe(-1);
    expect(indexOfKey(after, itemKey(before[0]))).toBe(1);
  });
});

describe('podcasts in the typeahead', () => {
  it('come last, capped, with their own key', () => {
    const show = (id: string) => ({ id, name: id, season: null, releaseDate: null, explicit: false, images: [] });
    const items = typeaheadItems([q('arijit')], {
      songs: [song('s1', 'Kesariya')],
      artists: [],
      albums: [album('al1')],
      podcasts: [show('p1'), show('p2'), show('p3')],
    });
    expect(items.map(itemKey)).toEqual(['s:s1', 'al:al1', 'pc:p1', 'pc:p2', 'q:arijit']);
  });
});

describe('shaped like JioSaavn (1.35.6)', () => {
  const pl = (id: string) => ({ id, title: id, subtitle: '', images: [] }) as never;

  it('the top result leads and is not repeated in its group', () => {
    const items = typeaheadItems([], {
      songs: [song('s1', 'Peelings')],
      artists: [],
      albums: [album('al1'), album('al2')],
      top: { kind: 'album', album: album('al1') },
    });
    expect(items.map(itemKey)).toEqual(['t:al:al1', 's:s1', 'al:al2']);
  });

  it('groups follow the catalogue order for these words, playlists included', () => {
    const items = typeaheadItems([], {
      songs: [song('s1', 'Kesariya')],
      artists: [artist('ar1')],
      albums: [album('al1')],
      playlists: [pl('p1'), pl('p2'), pl('p3')],
      order: ['artists', 'playlists', 'songs', 'albums'],
    });
    expect(items.map(itemKey)).toEqual(['ar:ar1', 'pl:p1', 'pl:p2', 's:s1', 'al:al1']);
  });

  it('searches to run come under the results, three at most; all of them before any result arrives', () => {
    const qs = [q('a1'), q('a2'), q('a3'), q('a4'), q('a5')];
    expect(typeaheadItems(qs, { songs: [song('s1', 'A')], artists: [], albums: [] }).map(itemKey)).toEqual(['s:s1', 'q:a1', 'q:a2', 'q:a3']);
    expect(typeaheadItems(qs, { songs: [], artists: [], albums: [] })).toHaveLength(5);
  });

  it('a top song moved out of the songs keeps the others at their own index for playback', () => {
    const items = typeaheadItems([], {
      songs: [song('s1', 'A'), song('s2', 'B')],
      artists: [],
      albums: [],
      top: { kind: 'song', song: song('s1', 'A') },
    });
    expect(items[1]).toMatchObject({ kind: 'song', song: { id: 's2' }, index: 1 });
  });
});
