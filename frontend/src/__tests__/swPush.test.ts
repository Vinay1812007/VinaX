/**
 * 1.35 — public/sw.js and notifications: a tap hands its link to the page that
 * is already open (the music keeps playing), never to the owner console's
 * window, and a replaced subscription is sent to the server by the worker.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

const ORIGIN = 'https://app.test';
const source = readFileSync(resolve(__dirname, '../../public/sw.js'), 'utf8');

function client(path: string, answers: boolean) {
  const c = {
    url: ORIGIN + path,
    focus: vi.fn(async () => c),
    navigate: vi.fn(async () => c),
    postMessage: vi.fn((_m: unknown, ports: MessagePort[]) => { if (answers) ports[0].postMessage('ok'); }),
  };
  return c;
}

function boot(windows: ReturnType<typeof client>[]) {
  const on = new Map<string, (e: unknown) => void>();
  const openWindow = vi.fn(async () => null);
  const subscribe = vi.fn(async () => ({ toJSON: () => ({ endpoint: 'https://new', keys: { p256dh: 'p', auth: 'a' } }) }));
  const showNotification = vi.fn(async (_t: string, _o: Record<string, unknown>) => undefined);
  const fetchFn = vi.fn(async (_u: string, _i?: RequestInit) => new Response('{}'));
  const self = {
    location: { origin: ORIGIN },
    addEventListener: (t: string, fn: (e: unknown) => void) => on.set(t, fn),
    clients: { matchAll: async () => windows, openWindow },
    registration: { showNotification, pushManager: { subscribe } },
  };
  new Function('self', 'caches', 'fetch', source)(self, {}, fetchFn);
  const fire = async (type: string, e: Record<string, unknown>): Promise<void> => {
    let work: Promise<unknown> = Promise.resolve();
    on.get(type)!({ ...e, waitUntil: (p: Promise<unknown>) => { work = p; } });
    await work;
  };
  return { fire, openWindow, subscribe, showNotification, fetchFn };
}
const tap = (url: string) => ({ notification: { close: () => undefined, data: { url, id: 7 } } });

describe('a tapped notification', () => {
  it('is opened by the page that is already there, without a reload', async () => {
    const admin = client('/admin/', true), app = client('/library', true);
    const sw = boot([admin, app]);
    await sw.fire('notificationclick', tap('/song/x'));
    expect(app.focus).toHaveBeenCalled();
    expect(app.postMessage.mock.calls[0][0]).toEqual({ type: 'OPEN_LINK', url: '/song/x' });
    expect(app.navigate).not.toHaveBeenCalled();
    expect(admin.focus).not.toHaveBeenCalled();
    expect(sw.openWindow).not.toHaveBeenCalled();
    expect(sw.fetchFn).toHaveBeenCalledWith('/api/push/opened', expect.anything());
  });
  it('navigates a page too old to answer, and opens a window when there is none', async () => {
    const old = client('/', false);
    await boot([old]).fire('notificationclick', tap('/song/x'));
    expect(old.navigate).toHaveBeenCalledWith('/song/x');
    const none = boot([]);
    await none.fire('notificationclick', tap('https://elsewhere.example/'));
    expect(none.openWindow).toHaveBeenCalledWith('/');
  });
  it('gives an owner alert its own window instead of replacing the player', async () => {
    const app = client('/', true), sw = boot([app]);
    await sw.fire('notificationclick', tap('/admin/#/app-errors'));
    expect(app.postMessage).not.toHaveBeenCalled();
    expect(sw.openWindow).toHaveBeenCalledWith('/admin/#/app-errors');
  });
});

it('a push is drawn with the one-colour badge Android needs', async () => {
  const sw = boot([]);
  await sw.fire('push', { data: { json: () => ({ title: 'Hi', body: 'There', url: '/song/x' }) } });
  expect(sw.showNotification.mock.calls[0][1]).toMatchObject({ badge: '/icons/badge-96.png', data: { url: '/song/x' } });
});

it('a subscription the browser replaced reaches the server with the old endpoint', async () => {
  const sw = boot([]);
  await sw.fire('pushsubscriptionchange', { oldSubscription: { endpoint: 'https://old', options: { applicationServerKey: new ArrayBuffer(65) } }, newSubscription: null });
  expect(sw.subscribe).toHaveBeenCalled();
  expect(JSON.parse(String(sw.fetchFn.mock.calls[0][1]?.body))).toMatchObject({ endpoint: 'https://new', previous: 'https://old', keys: { p256dh: 'p' } });
});
