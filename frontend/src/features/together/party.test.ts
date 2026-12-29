// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PARTY, VIBES } from './party';
import { fitWithin } from './photo';
import { chatRows, useRoom } from './room';

const server = readFileSync(join(__dirname, '../../../../backend/worker/functions/api/room.ts'), 'utf8');
const list = (name: string): string[] => [...(new RegExp(`${name}: readonly string\\[\\] = \\[([^\\]]*)\\]`).exec(server)?.[1] ?? '').matchAll(/'([^']+)'/g)].map((m) => m[1]);

describe('the party', () => {
  beforeEach(() => { vi.useFakeTimers(); useRoom.getState().reset(); });
  afterEach(() => vi.useRealTimers());

  it('speaks the same moments and lights as the server', () => {
    expect(PARTY.map((p) => p.e)).toEqual(list('PARTY_EMOJI'));
    expect(VIBES.map((v) => v.id)).toEqual(list('VIBES'));
  });
  it('shows one moment at a time and takes it away when it is over', () => {
    const { moment } = useRoom.getState();
    expect(moment('🎊', 'Asha')).toBe(true);
    expect(useRoom.getState().party).toMatchObject({ kind: 'confetti', by: 'Asha' });
    // Someone tapping again and again does not restart it.
    expect(moment('🎆')).toBe(false);
    expect(moment('🔥')).toBe(false);
    vi.advanceTimersByTime(3000);
    expect(moment('🎆')).toBe(true);
    vi.advanceTimersByTime(6000);
    expect(useRoom.getState().party).toBeNull();
  });
});

describe('photos in the chat', () => {
  it('draws a photo at a chat’s size and never larger than it is', () => {
    expect(fitWithin(4000, 3000)).toEqual({ w: 1280, h: 960 });
    expect(fitWithin(3000, 4000)).toEqual({ w: 960, h: 1280 });
    expect(fitWithin(300, 200)).toEqual({ w: 300, h: 200 });
    expect(fitWithin(10000, 2)).toEqual({ w: 1280, h: 1 });
  });
  it('is this phone’s own copy until the room lists it, then the room’s', () => {
    const local = { data: 'x', src: 'data:image/jpeg;base64,x', w: 4, h: 3 };
    const photo = { id: 'a'.repeat(24), w: 4, h: 3 };
    const mine = { id: 'line00000001', by: 'Me', text: 'Photo', at: 1, mine: true, state: 'sending' as const, local };
    expect(chatRows([], [mine], new Set(['line00000001']))).toMatchObject([{ local, mine: true, state: 'sending' }]);
    expect(chatRows([{ by: 'Me', text: 'Photo', at: '2026-12-29T10:00:00Z', id: 'line00000001', photo }], [mine], new Set(['line00000001']))).toMatchObject([{ photo, mine: true, state: 'sent' }]);
  });
});
