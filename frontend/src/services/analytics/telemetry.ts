import { setCallTraceSink } from '@/services/audio/callTrace';
import { KEYS } from '@/constants/storage-keys';
import { getLocal, setLocal } from '@/services/storage/local';
import { installId } from '@/services/identity/installId';
import { isNativePlatform, platformName } from '@/services/native';
import { onPlaybackEvent } from '@/services/playback/session';
import { usePlayerStore } from '@/store/playerStore';
import { bestImage } from '@/utils/images';
import type { Song } from '@/types';
import { pageReloading } from '@/utils/pageReload';

/**
 * Privacy-bounded usage telemetry. 14.0.3 — on by default, off with one
 * switch (the welcome's pre-ticked box, or Settings → Region & privacy): the
 * owner console's Live, Listeners and Analytics pages read only these events,
 * and with an unticked box almost nobody appeared in them. We send only an
 * anonymous device id, an optional display name, and the current song; coarse
 * geo is added at the edge (never the raw IP). Third-party session insights
 * (sessionInsights.ts) are NOT covered by this: they keep their own opt-in.
 * On web the endpoint is same-origin; the native app posts to the deployed
 * function.
 *
 * 7.2.0 — a `play` is sent when the playback session COUNTS the play (enough
 * of it heard, once per run: services/playback/session.ts), not when a new
 * song id starts: flipping past a song no longer inflates the owner's play
 * counts, and usage analytics count plays by the same rule as the taste
 * profile. Structured events (recommendation telemetry) carry a small `meta`
 * record; the Worker whitelists and clips it.
 */
const ENDPOINT = isNativePlatform()
  ? 'https://www.vinaxmusic.online/api/events'
  : '/api/events';
const PLATFORM = platformName();
const HEARTBEAT_MS = 25_000;
// Schema 16 — while the app is on screen and nothing plays, a `presence`
// every third heartbeat tick (75 s), so the console can count time in the
// app, not only time listening. It rides the heartbeat timer.

/**
 * Schema 16 — how a web listener runs VinaX: a web app added to the home
 * screen ('installed', which iOS Safari also reports) or a browser tab. The
 * server counts the Android / iOS app as 'app' whatever this says. Read per
 * send: installing mid-session changes it.
 */
export const displayMode = (): 'installed' | 'tab' => (window.matchMedia?.('(display-mode: standalone)').matches ? 'installed' : 'tab');
/**
 * 13.7.3 — the version a row reports: on Android the installed APK's version
 * and build (the app loads the live website, so __APP_VERSION__ is the
 * website's build there). Read once at start-up from services/native/version.
 */
let appVersion: string = __APP_VERSION__;


/** Usage sharing: on unless the listener switched it off. */
export function consented(): boolean {
  return getLocal<boolean>(KEYS.analyticsConsent, true) !== false;
}

/**
 * 14.0.3 — the one-time move to on-by-default. Devices that onboarded before
 * this hold `false` from a box they never ticked (unticked by default until
 * now), so that value cannot mean a choice; it is cleared once, and the
 * listener is told, with the switch one tap away. Returns true when it did.
 */
export function applyUsageSharingDefault(): boolean {
  if (getLocal<boolean>(KEYS.usageSharingDefaultOn, false) === true) return false;
  setLocal(KEYS.usageSharingDefaultOn, true);
  if (getLocal<boolean>(KEYS.analyticsConsent, true) !== false) return false;
  setLocal(KEYS.analyticsConsent, true);
  return true;
}

interface EventSong {
  id: string;
  title: string;
  artist: string;
  language: string | null;
  image: string;
}

function toEventSong(song: Song | null | undefined): EventSong | undefined {
  if (!song) return undefined;
  return {
    id: song.id,
    title: song.title,
    artist: song.artists[0]?.name ?? song.subtitle,
    language: song.language,
    image: bestImage(song.images, 200),
  };
}

/** A flat record of numbers, short strings, booleans, nulls, string lists and string maps. */
export type TelemetryMeta = Record<string, string | number | boolean | null | string[] | Record<string, string>>;

