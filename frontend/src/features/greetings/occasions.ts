/**
 * The days VinaX greets everyone with a 3D scene: Christmas, New Year and
 * its maker's birthday. Dates are the device's own (New Year is midnight
 * where the listener is).
 */
export type OccasionId = 'christmas' | 'new-year' | 'birthday';

export interface Occasion {
  id: OccasionId;
  /** The year of the day itself. */
  year: number;
  /** One per occasion and year: what "seen" remembers. */
  key: string;
}

/** The admin and developer of VinaX, as the birthday greeting names them. */
export const MAKER = { name: 'SIRIMILLA VINAY', birthYear: 2007 } as const;

/** [month (0 = January), day]. */
const DAYS: Record<OccasionId, readonly [number, number]> = {
  christmas: [11, 25],
  'new-year': [0, 1],
  birthday: [0, 18],
};

const make = (id: OccasionId, year: number): Occasion => ({ id, year, key: `${id}-${year}` });
const ids = Object.keys(DAYS) as OccasionId[];

/** Today's occasion, if today is one. */
export function occasionOn(now: Date): Occasion | null {
  const id = ids.find((k) => DAYS[k][0] === now.getMonth() && DAYS[k][1] === now.getDate());
  return id ? make(id, now.getFullYear()) : null;
}

/** `?wish=christmas|new-year|birthday`: see a greeting on any day, as its next one will be. */
export function previewOccasion(search: string, now: Date): Occasion | null {
  const id = ids.find((k) => k === new URLSearchParams(search).get('wish'));
  if (!id) return null;
  const [month, day] = DAYS[id];
  const passed = new Date(now.getFullYear(), month, day + 1) <= now;
  return make(id, now.getFullYear() + (passed ? 1 : 0));
}

export const makerAge = (year: number): number => year - MAKER.birthYear;

/** 20 → "20th", 21 → "21st". */
export function ordinal(n: number): string {
  const tens = n % 100;
  const suffix = tens > 10 && tens < 14 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
  return `${n}${suffix}`;
}

export function msToMidnight(now: Date): number {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() - now.getTime();
}

/** Screens that own the whole window or need steady hands: the greeting waits for another page. */
const BUSY = /^\/(now-playing|drive|karaoke|flow|disco|recap|together|vinaxai|daily|download|share)(\/|$)/i;
/** Where the day's snow, fireworks or balloons stay out: videos, the road, words to sing. */
const PLAIN = /^\/(drive|karaoke|flow|disco|recap)(\/|$)/i;
export const canDressUp = (pathname: string): boolean => !PLAIN.test(pathname);
export const canGreetOn = (pathname: string): boolean => !BUSY.test(pathname);
