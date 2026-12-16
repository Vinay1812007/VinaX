/**
 * 13.7.3 — Android push registration: one notification-permission dialog per
 * launch however many start-up paths ask, push registration that reads that
 * answer instead of losing a race, the VinaX channel, the device language on
 * upload, and re-registration on resume when the token never reached the server.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

/** Plugins in this test's APK: the push plugin, not VinaX's own VinaxPush. */
const plugins = { has: new Set(['PushNotifications']) };
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => true, getPlatform: () => 'android', isPluginAvailable: (name: string) => plugins.has.has(name) },
}));
vi.mock('@/services/analytics/telemetry', () => ({ reportError: vi.fn() }));

/** One Android permission shared by both plugins, like POST_NOTIFICATIONS. */
const os = { state: 'prompt' as 'prompt' | 'granted' | 'denied', dialogs: 0, answer: 'granted' as 'granted' | 'denied' };
async function osRequest(): Promise<'granted' | 'denied'> {
  os.dialogs += 1;
  await new Promise((r) => setTimeout(r, 5)); // the dialog is up for a moment
  os.state = os.answer;
  return os.state;
}

const listeners: Record<string, (e: unknown) => void> = {};
const push = {
  createChannel: vi.fn(async () => undefined),
  addListener: vi.fn(async (name: string, fn: (e: unknown) => void) => {
    listeners[name] = fn;
    return { remove: async () => undefined };
  }),
  checkPermissions: vi.fn(async () => ({ receive: os.state })),
  requestPermissions: vi.fn(async () => ({ receive: await osRequest() })),
  register: vi.fn(async () => {
    setTimeout(() => listeners.registration?.({ value: 'fcm-token-'.padEnd(40, 'x') }), 0);
  }),
};
/**
 * Like Capacitor's registerPlugin: a Proxy that answers every property, so a
 * method the plugin lacks (`then`, when the plugin is resolved from a promise)
 * is a call that rejects "not implemented on android" and never settles the await.
 */
const pushProxy = new Proxy(push, {
  get(target, prop) {
    if (prop in target) return target[prop as keyof typeof target];
    return () => Promise.reject(new Error(`"PushNotifications.${String(prop)}()" is not implemented on android`));
  },
});
vi.mock('@capacitor/push-notifications', () => ({ PushNotifications: pushProxy }));
vi.mock('@capacitor/local-notifications', () => ({
  LocalNotifications: {
    checkPermissions: async () => ({ display: os.state }),
    requestPermissions: async () => ({ display: await osRequest() }),
  },
}));

const kept = new Map<string, string>();
vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k), clear: () => kept.clear() });

const flush = () => new Promise((r) => setTimeout(r, 20));

beforeEach(async () => {
  // Let the previous test's pending token callback land before its listeners go.
  await flush();
  vi.resetModules();
  vi.clearAllMocks();
  os.state = 'prompt';
  os.dialogs = 0;
  os.answer = 'granted';
  for (const k of Object.keys(listeners)) delete listeners[k];
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{"ok":true}', { status: 200 })));
});

describe('withNotificationPermission', () => {
  it('shows one dialog when the playback notification asks twice and push registers at the same time', async () => {
    const native = await import('@/services/native');
    const { registerNativePush } = await import('./nativePush');
    await Promise.all([
      native.ensureNotificationPermission(),
      native.ensureNotificationPermission(),
      registerNativePush(() => undefined),
    ]);
    await flush();
    expect(os.dialogs).toBe(1);
    // Push read the answer and registered, instead of losing the race.
    expect(push.register).toHaveBeenCalledTimes(1);
  });

  it('push registration at app open never shows a dialog itself, but registers the token before any permission (1.12)', async () => {
    const { registerNativePush } = await import('./nativePush');
    await registerNativePush(() => undefined);
    await flush();
    expect(os.dialogs).toBe(0);
    // The token is the device's address; Android shows nothing until the
    // permission is granted, then every push sent since. Without this the
    // server had no Android token at all.
    expect(push.register).toHaveBeenCalledTimes(1);
  });

  it('after a "no", automatic callers do not ask again this launch, but a tap does', async () => {
    os.answer = 'denied';
    const native = await import('@/services/native');
    expect(await native.ensureNotificationPermission()).toBe('denied');
    // Android allows a second dialog; an automatic caller must not use it up.
    os.state = 'prompt';
    expect(await native.ensureNotificationPermission()).toBe('denied');
    expect(os.dialogs).toBe(1);
    os.answer = 'granted';
    expect(await native.ensureNotificationPermission(true)).toBe('granted');
    expect(os.dialogs).toBe(2);
  });
});

