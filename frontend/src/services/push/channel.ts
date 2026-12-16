/**
 * 13.7.3 — the Android channel every VinaX push uses. The server names it in
 * each message and the manifest names it as FCM's default
 * (backend _lib/fcm.ts FCM_CHANNEL_ID, scripts/patch-android.js). Created on
 * every start (Android keeps the first settings, so this is idempotent);
 * importance 4 = high, so a pick pops up instead of sitting silently in the tray.
 */
export const PUSH_CHANNEL = {
  id: 'vinax_picks',
  name: 'Song picks & news',
  description: 'Your daily song picks and messages from VinaX',
  importance: 4,
  visibility: 1,
  vibration: true,
  lights: true,
} as const;
