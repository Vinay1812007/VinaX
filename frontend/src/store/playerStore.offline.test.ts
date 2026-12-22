// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Song } from '@/types';

interface EngineHandlers {
  onTime(currentTime: number, duration: number): void;
  onEnded(): void;
  onFatalError(songId: string, detail?: string): void;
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
  orderedSources: (s?: Song) => (s?.audio.length ? s.audio.map((a) => a.url) : ['https://cdn.test/a.mp3']),
}));
vi.mock('@/services/media-session', () => ({ setMediaHandlers: vi.fn(), updateMediaMetadata: vi.fn(), updatePlaybackState: vi.fn(), updatePositionState: vi.fn() }));
vi.mock('@/services/personalization/updater', () => ({ recordComplete: vi.fn(), recordPlay: vi.fn(), recordQueueAdd: vi.fn(), recordSkip: vi.fn() }));
vi.mock('@/services/native', () => ({ checkNotificationOnFirstPlay: vi.fn(), haptic: vi.fn(), isNativePlatform: () => false, platformName: () => 'web' }));
vi.mock('@/services/cast', () => ({ useCastStore: { getState: () => ({ connected: false }) }, castInterceptPlayPause: () => false, castInterceptSeek: () => false, castInterceptVolume: () => false, castMime: vi.fn() }));
vi.mock('@/services/analytics/telemetry', () => ({ trackSkip: vi.fn(), trackComplete: vi.fn(), reportError: (...a: unknown[]) => reportErrorMock(...a) }));
vi.mock('@/services/recommendation/transitions', () => ({ recordTransition: vi.fn(), transitionScore: () => 0 }));
const recommendMock = vi.fn(async (): Promise<Song[]> => []);
vi.mock('@/services/autoplay', () => ({ onLike: () => () => undefined,
  findAutoplaySongs: () => recommendMock(),
  pickAutoplay: (songs: Song[], queue: Song[]) => songs.filter((s) => !queue.some((q) => q.id === s.id)),
}));
const reportErrorMock = vi.fn();
const net = vi.hoisted(() => ({ offline: true }));
vi.mock('@/services/network', () => ({ isOfflineForSure: () => net.offline, checkConnection: () => Promise.resolve(!net.offline) }));
const toasts: string[] = [];
vi.mock('./toastStore', () => ({ toast: (m: string) => toasts.push(m), toastNavigate: vi.fn() }));
const findTwinsMock = vi.fn<(s: Song) => Promise<Song[]>>();
vi.mock('@/services/api/twin', () => ({ findTwins: (s: Song) => findTwinsMock(s) }));
const getSongMock = vi.fn<(id: string) => Promise<Song>>();
vi.mock('@/services/api', () => ({ getSong: (id: string) => getSongMock(id) }));

import { usePlayerStore } from './playerStore';
import { useSettingsStore } from './settingsStore';
import { useHistoryStore } from './historyStore';

import { useDownloadsStore } from './downloadsStore';

const song = (id: string): Song => ({ kind: 'song', id, title: id, subtitle: 'Artist', artists: [{ id: `a-${id}`, name: `Artist ${id}` }], album: null, images: [], audio: [], duration: 200, language: 'telugu', year: '2024', explicit: false, hasLyrics: false, playCount: null });
const [a, b, c, d, e, f] = ['a', 'b', 'c', 'd', 'e', 'f'].map(song);
const player = () => usePlayerStore.getState();
const now = () => player().queue[player().index]?.id;
const save = (...songs: Song[]) => useDownloadsStore.setState({ items: Object.fromEntries(songs.map((s) => [s.id, { song: s, addedAt: 1 }])) });

beforeEach(() => {
  net.offline = true;
  toasts.length = 0;
  useHistoryStore.setState({ entries: [] });
  useSettingsStore.setState({ kidMode: false, crossfade: false, resumePlayback: false, autoplay: false, mutedLanguages: [] });
  usePlayerStore.setState({ queue: [], runs: [], index: 0, repeat: 'off', shuffle: false, currentTime: 0, duration: 0, isPlaying: false });
  player().initEngine();
});
afterEach(() => useDownloadsStore.setState({ items: {} }));

/** 1.38 — with no connection the player uses what is on the device and never churns through the rest. */
describe('playing with no connection', () => {
  it('goes straight to the next saved song, however many are in between', () => {
    save(a, f);
    player().playQueue([a, b, c, d, e, f], 0);
    player().next();
    expect(now()).toBe('f');
    player().prev();
    expect(now()).toBe('a');
  });

  it('says why when a song that is not saved is tapped, and leaves what is playing alone', () => {
    save(a);
    player().playQueue([a, b], 0);
    player().playQueue([a, b], 1);
    player().playAt(1);
    expect(now()).toBe('a');
    expect(toasts.filter((t) => t.includes('isn’t downloaded'))).toHaveLength(2);
  });

  it('Play all starts with the saved songs, or says that none is', () => {
    save(c, d);
    player().playQueue([a, b, c, d], 0, { all: true });
    expect(player().queue.map((s) => s.id)).toEqual(['c', 'd']);
    save();
    player().playQueue([a, b], 0, { all: true });
    expect(now()).toBe('c');
    expect(toasts[toasts.length - 1]).toContain('none of these songs');
  });

  it('stops with a reason when nothing further is saved', () => {
    save(a);
    player().playQueue([a, b, c], 0);
    engine.handlers?.onEnded();
    expect(player().isPlaying).toBe(false);
    expect(toasts[toasts.length - 1]).toContain('Download songs');
  });

  it('Autoplay goes on with other downloads', async () => {
    save(a, d);
    useSettingsStore.setState({ autoplay: true });
    player().playQueue([a, b], 0);
    player().next();
    await vi.waitFor(() => expect(now()).toBe('d'));
    expect(recommendMock).not.toHaveBeenCalled();
  });

  it('online, everything is as before', () => {
    net.offline = false;
    save(a);
    player().playQueue([a, b, c], 0);
    player().next();
    expect(now()).toBe('b');
  });
});
