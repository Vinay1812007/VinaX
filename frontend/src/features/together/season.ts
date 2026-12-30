import { KEYS } from '@/constants/storage-keys';
import { flagOn, type FeatureFlags } from '@/features/flags';
import { canGreetOn, occasionOn } from '@/features/greetings/occasions';
import { getLocal } from '@/services/storage/local';

/**
 * The New Year party season: Listen Together is offered as a party for the
 * year that is coming, 26 December to 3 January by the device's own date.
 * `?party=2027` opens the season and its introduction on any day, until the
 * page is reloaded without it.
 */
const FROM_DECEMBER = 26;
const TO_JANUARY = 3;

export function partyYearOn(now: Date): number | null {
  const [y, m, d] = [now.getFullYear(), now.getMonth(), now.getDate()];
  if (m === 11 && d >= FROM_DECEMBER) return y + 1;
  return m === 0 && d <= TO_JANUARY ? y : null;
}

const asked = typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('party');
const PREVIEW = asked && /^20\d\d$/.test(asked) ? Number(asked) : null;

/** The year being welcomed, or null outside the season. */
export const partyYear = (): number | null => PREVIEW ?? partyYearOn(new Date());

/**
 * Whether this start opens on the introduction: once a season per device, for
 * someone signed in and past the welcome, and never on a page that needs the
 * whole window. On New Year's Day the 3D greeting goes first, and the
 * introduction waits for the next start.
 */
export function partyIntroDue(now: Date, pathname: string): boolean {
  if (PREVIEW) return true;
  const year = partyYearOn(now);
  if (!year || navigator.webdriver || !canGreetOn(pathname)) return false;
  if (!getLocal<boolean>(KEYS.onboarded, false) || !getLocal<unknown>(KEYS.account, null)) return false;
  if (getLocal<number | null>(KEYS.partyIntro, null) === year) return false;
  if (!flagOn(getLocal<FeatureFlags>(KEYS.featureFlags, {}), 'listenTogether')) return false;
  const day = occasionOn(now);
  return !day || getLocal<string | null>(KEYS.greetingSeen, null) === day.key;
}

/** Decided once, as the app starts: What's New reads it too, and gives way. */
export const PARTY_INTRO_DUE = typeof window !== 'undefined' && partyIntroDue(new Date(), window.location.pathname);
