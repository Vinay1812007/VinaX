import type { HistoryEntry } from '@/types';

/**
 * VinaX Recap — when it is offered, and for which year. Kept apart from
 * ./recap.ts (the full computation) so Home's card stays a few hundred bytes:
 * Home imports only this file; the recap itself is a lazy page.
 *
 *   season — 1 December to 15 January, the weeks people look back on a year.
 *   year   — the year being looked back on: in January that is last year.
 */
export const RECAP_MIN_PLAYS = 20;
/** The first year the recap may be opened for (older addresses go to the current one). */
export const RECAP_FIRST_YEAR = 2020;
const SEASON_LAST_JAN_DAY = 15;

/** Local-time start (inclusive) and end (exclusive) of a calendar year. */
export function yearBounds(year: number): { from: number; to: number } {
  return { from: new Date(year, 0, 1).getTime(), to: new Date(year + 1, 0, 1).getTime() };
}

/** The year a recap opened today looks back on: January still belongs to last year. */
export function recapYearFor(now = Date.now()): number {
  const d = new Date(now);
  return d.getMonth() === 0 ? d.getFullYear() - 1 : d.getFullYear();
}

/** 1 December – 15 January (local time). */
export function isRecapSeason(now = Date.now()): boolean {
  const d = new Date(now);
  return d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() <= SEASON_LAST_JAN_DAY);
}

/** Has `year` ended by `now`? Before that the recap says "so far". */
export function yearIsOver(year: number, now = Date.now()): boolean {
  return now >= yearBounds(year).to;
}

/** A year the recap can be opened for: a whole number from RECAP_FIRST_YEAR to this year. */
export function validRecapYear(raw: string | undefined, now = Date.now()): number | null {
  if (!raw || !/^\d{4}$/.test(raw)) return null;
  const year = Number(raw);
  return year >= RECAP_FIRST_YEAR && year <= new Date(now).getFullYear() ? year : null;
}

export function playsInYear(entries: readonly HistoryEntry[], year: number): number {
  const { from, to } = yearBounds(year);
  let n = 0;
  for (const e of entries) if (e?.song?.id && typeof e.ts === 'number' && e.ts >= from && e.ts < to) n += 1;
  return n;
}

/**
 * Home shows the recap card in season, for a year with enough plays, until the
 * listener hides it for that year. `plays` comes from History (the newest 150
 * plays): when History is full and none of it reaches back into the year (a
 * heavy January), the older plays were cut, so the card still shows and the
 * recap page reads the longer on-device log.
 */
export function showRecapCard(o: { now: number; history: readonly HistoryEntry[]; dismissedYear: number | null; historyFull: boolean }): number | null {
  if (!isRecapSeason(o.now)) return null;
  const year = recapYearFor(o.now);
  if (o.dismissedYear === year) return null;
  const plays = playsInYear(o.history, year);
  if (plays >= RECAP_MIN_PLAYS) return year;
  const oldest = o.history.reduce((min, e) => (typeof e?.ts === 'number' && e.ts < min ? e.ts : min), Infinity);
  return o.historyFull && oldest >= yearBounds(year).to ? year : null;
}
