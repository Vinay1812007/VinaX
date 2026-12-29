import { describe, expect, it } from 'vitest';
import { partyCalendar, partyIn, type Party } from './party';
import { localInput, nextEvening } from '@/features/together/PartyPlans';

const party: Party = { id: 'abc123def456', title: 'Old songs, new year; all of us', startsAt: '2027-01-01T14:30:00.000Z', host: 'Asha', picture: null, guests: 2, mine: false, going: false, cancelled: false, code: null };

describe('a planned party', () => {
  it('says how far off it is', () => {
    const at = (ms: number): string => partyIn(party.startsAt, Date.parse(party.startsAt) - ms);
    expect([at(-5000), at(60_000), at(25 * 60_000), at(3 * 3_600_000), at(72 * 3_600_000)]).toEqual(['now', 'in 1 minute', 'in 25 minutes', 'in 3 hours', 'in 3 days']);
  });

  it('makes a calendar file with the text escaped', () => {
    const ics = partyCalendar(party, 'https://www.vinaxmusic.online/party/abc123def456', Date.parse('2026-12-29T00:00:00Z'));
    expect(ics).toContain('DTSTART:20270101T143000Z\r\nDTEND:20270101T163000Z');
    expect(ics).toContain('SUMMARY:Old songs\\, new year\\; all of us');
    expect(ics.split('\r\n').filter((l) => l.startsWith('BEGIN:')).length).toBe(3);
  });

  it('offers the next evening, in local time', () => {
    expect(localInput(nextEvening(new Date(2026, 11, 29, 10, 0)))).toBe('2026-12-29T20:00');
    expect(localInput(nextEvening(new Date(2026, 11, 31, 19, 30)))).toBe('2027-01-01T20:00');
  });
});
