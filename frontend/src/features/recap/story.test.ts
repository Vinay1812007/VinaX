import { describe, expect, it } from 'vitest';
import type { HistoryEntry, Song } from '@/types';
import { BANDS, BandMeter, sway } from './levels';
import { raceAt, raceOf } from './race';
import { computeRecap, eraOf } from './recap';
import { endToEnd, guessOptions, typeLines } from './slides';
import { clipStart, soundtrack, type ScreenId } from './soundtrack';

const song = (id: string, o: Partial<Song> = {}): Song => ({
  kind: 'song', id, title: `Song ${id}`, subtitle: '', artists: [{ id: `a-${id}`, name: `Artist ${id}` }], album: null, images: [], audio: [],
  duration: 200, language: 'telugu', year: null, explicit: false, hasLyrics: false, playCount: null, ...o,
});
const by = (name: string) => [{ id: name, name }];
/** `n` plays of a song in a month. */
const plays = (s: Song, month: number, n: number, day = 1): HistoryEntry[] =>
  Array.from({ length: n }, (_, i) => ({ song: s, ts: new Date(2026, month, day, 9, i).getTime(), completed: true }));

describe('the race', () => {
  const a = song('a', { artists: by('Asha') });
  const b = song('b', { artists: by('Ravi') });
  const c = song('c', { artists: by('Kiran') });
  // Ravi leads in February, Asha has more by April; nothing in March.
  const r = computeRecap([...plays(b, 1, 5), ...plays(a, 1, 2, 2), ...plays(c, 1, 1, 3), ...plays(a, 3, 6), ...plays(c, 3, 1, 2)], 2026);
  const race = raceOf(r.topArtists)!;

  it('runs from the first month with a play to the last, and finishes in the final order', () => {
    expect(r.topArtists.map((x) => [x.name, x.plays])).toEqual([['Asha', 8], ['Ravi', 5], ['Kiran', 2]]);
    expect(raceAt(race, 0)).toMatchObject({ month: 1, plays: [0, 0, 0] });
    expect(raceAt(race, 1)).toMatchObject({ month: 3, plays: [8, 5, 2], places: [0, 1, 2] });
  });
  it('puts whoever has more plays by then in front', () => {
    expect(raceAt(race, 1 / 3).plays.map(Math.round)).toEqual([2, 5, 1]);
    expect(raceAt(race, 1 / 3).places.map(Math.round)).toEqual([1, 0, 2]);
  });
  it('needs three artists and two months', () => {
    expect(raceOf(r.topArtists.slice(0, 2))).toBeNull();
    expect(raceOf(computeRecap([...plays(a, 1, 2), ...plays(b, 1, 1), ...plays(c, 1, 1)], 2026).topArtists)).toBeNull();
  });
});

describe('the years the music comes from', () => {
  it('finds the middle play and fills in empty decades', () => {
    expect(eraOf(new Map([[1998, 3], [2015, 1], [2021, 6]]), 10)).toEqual({
      middle: 2021,
      decades: [{ from: 1990, plays: 3, pct: 30 }, { from: 2000, plays: 0, pct: 0 }, { from: 2010, plays: 1, pct: 10 }, { from: 2020, plays: 6, pct: 60 }],
    });
  });
  it('says nothing about one decade, or when most plays have no year', () => {
    expect(eraOf(new Map([[2021, 6], [2024, 2]]), 8)).toBeNull();
    expect(eraOf(new Map([[1998, 2], [2021, 2]]), 9)).toBeNull();
    expect(computeRecap(plays(song('x', { year: '0' }), 1, 3), 2026).era).toBeNull();
  });
});

describe('the soundtrack', () => {
  const one = song('one', { artists: by('Asha') });
  const first = song('first', { artists: by('Ravi') });
  const hindi = song('h', { language: 'hindi', artists: by('Kiran') });
  const more = song('m', { artists: by('Asha') });
  const r = computeRecap([...plays(first, 0, 2), ...plays(one, 1, 9), ...plays(hindi, 2, 4), ...plays(more, 2, 3, 2)], 2026);
  const ids: ScreenId[] = ['intro', 'minutes', 'first', 'guess', 'topsong', 'songs', 'artist', 'languages', 'months', 'summary'];
  const at = (id: ScreenId) => soundtrack(r, ids)[ids.indexOf(id)]?.id;

  it('plays number one only on its own screens, and the first song of the year on its own', () => {
    expect(at('intro')).not.toBe('one');
    expect([at('guess'), at('topsong'), at('summary')]).toEqual(['one', 'one', 'one']);
    expect(at('first')).toBe('first');
  });
  it('keeps the song going over a screen that has none of its own', () => {
    expect(at('minutes')).toBe(at('intro'));
    expect(at('artist')).toBe(at('songs'));
  });
  it('is silent only when there is no song at all', () => {
    expect(soundtrack(r, ids).every(Boolean)).toBe(true);
    expect(soundtrack(computeRecap([], 2026), ['intro', 'summary'])).toEqual([null, null]);
  });
  it('starts past the opening of a long song, at the start of a short one', () => {
    expect(clipStart(200)).toBe(36);
    expect(clipStart(600)).toBe(50);
    expect(clipStart(40)).toBe(0);
    expect(clipStart(Infinity)).toBe(0);
  });
});

describe('the guess', () => {
  const top = (counts: number[], title = (i: number) => `T${i}`) => computeRecap(counts.flatMap((n, i) => plays(song(`g${i}`, { title: title(i) }), i, n)), 2026);
  it('offers the top three in an order that gives nothing away', () => {
    expect(guessOptions(top([5, 9, 7, 1]))!.map((s) => s.id)).toEqual(['g0', 'g1', 'g2']);
  });
  it('asks nothing without one clear answer', () => {
    expect(guessOptions(top([9, 9, 7]))).toBeNull();
    expect(guessOptions(top([9, 7]))).toBeNull();
    expect(guessOptions(top([9, 7, 5], () => 'Same name'))).toBeNull();
  });
});

describe('levels', () => {
  const read = (meter: BandMeter, value: number): number[] => {
    const out: number[] = [];
    meter.read(new Uint8Array(256).fill(value), out);
    return out;
  };
  it('goes up on a beat and down after it, and a quiet song moves as far as a loud one', () => {
    for (const [low, high] of [[20, 80], [150, 240]]) {
      const meter = new BandMeter();
      for (let i = 0; i < 5; i += 1) { read(meter, low); read(meter, high); }
      expect(Math.min(...read(meter, high))).toBeGreaterThan(0.9);
      expect(Math.max(...read(meter, low))).toBeLessThan(0.1);
    }
  });
  it('stays between 0 and 1, music or none', () => {
    const out: number[] = [];
    for (let t = 0; t < 40; t += 0.7) {
      sway(t, out);
      expect(out).toHaveLength(BANDS);
      expect(Math.min(...out)).toBeGreaterThanOrEqual(0);
      expect(Math.max(...out)).toBeLessThanOrEqual(1);
    }
  });
});

describe('words', () => {
  it('pictures the minutes as hours or days', () => {
    expect(endToEnd(90)).toBe('Every one of them counted.');
    expect(endToEnd(599)).toBe('That is 9 hours, end to end.');
    expect(endToEnd(1440 * 5 + 185)).toBe('That is 5 days and 3 hours, end to end.');
    expect(endToEnd(1441)).toBe('That is 1 day, end to end.');
  });
  it('sets a listener type one word to a line', () => {
    expect(typeLines('The Everyday Listener')).toEqual(['EVERYDAY', 'LISTENER']);
    expect(typeLines('The All-Rounder')).toEqual(['ALL', 'ROUNDER']);
  });
});
