/** Which notifications about friends are off (backend/worker/functions/api/friend-alerts.ts). */
import { call } from './api';

export type FriendAlertKind = 'rooms' | 'playlists' | 'followers' | 'parties';
const listOf = (r: { off?: FriendAlertKind[] } | null): FriendAlertKind[] => (Array.isArray(r?.off) ? r.off : []);

export const friendAlertsOff = (): Promise<FriendAlertKind[]> => call<{ off?: FriendAlertKind[] }>('/friend-alerts', { auth: true }).then(listOf);
export const setFriendAlertsOff = (off: FriendAlertKind[]): Promise<FriendAlertKind[]> => call<{ off?: FriendAlertKind[] }>('/friend-alerts', { method: 'PUT', body: JSON.stringify({ off }), auth: true }).then(listOf);
