/**
 * Daily Puzzle: guess the day's song from its first seconds, in six tries.
 * The same song for everybody, one per language, new at midnight India time.
 *
 * No server and no AI: the songs are lists made by scripts/daily-pool.mjs, and
 * day n is entry n, so every phone agrees without asking anyone. The rules
 * here are pure; the page is pages/DailyPuzzlePage.tsx.
 */
export const PUZZLE_LANGUAGES = ['telugu', 'hindi', 'tamil', 'kannada', 'malayalam'] as const;
export type PuzzleLanguage = (typeof PUZZLE_LANGUAGES)[number];
export const isPuzzleLanguage = (x: unknown): x is PuzzleLanguage => (PUZZLE_LANGUAGES as readonly unknown[]).includes(x);

/** Seconds of the song each try may hear. */
export const CLIPS = [2, 4, 7, 11, 16, 30] as const;
export const TRIES = CLIPS.length;

export interface PuzzleSong {
  id: string;
  title: string;
  film: string;
  artists: string[];
  /** Seconds of silence to pass over at the start. */
  start: number;
}
type Row = [id: string, title: string, film: string, artists: string[], start: number];

/** Day 1 is 22 December 2026. India has one time zone and no summer time, so a day is always 24 hours. */
const DAY_MS = 86_400_000;
const FIRST_DAY = Date.UTC(2026, 11, 22) - 5.5 * 3_600_000;
export const puzzleDay = (now = Date.now()): number => Math.max(1, Math.floor((now - FIRST_DAY) / DAY_MS) + 1);
/** The moment a day's puzzle came out. */
export const dateOfPuzzle = (day: number): Date => new Date(FIRST_DAY + (day - 1) * DAY_MS);
export const msToNextPuzzle = (now = Date.now()): number => FIRST_DAY + puzzleDay(now) * DAY_MS - now;

const POOLS: Record<PuzzleLanguage, () => Promise<{ default: unknown }>> = {
  telugu: () => import('./pool/telugu.json'),
  hindi: () => import('./pool/hindi.json'),
  tamil: () => import('./pool/tamil.json'),
  kannada: () => import('./pool/kannada.json'),
  malayalam: () => import('./pool/malayalam.json'),
};
export async function loadPool(language: PuzzleLanguage): Promise<PuzzleSong[]> {
  const rows = (await POOLS[language]()).default as Row[];
  return rows.map(([id, title, film, artists, start]) => ({ id, title, film, artists, start }));
}
export const songForDay = (pool: readonly PuzzleSong[], day: number): PuzzleSong => pool[(day - 1) % pool.length];

/** How close a try was. */
export type Mark = 'right' | 'film' | 'artist' | 'wrong' | 'skipped';
export interface Guess {
  /** The song picked; null when the try was skipped. */
  id: string | null;
  mark: Mark;
}

const fold = (s: string): string => s.normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

export function judge(guess: PuzzleSong | null, answer: PuzzleSong): Mark {
  if (!guess) return 'skipped';
  if (guess.id === answer.id) return 'right';
  if (guess.film && fold(guess.film) === fold(answer.film)) return 'film';
  const theirs = new Set(answer.artists.map(fold));
  return guess.artists.some((a) => theirs.has(fold(a))) ? 'artist' : 'wrong';
}

export type Outcome = 'playing' | 'won' | 'lost';
export function outcomeOf(guesses: readonly Guess[]): Outcome {
  if (guesses.some((g) => g.mark === 'right')) return 'won';
  return guesses.length >= TRIES ? 'lost' : 'playing';
}

/** Extra help once tries are used up: a singer or composer after three, the title's first letter after four, the film after five. */
export function cluesFor(answer: PuzzleSong, used: number): string[] {
  const out: string[] = [];
  if (used >= 3 && answer.artists.length) out.push(`Artist: ${answer.artists[0]}`);
  if (used >= 4) out.push(`Starts with “${[...answer.title][0].toUpperCase()}”`);
  // A title song would give itself away.
  if (used >= 5 && answer.film && !fold(answer.title).includes(fold(answer.film)) && !fold(answer.film).includes(fold(answer.title))) out.push(`Film or album: ${answer.film}`);
  return out;
}

/** Songs of the list that match what was typed: by the start of any word in the title first, then the film, then the artists. */
export function suggest(pool: readonly PuzzleSong[], query: string, limit = 6): PuzzleSong[] {
  const words = query.normalize('NFKD').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (!words.length) return [];
  const starts = (text: string): boolean => {
    const have = text.normalize('NFKD').toLowerCase().split(/[^\p{L}\p{N}]+/u);
    return words.every((w) => have.some((h) => h.startsWith(w)));
  };
  const joined = fold(query);
  const rank = (s: PuzzleSong): number => {
    if (fold(s.title).startsWith(joined)) return 0;
    if (starts(s.title)) return 1;
    if (starts(`${s.title} ${s.film}`)) return 2;
    return starts(`${s.title} ${s.film} ${s.artists.join(' ')}`) ? 3 : 9;
  };
  return pool.map((s) => ({ s, r: rank(s) })).filter((x) => x.r < 9).sort((a, b) => a.r - b.r || a.s.title.localeCompare(b.s.title)).slice(0, limit).map((x) => x.s);
}

const SQUARE: Record<Mark, string> = { right: '🟩', film: '🟨', artist: '🟦', wrong: '⬛', skipped: '⬜' };

/** What is shared: the squares, never the song. */
export function shareText(o: { day: number; label: string; language: PuzzleLanguage; guesses: readonly Guess[]; streak: number }): string {
  const score = outcomeOf(o.guesses) === 'won' ? o.guesses.length : 'X';
  return [
    `VinaX Daily Puzzle #${o.day} · ${o.label} ${score}/${TRIES}`,
    `🔊 ${o.guesses.map((g) => SQUARE[g.mark]).join('')}${o.streak > 1 ? ` 🔥${o.streak}` : ''}`,
    `Guess today’s song: https://www.vinaxmusic.online/daily?lang=${o.language}`,
  ].join('\n');
}
