import type { RecapArtist } from './recap';

/**
 * The top artists' year as a race: their plays added up month by month, and
 * who is ahead at the end of each. Lanes are numbered by final place, so
 * `artists[0]` finishes in place 0.
 */
export interface RaceTable {
  count: number;
  /** The winner's plays at the finish. */
  most: number;
  /** The month the first column of `totals` ends in, 0–11. */
  start: number;
  /** [step][artist]: plays by the end of each month; step 0 is the starting line. */
  totals: number[][];
  /** [step][artist]: 0 is in front. */
  places: number[][];
}

const MIN_RUNNERS = 3;

/** Null when there is nothing to race: fewer than three artists, or a single month. */
export function raceOf(artists: readonly RecapArtist[]): RaceTable | null {
  if (artists.length < MIN_RUNNERS) return null;
  const busy = Array.from({ length: 12 }, (_, m) => m).filter((m) => artists.some((a) => a.months[m] > 0));
  if (busy.length < 2) return null;
  const [start, end] = [busy[0], busy[busy.length - 1]];
  const totals = [artists.map(() => 0)];
  for (let m = start; m <= end; m += 1) totals.push(artists.map((a, i) => totals[totals.length - 1][i] + a.months[m]));
  const places = totals.map((row) => {
    const order = row.map((_, i) => i).sort((a, b) => row[b] - row[a] || a - b);
    return row.map((_, i) => order.indexOf(i));
  });
  // Nobody leads at the start: they line up as January left them.
  places[0] = places[1];
  return { count: artists.length, most: Math.max(1, artists[0].plays), start, totals, places };
}

/** Two runners change over in the middle third of a month, so their names are only briefly on top of each other. */
const ease = (k: number): number => {
  const x = Math.min(1, Math.max(0, (k - 1 / 3) * 3));
  return x * x * (3 - 2 * x);
};

/** The race at `t` (0 → 1). `places` run between whole numbers while two runners change over. */
export function raceAt(race: RaceTable, t: number): { month: number; plays: number[]; places: number[] } {
  const steps = race.totals.length - 1;
  const at = Math.min(1, Math.max(0, t)) * steps;
  const from = Math.min(steps - 1, Math.floor(at));
  const k = at - from;
  const mix = (rows: number[][], share: number) => rows[from].map((v, i) => v + (rows[from + 1][i] - v) * share);
  return { month: race.start + from, plays: mix(race.totals, k), places: mix(race.places, ease(k)) };
}
