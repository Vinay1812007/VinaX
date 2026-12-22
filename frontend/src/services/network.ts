/**
 * One answer to "is there a connection?" for the whole app (the banner, the
 * player, the download queue), so nobody keeps their own listeners and probes.
 *
 * v5.11.5 — `navigator.onLine === false` is a HINT, not a verdict. Chrome on
 * macOS reports it false with a perfectly working connection whenever a VPN or
 * virtual adapter confuses its interface detection (2026-09-07: the whole app
 * loaded, artwork and queue included, under a "You're offline" banner). So a
 * false reading is verified with a real request before anyone acts on it, and
 * re-verified every few seconds until it clears. `true` is trusted until a
 * song fails to load (`checkConnection`): Wi-Fi with no internet behind it.
 */
const PROBE_URL = '/manifest.webmanifest';
const RECHECK_MS = 15_000;
const PROBE_TIMEOUT_MS = 6_000;

/** True when the network actually answers. HEAD passes straight through the
 *  service worker (it only handles GET), so a cached copy can never fake it;
 *  any HTTP status proves connectivity — only a thrown fetch means offline. */
export async function probeOnline(): Promise<boolean> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), PROBE_TIMEOUT_MS);
  try {
    await fetch(PROBE_URL, { method: 'HEAD', cache: 'no-store', credentials: 'omit', signal: ctrl.signal });
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(t);
  }
}

const hint = (): boolean => typeof navigator === 'undefined' || navigator.onLine !== false;

let online = true;
/** A probe failed and nothing has answered since: act on it, not only show it. */
let confirmed = false;
let timer: ReturnType<typeof setTimeout> | undefined;
let checking: Promise<boolean> | null = null;
const subs = new Set<() => void>();

function settle(next: boolean): void {
  clearTimeout(timer);
  // Only while somebody is here to clear it again.
  confirmed = !next && subs.size > 0;
  // The service worker answers covers from the downloads while this holds (Wi-Fi with no internet looks online to it).
  navigator.serviceWorker?.controller?.postMessage({ type: 'NET', offline: !next });
  const changed = online !== next;
  online = next;
  // Still offline by the real test: keep checking, so it clears itself the
  // moment the network is back even if no 'online' event fires.
  if (!next && subs.size) timer = setTimeout(() => void checkConnection(), RECHECK_MS);
  if (changed) subs.forEach((cb) => cb());
}

/** Ask the network itself. Calls at the same time share one probe. */
export function checkConnection(): Promise<boolean> {
  checking ??= probeOnline()
    .then((ok) => {
      settle(ok);
      return ok;
    })
    .finally(() => {
      checking = null;
    });
  return checking;
}

const onOnline = (): void => settle(true);
const onOffline = (): void => void checkConnection();
const onVisible = (): void => {
  if (document.visibilityState === 'visible' && !hint()) void checkConnection();
};

export function subscribeNetwork(cb: () => void): () => void {
  if (!subs.size) {
    online = hint();
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisible);
    if (!online) void checkConnection();
  }
  subs.add(cb);
  return () => {
    subs.delete(cb);
    if (subs.size) return;
    clearTimeout(timer);
    confirmed = false;
    window.removeEventListener('online', onOnline);
    window.removeEventListener('offline', onOffline);
    document.removeEventListener('visibilitychange', onVisible);
  };
}

export const isOnline = (): boolean => (subs.size ? online : hint());

/** Offline for certain: the player leaves out songs that are not on the device. */
export const isOfflineForSure = (): boolean => confirmed;
