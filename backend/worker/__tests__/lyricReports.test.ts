import { describe, expect, it } from 'vitest';
import { groupLyricReports } from '../functions/api/admin/analytics';

const row = (message: string, listener_id: string | null, at: string) => ({ message, listener_id, at });

describe('wrong lyrics reports', () => {
  it('counts them per song, with what people said and how many people', () => {
    const out = groupLyricReports([
      row('Lyrics: Wrong song · Naa · Nuvve — Sid [abc_1]', 'a', '2026-12-29T10:00:00Z'),
      row('Lyrics: Out of time · Naa · Nuvve — Sid [abc_1]', 'a', '2026-12-28T10:00:00Z'),
      row('Lyrics: Wrong song · Naa · Nuvve — Sid [abc_1]', 'b', '2026-12-27T10:00:00Z'),
      row('Lyrics: Wrong words · Other — X [zz]', null, '2026-12-29T11:00:00Z'),
      row('Lyrics are great', 'c', '2026-12-29T11:00:00Z'),
    ]);
    expect(out).toEqual([
      { id: 'abc_1', title: 'Naa · Nuvve', artist: 'Sid', reports: 3, people: 2, reasons: { 'Wrong song': 2, 'Out of time': 1 }, lastSeen: '2026-12-29T10:00:00Z' },
      { id: 'zz', title: 'Other', artist: 'X', reports: 1, people: 1, reasons: { 'Wrong words': 1 }, lastSeen: '2026-12-29T11:00:00Z' },
    ]);
  });
});
