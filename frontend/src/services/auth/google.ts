/**
 * 12.2 — optional Google sign-in. Listening never needs it.
 *
 * Web: Google's own sign-in button (its script, loaded only when a sign-in
 * button is on screen) hands back an ID token. Android: the native sign-in
 * sheet (@capgo/capacitor-social-login, Credential Manager) does the same.
 * Either way the token goes to POST /api/auth/google, which checks it with
 * Google and answers with VinaX's own session. Nothing else about the account
 * is read on the device.
 */
import { Capacitor } from '@capacitor/core';
import { KEYS } from '@/constants/storage-keys';
import { getLocal, removeLocal, setLocal } from '@/services/storage/local';
import { isNativePlatform, platformName } from '@/services/native';
import { installId } from '@/services/identity/installId';

/** 13.7 — the platform and build the account is used on, for the owner console. */
let reportedVersion: string = __APP_VERSION__;
const clientFacts = (): { platform: string; appVersion: string } => ({ platform: platformName(), appVersion: reportedVersion });
/** 13.7.3 — Android: report the installed APK's version, not the website's build. */
async function readInstalledVersion(): Promise<void> {
  try {
    reportedVersion = await (await import('@/services/native/version')).resolveAppVersion();
  } catch {
    /* keep the web build's version */
  }
}

/** The project's public web OAuth client id (not a secret). */
export const GOOGLE_WEB_CLIENT_ID = '152181244509-biv1p3bge1endo5pd8qpc1ormhb4a75l.apps.googleusercontent.com';
export const ORIGIN = isNativePlatform() ? 'https://www.vinaxmusic.online' : '';
const GIS_SRC = 'https://accounts.google.com/gsi/client';

export interface AccountUser {
  name: string | null;
  email: string | null;
  picture: string | null;
  username: string | null;
  /** Schema 20: the account can also sign in with its email and a password. */
  hasPassword?: boolean;
  /** 2.0 — the account's email is on the console's Admins & Roles (the app no longer links to the console). */
  admin?: boolean;
}
/** How this device signed in. */
export type SignInVia = 'google' | 'password' | 'email' | 'passkey';
export interface Account {
  session: string;
  user: AccountUser;
  /** Missing on accounts signed in before email sign-in existed: those were Google. */
  via?: SignInVia;
}

const listeners = new Set<(a: Account | null) => void>();

/** The signed-in account on this device, or null. */
export function currentAccount(): Account | null {
  const a = getLocal<Account | null>(KEYS.account, null);
  return a && typeof a.session === 'string' && a.session.startsWith('vx1.') && a.user ? a : null;
}

export function onAccountChange(cb: (a: Account | null) => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function setAccount(a: Account | null): void {
  if (a) setLocal(KEYS.account, a);
  else removeLocal(KEYS.account);
  for (const cb of listeners) cb(a);
}

/** `check_failed`: Cloudflare's security check (Turnstile) didn't finish or didn't pass. */
export type SignInResult = 'ok' | 'cancelled' | 'refused' | 'offline' | 'unavailable' | 'check_failed';

/** The security check's token for one sign-in: undefined when none is needed, null when it failed. */
export type HumanCheck = () => Promise<string | null | undefined>;
export const turnstileCheck: HumanCheck = () => import('./turnstile').then((m) => m.turnstileToken(ORIGIN, 'app-signin')).catch(() => null);

/** Show Cloudflare's security check under a sign-in button; false when it is off. */
export const mountSignInCheck = (el: HTMLElement): Promise<(() => void) | false> =>
  import('./turnstile').then((m) => m.mountTurnstile(el, ORIGIN, 'app-signin')).catch(() => false as const);

/** Trade a Google ID token for a VinaX session. */
export async function exchangeGoogleToken(credential: string, fetchImpl: typeof fetch = fetch, check: HumanCheck = turnstileCheck): Promise<SignInResult> {
  try {
    const turnstile = await check();
    if (turnstile === null) return 'check_failed';
    const res = await fetchImpl(`${ORIGIN}/api/auth/google`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ credential, ...(turnstile ? { turnstile } : {}), ...(await deviceFacts()) }),
    });
    if (res.status === 401) return 'refused';
    if (res.status === 403) {
      const e = (await res.json().catch(() => null)) as { error?: unknown } | null;
      if (e?.error === 'human_check') return 'check_failed';
    }
    if (!res.ok) return 'unavailable';
    return acceptSignIn(await res.json(), 'google');
  } catch {
    return typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'unavailable';
  }
}

/**
 * What every sign-in sends besides its proof. V2 1.0.1 — the install id too:
 * a browser that signs in before it has ever reported usage has no signed id
 * yet, and without it the console listed the person twice (the account, and
 * a "Device only" row).
 */
