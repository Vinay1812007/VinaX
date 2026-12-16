/**
 * Native Android push registration (FCM). Native platform only. Registers for
 * push, sends the device token to the server, and routes notification taps into
 * the app. This is what makes notifications arrive when the app is fully closed
 * (the WebView local-notification path only fires while the app is open).
 *
 * No-op unless: the app is a native build with @capacitor/push-notifications,
 * google-services.json is bundled, and the server has FCM_SERVICE_ACCOUNT set.
 *
 * 11.7.1 — the app is opened every day and the server had NOT ONE token: every
 * step here failed in silence (a missing plugin, a registration error, a
 * failed upload, a token that never came). Each of those is now reported to
 * Technical Monitoring as `push-native`, the upload is retried, and a token
 * that never arrives is reported too — so the next failure has a name.
 */
import { registerPlugin, Capacitor } from '@capacitor/core';
import { isNativePlatform } from '@/services/native';
import { withNotificationPermission } from '@/services/native/permissions';
import { isAppPath } from '@/utils/appPath';
import { PUSH_CHANNEL } from '@/services/push/channel';
import { pushOff, setPushChoice } from '@/services/push/choice';
import { pushAuthHeaders, pushSession } from '@/services/push/session';

/**
 * 1.12 — push done natively (native-android/VinaxPushService.java): the phone
 * uploads its own token from Java at every start and whenever Firebase
 * rotates it, draws pushes with the VinaX mark, and this plugin lets the page
 * read the token (to upload it linked to the signed-in account) and hand the
 * session over (so native uploads are linked too). Absent on an APK built
 * before 1.12.7: then the Capacitor plugin path below does the work alone.
 */
interface VinaxPushPlugin {
  getToken(): Promise<{ token: string }>;
  setSession(o: { session: string }): Promise<void>;
  register(): Promise<{ token: string; result: string }>;
  /** 1.35 — off: the phone uploads nothing and draws nothing (absent on older APKs). */
  setEnabled?(o: { enabled: boolean }): Promise<void>;
  /** 1.35 — a tapped push: opened by the page's own router, so the music keeps playing. */
  addListener?(name: 'pushOpened', fn: (e: { link?: string; id?: string }) => void): Promise<unknown>;
}
const VinaxPush = isNativePlatform() && Capacitor.isPluginAvailable('VinaxPush') ? registerPlugin<VinaxPushPlugin>('VinaxPush') : null;

const BASE = 'https://www.vinaxmusic.online';
/** How long `register()` may take to produce a token before that is reported. */
const TOKEN_WAIT_MS = 20_000;
let wired = false;
let tokenSeen = false;
/** True once this launch's token reached the server; resume re-registers until it does. */
let uploaded = false;
/** The token this launch received, so a sign-in can re-send it with the session (console rebuild). */
let lastToken = '';
/** The last thing that happened this launch (a failure, or the server's answer), shown in Settings › Notifications. */
let lastReport = '';

