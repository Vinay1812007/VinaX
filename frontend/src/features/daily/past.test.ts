// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { triesOn, usePuzzleStore } from './store';
import { dateOfPuzzle, puzzleDay, type Guess } from './puzzle';

const store = () => usePuzzleStore.getState();
const wrong: Guess = { id: 'x', mark: 'wrong' };
const right: Guess = { id: 'a', mark: 'right' };

beforeEach(() => usePuzzleStore.setState({ language: null, records: {}, past: {} }));

describe('days gone by', () => {
  it('a day played late counts in no record', () => {
    store().guess('telugu', 8, right);
    const before = store().records.telugu;
    store().guessPast('telugu', 3, wrong);
    store().guessPast('telugu', 3, right);
    store().guessPast('telugu', 3, wrong);
    expect(triesOn(store(), 'telugu', 3)).toEqual([wrong, right]);
    expect(store().records.telugu).toBe(before);
  });

  it('yesterday’s tries are kept when today’s begin, and an unfinished day can be finished', () => {
    store().guess('telugu', 7, wrong);
    store().guess('telugu', 8, right);
    expect(triesOn(store(), 'telugu', 7)).toEqual([wrong]);
    store().guessPast('telugu', 7, right);
    expect(triesOn(store(), 'telugu', 7)).toEqual([wrong, right]);
    expect(triesOn(store(), 'telugu', 8)).toEqual([right]);
    expect(triesOn(store(), 'hindi', 7)).toEqual([]);
  });

  it('a day not finished in time goes on where it stopped', () => {
    store().guess('telugu', 7, wrong);
    store().guessPast('telugu', 7, right);
    expect(triesOn(store(), 'telugu', 7)).toEqual([wrong, right]);
  });

  it('a day’s date is the India day it came out', () => {
    expect(dateOfPuzzle(1).toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata' })).toBe('22/12/2026');
    expect(puzzleDay(dateOfPuzzle(9).getTime())).toBe(9);
  });
});