export async function deviceFacts(): Promise<Record<string, unknown>> {
  if (isNativePlatform()) await readInstalledVersion();
  return { signed_device_id: getLocal<string>(KEYS.signedDeviceId, '') || undefined, deviceId: installId(), ...clientFacts() };
}

/** Schema 20 — the server's sign-in answer (Google, password or email code) → the account on this device. */
export function acceptSignIn(body: unknown, via: SignInVia): SignInResult {
  const j = (body ?? {}) as { session?: unknown; user?: AccountUser; returning?: unknown; hasData?: unknown; signed_device_id_next?: unknown };
  if (typeof j.session !== 'string' || !j.user) return 'unavailable';
  // The device's signed id, issued with the link: usage reports from now on are this same row.
  if (typeof j.signed_device_id_next === 'string' && !getLocal<string>(KEYS.signedDeviceId, '')) setLocal(KEYS.signedDeviceId, j.signed_device_id_next);
  // V2 — a Google account that signed in before is not a new listener: no
  // welcome, and its synced library and settings come back first. Marked
  // BEFORE the account is set, so the welcome never opens for it and its
  // answers can never overwrite the account's real settings.
  const returning = j.returning === true || j.hasData === true;
  if (returning) setLocal(KEYS.onboarded, true);
  if (j.user.username) setLocal(KEYS.userHandle, j.user.username);
  if (j.user.name && !getLocal<string>(KEYS.userName, '')) setLocal(KEYS.userName, j.user.name);
  setAccount({ session: j.session, user: j.user, via });
  if (returning) {
    const first = (j.user.name ?? '').split(' ')[0];
    void import('@/store/toastStore')
      .then((m) => m.toast(j.hasData === true ? `Welcome back${first ? `, ${first}` : ''} — bringing back your library…` : `Welcome back${first ? `, ${first}` : ''}`))
      .catch(() => undefined);
  }
  return 'ok';
}

// ------------------------------------------------------------------ Android

let nativeReady: Promise<unknown> | null = null;

/** Android: the native Google sheet. */
export async function signInNative(): Promise<SignInResult> {
  // 1.19.2 — an app whose native part lacks the sign-in plugin: say
  // "unavailable" (the page offers email sign-in) without an App Errors row.
  if (!Capacitor.isPluginAvailable('SocialLogin')) return 'unavailable';
  try {
    const { SocialLogin } = await import('@capgo/capacitor-social-login');
    if (!nativeReady) nativeReady = SocialLogin.initialize({ google: { webClientId: GOOGLE_WEB_CLIENT_ID } });
    await nativeReady;
    // No `scopes` here, deliberately: the plugin's defaults already cover
    // openid + email + profile, and on Android passing ANY scopes makes it
    // reject before the Google sheet even opens ("You CANNOT use scopes
    // without modifying the main activity") because our MainActivity is a
    // plain BridgeActivity. That rejection was every tap's silent death.
    const res = await SocialLogin.login({ provider: 'google', options: {} });
    const r = res.result as { idToken?: string | null };
    if (!r?.idToken) return 'cancelled';
    return await exchangeGoogleToken(r.idToken);
  } catch (e) {
    const msg = String(e);
    if (/cancel/i.test(msg)) return 'cancelled';
    void import('@/services/analytics/telemetry').then((m) => m.reportError('auth-native', msg.slice(0, 200))).catch(() => undefined);
    return 'unavailable';
  }
}

// ------------------------------------------------------------------ web

interface Gis {
  accounts: { id: { initialize(o: Record<string, unknown>): void; renderButton(el: HTMLElement, o: Record<string, unknown>): void; disableAutoSelect(): void } };
}
let gisLoad: Promise<Gis | null> | null = null;

function loadGis(): Promise<Gis | null> {
  const g = (window as unknown as { google?: Gis }).google;
  if (g?.accounts?.id) return Promise.resolve(g);
  if (!gisLoad) {
    gisLoad = new Promise((resolve) => {
      const s = document.createElement('script');
      s.src = GIS_SRC;
      s.async = true;
      s.onload = () => resolve((window as unknown as { google?: Gis }).google ?? null);
      s.onerror = () => {
        gisLoad = null;
        resolve(null);
      };
      document.head.appendChild(s);
    });
  }
  return gisLoad;
}