/** 1.12.8 — one line to the console's Setup Check (api/push/fcm-report): not consent-gated, no token, no id. */
function sendReport(stage: string, result: string): void {
  void fetch(`${BASE}/api/push/fcm-report`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-vinax-platform': 'android' }, body: JSON.stringify({ stage, result: result.slice(0, 300), appVersion: __APP_VERSION__ }) }).catch(() => undefined);
}

/**
 * 1.19 — Firebase's two set-up answers that no retry on the phone can mend:
 * FIS_AUTH_ERROR (the app's Firebase key is not allowed to use the
 * Installations API: a Google Cloud key restriction, fixed in the console)
 * and SERVICE_NOT_AVAILABLE (Google Play services could not reach Firebase
 * just then: no network, or a phone without Play services). Both were
 * reported on every launch of every phone, so App Errors filled with them
 * (300 of 337 reports) and Smart Alerts cried "errors rising" every hour.
 * They now reach App Errors once a day per phone, and the Setup Check every
 * time, where the owner can act on them.
 */
const SETUP_ANSWER_RE = /FIS_AUTH_ERROR|SERVICE_NOT_AVAILABLE|AUTHENTICATION_FAILED|TOO_MANY_REGISTRATIONS|no FCM token within/;
const SETUP_REPORT_KEY = 'vinax.push.setup-reported.v1';
const SETUP_REPORT_EVERY_MS = 24 * 60 * 60_000;

/** True when this phone already sent this set-up answer to App Errors today. */
export function setupAnswerReportedToday(message: string, now = Date.now(), storage: Pick<Storage, 'getItem' | 'setItem'> | null = safeStorage()): boolean {
  const key = (SETUP_ANSWER_RE.exec(message)?.[0] ?? message).slice(0, 40);
  try {
    const raw = storage?.getItem(SETUP_REPORT_KEY);
    const seen = (raw ? (JSON.parse(raw) as Record<string, number>) : {}) ?? {};
    if (typeof seen[key] === 'number' && now - seen[key] < SETUP_REPORT_EVERY_MS) return true;
    seen[key] = now;
    storage?.setItem(SETUP_REPORT_KEY, JSON.stringify(seen));
  } catch {
    /* storage blocked: report as before */
  }
  return false;
}

function safeStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/**
 * 1.19.2 — the phone's own state, not the app's: Google Play services had no
 * connection (offline, Play services updating) or no token came in time
 * (usually the same). The Setup Check still gets every one; App Errors no
 * longer does, where they were 43 reports of nothing to fix.
 */
const DEVICE_STATE_RE = /SERVICE_NOT_AVAILABLE|no FCM token within/;

function report(message: string): void {
  lastReport = message;
  if (SETUP_ANSWER_RE.test(message)) {
    sendReport('setup', message);
    if (DEVICE_STATE_RE.test(message)) return;
    if (setupAnswerReportedToday(message)) return;
  }
  void import('@/services/analytics/telemetry').then((m) => m.reportError('push-native', message)).catch(() => undefined);
}

export interface NativePushStatus {
  /** Android handed the app a push token this launch. */
  token: boolean;
  /** The token reached the server (the console can send to this phone). */
  uploaded: boolean;
  /** The last failure this launch, or ''. */
  last: string;
}

/** 1.12 — where push registration stands this launch, for Settings › Notifications › Push setup. */
export function nativePushStatus(): NativePushStatus {
  return { token: tokenSeen && !!lastToken, uploaded, last: lastReport };
}

/** Set once the server says its pushes reach this phone (linked to an account, sender configured). */
const REACHES_KEY = 'vinax.push.reaches.v1';

/**
 * True when announcements already arrive here as pushes. The app's own check
 * on open (services/announcements.ts) then draws nothing: it used to show
 * the same message a second time, hours later.
 */
export function pushReachesPhone(): boolean {
  return safeStorage()?.getItem(REACHES_KEY) === '1' && !pushOff();
}
function noteReach(reaches: boolean): void {
  try {
    if (reaches) safeStorage()?.setItem(REACHES_KEY, '1');
    else safeStorage()?.removeItem(REACHES_KEY);
  } catch {
    /* storage blocked: the app's own check stays on */
  }
}

/** Upload the token; three tries with a growing pause. True once the server saved it. */
export async function uploadFcmToken(
  token: string,
  fetchImpl: typeof fetch = fetch,
  pause: (ms: number) => Promise<unknown> = (ms) => new Promise((r) => setTimeout(r, ms)),
): Promise<boolean> {
  let last = '';
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const res = await fetchImpl(`${BASE}/api/push/fcm-register`, {
        method: 'POST',
        // Console rebuild — the session links this device to the signed-in Google account.
        headers: { 'content-type': 'application/json', ...pushAuthHeaders() },
        // 13.7.3 — lang too: without it every Android device fell outside the
        // console's language filter and the language-grouped song pick.
        body: JSON.stringify({ token, platform: 'android', lang: navigator.language || undefined, tzOffset: -new Date().getTimezoneOffset() }),
      });
      const body = (await res.json().catch(() => null)) as { ok?: boolean; error?: string; linked?: boolean; push?: boolean } | null;
      if (res.ok && body?.ok) {
        noteReach(body.linked === true && body.push === true);
        // Kept for Settings › Push setup: what the server answered, verbatim.
        lastReport = `fcm-register ${res.status} ok${body.linked ? ', linked to your account' : ', not linked (sign in to be reachable)'} · token ${token.slice(0, 6)}…${token.slice(-4)} · ${new Date().toLocaleTimeString()}`;
        return true;
      }
      last = `fcm-register ${res.status}${body?.error ? ` ${body.error}` : ''}`;
      if (res.status === 400) break; // a malformed token will not get better
    } catch (e) {
      last = `fcm-register ${String(e).slice(0, 120)}`;
    }
    if (attempt < 2) await pause(2_000 * (attempt + 1));
  }
  report(last || 'fcm-register failed');
  return false;
}

