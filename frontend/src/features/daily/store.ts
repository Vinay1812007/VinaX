import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { KEYS } from '@/constants/storage-keys';
import { guardedLocalStorage } from '@/services/storage/local';
import { TRIES, outcomeOf, type Guess, type PuzzleLanguage } from './puzzle';

/** One language's record on this device. */
export interface PuzzleRecord {
  /** The day `guesses` belong to. */
  day: number;
  guesses: Guess[];
  played: number;
  won: number;
  streak: number;
  best: number;
  /** The last day that was won: the streak goes on from there only. */
  lastWon: number;
  /** Wins by number of tries, first try first. */
  spread: number[];
}
export const NEW_RECORD: PuzzleRecord = { day: 0, guesses: [], played: 0, won: 0, streak: 0, best: 0, lastWon: 0, spread: Array.from({ length: TRIES }, () => 0) };

/** A record after one more try on `day`. A finished day takes no more. */
export function withGuess(record: PuzzleRecord, day: number, guess: Guess): PuzzleRecord {
  const before = record.day === day ? record.guesses : [];
  if (outcomeOf(before) !== 'playing') return record;
  const guesses = [...before, guess];
  const next = { ...record, day, guesses };
  const outcome = outcomeOf(guesses);
  if (outcome === 'playing') return next;
  if (outcome === 'lost') return { ...next, played: record.played + 1, streak: 0 };
  const streak = record.lastWon === day - 1 ? record.streak + 1 : 1;
  return { ...next, played: record.played + 1, won: record.won + 1, streak, best: Math.max(record.best, streak), lastWon: day, spread: record.spread.map((n, i) => (i === guesses.length - 1 ? n + 1 : n)) };
}

/** The streak as it stands on `day`: a missed day ends it. */
export const streakOn = (r: PuzzleRecord, day: number): number => (r.lastWon >= day - 1 ? r.streak : 0);

/** Tries at days gone by, by language and day: played for fun, they count in no record or streak. */
export type PastDays = Partial<Record<PuzzleLanguage, Record<number, Guess[]>>>;

/** A day's tries, wherever they are kept: today's in the record, an earlier day's in `past`. */
export function triesOn(state: Pick<PuzzleState, 'records' | 'past'>, l: PuzzleLanguage, day: number): Guess[] {
  const kept = state.past[l]?.[day];
  if (kept) return kept;
  const r = state.records[l];
  return r?.day === day ? r.guesses : NONE;
}
const NONE: Guess[] = [];

interface PuzzleState {
  language: PuzzleLanguage | null;
  records: Partial<Record<PuzzleLanguage, PuzzleRecord>>;
  past: PastDays;
  setLanguage(l: PuzzleLanguage): void;
  guess(l: PuzzleLanguage, day: number, g: Guess): void;
  /** One more try at a day gone by. */
  guessPast(l: PuzzleLanguage, day: number, g: Guess): void;
}

export const usePuzzleStore = create<PuzzleState>()(
  persist(
    (set, get) => ({
      language: null,
      records: {},
      past: {},
      setLanguage: (language) => set({ language }),
      guess: (l, day, g) => {
        const { records, past } = get();
        const old = records[l];
        set({
          records: { ...records, [l]: withGuess(old ?? NEW_RECORD, day, g) },
          // The day before makes room for this one: its tries move to the days gone by.
          ...(old?.guesses.length && old.day < day && !past[l]?.[old.day] ? { past: { ...past, [l]: { ...past[l], [old.day]: old.guesses } } } : {}),
        });
      },
      guessPast: (l, day, g) => {
        const before = triesOn(get(), l, day);
        if (outcomeOf(before) !== 'playing') return;
        const { past } = get();
        set({ past: { ...past, [l]: { ...past[l], [day]: [...before, g] } } });
      },
    }),
    { name: KEYS.dailyPuzzle, storage: createJSONStorage(() => guardedLocalStorage), partialize: (s) => ({ language: s.language, records: s.records, past: s.past }) },
  ),
);
