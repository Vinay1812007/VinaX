import { describe, expect, it } from 'vitest';
import type { HistoryEntry, Song } from '@/types';
import { artistsOf, computeRecap, daypartOf, listenerTypeFor } from './recap';
import { isRecapSeason, playsInYear, recapYearFor, showRecapCard, validRecapYear, yearIsOver } from './season';

const song = (id: string, o: Partial<Song> = {}): Song => ({
  kind: 'song',
  id,
  title: `Song ${id}`,
  subtitle: o.subtitle ?? `Artist ${id}`,
  artists: o.artists ?? [{ id: `a-${id}`, name: `Artist ${id}` }],
  album: null,
  images: [],
  audio: [],
  duration: 200,
  language: 'telugu',
  year: null,
  explicit: false,
  hasLyrics: false,
  playCount: null,
  ...o,
});
/** A play at a local date and hour. */
const at = (s: Song, m: number, d: number, h = 12, o: Partial<HistoryEntry> = {}): HistoryEntry => ({ song: s, ts: new Date(2026, m, d, h).getTime(), completed: true, ...o });

describe('computeRecap', () => {
  const a = song('a', { artists: [{ id: 'x', name: 'Asha' }, { id: 'y', name: 'Kiran' }] });
  const b = song('b', { artists: [{ id: 'x', name: 'Asha' }], language: 'hindi' });
  const c = song('c', { artists: [{ id: 'z', name: 'Ravi' }], language: null });
  const entries: HistoryEntry[] = [
    at(b, 0, 1, 9), // first song of the year
    at(a, 0, 2, 22),
    at(a, 0, 3, 23),
    at(a, 0, 4, 1),
    at(c, 2, 10, 15, { listenedSec: 60 }),
    at(a, 2, 10, 16),
    at(b, 2, 10, 17),
    // outside 2026: never counted
    { song: c, ts: new Date(2025, 11, 31, 23).getTime(), completed: true },
    { song: c, ts: new Date(2027, 0, 1, 0).getTime(), completed: true },
  ];
  const r = computeRecap(entries, 2026);

  it('counts plays, songs and artists in the year only', () => {
    expect(r.plays).toBe(7);
    expect(r.uniqueSongs).toBe(3);
    // Asha, Kiran (credited on a), Ravi.
    expect(r.uniqueArtists).toBe(3);
    expect(r.activeDays).toBe(5);
    expect(r.firstPlayTs).toBe(new Date(2026, 0, 1, 9).getTime());
  });

  it('ranks top songs and artists by plays', () => {
    expect(r.topSongs.map((t) => [t.song.id, t.plays])).toEqual([['a', 4], ['b', 2], ['c', 1]]);
    expect(r.topArtists.map((t) => [t.name, t.plays])).toEqual([['Asha', 6], ['Kiran', 4], ['Ravi', 1]]);
  });

  it('adds minutes by the shared listening rule and says when they are estimated', () => {
    // Six completed 200 s plays + one measured 60 s play.
    expect(r.minutes).toBe(Math.round((6 * 200 + 60) / 60));
    expect(r.estimated).toBe(true);
  });

  it('splits languages over plays with a known language', () => {
    expect(r.languages).toEqual([
      { id: 'telugu', label: 'Telugu', plays: 4, pct: 67 },
      { id: 'hindi', label: 'Hindi', plays: 2, pct: 33 },
    ]);
  });

  it('finds the top month, busiest day, streak and first song', () => {
    expect(r.months[0]).toBe(4);
    expect(r.months[2]).toBe(3);
    expect(r.topMonth).toBe(0);
    expect(r.busiestDay).toEqual({ ts: new Date(2026, 2, 10).getTime(), plays: 3, minutes: Math.round((60 + 400) / 60) });
    expect(r.streak).toEqual({ days: 4, from: new Date(2026, 0, 1).getTime(), to: new Date(2026, 0, 4).getTime() });
    expect(r.firstSong?.song.id).toBe('b');
  });

  it('names the part of the day with the most plays', () => {
    expect(r.hours[22] + r.hours[23] + r.hours[1]).toBe(3);
    // Afternoon (15, 16) = 2, night (22, 23) = 2, late (1) = 1, morning (9) = 1, evening (17) = 1: the first tie wins.
    expect(r.daypart).toEqual({ id: 'afternoon', label: 'Afternoon', pct: 29 });
  });

  it('is empty, not broken, without plays', () => {
    const empty = computeRecap([], 2026);
    expect(empty.plays).toBe(0);
    expect(empty.topSongs).toEqual([]);
    expect(empty.topMonth).toBeNull();
    expect(empty.busiestDay).toBeNull();
    expect(empty.streak).toBeNull();
    expect(empty.firstSong).toBeNull();
    expect(empty.daypart).toBeNull();
    expect(empty.listenerType.id).toBe('all-rounder');
  });

  it('keeps a streak across the turn of a month and breaks it on a missed day', () => {
    const s = song('s');
    const x = computeRecap([at(s, 0, 30), at(s, 0, 31), at(s, 1, 1), at(s, 1, 3), at(s, 1, 4)], 2026);
    expect(x.streak?.days).toBe(3);
    expect(x.streak?.from).toBe(new Date(2026, 0, 30).getTime());
  });

  it('reads artists from the subtitle when a play carries no credits', () => {
    expect(artistsOf(song('q', { artists: [], subtitle: 'Asha, Ravi ,  ' })).map((x) => x.name)).toEqual(['Asha', 'Ravi']);
    expect(artistsOf(song('q', { artists: [{ id: '1', name: 'Asha' }, { id: '2', name: 'asha' }] })).map((x) => x.name)).toEqual(['Asha']);
  });

  it('labels a language outside the list by its own name', () => {
    const x = computeRecap([at(song('k', { language: 'kokborok' }), 0, 5)], 2026);
    expect(x.languages[0].label).toBe('Kokborok');
  });

  it('ranks albums by the plays of all their songs, pictured by their most played song (1.35.9)', () => {
    const one = { id: 'al1', name: 'Pushpa' };
    const p1 = song('p1', { album: one, artists: [{ id: 'd', name: 'DSP' }] });
    const p2 = song('p2', { album: one, artists: [{ id: 'd', name: 'DSP' }] });
    const solo = song('s1', { album: { id: 'al2', name: 'Single' } });
    const bare = song('n1');
    const x = computeRecap([at(solo, 0, 1), at(solo, 0, 2), at(p1, 0, 3), at(p2, 0, 4), at(p2, 0, 5), at(bare, 0, 6)], 2026);
    expect(x.topAlbums.map((al) => [al.name, al.plays])).toEqual([['Pushpa', 3], ['Single', 2]]);
    expect(x.topAlbums[0]).toMatchObject({ id: 'al1', by: 'DSP' });
    expect(x.topAlbums[0].song.id).toBe('p2');
    expect(computeRecap([], 2026).topAlbums).toEqual([]);
  });
});

