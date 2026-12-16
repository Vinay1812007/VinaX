/** Admin announcements for the Android app. The WebView has no Web Push, so
 *  the app checks on open/resume and shows a local notification instead.
 *  Anonymous by design: a plain GET for the latest broadcast, nothing sent. */
import { KEYS } from '@/constants/storage-keys';
import { PUSH_CHANNEL } from '@/services/push/channel';
import { ensureNotificationPermission, getNotificationPermission, isNativePlatform } from '@/services/native';

const SEEN_KEY = 'vinax.announce-seen.v1';
const OPT_KEY = 'vinax.app-alerts.v1';
const BASE = 'https://www.vinaxmusic.online';

export function appAlertsEnabled(): boolean {
  try {
    return localStorage.getItem(OPT_KEY) !== '0';
  } catch {
    return true;
  }
}

export function setAppAlertsEnabled(on: boolean): void {
  try {
    localStorage.setItem(OPT_KEY, on ? '1' : '0');
  } catch {
    /* ignore */
  }
  if (on) void ensureNotificationPermission(true);
}

// Package D7 — temporary quiet: mute announcement alerts for N days without
// flipping the permanent toggle. Self-expires; no cleanup needed.
const SNOOZE_KEY = 'vinax.alerts-snooze.v1';

export function snoozeAlerts(days = 7): void {
  try {
    localStorage.setItem(SNOOZE_KEY, String(Date.now() + days * 86_400_000));
  } catch {
    /* ignore */
  }
}

export function alertsSnoozedUntil(): number | null {
  try {
    const until = Number(localStorage.getItem(SNOOZE_KEY) ?? 0);
    return until > Date.now() ? until : null;
  } catch {
    return null;
  }
}

interface Announcement {
  title?: string;
  body?: string;
  link?: string;
  ts?: number;
}

let listenerWired = false;

export async function checkAnnouncements(navigate: (to: string) => void): Promise<void> {
  if (!isNativePlatform() || !appAlertsEnabled() || alertsSnoozedUntil() != null) return;
  try {
    // Don't collide with onboarding — the next open will ask instead.
    if (!localStorage.getItem(KEYS.onboarded)) return;
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    if (!listenerWired) {
      listenerWired = true;
      void LocalNotifications.addListener('localNotificationActionPerformed', (e) => {
        const link = (e.notification.extra as { link?: string } | undefined)?.link;
        // Reject protocol-relative "//attacker.com/x" — startsWith('/') alone
        // would accept it and navigate() would send the WebView off-origin.
        if (typeof link === 'string' && /^\/[^/]/.test(link)) navigate(link);
      }).catch(() => undefined);
    }
    // Never asks: the "Allow access" sheet asks at start-up, after saying why.
    if ((await getNotificationPermission()) !== 'granted') return;
    const res = await fetch(`${BASE}/api/announcements`);
    if (!res.ok) return;
    const data = (await res.json()) as { announcement?: Announcement | null };
    const a = data.announcement;
    if (!a || typeof a.ts !== 'number' || !a.title) return;
    const seen = Number(localStorage.getItem(SEEN_KEY) ?? '0');
    if (a.ts <= seen) return;
    localStorage.setItem(SEEN_KEY, String(a.ts));
    // 1.35 — this phone gets announcements as pushes: drawing it here too showed it twice.
    if ((await import('@/services/push/nativePush')).pushReachesPhone()) return;
    // The channel the pushes use (services/push/nativePush.ts): without one Android files it under "Default", silently.
    await LocalNotifications.createChannel({ ...PUSH_CHANNEL }).catch(() => undefined);
    await LocalNotifications.schedule({
      notifications: [
        {
          id: Math.floor(a.ts % 2_000_000_000),
          title: a.title.slice(0, 120),
          body: (a.body ?? '').slice(0, 300),
          // 1.12 — the VinaX mark: white V small icon in the accent colour, the
          // colour logo as the large icon (native-android/res/drawable).
          smallIcon: 'vinax_ic_notify',
          iconColor: '#FFA42E',
          largeIcon: 'vinax_ic_large',
          channelId: PUSH_CHANNEL.id,
          extra: { link: typeof a.link === 'string' ? a.link : '/' },
        },
      ],
    });
  } catch {
    /* announcements are best-effort */
  }
}