/** Largest serialised `meta` the client will send; anything bigger is dropped, never truncated mid-value. */
export const META_MAX_BYTES = 1024;

async function send(type: string, song?: Song | null, extra?: Record<string, unknown>, meta?: TelemetryMeta): Promise<void> {
  if (!consented()) return;
  // 1.4 — a generated song never reaches the usage statistics, so it can never appear in charts or trends.
  if (song?.id.startsWith('gen-')) return;
  if (meta && JSON.stringify(meta).length > META_MAX_BYTES) return;
  try {
    const res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        // Explicit consent signal — the edge rejects requests without it so a
        // forged endpoint hit can't add rows to vinax_events without a real
        // user having opted in first (audit finding H12).
        'x-vinax-consent': 'analytics',
      },
      keepalive: true,
      body: JSON.stringify({
        deviceId: installId(),
        // H-SRV-6 loop closure: echo the HMAC-signed id the server issued on
        // first contact. Without it the server derives an ip+ua id on EVERY
        // post, so one listener appeared as a fresh "user" after every
        // network/IP change (the admin duplicate-rows bug).
        signed_device_id: getLocal<string>(KEYS.signedDeviceId, '') || undefined,
        name: getLocal<string>(KEYS.userName, '') || undefined,
        type,
        platform: PLATFORM,
        appVersion,
        display: displayMode(),
        song: toEventSong(song),
        ...(extra ?? {}),
        ...(meta ? { meta } : {}),
      }),
    });
    // First contact: the server answers 200 + { signed_device_id_next } once;
    // store it so every later post keeps the same stable identity.
    if (res.status === 200) {
      const j = (await res.json().catch(() => null)) as { signed_device_id_next?: string } | null;
      if (j?.signed_device_id_next) {
        setLocal(KEYS.signedDeviceId, j.signed_device_id_next);
        // A signed-in listener's device just got its id: link it to the account now (one console row).
        if (getLocal<unknown>(KEYS.account, null)) void import('@/services/auth/google').then((m) => m.relinkDevice()).catch(() => undefined);
      }
    }
  } catch {
    /* analytics is best-effort and must never affect playback */
  }
}

/**
 * A structured event with no song attached: only the fields every event
 * already carries (device ids, optional name, platform, app version) plus
 * `meta`. Consent-gated like everything else here.
 */
export function trackStructured(type: string, meta: TelemetryMeta): Promise<void> {
  return send(type, null, undefined, meta);
}

let errorCount = 0;
const seenErrors = new Set<string>();

/** Report an app error to Technical Monitoring (throttled + deduped). */
/** A song had no lyrics from any source — feeds lyric-coverage in Technical Monitoring. */
export function reportLyricMiss(song: Song): void {
  void send('lyric-miss', song);
}

/**
 * `song` (optional): the song the error is about — the engine passes the
 * song that failed to play, so the console's Songs With Problems can list it.
 * It rides the event's song fields, never the message, so App Errors still
 * groups by message; the same message for another song is its own report.
 */
export function reportError(kind: string, message: unknown, song?: Song | null): void {
  // The app is reloading itself (a missing chunk after a deploy): what breaks
  // on the way out is not a bug.
  if (pageReloading()) return;
  const msg = String(message ?? '').slice(0, 300);
  // A generated song never reaches the statistics: report the error without it.
  const about = song && !song.id.startsWith('gen-') ? song : null;
  const key = kind + '|' + msg + '|' + (about?.id ?? '');
  if (errorCount >= 25 || seenErrors.has(key)) return;
  seenErrors.add(key);
  errorCount += 1;
  void send('error', about, { errorKind: kind, message: msg });
}

function currentSong(): Song | null {
  const s = usePlayerStore.getState();
  return s.queue[s.index] ?? null;
}

/** Called from onboarding right after the listener enters name + consent. */
export function registerUser(): void {
  void send('register', currentSong());
}

let started = false;
let telemetryUnsubscribe: (() => void) | null = null;
let playbackUnsubscribe: (() => void) | null = null;
let telemetryInterval: number | null = null;

