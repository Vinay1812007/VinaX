import { describe, expect, it } from 'vitest';
import { canGreetOn, makerAge, msToMidnight, occasionOn, ordinal, previewOccasion } from './occasions';

describe('greeting days', () => {
  it('finds Christmas, New Year and the birthday, on the day and only then', () => {
    expect(occasionOn(new Date(2026, 11, 25, 0, 0))).toEqual({ id: 'christmas', year: 2026, key: 'christmas-2026' });
    expect(occasionOn(new Date(2026, 11, 25, 23, 59))?.id).toBe('christmas');
    expect(occasionOn(new Date(2027, 0, 1))?.key).toBe('new-year-2027');
    expect(occasionOn(new Date(2027, 0, 18, 12))?.key).toBe('birthday-2027');
    for (const d of [new Date(2026, 11, 24, 23, 59), new Date(2026, 11, 26), new Date(2026, 11, 31, 23, 59), new Date(2027, 0, 2), new Date(2027, 0, 17), new Date(2027, 1, 18)]) {
      expect(occasionOn(d), d.toString()).toBeNull();
    }
  });

  it('18 January 2027 is the 20th birthday, and later ones count on', () => {
    expect(makerAge(2027)).toBe(20);
    expect([20, 21, 22, 23, 24, 11, 12, 13, 101, 111].map(ordinal)).toEqual(['20th', '21st', '22nd', '23rd', '24th', '11th', '12th', '13th', '101st', '111th']);
  });

  it('a preview shows the next one, today included', () => {
    expect(previewOccasion('?wish=christmas', new Date(2026, 11, 23))?.year).toBe(2026);
    expect(previewOccasion('?wish=christmas', new Date(2026, 11, 25, 20))?.year).toBe(2026);
    expect(previewOccasion('?wish=christmas', new Date(2026, 11, 26))?.year).toBe(2027);
    expect(previewOccasion('?wish=birthday&x=1', new Date(2026, 11, 23))?.key).toBe('birthday-2027');
    expect(previewOccasion('?wish=easter', new Date(2026, 11, 23))).toBeNull();
    expect(previewOccasion('', new Date(2026, 11, 25))).toBeNull();
  });

  it('counts down to the next local midnight', () => {
    expect(msToMidnight(new Date(2026, 11, 31, 23, 59, 30))).toBe(30_000);
  });

  it('leaves the player, driving and full-screen pages alone', () => {
    for (const p of ['/now-playing', '/drive', '/karaoke', '/flow', '/vinaxai/c/1', '/together', '/recap/2026']) expect(canGreetOn(p), p).toBe(false);
    for (const p of ['/', '/search/love', '/library', '/song/1', '/flowers']) expect(canGreetOn(p), p).toBe(true);
  });
});