/** Take this phone's token off the server's list. Knowing the token is the proof that it is this phone. */
async function forgetToken(token: string): Promise<void> {
  noteReach(false);
  if (!token) return;
  await fetch(`${BASE}/api/push/fcm-register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token, off: true }) }).catch(() => undefined);
}

/** The token Firebase holds for this phone, or ''. */
async function currentToken(): Promise<string> {
  if (lastToken || !VinaxPush) return lastToken;
  return VinaxPush.getToken().then((r) => r.token ?? '').catch(() => '');
}

/**
 * 1.35 — the switch in Settings and "Mute for 7 days", for pushes too. Off:
 * the server forgets this phone and the phone stops uploading its address.
 * Android's own permission stays as it is.
 */
export async function disableNativePush(until?: number): Promise<void> {
  if (!isNativePlatform()) return;
  setPushChoice(until ?? 'off');
  const token = await currentToken();
  if (VinaxPush) await Promise.resolve(VinaxPush.setEnabled?.({ enabled: false })).catch(() => undefined);
  uploaded = false;
  await forgetToken(token);
}

type PushPlugin = typeof import('@capacitor/push-notifications').PushNotifications;

/** Where a tapped notification navigates; the app shell sets the router's navigate. */
let navigateTo: (to: string) => void = (to) => window.location.assign(to);

/**
 * The plugin comes back inside an object, never as the promise's value: a
 * Capacitor plugin is a Proxy that answers every property, `then` included, so
 * resolving a promise with it calls `PushNotifications.then()`, which rejects
 * with "not implemented on android" and leaves the await hanging forever —
 * push never registered (179 reports in App Errors).
 */
async function loadPlugin(): Promise<{ PushNotifications: PushPlugin } | null> {
  try {
    const { PushNotifications } = await import('@capacitor/push-notifications');
    return { PushNotifications };
  } catch (e) {
    report(`plugin unavailable: ${String(e).slice(0, 120)}`);
    return null;
  }
}

async function wire(PushNotifications: PushPlugin): Promise<void> {
  if (wired) return;
  wired = true;
  try {
    await PushNotifications.createChannel({ ...PUSH_CHANNEL });
  } catch (e) {
    report(`channel: ${String(e).slice(0, 120)}`);
  }
  // Device registered with FCM -> persist the token so the server can push.
  await PushNotifications.addListener('registration', (t) => {
    tokenSeen = true;
    lastToken = t.value;
    if (pushOff()) return;
    void uploadFcmToken(t.value).then((ok) => {
      if (ok) uploaded = true;
    });
  });
  await PushNotifications.addListener('registrationError', (err) => {
    tokenSeen = true;
    report(`registration error: ${String((err as { error?: unknown })?.error ?? err).slice(0, 160)}`);
  });
}

let tapsWired = false;
/**
 * Tapped notifications -> the page they point to. 1.35 — wired before
 * anything that waits on the network: the listeners used to be added after
 * the token upload (three tries), so a tap that opened the app offline or on
 * a slow line went nowhere for half a minute.
 * Protocol-relative "//host/x" is refused: it would leave the app's origin.
 */
async function wireTaps(): Promise<void> {
  if (tapsWired) return;
  tapsWired = true;
  const opened = (data: { link?: string; id?: string } | undefined): void => {
    reportOpened(data?.id);
    if (typeof data?.link === 'string') openPushLink(data.link);
  };
  // A push this app drew itself (VinaxPushService).
  if (VinaxPush) await Promise.resolve(VinaxPush.addListener?.('pushOpened', opened)).catch(() => undefined);
  if (!Capacitor.isPluginAvailable('PushNotifications')) return;
  const loaded = await loadPlugin();
  if (!loaded) return;
  // A push Android drew while the app was closed.
  await loaded.PushNotifications.addListener('pushNotificationActionPerformed', (e) => opened(e.notification.data as { link?: string; id?: string } | undefined)).catch(() => undefined);
}

/** Where a tapped notification's link goes. Owner-console links (Smart
 *  Alerts) open the live console in the browser: the app has no /admin
 *  screen. Other same-site paths open inside the app; anything else
 *  (including protocol-relative "//host/x") is refused.
 *  1.19.2 — on the console's own host, admin.vinaxmusic.online. The app's
 *  window shares www's host, so Android kept www/admin inside the app and the
 *  console replaced the music app; another host goes to the browser. */
export function openPushLink(link: string, navigate: (to: string) => void = navigateTo, open: (url: string) => void = (u) => { window.open(u, '_blank', 'noopener,noreferrer'); }): void {
  if (!isAppPath(link)) return;
  if (/^\/admin(\/|$|#|\?)/.test(link)) { open(`https://admin.vinaxmusic.online${link}`); return; }
  navigate(link);
}

/** Console rebuild — count a tap on a console notification (its id only, nothing about the listener). */
export function reportOpened(id: unknown, fetchImpl: typeof fetch = fetch): void {
  const n = typeof id === 'string' && /^\d{1,15}$/.test(id) ? Number(id) : typeof id === 'number' ? id : NaN;
  if (!Number.isInteger(n) || n <= 0) return;
  void fetchImpl(`${BASE}/api/push/opened`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: n }) }).catch(() => undefined);
}