/**
 * Idempotent teardown for tests / Fast Refresh (audit finding M6). Without
 * this, a hot-reload cycle that clears the module-level `started` guard
 * would leak the store subscription and the 25 s heartbeat interval on
 * every remount.
 */
export function disposeTelemetry(): void {
  telemetryUnsubscribe?.();
  telemetryUnsubscribe = null;
  playbackUnsubscribe?.();
  playbackUnsubscribe = null;
  if (telemetryInterval != null) {
    clearInterval(telemetryInterval);
    telemetryInterval = null;
  }
  started = false;
}

export function initTelemetry(): void {
  if (started) return;
  started = true;
  // 1.35.6 — the song around a phone call, one line per call (callTrace.ts).
  setCallTraceSink((line) => void send('call-trace', null, { message: line }));

  let lastPlaying = false;

  // Presence ping so a brand-new listener appears in Live immediately. On
  // Android it waits for the installed version (a few ms) so the row is right.
  if (isNativePlatform()) {
    void import('@/services/native/version')
      .then((m) => m.resolveAppVersion())
      .then((v) => {
        appVersion = v;
      })
      .catch(() => undefined)
      .then(() => send('open'));
  }
  else void send('open');

  // 13.7.3 — back in the foreground: check in at once. A backgrounded Android
  // WebView throttles timers, so the 25 s heartbeat can lapse while the phone
  // is locked; without this the listener stayed missing from Live (and their
  // session from the console) until the next play.
  let lastPresence = 0;
  const presence = (): void => {
    if (document.visibilityState !== 'visible' || Date.now() - lastPresence < 15_000) return;
    lastPresence = Date.now();
    const s = usePlayerStore.getState();
    const song = s.queue[s.index] ?? null;
    void send(s.isPlaying && song ? 'heartbeat' : 'open', s.isPlaying ? song : null);
  };
  document.addEventListener('visibilitychange', presence);
  if (isNativePlatform()) {
    void import('@capacitor/app')
      .then(({ App }) => App.addListener('resume', presence))
      .catch(() => undefined);
  }

  // Field Web Vitals (LCP / INP / CLS) → Technical Monitoring. Loaded post-idle
  // as its own chunk so measuring never affects the metric being measured, and
  // gated by the same consent as every other event.
  const startVitals = (): void => {
    void import('web-vitals')
      .then(({ onLCP, onINP, onCLS }) => {
        const report = (m: { name: string; value: number; rating: string }): void => {
          const value = m.name === 'CLS' ? m.value.toFixed(3) : `${Math.round(m.value)}ms`;
          void send('vital', null, {
            errorKind: m.name,
            message: `${value} ${m.rating} ${window.location.pathname}`,
          });
        };
        onLCP(report);
        onINP(report);
        onCLS(report);
      })
      .catch(() => undefined);
  };
  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(() => startVitals(), { timeout: 4000 });
  } else {
    window.setTimeout(startVitals, 3000);
  }

  // A play is a play when the playback session counts it (heard time, once
  // per run) — the same moment the taste profile learns its PLAY. A song
  // flipped past, or looped by repeat-one inside one run, sends nothing new.
  playbackUnsubscribe = onPlaybackEvent((e) => {
    if (e.kind === 'counted') void send('play', e.song);
  });

  // Pause and heartbeat keep live presence as before.
  telemetryUnsubscribe = usePlayerStore.subscribe((s) => {
    const song = s.queue[s.index] ?? null;
    if (!s.isPlaying && lastPlaying) void send('pause', song);
    lastPlaying = s.isPlaying;
  });

  let ticks = 0;
  telemetryInterval = window.setInterval(() => {
    const s = usePlayerStore.getState();
    const song = s.queue[s.index] ?? null;
    if (s.isPlaying && song) { void send('heartbeat', song); ticks = 0; }
    // On screen, nothing playing: a `presence` every third tick, 75 s (time in the app).
    else if (++ticks % 3 === 0 && document.visibilityState === 'visible') void send('presence');
  }, HEARTBEAT_MS);

  // Surface uncaught errors to Technical Monitoring.
  window.addEventListener('error', (e: ErrorEvent) => {
    // A script from another site (Google sign-in, the Cloudflare check) threw:
    // the browser hides everything but "Script error.", so there is nothing to act on.
    if (isOpaqueScriptError(e)) return;
    // 1.19.2 — the browser's note that a resize callback ran past one frame:
    // it delivers the rest next frame and nothing breaks (27 App Errors rows).
    if (isResizeObserverNotice(e.message)) return;
    reportError('js', (e.message || 'error').slice(0, 200) + crashSite((e.error as Error | null)?.stack));
  });
  window.addEventListener('unhandledrejection', (e: PromiseRejectionEvent) => {
    const r = e.reason as { message?: string } | undefined;
    const msg = (r && r.message) || String(e.reason ?? 'rejection');
    // 1.19 — a View Transition the browser skipped (a second page change
    // started before the first drew, or the tab was hidden) rejects its
    // `ready` promise with these words. Nothing broke for the listener.
    if (isSkippedTransition(msg)) return;
    reportError('promise', msg);
  });
}

