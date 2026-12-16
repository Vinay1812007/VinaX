import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { checkAnnouncements } from '@/services/announcements';
import { isNativePlatform } from '@/services/native';
import { isAppPath } from '@/utils/appPath';

/** App-only: checks admin announcements on open/resume, shows them as
 *  notifications, and routes taps to the linked page. Renders nothing. */
export function AnnouncementBridge(): null {
  const navigate = useNavigate();
  // Console rebuild — signing in or out re-registers this device's notifications
  // with the new session, so the owner's console reaches signed-in people at once.
  useEffect(() => {
    let off: (() => void) | null = null;
    let gone = false;
    void import('@/services/auth/google')
      .then(({ onAccountChange }) => {
        const stop = onAccountChange(() => {
          if (isNativePlatform()) void import('@/services/push/nativePush').then((m) => m.relinkNativePush()).catch(() => undefined);
          else void import('@/services/push').then((m) => m.relinkPush()).catch(() => undefined);
        });
        if (gone) stop();
        else off = stop;
      })
      .catch(() => undefined);
    return () => {
      gone = true;
      if (off) off();
    };
  }, []);
  useEffect(() => {
    if (!isNativePlatform()) {
      // 11.7.1 — the web half: a browser whose listener already allowed
      // notifications re-sends its subscription (at once if the server never
      // confirmed it, else daily), a few seconds after boot so it never
      // competes with the first screen.
      const timer = window.setTimeout(() => {
        void import('@/services/push').then((m) => m.syncPush()).catch(() => undefined);
      }, 5_000);
      // 1.35 — a tapped notification whose page is already open: the worker
      // hands the link over and the router opens it, so the music plays on.
      const sw = 'serviceWorker' in navigator ? navigator.serviceWorker : null;
      const onMessage = (e: MessageEvent): void => {
        const data = e.data as { type?: string; url?: unknown } | null;
        if (data?.type !== 'OPEN_LINK' || !isAppPath(data.url)) return;
        e.ports[0]?.postMessage('ok');
        navigate(data.url);
      };
      sw?.addEventListener('message', onMessage);
      return () => {
        window.clearTimeout(timer);
        sw?.removeEventListener('message', onMessage);
      };
    }
    const nav = (to: string): void => {
      navigate(to);
    };
    void checkAnnouncements(nav);
    // Android-only, so loaded on demand: it stays out of every browser's first load.
    const push = import('@/services/push/nativePush');
    void push.then((m) => m.registerNativePush(nav)).catch(() => undefined);
    let unmounted = false;
    let remove: (() => void) | null = null;
    void import('@capacitor/app')
      .then(({ App }) =>
        App.addListener('appStateChange', (s) => {
          if (!s.isActive) return;
          void checkAnnouncements(nav);
          void push.then((m) => m.refreshNativePush()).catch(() => undefined);
        }),
      )
      .then((handle) => {
        if (unmounted) void handle.remove();
        else
          remove = () => {
            void handle.remove();
          };
      })
      .catch(() => null);
    return () => {
      unmounted = true;
      if (remove) remove();
    };
  }, [navigate]);
  return null;
}