describe('registerNativePush', () => {
  it('creates the VinaX channel and uploads the token with the device language', async () => {
    os.state = 'granted';
    const { registerNativePush } = await import('./nativePush');
    const { PUSH_CHANNEL } = await import('./channel');
    await registerNativePush(() => undefined);
    await flush();
    expect(push.createChannel).toHaveBeenCalledWith(expect.objectContaining({ id: 'vinax_picks', importance: 4 }));
    expect(PUSH_CHANNEL.id).toBe('vinax_picks');
    // 1.12.8 — the page also posts a registration report (fcm-report) first; the upload is the register call.
    const [url, init] = vi.mocked(fetch).mock.calls.find(([u]) => /fcm-register$/.test(String(u))) as [string, RequestInit];
    expect(url).toMatch(/\/api\/push\/fcm-register$/);
    expect(JSON.parse(String(init.body))).toMatchObject({ platform: 'android', lang: navigator.language });
  });

  it('opens only in-app links from a tapped notification', async () => {
    const navigate = vi.fn();
    const { registerNativePush } = await import('./nativePush');
    await registerNativePush(navigate);
    listeners.pushNotificationActionPerformed({ notification: { data: { link: '//evil.example/x' } } });
    listeners.pushNotificationActionPerformed({ notification: { data: { link: '/song/x-1' } } });
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith('/song/x-1');
  });
});

describe('1.19.2 an app without the push plugin', () => {
  it('sets nothing up, at open or on resume, and reports nothing to App Errors', async () => {
    plugins.has = new Set();
    try {
      const { reportError } = await import('@/services/analytics/telemetry');
      vi.mocked(reportError).mockClear();
      push.createChannel.mockClear();
      push.register.mockClear();
      const { registerNativePush, refreshNativePush } = await import('./nativePush');
      await registerNativePush(() => undefined);
      await refreshNativePush(); // on resume too
      await flush();
      expect(push.createChannel).not.toHaveBeenCalled();
      expect(push.register).not.toHaveBeenCalled();
      expect(reportError).not.toHaveBeenCalled();
    } finally {
      plugins.has = new Set(['PushNotifications']);
    }
  });
});

describe('refreshNativePush (resume)', () => {
  it('registers at open even while notifications are off, and again on resume until the token is uploaded, without asking', async () => {
    os.answer = 'denied';
    const { registerNativePush, refreshNativePush } = await import('./nativePush');
    await registerNativePush(() => undefined);
    expect(push.register).toHaveBeenCalledTimes(1);
    os.state = 'granted'; // the listener turned it on in Settings and came back
    await refreshNativePush();
    await flush();
    expect(push.register).toHaveBeenCalledTimes(2);
    expect(os.dialogs).toBe(0);
  });

  it('does nothing once the token is on the server', async () => {
    os.state = 'granted';
    const { registerNativePush, refreshNativePush } = await import('./nativePush');
    await registerNativePush(() => undefined);
    await flush();
    await refreshNativePush();
    expect(push.register).toHaveBeenCalledTimes(1);
  });
});

describe('1.35 — the switch in Settings, and the app’s own copy of an announcement', () => {
  const bodies = () => vi.mocked(fetch).mock.calls.filter(([u]) => String(u).includes('fcm-register')).map(([, i]) => JSON.parse(String(i?.body)) as { off?: boolean; token: string });

  it('off: the server forgets this phone, and the next start does not register it again', async () => {
    localStorage.clear();
    os.state = 'granted';
    const push1 = await import('./nativePush');
    await push1.registerNativePush(() => undefined);
    await flush();
    expect(bodies().some((b) => !b.off)).toBe(true);
    await push1.disableNativePush();
    expect(bodies().slice(-1)[0]?.off).toBe(true);
    vi.resetModules();
    vi.mocked(fetch).mockClear();
    await (await import('./nativePush')).registerNativePush(() => undefined);
    await flush();
    expect(bodies().filter((b) => !b.off)).toEqual([]);
    localStorage.clear();
  });

  it('a phone that pushes reach is not shown the announcement twice', async () => {
    localStorage.clear();
    os.state = 'granted';
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"ok":true,"linked":true,"push":true}', { status: 200 })));
    const m = await import('./nativePush');
    expect(m.pushReachesPhone()).toBe(false);
    await m.registerNativePush(() => undefined);
    await flush();
    expect(m.pushReachesPhone()).toBe(true);
    localStorage.clear();
  });
});
