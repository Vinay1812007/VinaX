// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Song } from '@/types';

/**
 * 7.2.0 — usage telemetry counts a play by the playback-session contract:
 * a `play` is sent when the run's PLAY is counted (enough of it heard), once
 * per run, and never without consent. Pause and heartbeat are unchanged.
 */
interface EngineHandlers {
  onTime(currentTime: number, duration: number): void;
  onEnded(): void;
  onFatalError(songId: string): void;
  onPlayState(playing: boolean): void;
}
const engine = vi.hoisted(() => ({ handlers: null as EngineHandlers | null }));
vi.mock('@/services/audio/engine', () => ({
  audioEngine: {
    init: vi.fn((h: EngineHandlers) => { engine.handlers = h; }),
    load: vi.fn(), preloadNext: vi.fn(), pause: vi.fn(), play: vi.fn(), seek: vi.fn(),
    setVolume: vi.fn(), setMuted: vi.fn(), setRate: vi.fn(), fadeIn: vi.fn(), fadeOut: vi.fn(), fadeOutAndPause: vi.fn(),
    reloadWithSources: vi.fn(() => true),
    currentSongId: null,
  },
  orderedSources: () => ['https://cdn.test/a.mp3'],
}));
vi.mock('@/services/media-session', () => ({ setMediaHandlers: vi.fn(), updateMediaMetadata: vi.fn(), updatePlaybackState: vi.fn(), updatePositionState: vi.fn() }));
vi.mock('@/services/personalization/updater', () => ({ recordComplete: vi.fn(), recordPlay: vi.fn(), recordQueueAdd: vi.fn(), recordSkip: vi.fn() }));
vi.mock('@/services/native', () => ({ checkNotificationOnFirstPlay: vi.fn(), haptic: vi.fn(), isNativePlatform: () => false, platformName: () => 'web', appVersionNow: () => 'test', resolveAppVersion: async () => 'test' }));
vi.mock('@/services/cast', () => ({ useCastStore: { getState: () => ({ connected: false }) }, castInterceptPlayPause: () => false, castInterceptSeek: () => false, castInterceptVolume: () => false, castMime: vi.fn() }));
vi.mock('@/services/recommendation/transitions', () => ({ recordTransition: vi.fn(), transitionScore: () => 0 }));
vi.mock('@/services/autoplay', () => ({ onLike: () => () => undefined,
  findAutoplaySongs: async () => [],
  pickAutoplay: (songs: unknown[]) => songs,
}));
vi.mock('@/services/api', () => ({ getSong: vi.fn() }));
vi.mock('web-vitals', () => ({ onLCP: vi.fn(), onINP: vi.fn(), onCLS: vi.fn() }));

import { usePlayerStore } from '@/store/playerStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useHistoryStore } from '@/store/historyStore';
import { resetSessionIntent } from '@/services/personalization/sessionIntent';
import { KEYS } from '@/constants/storage-keys';
import { applyUsageSharingDefault, consented, disposeTelemetry, initTelemetry, isResizeObserverNotice, META_MAX_BYTES, crashSite, reportError, trackStructured } from './telemetry';

const song = (id: string): Song => ({ kind: 'song', id, title: id, subtitle: 'Artist', artists: [{ id: `a-${id}`, name: `Artist ${id}` }], album: null, images: [], audio: [], duration: 200, language: 'telugu', year: '2024', explicit: false, hasLyrics: false, playCount: null });
const tick = (t: number, d = 200) => engine.handlers?.onTime(t, d);
/** Realistic ticks: a quarter-second apart, like the element's timeupdate. */
const listen = (from: number, to: number, d = 200) => { for (let t = from; t <= to + 1e-9; t += 0.25) tick(Math.round(t * 100) / 100, d); };