/** Console rebuild — signed in or out: send this launch's token again so the server links (or unlinks) the account. */
export async function relinkNativePush(): Promise<boolean> {
  if (!isNativePlatform()) return false;
  if (VinaxPush) void VinaxPush.setSession({ session: pushSession() }).catch(() => undefined);
  if (!lastToken || pushOff()) return false;
  const ok = await uploadFcmToken(lastToken);
  if (ok) uploaded = true;
  return ok;
}

/** When the registration in flight began, so the answer to the permission dialog does not start a second one beside it. */
let registeredAt = 0;
const registering = (): boolean => !tokenSeen && registeredAt > 0 && Date.now() - registeredAt < 5_000;

async function registerToken(PushNotifications: PushPlugin): Promise<void> {
  tokenSeen = false;
  registeredAt = Date.now();
  await PushNotifications.register();
  setTimeout(() => {
    if (!tokenSeen) report('no FCM token within 20 s of register()');
  }, TOKEN_WAIT_MS);
}

/** 11.7.2 — the OS notification permission, without asking. */
export type NativePermission = 'granted' | 'denied' | 'prompt' | 'unsupported';

export async function nativePushPermission(): Promise<NativePermission> {
  if (!isNativePlatform()) return 'unsupported';
  const loaded = await loadPlugin();
  if (!loaded) return 'unsupported';
  const { PushNotifications } = loaded;
  try {
    const r = (await PushNotifications.checkPermissions()).receive;
    return r === 'granted' ? 'granted' : r === 'denied' ? 'denied' : 'prompt';
  } catch {
    return 'unsupported';
  }
}

/**
 * 11.7.2 — the listener tapped "Turn on": ask the OS (Android shows its dialog
 * unless the listener has already refused it twice), then register.
 * 'denied' means Android will not ask again — only its Settings can turn it on.
 */
export async function enableNativePush(): Promise<'ok' | 'denied' | 'unsupported' | 'error'> {
  if (!isNativePlatform()) return 'unsupported';
  const loaded = await loadPlugin();
  if (!loaded) return 'unsupported';
  const { PushNotifications } = loaded;
  try {
    await wireTaps();
    await wire(PushNotifications);
    const granted = await withNotificationPermission(async (ask) => {
      let perm = await PushNotifications.checkPermissions();
      if (perm.receive !== 'granted') perm = (await ask(() => PushNotifications.requestPermissions())) ?? perm;
      return perm.receive === 'granted';
    }, true);
    if (!granted) return 'denied';
    setPushChoice('on');
    if (VinaxPush) await Promise.resolve(VinaxPush.setEnabled?.({ enabled: true })).catch(() => undefined);
    await registerToken(PushNotifications);
    return 'ok';
  } catch (e) {
    report(`enable failed: ${String(e).slice(0, 160)}`);
    return 'error';
  }
}