describe('daypartOf', () => {
  it('splits the day at 5, 12, 17 and 21', () => {
    expect([0, 4, 5, 11, 12, 16, 17, 20, 21, 23].map(daypartOf)).toEqual([
      'late', 'late', 'morning', 'morning', 'afternoon', 'afternoon', 'evening', 'evening', 'night', 'night',
    ]);
  });
});

describe('listenerTypeFor', () => {
  const many = (n: number, f: (i: number) => HistoryEntry): HistoryEntry[] => Array.from({ length: n }, (_, i) => f(i));

  it('The Devotee: one artist is 30% or more of 30+ plays', () => {
    const r = computeRecap(many(40, (i) => at(song(`d${i % 20}`, { artists: [{ id: 'x', name: i % 2 ? 'Asha' : `Other ${i}` }] }), i % 12, 1 + (i % 27))), 2026);
    expect(r.listenerType.id).toBe('devotee');
    expect(r.listenerType.line).toBe('50% of your plays were Asha.');
  });

  it('The Replayer: few songs, one played 10+ times', () => {
    const r = computeRecap(many(30, (i) => at(song(i < 15 ? 'fav' : `r${i % 3}`, { artists: [{ id: `${i}`, name: `P${i}` }] }), i % 12, 1 + (i % 27))), 2026);
    expect(r.listenerType.id).toBe('replayer');
    expect(r.listenerType.line).toContain('15 times');
  });

  it('The Night Owl: 40%+ of plays from 9 pm to 5 am', () => {
    const r = computeRecap(many(20, (i) => at(song(`n${i}`), i % 12, 1 + i, i % 2 ? 23 : 14)), 2026);
    expect(r.listenerType.id).toBe('night-owl');
  });

  it('The Early Bird: 40%+ of plays before noon', () => {
    const r = computeRecap(many(20, (i) => at(song(`e${i}`), i % 12, 1 + i, i % 2 ? 7 : 14)), 2026);
    expect(r.listenerType.id).toBe('early-bird');
  });

  it('The Polyglot: three languages at 10% or more', () => {
    const langs = ['telugu', 'hindi', 'tamil'];
    const r = computeRecap(many(30, (i) => at(song(`p${i}`, { language: langs[i % 3] }), i % 12, 1 + (i % 27), 14)), 2026);
    expect(r.listenerType.id).toBe('polyglot');
  });

  it('The Explorer, then The Everyday Listener, then The All-Rounder', () => {
    const explorer = computeRecap(many(20, (i) => at(song(`x${i}`), i % 12, 1 + i, 14)), 2026);
    expect(explorer.listenerType.id).toBe('explorer');
    const everyday = computeRecap(many(40, (i) => at(song(`v${i % 10}`, { artists: [{ id: 'q', name: `A${i % 4}` }] }), 0, 1 + (i % 20), 14)), 2026);
    expect(everyday.listenerType.id).toBe('everyday');
    const rest = computeRecap(many(20, (i) => at(song(`w${i % 10}`, { artists: [{ id: 'q', name: `A${i % 4}` }] }), i % 3, 1 + (i % 5) * 3, 14)), 2026);
    expect(rest.listenerType.id).toBe('all-rounder');
  });

  it('never divides by zero', () => {
    expect(listenerTypeFor({ ...computeRecap([], 2026) }).id).toBe('all-rounder');
  });
});