const fetchMock = vi.fn(async (..._args: unknown[]) => ({ status: 204, json: async () => ({}) }));
const posted = (): Array<Record<string, unknown>> => fetchMock.mock.calls.map((c) => JSON.parse(String((c[1] as { body: string }).body)) as Record<string, unknown>);
const plays = (): string[] => posted().filter((b) => b.type === 'play').map((b) => (b.song as { id: string }).id);
const consent = (on: boolean) => localStorage.setItem(KEYS.analyticsConsent, JSON.stringify(on));

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  vi.stubGlobal('fetch', fetchMock);
  localStorage.clear();
  resetSessionIntent();
  useHistoryStore.setState({ entries: [] });
  useSettingsStore.setState({ kidMode: false, crossfade: false, resumePlayback: false, autoplay: false, mutedLanguages: [] });
  usePlayerStore.getState().clearQueue();
  usePlayerStore.setState({ queue: [], runs: [], index: 0, repeat: 'off', shuffle: false, currentTime: 0, duration: 0, isPlaying: false, sleepAt: null, sleepSongsLeft: 0, sleepAfterTrack: false, volume: 0.8, muted: false });
  usePlayerStore.getState().initEngine();
});
afterEach(() => {
  disposeTelemetry();
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('a play is sent when the session counts it', () => {
  it('a song skipped after 2 seconds sends no play; a song heard for 6 seconds sends exactly one', () => {
    consent(true);
    initTelemetry();
    usePlayerStore.getState().playQueue([song('a'), song('b')], 0);
    engine.handlers?.onPlayState(true);
    // The old rule sent a play here, the moment a new song id was playing.
    expect(usePlayerStore.getState().isPlaying).toBe(true);
    listen(0.25, 2);
    usePlayerStore.getState().next(true); // flipped past at 2 s
    expect(plays()).toEqual([]);
    listen(0.25, 6);
    expect(plays()).toEqual(['b']);
    listen(6.25, 40); // keeps playing: still one play for this run
    expect(plays()).toEqual(['b']);
  });

  it('a repeat-one loop inside the same run sends nothing new', () => {
    consent(true);
    initTelemetry();
    usePlayerStore.getState().playSong(song('a'));
    usePlayerStore.setState({ repeat: 'one' });
    listen(0.25, 200);
    engine.handlers?.onEnded();
    listen(0.25, 30);
    expect(plays()).toEqual(['a']);
  });

  it('sends nothing at all without consent, however long the song plays', () => {
    consent(false);
    initTelemetry();
    usePlayerStore.getState().playSong(song('a'));
    listen(0.25, 60);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('structured events', () => {
  it('carry meta and no song', async () => {
    consent(true);
    await trackStructured('rec_served', { alg: '7.2.0/1.2.0', n: 5, relaxed: [], exp: {} });
    const [body] = posted();
    expect(body.type).toBe('rec_served');
    expect(body.meta).toEqual({ alg: '7.2.0/1.2.0', n: 5, relaxed: [], exp: {} });
    expect(body).not.toHaveProperty('song');
    expect(Object.keys(body).sort()).toEqual(['appVersion', 'deviceId', 'display', 'meta', 'platform', 'type'].sort());
  });

  it('an oversized meta is dropped, not truncated', async () => {
    consent(true);
    await trackStructured('rec_served', { blob: 'x'.repeat(META_MAX_BYTES) });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('respects consent', async () => {
    consent(false);
    await trackStructured('rec_served', { n: 1 });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('crashSite', () => {
  it('names our files, one frame each, without the build hash', () => {
    const at = (f: string) => `    at x (https://www.vinaxmusic.online/assets/${f})`;
    expect(crashSite(['Error: Minified React error #185', at('react-Ab12_-9z.js:9:100'), at('react-Ab12_-9z.js:9:200'), at('QueuePanel-Zz98yX12.js:1:50')].join('\n'))).toBe(' [react:9:100 < QueuePanel:1:50]');
    expect(crashSite(undefined)).toBe('');
  });
});

describe('playback errors carry their song (Songs With Problems)', () => {
  it('sends the song in the song fields, keeps the message as is, and reports the same message once per song', async () => {
    consent(true);
    const msg = 'audio element error: network; no sources left';
    reportError('playback', msg, song('err-a'));
    reportError('playback', msg, song('err-a'));
    reportError('playback', msg, song('err-b'));
    reportError('playback', msg, { ...song('gen-x'), id: 'gen-x' });
    await vi.runAllTimersAsync();
    const errs = posted().filter((b) => b.type === 'error');
    expect(errs.map((b) => (b.song as { id: string } | undefined)?.id ?? null)).toEqual(['err-a', 'err-b', null]);
    expect(errs.every((b) => b.message === msg && b.errorKind === 'playback')).toBe(true);
    expect(errs[0].song).toMatchObject({ id: 'err-a', title: 'err-a', artist: 'Artist err-a', language: 'telugu' });
  });
});

describe('14.0.3 — usage sharing is on by default', () => {
  it('sends with no stored choice, and not after the listener switched it off', async () => {
    localStorage.removeItem(KEYS.analyticsConsent);
    expect(consented()).toBe(true);
    initTelemetry();
    await vi.runOnlyPendingTimersAsync();
    expect(posted().some((b) => b.type === 'open')).toBe(true);
    disposeTelemetry();
    fetchMock.mockClear();
    consent(false);
    expect(consented()).toBe(false);
    initTelemetry();
    await vi.runOnlyPendingTimersAsync();
    expect(posted()).toEqual([]);
  });

  it('switches a device that onboarded with the old unticked box to the default once', () => {
    localStorage.removeItem(KEYS.usageSharingDefaultOn);
    consent(false); // the old default, written by a box nobody ticked
    expect(applyUsageSharingDefault()).toBe(true);
    expect(consented()).toBe(true);
    // Later choices stand: the switch is applied once per device.
    consent(false);
    expect(applyUsageSharingDefault()).toBe(false);
    expect(consented()).toBe(false);
    // A device that never stored a choice needs no switch and no notice.
    localStorage.removeItem(KEYS.usageSharingDefaultOn);
    localStorage.removeItem(KEYS.analyticsConsent);
    expect(applyUsageSharingDefault()).toBe(false);
  });
});

describe('isOpaqueScriptError', () => {
  it('skips the browser stand-in for a cross-origin script error, keeps real ones', async () => {
    const { isOpaqueScriptError } = await import('./telemetry');
    expect(isOpaqueScriptError({ message: 'Script error.', filename: '', error: null })).toBe(true);
    expect(isOpaqueScriptError({ message: 'Script error.', filename: 'https://www.vinaxmusic.online/assets/a.js', error: null })).toBe(false);
    expect(isOpaqueScriptError({ message: 'Uncaught TypeError: x is undefined', filename: '', error: null })).toBe(false);
  });
});

describe('schema 16 — time in the app and how VinaX runs', () => {
  const setVisibility = (v: 'visible' | 'hidden') => Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v });
  afterEach(() => setVisibility('visible'));

  it('on screen with nothing playing, a presence about once a minute; none while hidden or without consent', async () => {
    consent(true);
    setVisibility('visible');
    initTelemetry();
    await vi.advanceTimersByTimeAsync(3 * 60_000);
    const n = posted().filter((b) => b.type === 'presence').length;
    expect(n).toBeGreaterThanOrEqual(2);
    expect(n).toBeLessThanOrEqual(3);
    setVisibility('hidden');
    fetchMock.mockClear();
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(posted().filter((b) => b.type === 'presence')).toHaveLength(0);
    disposeTelemetry();
    consent(false);
    setVisibility('visible');
    initTelemetry();
    await vi.advanceTimersByTimeAsync(3 * 60_000);
    expect(posted()).toHaveLength(0);
  });

  it('every event says how VinaX runs: a browser tab here, installed when standalone', async () => {
    consent(true);
    initTelemetry();
    await vi.advanceTimersByTimeAsync(0);
    expect(posted()[0]?.display).toBe('tab');
    const { displayMode } = await import('./telemetry');
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === '(display-mode: standalone)' }));
    expect(displayMode()).toBe('installed');
  });
});

describe('1.19.2 browser notices that are not app errors', () => {
  it('knows the ResizeObserver notice in both wordings, and nothing else', () => {
    expect(isResizeObserverNotice('ResizeObserver loop limit exceeded')).toBe(true);
    expect(isResizeObserverNotice('ResizeObserver loop completed with undelivered notifications.')).toBe(true);
    expect(isResizeObserverNotice('TypeError: x is undefined')).toBe(false);
    expect(isResizeObserverNotice(undefined)).toBe(false);
  });
});
