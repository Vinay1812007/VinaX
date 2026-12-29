/** Daily Puzzle results compared with friends (backend/worker/functions/api/puzzle-scores.ts). */
import { call } from './api';

export interface FriendScore {
  handle: string;
  name: string | null;
  picture: string | null;
  /** Tries that day; null: did not solve it; absent: not played yet. */
  tries?: number | null;
  solved7: number;
  played7: number;
}
export const puzzleScores = (language: string, day: number): Promise<{ share: boolean; friends: FriendScore[] }> =>
  call<{ share?: boolean; friends?: FriendScore[] }>(`/puzzle-scores?language=${language}&day=${day}`, { auth: true }).then((r) => ({ share: r?.share === true, friends: Array.isArray(r?.friends) ? r.friends : [] }));
export const putPuzzleScore = (language: string, day: number, tries: number | null): Promise<unknown> => call('/puzzle-scores', { method: 'POST', body: JSON.stringify({ language, day, tries }), auth: true });
