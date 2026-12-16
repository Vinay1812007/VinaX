// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PUSH_CHOICE_KEY, pushOff, setPushChoice } from './choice';
import { disablePush, syncPush } from '@/services/push';
import { notifyState } from './notifyAsk';

vi.mock('@/services/analytics/telemetry', () => ({ reportError: vi.fn() }));

describe('the listener’s choice', () => {
  const subscribe = vi.fn();
  beforeEach(() => {
    localStorage.clear();
    subscribe.mockReset();
    vi.stubGlobal('Notification', { permission: 'granted' });
    vi.stubGlobal('PushManager', class {});
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { ready: Promise.resolve({ pushManager: { getSubscription: async () => null, subscribe } }) } });
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ key: 'AAAA', ok: true }))));
  });

  it('off stays off, muted ends by itself, on clears it', () => {
    setPushChoice('off');
    expect(pushOff()).toBe(true);
    setPushChoice(1_000);
    expect(pushOff(999)).toBe(true);
    expect(pushOff(1_001)).toBe(false);
    setPushChoice('on');
    expect(localStorage.getItem(PUSH_CHOICE_KEY)).toBeNull();
  });

  it('turned off in Settings, the next visit does not subscribe this browser again', async () => {
    await disablePush();
    expect(await syncPush()).toBe('skipped');
    expect(subscribe).not.toHaveBeenCalled();
    expect(await notifyState()).toBe('off');
  });
});