/** Web: draw Google's sign-in button into `el`; `done` gets the outcome. False when it could not load. */
export async function renderGoogleButton(el: HTMLElement, done: (r: SignInResult) => void, theme: 'dark' | 'light' = 'dark'): Promise<boolean> {
  const gis = await loadGis();
  if (!gis || !el.isConnected) return false;
  gis.accounts.id.initialize({
    client_id: GOOGLE_WEB_CLIENT_ID,
    callback: (r: { credential?: string }) => {
      if (!r?.credential) return done('cancelled');
      void exchangeGoogleToken(r.credential).then(done);
    },
    ux_mode: 'popup',
    use_fedcm_for_prompt: true,
  });
  gis.accounts.id.renderButton(el, { type: 'standard', theme: theme === 'dark' ? 'filled_black' : 'outline', size: 'large', shape: 'pill', text: 'signin_with', logo_alignment: 'left', width: Math.min(360, el.clientWidth || 320) });
  return true;
}

// ------------------------------------------------------------------ account

/** The session the server confirmed during this page's life, and the check in flight. */
let confirmedSession: string | null = null;
let checking: Promise<boolean> | null = null;

/** Sign out on this device (the session simply stops being sent). */
export function signOut(): void {
  const g = (window as unknown as { google?: Gis }).google;
  try {
    g?.accounts?.id?.disableAutoSelect();
  } catch {
    /* not loaded */
  }
  if (isNativePlatform()) void import('@capgo/capacitor-social-login').then(({ SocialLogin }) => SocialLogin.logout({ provider: 'google' })).catch(() => undefined);
  confirmedSession = null;
  setAccount(null);
}

/**
 * V2 1.0.1 — this device just received its signed id (its first usage
 * report): check the session again so the server links the device to the
 * signed-in account now, not on the next visit.
 */
export function relinkDevice(): Promise<boolean> {
  if (!currentAccount()) return Promise.resolve(false);
  confirmedSession = null;
  return validateSession();
}

/** Tests only: forget the confirmed session. */
export function resetSessionCheckForTests(): void {
  confirmedSession = null;
  checking = null;
}

/** 13.0 — ask the server whether the session still stands; a definite "no" (401) signs out.
 *  Offline or a server hiccup keeps the listener signed in.
 *
 *  13.4.0 — once per session per page load, never more. It used to write a
 *  fresh account object on every answer; AuthGate re-ran it for every new
 *  object, so a signed-in tab called /api/auth/me (and the account sync)
 *  hundreds of times a second, and an answer landing after Sign out signed
 *  the listener straight back in. Now a confirmed session is not asked
 *  about again, the account is rewritten only when a field actually
 *  changed, and an answer for a session that is no longer the current one
 *  (signed out, or another account) is dropped. */
export function validateSession(fetchImpl: typeof fetch = fetch): Promise<boolean> {
  const a = currentAccount();
  if (!a) return Promise.resolve(false);
  if (confirmedSession === a.session) return Promise.resolve(true);
  if (checking) return checking;
  const run = async (): Promise<boolean> => {
    try {
      // 13.6.4 — the device's signed id (issued once usage sharing is on)
      // links this device to the account, so the console counts one listener.
      const signed = getLocal<string>(KEYS.signedDeviceId, '');
      if (isNativePlatform()) await readInstalledVersion();
      const facts = clientFacts();
      const headers: Record<string, string> = { authorization: `Bearer ${a.session}`, 'x-vinax-platform': facts.platform, 'x-vinax-version': facts.appVersion };
      if (signed) headers['x-vinax-device'] = signed;
      const res = await fetchImpl(`${ORIGIN}/api/auth/me`, { headers, cache: 'no-store' });
      const now = currentAccount();
      // Signed out (or into another account) while the answer was on its way.
      if (!now || now.session !== a.session) return false;
      if (res.status === 401) {
        signOut();
        return false;
      }
      if (res.ok) {
        confirmedSession = a.session;
        const j = (await res.json()) as { user?: AccountUser };
        const latest = currentAccount();
        if (j.user && latest && latest.session === a.session) {
          const user: AccountUser = { ...latest.user, ...j.user, picture: j.user.picture ?? latest.user.picture };
          // `admin` follows the server each time: a removed admin loses the link
          // (and an account that never was one keeps no `admin` key at all).
          if (j.user.admin !== true) delete user.admin;
          if (JSON.stringify(user) !== JSON.stringify(latest.user)) setAccount({ ...latest, user });
        }
      }
    } catch {
      /* offline: keep the session */
    }
    return true;
  };
  checking = run().finally(() => {
    checking = null;
  });
  return checking;
}

/** Delete the account on the server (Google id, email, name, picture), then sign out. */
export async function deleteAccount(fetchImpl: typeof fetch = fetch): Promise<boolean> {
  const a = currentAccount();
  if (!a) return true;
  try {
    const res = await fetchImpl(`${ORIGIN}/api/auth/me`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${a.session}` }, body: JSON.stringify({ delete: true }) });
    if (!res.ok && res.status !== 401) return false;
  } catch {
    return false;
  }
  signOut();
  return true;
}
