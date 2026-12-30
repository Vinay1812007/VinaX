// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { KEYS } from '@/constants/storage-keys';
import { setLocal } from '@/services/storage/local';
import { partyIntroDue, partyYearOn } from './season';

const day = (y: number, m: number, d: number) => new Date(y, m - 1, d, 12);

describe('the New Year party season', () => {
  it('runs from 26 December to 3 January and names the year that is coming', () => {
    expect([day(2026, 12, 25), day(2026, 12, 26), day(2026, 12, 31), day(2027, 1, 1), day(2027, 1, 3), day(2027, 1, 4), day(2027, 6, 1)].map(partyYearOn)).toEqual([null, 2027, 2027, 2027, 2027, null, null]);
  });
});

describe('the introduction', () => {
  beforeEach(() => {
    localStorage.clear();
    setLocal(KEYS.onboarded, true);
    setLocal(KEYS.account, { session: 's' });
  });
  const eve = day(2026, 12, 30);

  it('is due once a season, on a page that can take it', () => {
    expect(partyIntroDue(eve, '/')).toBe(true);
    expect(partyIntroDue(eve, '/together')).toBe(false);
    expect(partyIntroDue(eve, '/now-playing')).toBe(false);
    expect(partyIntroDue(day(2027, 2, 1), '/')).toBe(false);
    setLocal(KEYS.partyIntro, 2027);
    expect(partyIntroDue(eve, '/')).toBe(false);
    expect(partyIntroDue(day(2027, 12, 30), '/')).toBe(true);
  });

  it('waits for the welcome, a sign-in and the owner’s switch', () => {
    setLocal(KEYS.onboarded, false);
    expect(partyIntroDue(eve, '/')).toBe(false);
    setLocal(KEYS.onboarded, true);
    localStorage.removeItem(KEYS.account);
    expect(partyIntroDue(eve, '/')).toBe(false);
    setLocal(KEYS.account, { session: 's' });
    setLocal(KEYS.featureFlags, { listenTogether: false });
    expect(partyIntroDue(eve, '/')).toBe(false);
  });

  it('lets New Year’s Day greet first', () => {
    const first = day(2027, 1, 1);
    expect(partyIntroDue(first, '/')).toBe(false);
    setLocal(KEYS.greetingSeen, 'new-year-2027');
    expect(partyIntroDue(first, '/')).toBe(true);
  });
});
