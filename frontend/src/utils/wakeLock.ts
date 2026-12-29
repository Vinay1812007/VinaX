/**
 * Screen Wake Lock — keeps the display on while something needs it (the
 * full-screen player, Karaoke, Disco lights, Drive Mode).
 *
 * The browser drops the lock whenever the page is hidden (another tab,
 * another app, the screen locked by hand) and may drop it on its own, so
 * asking once is not enough: until 1.42 the dropped lock was still remembered
 * as held and never asked for again, and the screen slept after the first
 * visit to another app. Now every holder is counted, and while anyone holds:
 *   - the lock is asked for again when the page is back in view, and when the
 *     browser lets go of it while the page is still showing;
 *   - a refusal (battery saver, or a browser that wants a tap first) is tried
 *     again on the next tap or key, and every RETRY_MS;
 *   - a lock that arrives after the last holder left is given straight back.
 *
 * No stand-in where the API is missing (iPhone before iOS 16.4, home-screen
 * apps before iOS 18.4, Firefox before 126): the known trick, a hidden looping
 * video, fights the song for the phone's one audio session. `state` says so
 * and the page tells the listener.
 */
interface WakeLockSentinelLike {
  released?: boolean;
  release(): Promise<void>;
  addEventListener?(type: 'release', fn: () => void): void;
}
type WakeLockNavigator = Navigator & { wakeLock?: { request(type: 'screen'): Promise<WakeLockSentinelLike> } };

/** `off`: nobody holds it (or the page is hidden) · `on`: held · `refused`: asked, not given · `unsupported`: no such API here. */
export type WakeLockState = 'off' | 'on' | 'refused' | 'unsupported';

/** How long after a refusal or a drop to ask again. */
export const RETRY_MS = 15_000;

let holders = 0;
let sentinel: WakeLockSentinelLike | null = null;
let asking = false;
let retry: ReturnType<typeof setTimeout> | null = null;
let state: WakeLockState = 'off';
const listeners = new Set<() => void>();

const visible = (): boolean => document.visibilityState !== 'hidden';
function setState(next: WakeLockState): void {
  if (next === state) return;
  state = next;
  for (const fn of listeners) fn();
}
const cancelRetry = (): void => {
  if (retry != null) clearTimeout(retry);
  retry = null;
};
const retryLater = (): void => {
  cancelRetry();
  retry = setTimeout(() => {
    retry = null;
    void ask();
  }, RETRY_MS);
};

async function ask(): Promise<void> {
  if (!holders || asking || !visible() || (sentinel && !sentinel.released)) return;
  const api = (navigator as WakeLockNavigator).wakeLock;
  if (!api) {
    setState('unsupported');
    return;
  }
  asking = true;
  let got: WakeLockSentinelLike | null = null;
  try {
    got = await api.request('screen');
  } catch {
    /* refused: tried again below */
  }
  asking = false;
  if (!holders) {
    void got?.release().catch(() => undefined);
    return;
  }
  if (!got || got.released) {
    // Hidden while it was being asked for: coming back into view asks again.
    if (!visible()) return;
    setState('refused');
    retryLater();
    return;
  }
  cancelRetry();
  sentinel = got;
  setState('on');
  got.addEventListener?.('release', () => {
    if (sentinel !== got) return;
    sentinel = null;
    setState('off');
    if (holders && visible()) retryLater();
  });
}

const onVisible = (): void => {
  if (visible()) void ask();
};
const onTouch = (): void => {
  if (!sentinel) void ask();
};

/** Hold the screen awake until the returned function is called. Any number may hold at once. */
export function holdScreenAwake(): () => void {
  holders += 1;
  if (holders === 1) {
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('pageshow', onVisible);
    document.addEventListener('pointerup', onTouch, true);
    document.addEventListener('keydown', onTouch, true);
  }
  void ask();
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    holders -= 1;
    if (holders) return;
    document.removeEventListener('visibilitychange', onVisible);
    window.removeEventListener('pageshow', onVisible);
    document.removeEventListener('pointerup', onTouch, true);
    document.removeEventListener('keydown', onTouch, true);
    cancelRetry();
    const s = sentinel;
    sentinel = null;
    void s?.release().catch(() => undefined);
    setState('off');
  };
}

export const wakeLockState = (): WakeLockState => state;
export function onWakeLockState(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
