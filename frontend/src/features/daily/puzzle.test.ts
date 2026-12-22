import { describe, expect, it } from 'vitest';
import { CLIPS, PUZZLE_LANGUAGES, TRIES, cluesFor, judge, loadPool, msToNextPuzzle, outcomeOf, puzzleDay, shareText, songForDay, suggest, type PuzzleSong } from './puzzle';
import { NEW_RECORD, streakOn, withGuess } from './store';

const s = (id: string, title: string, film = '', artists: string[] = []): PuzzleSong => ({ id, title, film, artists, start: 0 });
const answer = s('1', 'Samajavaragamana', 'Ala Vaikunthapurramuloo', ['Thaman S', 'Sid Sriram']);
const wrong = { id: 'x', mark: 'wrong' } as const;
const right = { id: '1', mark: 'right' } as const;

describe('the day', () => {
  it('changes at midnight in India, wherever the phone is', () => {
    expect(puzzleDay(Date.parse('2026-12-22T00:00:00+05:30'))).toBe(1);
    expect(puzzleDay(Date.parse('2026-12-22T23:59:59+05:30'))).toBe(1);
    expect(puzzleDay(Date.parse('2026-12-23T00:00:00+05:30'))).toBe(2);
    expect(msToNextPuzzle(Date.parse('2026-12-22T23:00:00+05:30'))).toBe(3_600_000);
  });
});

describe('the song lists', () => {
  it.each(PUZZLE_LANGUAGES)('%s: a year of songs, each once, with a title to guess and someone to name', async (l) => {
    const pool = await loadPool(l);
    expect(pool.length).toBeGreaterThanOrEqual(365);
    expect(new Set(pool.map((x) => x.id)).size).toBe(pool.length);
    expect(new Set(pool.map((x) => x.title.toLowerCase())).size).toBe(pool.length);
    for (const x of pool) {
      expect(x.title && x.artists.length).toBeTruthy();
      expect(x.start).toBeGreaterThanOrEqual(0);
      expect(x.start).toBeLessThan(20);
      // Typing the whole title always offers the song: today's answer can be entered.
      expect(suggest(pool, x.title).map((y) => y.id)).toContain(x.id);
    }
    expect(songForDay(pool, pool.length + 1)).toEqual(pool[0]);
  });
});

describe('a try', () => {
  it('says how close it was', () => {
    expect(judge(answer, answer)).toBe('right');
    expect(judge(s('2', 'Butta Bomma', 'ala vaikunthapurramuloo', ['Armaan Malik']), answer)).toBe('film');
    expect(judge(s('3', 'Srivalli', 'Pushpa', ['Sid Sriram']), answer)).toBe('artist');
    expect(judge(s('4', 'Naatu Naatu', 'RRR', ['Kaala Bhairava']), answer)).toBe('wrong');
    expect(judge(null, answer)).toBe('skipped');
    // Two songs with no film are not from the same film.
    expect(judge(s('5', 'A'), s('6', 'B'))).toBe('wrong');
  });

  it('there are six, and clues come with the later ones', () => {
    expect(TRIES).toBe(CLIPS.length);
    expect(outcomeOf(Array(5).fill(wrong))).toBe('playing');
    expect(outcomeOf(Array(6).fill(wrong))).toBe('lost');
    expect(outcomeOf([wrong, right])).toBe('won');
    expect(cluesFor(answer, 2)).toEqual([]);
    expect(cluesFor(answer, 5)).toEqual(['Artist: Thaman S', 'Starts with “S”', 'Film or album: Ala Vaikunthapurramuloo']);
    // The film of a title song is the answer.
    expect(cluesFor(s('7', 'Lut Gaye', 'Lut Gaye', ['Jubin Nautiyal']), 5)).toHaveLength(2);
  });
});

describe('results', () => {
  it('counts wins, and a streak only over days in a row', () => {
    let r = withGuess(withGuess(NEW_RECORD, 1, wrong), 1, right);
    expect(r).toMatchObject({ played: 1, won: 1, streak: 1, best: 1, spread: [0, 1, 0, 0, 0, 0] });
    expect(withGuess(r, 1, wrong)).toBe(r); // finished: the day takes no more
    r = withGuess(r, 2, right);
    expect(r.streak).toBe(2);
    expect(streakOn(r, 3)).toBe(2);
    expect(streakOn(r, 4)).toBe(0);
    r = withGuess(r, 4, right);
    expect(r).toMatchObject({ streak: 1, best: 2, won: 3 });
    for (let i = 0; i < 6; i += 1) r = withGuess(r, 5, wrong);
    expect(r).toMatchObject({ played: 4, won: 3, streak: 0, best: 2 });
  });

  it('shares squares and a link, never the song', () => {
    const text = shareText({ day: 3, label: 'Telugu', language: 'telugu', streak: 4, guesses: [{ id: null, mark: 'skipped' }, { id: '3', mark: 'artist' }, right] });
    expect(text).toBe('VinaX Daily Puzzle #3 · Telugu 3/6\n🔊 ⬜🟦🟩 🔥4\nGuess today’s song: https://www.vinaxmusic.online/daily?lang=telugu');
    expect(shareText({ day: 3, label: 'Telugu', language: 'telugu', streak: 0, guesses: Array(6).fill(wrong) })).toContain('X/6');
  });
});
