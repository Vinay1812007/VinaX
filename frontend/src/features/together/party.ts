/**
 * The party moments and the room's lights: what they are called and how long
 * they last. The emoji is what travels (as a reaction), so an app that does
 * not know a moment shows the emoji instead. Must match PARTY_EMOJI and VIBES
 * in backend/worker/functions/api/room.ts (party.test.ts checks it).
 */
export type PartyKind = 'confetti' | 'fireworks' | 'lights' | 'wave' | 'drop';

export interface PartyMoment { kind: PartyKind; e: string; label: string; said: string; ms: number }

export const PARTY: readonly PartyMoment[] = [
  { kind: 'confetti', e: '🎊', label: 'Confetti', said: 'threw confetti', ms: 4200 },
  { kind: 'fireworks', e: '🎆', label: 'Fireworks', said: 'set off fireworks', ms: 5200 },
  { kind: 'lights', e: '💡', label: 'Light show', said: 'started a light show', ms: 6000 },
  { kind: 'wave', e: '👋', label: 'Wave', said: 'started a wave', ms: 3200 },
  { kind: 'drop', e: '🥁', label: '3-2-1 drop', said: 'is counting down', ms: 6600 },
];
export const partyOf = (e: string): PartyMoment | undefined => PARTY.find((p) => p.e === e);

/** After a tap the buttons rest this long; and one moment is never cut short by the next one sooner than this. */
export const PARTY_REST_MS = 2500;

export const VIBES = [
  { id: 'off', label: 'Off' },
  { id: 'disco', label: 'Disco' },
  { id: 'neon', label: 'Neon' },
  { id: 'festival', label: 'Festival' },
  { id: 'romantic', label: 'Romantic' },
  { id: 'chill', label: 'Chill' },
] as const;