/**
 * App open: wire the listeners and register. Never asks: the "Allow access"
 * sheet asks at start-up, after saying why.
 *
 * 1.12 — registers whether or not the notification permission is granted
 * yet. The token is the device's address, not the right to show anything:
 * Android hands one out without POST_NOTIFICATIONS and simply shows nothing
 * until the permission is granted, at which point every push sent since
 * appears. Waiting for the permission first meant the server had NO Android
 * token at all (console: 0 Android devices while 4 people used the app), so
 * every push to the app went nowhere and only the in-app announcement
 * appeared at the next open.
 */
export async function registerNativePush(navigate: (to: string) => void): Promise<void> {
  if (!isNativePlatform()) return;
  navigateTo = navigate;
  await wireTaps();
  // Switched off or muted: tell the phone and the server, and stop. Asked
  // again a little later because an older APK uploads its token by itself at
  // every start.
  if (pushOff()) {
    if (VinaxPush) void Promise.resolve(VinaxPush.setEnabled?.({ enabled: false })).catch(() => undefined);
    const token = await currentToken();
    await forgetToken(token);
    if (token) setTimeout(() => { if (pushOff()) void forgetToken(token); }, 8_000);
    return;
  }
  if (VinaxPush) void Promise.resolve(VinaxPush.setEnabled?.({ enabled: true })).catch(() => undefined);
  // Native first: the phone already uploaded its token from Java at start;
  // read the same token here and upload it with the session, so the row is
  // linked to the account the console sends to.
  if (VinaxPush) {
    try {
      void VinaxPush.setSession({ session: pushSession() }).catch(() => undefined);
      // What the native service saw at start (its token and the server's answer), to the console.
      void VinaxPush.register().then((r) => sendReport('native', `${r.token ? `token …${r.token.slice(-6)}` : 'no token'} · ${r.result || 'no upload yet'}`)).catch((e) => sendReport('native', `register: ${String(e).slice(0, 200)}`));
      const { token } = await VinaxPush.getToken();
      if (token) {
        tokenSeen = true;
        lastToken = token;
        if (await uploadFcmToken(token)) uploaded = true;
        sendReport('page', uploaded ? `uploaded …${token.slice(-6)} linked=${!!pushSession()}` : `upload failed: ${lastReport}`);
      }
    } catch (e) {
      report(`native token: ${String(e).slice(0, 160)}`);
      sendReport('page', `getToken: ${String(e).slice(0, 200)}`);
    }
  } else {
    sendReport('page', 'VinaxPush plugin not in this APK');
  }
  // 1.19.2 — an app whose native part lacks the push plugin (App Errors:
  // "PushNotifications" plugin is not implemented on android, from both
  // createChannel and register) has no push to set up: tell the Setup Check
  // and stop, rather than reporting each failing call as an app error.
  if (!Capacitor.isPluginAvailable('PushNotifications')) {
    sendReport('page', 'PushNotifications plugin not in this APK');
    return;
  }
  const loaded = await loadPlugin();
  if (!loaded) return;
  const { PushNotifications } = loaded;
  try {
    await wire(PushNotifications);
    // Queued behind a dialog that is already up, so the registration runs after its answer.
    await withNotificationPermission(async () => (await PushNotifications.checkPermissions()).receive);
    await registerToken(PushNotifications);
  } catch (e) {
    report(`register failed: ${String(e).slice(0, 160)}`);
  }
}

/**
 * 13.7.3 — back in the foreground: if this launch has no token on the server
 * yet (the upload failed offline, or the first registration produced no
 * token), register again. Never asks.
 */
export async function refreshNativePush(opts: { unlessRegistering?: boolean } = {}): Promise<void> {
  if (!isNativePlatform() || uploaded || pushOff() || (opts.unlessRegistering && registering()) || !Capacitor.isPluginAvailable('PushNotifications')) return;
  const loaded = await loadPlugin();
  if (!loaded) return;
  const { PushNotifications } = loaded;
  try {
    await wire(PushNotifications);
    await registerToken(PushNotifications);
  } catch (e) {
    report(`refresh failed: ${String(e).slice(0, 160)}`);
  }
}