describe('season', () => {
  const t = (y: number, m: number, d: number) => new Date(y, m, d, 12).getTime();

  it('runs from 1 December to 15 January', () => {
    expect(isRecapSeason(t(2026, 10, 30))).toBe(false);
    expect(isRecapSeason(t(2026, 11, 1))).toBe(true);
    expect(isRecapSeason(t(2027, 0, 15))).toBe(true);
    expect(isRecapSeason(t(2027, 0, 16))).toBe(false);
  });

  it('looks back on last year in January', () => {
    expect(recapYearFor(t(2026, 11, 4))).toBe(2026);
    expect(recapYearFor(t(2027, 0, 10))).toBe(2026);
    expect(recapYearFor(t(2027, 5, 1))).toBe(2027);
    expect(yearIsOver(2026, t(2026, 11, 31))).toBe(false);
    expect(yearIsOver(2026, t(2027, 0, 1))).toBe(true);
  });

  it('accepts only whole years from 2020 to this year', () => {
    const now = t(2026, 11, 4);
    expect(validRecapYear('2026', now)).toBe(2026);
    expect(validRecapYear('2025', now)).toBe(2025);
    expect(validRecapYear('2027', now)).toBeNull();
    expect(validRecapYear('2019', now)).toBeNull();
    expect(validRecapYear('20x6', now)).toBeNull();
    expect(validRecapYear(undefined, now)).toBeNull();
  });

  it('shows the Home card in season with 20+ plays, until hidden for that year', () => {
    const s = song('h');
    const twenty = Array.from({ length: 20 }, (_, i) => at(s, 10, 1 + i));
    const now = t(2026, 11, 4);
    expect(playsInYear(twenty, 2026)).toBe(20);
    expect(showRecapCard({ now, history: twenty, dismissedYear: null, historyFull: false })).toBe(2026);
    expect(showRecapCard({ now, history: twenty.slice(1), dismissedYear: null, historyFull: false })).toBeNull();
    expect(showRecapCard({ now, history: twenty, dismissedYear: 2026, historyFull: false })).toBeNull();
    expect(showRecapCard({ now: t(2026, 10, 20), history: twenty, dismissedYear: null, historyFull: false })).toBeNull();
    // Hiding last year's card does not hide this year's.
    expect(showRecapCard({ now, history: twenty, dismissedYear: 2025, historyFull: false })).toBe(2026);
  });

  it('still shows the card in January when a full History holds only January plays', () => {
    const s = song('j');
    const jan = Array.from({ length: 150 }, (_, i) => ({ song: s, ts: new Date(2027, 0, 1 + (i % 10), 12).getTime(), completed: true }));
    expect(showRecapCard({ now: t(2027, 0, 10), history: jan, dismissedYear: null, historyFull: true })).toBe(2026);
    expect(showRecapCard({ now: t(2027, 0, 10), history: jan.slice(0, 50), dismissedYear: null, historyFull: false })).toBeNull();
  });
});