/**
 * 1.37.3 — where an uncaught error came from: the first frame in each of up
 * to three of our files, without the build hash. React's own errors name only
 * a number ("Minified React error #185"), which nobody could trace.
 */
export function crashSite(stack: string | undefined): string {
  const files = new Map<string, string>();
  for (const [, file, line, col] of (stack ?? '').matchAll(/\/([\w.-]+)\.js(?:\?[^\s:)]*)?:(\d+):(\d+)/g)) {
    const name = file.replace(/-[\w-]{8}$/, '').slice(0, 24);
    if (!files.has(name) && files.size < 3) files.set(name, `${name}:${line}:${col}`);
  }
  return files.size ? ` [${[...files.values()].join(' < ')}]` : '';
}

/** The browser's ResizeObserver notice ("loop limit exceeded" / "loop completed with undelivered notifications"), not an error. */
export function isResizeObserverNotice(message: string | undefined): boolean {
  return /^ResizeObserver loop (limit exceeded|completed with undelivered notifications)/.test(message ?? '');
}

/** The browser's words for a View Transition it gave up on, not an error in the app. */
export function isSkippedTransition(message: string): boolean {
  return /transition was (aborted|skipped)|prepaint layout check failed|view transition.*(skipped|aborted)/i.test(message);
}

/** The browser's stand-in for an error thrown by a cross-origin script: no message, file or stack. */
export function isOpaqueScriptError(e: Pick<ErrorEvent, 'message' | 'filename' | 'error'>): boolean {
  return /^script error\.?$/i.test((e.message ?? '').trim()) && !e.filename && !e.error;
}

/** Search analytics: query + result count ("0|query" marks a content gap). */
export function trackSearch(query: string, results: number): void {
  const q = query.trim().toLowerCase().slice(0, 80);
  if (q.length < 2) return;
  void send('search', null, { message: `${Math.max(0, Math.floor(results))}|${q}` });
}
/** A part of the app was used today (./featureUse.ts). False when usage sharing is off: nothing was sent. */
export async function trackFeature(key: string): Promise<boolean> {
  if (!consented()) return false;
  await send('feature', null, { message: key });
  return true;
}
export function trackSkip(song: Song): void {
  void send('skip', song);
}
export function trackComplete(song: Song): void {
  void send('complete', song);
}
export function trackFavorite(song: Song): void {
  void send('favorite', song);
}
/** 8.5.0 — "Not interested" on a song. Like every event, only sent with analytics consent. */
export function trackDislike(song: Song): void {
  void send('dislike', song);
}
/** 8.5.0 — the listener added a song to one of their playlists. Consent-gated. */
export function trackPlaylistAdd(song: Song): void {
  void send('playlist_add', song);
}
export function trackShare(): void {
  void send('share', currentSong());
}
export function trackDownload(song: Song): void {
  void send('download', song);
}
