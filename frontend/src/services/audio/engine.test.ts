// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Song } from '@/types';

vi.mock('@/services/downloads', () => ({ getOfflineSources: () => [] }));
const { orderedSources, recoveryAction } = await import('./engine');

const song = (qualities: string[]): Song =>
  ({ audio: qualities.map((quality, i) => ({ quality, url: String.fromCharCode(97 + i) })) } as unknown as Song);

describe('orderedSources', () => {
  const s = song(['48kbps', '160kbps', '320kbps']); // a=48 b=160 c=320

  it('high preference puts the highest bitrate first', () => {
    expect(orderedSources(s, 'high')[0]).toBe('c');
  });
  it('medium targets ~160 kbps', () => {
    expect(orderedSources(s, 'medium')[0]).toBe('b');
  });
  it('low targets ~96 kbps (nearest)', () => {
    expect(orderedSources(s, 'low')[0]).toBe('a');
  });
  it('returns [] for a song that arrived without its streams, instead of throwing', () => {
    expect(orderedSources({ id: 'x', title: 'From a room' } as unknown as Song, 'high')).toEqual([]);
  });
  it('returns [] when there are no audio variants', () => {
    expect(orderedSources(song([]), 'high')).toEqual([]);
  });
  it('drops variants without a URL', () => {
    const t = { audio: [{ quality: '320kbps', url: '' }, { quality: '160kbps', url: 'x' }] } as unknown as Song;
    expect(orderedSources(t, 'high')).toEqual(['x']);
  });
});

describe('recoveryAction (network-drop / handoff recovery)', () => {
  it('retries the same source once when it had been playing fine', () => {
    expect(recoveryAction(true, false)).toBe('retry-same');
  });
  it('advances after the one retry is spent', () => {
    expect(recoveryAction(true, true)).toBe('advance');
  });
  it('advances immediately for a source that never played', () => {
    expect(recoveryAction(false, false)).toBe('advance');
    expect(recoveryAction(false, true)).toBe('advance');
  });
});

/* ------------------------------------------------------------------ engine */

interface Deferred {
  resolve(): void;
  reject(err: unknown): void;
}

/** Minimal HTMLAudioElement stand-in: events + the fields the engine reads. */
class FakeAudio extends EventTarget {
  static instances: FakeAudio[] = [];
  src = '';
  currentSrc = '';
  volume = 1;
  muted = false;
  paused = true;
  ended = false;
  currentTime = 0;
  duration = 200;
  readyState = 0;
  networkState = 0;
  playbackRate = 1;
  preload = '';
  crossOrigin: string | null = null;
  error: { code: number } | null = null;
  loads = 0;
  plays: Deferred[] = [];

  constructor() {
    super();
    FakeAudio.instances.push(this);
  }
  load(): void {
    this.loads += 1;
    this.currentSrc = this.src;
    this.error = null;
    this.networkState = 2;
  }
  play(): Promise<void> {
    this.paused = false;
    return new Promise<void>((resolve, reject) => {
      this.plays.push({ resolve, reject });
    });
  }
  pause(): void {
    if (this.paused) return;
    this.paused = true;
    this.dispatchEvent(new Event('pause'));
  }
  removeAttribute(): void {
    this.src = '';
  }
  emit(type: string): void {
    this.dispatchEvent(new Event(type));
  }
  /** Simulate the element giving up on its current source. */
  fail(): void {
    this.error = { code: 4 };
    this.networkState = 3;
    this.paused = true;
    this.emit('error');
  }
}

(globalThis as unknown as { Audio: typeof FakeAudio }).Audio = FakeAudio;

const { audioEngine, rampAt } = await import('./engine');
type Callbacks = Parameters<typeof audioEngine.init>[0];

function callbacks(): { [K in keyof Required<Callbacks>]: ReturnType<typeof vi.fn> } {
  return {
    onTime: vi.fn(),
    onPlayState: vi.fn(),
    onBuffering: vi.fn(),
    onEnded: vi.fn(),
    onFatalError: vi.fn(),
    onSource: vi.fn(),
    onBlocked: vi.fn(),
  };
}

const track = (id: string, urls: string[]): Song =>
  ({ id, audio: urls.map((url, i) => ({ quality: `${320 - i * 100}kbps`, url })) } as unknown as Song);

function setHidden(hidden: boolean): void {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
}

/** Fresh engine element + callbacks per test. */
function boot(): { el: FakeAudio; cb: ReturnType<typeof callbacks> } {
  audioEngine.destroy();
  FakeAudio.instances = [];
  const cb = callbacks();
  audioEngine.init(cb as unknown as Callbacks);
  audioEngine.setVolume(1); // the singleton remembers the last test's target
  return { el: FakeAudio.instances[0], cb };
}

const flush = async (): Promise<void> => {
  await Promise.resolve();
  await Promise.resolve();
};

describe('AudioEngine', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    setHidden(false);
  });
  afterEach(() => {
    audioEngine.destroy();
    setHidden(false);
    vi.useRealTimers();
  });

  describe('fades', () => {
    it('a cancelled sleep fade does not pause later', () => {
      const { el } = boot();
      audioEngine.load(track('a', ['u1']), 'high', true);
      const done = vi.fn();
      audioEngine.fadeOutAndPause(8000, done);
      vi.advanceTimersByTime(200);
      audioEngine.setVolume(0.8); // cancels the fade
      vi.advanceTimersByTime(10_000);
      expect(done).not.toHaveBeenCalled();
      expect(el.volume).toBe(0.8);
      expect(el.paused).toBe(false);
    });

    it('a cancelled crossfade tail does not zero the volume later', () => {
      const { el } = boot();
      audioEngine.load(track('a', ['u1']), 'high', true);
      audioEngine.fadeOut(1200);
      vi.advanceTimersByTime(200);
      audioEngine.setVolume(0.8);
      vi.advanceTimersByTime(2000);
      expect(el.volume).toBe(0.8);
    });

    it('a fade that ran to completion is inert afterwards too', () => {
      const { el } = boot();
      audioEngine.load(track('a', ['u1']), 'high', true);
      const done = vi.fn();
      audioEngine.fadeOutAndPause(1000, done);
      vi.advanceTimersByTime(1100);
      expect(done).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(5000);
      expect(done).toHaveBeenCalledTimes(1);
      expect(el.volume).toBe(1); // restored to the target for the next play
    });

    it('keeps moving in a hidden tab and ends on time, with coarse ticks (no snap to the target)', () => {
      const { el } = boot();
      audioEngine.load(track('a', ['u1']), 'high', true);
      setHidden(true);
      audioEngine.fadeOut(4000);
      expect(el.volume).toBe(1);
      vi.advanceTimersByTime(2000);
      expect(el.volume).toBeCloseTo(0.5, 1);
      vi.advanceTimersByTime(2000);
      expect(el.volume).toBe(0);
    });
  });

  describe('crossfade overlap', () => {
    /** Song a playing, b preloaded on the second element. */
    function playingWithPreload(): { a: FakeAudio; pre: FakeAudio; cb: ReturnType<typeof callbacks> } {
      const { el: a, cb } = boot();
      audioEngine.load(track('a', ['u1']), 'high', true);
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
      audioEngine.preloadNext('u2');
      const pre = FakeAudio.instances[1];
      pre.readyState = 4;
      return { a, pre, cb };
    }

    it('plays the next song on the preloaded element while the old one fades out', () => {
      const { a, pre, cb } = playingWithPreload();
      a.volume = 0.8;
      expect(audioEngine.overlap(4000)).toBe(true);
      audioEngine.load(track('b', ['u2']), 'high', true);
      expect(pre.loads).toBe(0); // its buffered data is used as is
      expect(pre.src).toBe('u2');
      expect(pre.paused).toBe(false);
      expect(pre.muted).toBe(false);
      expect(pre.volume).toBe(0);
      expect(audioEngine.currentSongId).toBe('b');
      // The old element keeps playing, going down, and no longer reports.
      vi.advanceTimersByTime(2000);
      expect(a.paused).toBe(false);
      expect(a.volume).toBeCloseTo(0.4, 1);
      cb.onEnded.mockClear();
      a.emit('ended');
      expect(cb.onEnded).not.toHaveBeenCalled();
      // The new one does.
      pre.emit('timeupdate');
      expect(cb.onTime).toHaveBeenLastCalledWith(0, 200);
      vi.advanceTimersByTime(2100);
      expect(a.paused).toBe(true);
      expect(a.src).toBe('');
    });

    it('with timers held (a WebView with the screen off), timeupdate still moves the fade-in and the tail', () => {
      const { a, pre } = playingWithPreload();
      audioEngine.overlap(4000);
      audioEngine.load(track('b', ['u2']), 'high', true);
      audioEngine.fadeIn(4000);
      expect(pre.volume).toBe(0);
      vi.setSystemTime(Date.now() + 2000); // the clock moves, no timer fires
      pre.emit('timeupdate');
      expect(pre.volume).toBeCloseTo(0.5, 1);
      expect(a.volume).toBeCloseTo(0.5, 1);
      vi.setSystemTime(Date.now() + 2500);
      pre.emit('timeupdate');
      expect(pre.volume).toBe(1);
      expect(a.paused).toBe(true);
    });

    it('a fresh element when the preload holds another song', () => {
      const { pre } = playingWithPreload();
      expect(audioEngine.overlap(4000)).toBe(true);
      audioEngine.load(track('c', ['u3']), 'high', true);
      expect(pre.src).toBe('u3');
      expect(pre.loads).toBe(1);
    });

    it('a skip or a pause during the overlap stops the old song at once', () => {
      const { a } = playingWithPreload();
      audioEngine.overlap(4000);
      audioEngine.load(track('b', ['u2']), 'high', true);
      audioEngine.load(track('c', ['u3']), 'high', true); // the listener skipped
      expect(a.paused).toBe(true);
      const second = playingWithPreload();
      audioEngine.overlap(4000);
      audioEngine.load(track('b', ['u2']), 'high', true);
      audioEngine.pause();
      expect(second.a.paused).toBe(true);
    });

    it('mute reaches the old song too', () => {
      const { a } = playingWithPreload();
      audioEngine.overlap(4000);
      audioEngine.setMuted(true);
      expect(a.muted).toBe(true);
    });

    it('refuses, changing nothing, when paused or while the sound chain is on', () => {
      const { a } = playingWithPreload();
      audioEngine.pause();
      expect(audioEngine.overlap(4000)).toBe(false);
      audioEngine.play();
      audioEngine.setAnalysisEnabled(true);
      expect(audioEngine.overlap(4000)).toBe(false);
      audioEngine.setAnalysisEnabled(false);
      expect(audioEngine.currentSongId).toBe('a');
      expect(a.paused).toBe(false);
    });
  });

  describe('wantAutoplay follows play() / pause()', () => {
    it('a recovery reload after pause() does not restart playback', () => {
      const { el } = boot();
      audioEngine.load(track('a', ['u1', 'u2']), 'high', true);
      expect(el.plays).toHaveLength(1);
      audioEngine.pause();
      el.fail(); // never played → advance to u2
      expect(el.src).toBe('u2');
      expect(el.plays).toHaveLength(1);
    });

    it('a recovery reload after play() resumes playback', () => {
      const { el } = boot();
      audioEngine.load(track('a', ['u1', 'u2']), 'high', false);
      expect(el.plays).toHaveLength(0);
      audioEngine.play();
      expect(el.plays).toHaveLength(1);
      el.fail();
      expect(el.src).toBe('u2');
      expect(el.plays).toHaveLength(2);
    });

    it('a finished sleep fade leaves recovery paused', () => {
      const { el } = boot();
      audioEngine.load(track('a', ['u1', 'u2']), 'high', true);
      audioEngine.fadeOutAndPause(1000, () => undefined);
      vi.advanceTimersByTime(1100);
      expect(el.paused).toBe(true);
      el.fail();
      expect(el.src).toBe('u2');
      expect(el.plays).toHaveLength(1);
    });
  });

  it('play() after every source failed starts over at the last position', () => {
    const { el, cb } = boot();
    audioEngine.load(track('a', ['u1', 'u2']), 'high', true);
    el.currentTime = 42;
    el.emit('timeupdate');
    el.fail(); // u1 had played → one same-source retry
    el.fail(); // retry spent → u2
    el.fail(); // u2 never played → fatal
    expect(cb.onFatalError).toHaveBeenCalledWith('a', 'unsupported source (stream)');
    const playsBefore = el.plays.length;
    const loadsBefore = el.loads;
    audioEngine.play();
    expect(el.src).toBe('u1');
    expect(el.loads).toBe(loadsBefore + 1);
    expect(el.plays).toHaveLength(playsBefore + 1);
    el.currentTime = 0;
    el.emit('loadeddata');
    expect(el.currentTime).toBe(42);
  });

  describe('lastInterruptionAt', () => {
    const interrupt = (el: FakeAudio): void => {
      el.currentTime = 10;
      vi.advanceTimersByTime(5000); // well past the intentional-pause window
      el.pause(); // the OS paused us — not engine.pause()
    };

    it('is set by an unrequested pause and cleared by play()', () => {
      const { el } = boot();
      audioEngine.load(track('a', ['u1']), 'high', true);
      interrupt(el);
      expect(audioEngine.lastInterruptionAt).toBeGreaterThan(0);
      audioEngine.play();
      expect(audioEngine.lastInterruptionAt).toBe(0);
    });

    it('is cleared by a deliberate pause()', () => {
      const { el } = boot();
      audioEngine.load(track('a', ['u1']), 'high', true);
      interrupt(el);
      audioEngine.pause();
      expect(audioEngine.lastInterruptionAt).toBe(0);
    });

    it('is cleared by load()', () => {
      const { el } = boot();
      audioEngine.load(track('a', ['u1']), 'high', true);
      interrupt(el);
      audioEngine.load(track('b', ['u3']), 'high', false);
      expect(audioEngine.lastInterruptionAt).toBe(0);
    });
  });

  describe('1.35.8 — a sound graph left asleep after a call', () => {
    /** A stand-in effects module whose context is in `state`. */
    const fakeEffects = (state: { v: string }, attachedTo: () => unknown) => ({
      isAttached: (el: unknown) => el === attachedTo(),
      contextState: () => state.v,
      resumeContext: vi.fn(),
      detachEffects: vi.fn(),
      clearBypass: vi.fn(),
    });
    const engineInternals = () => audioEngine as unknown as { effectsMod: unknown; effectsOn: boolean; el: unknown };

    it('wakes the graph when the song plays again, and plays straight if it stays asleep', () => {
      const { el } = boot();
      audioEngine.load(track('a', ['u1']), 'high', true);
      el.currentTime = 30;
      const state = { v: 'interrupted' };
      const mod = fakeEffects(state, () => el);
      engineInternals().effectsMod = mod;
      el.paused = false;
      el.emit('playing');
      expect(mod.resumeContext).toHaveBeenCalled();
      const before = FakeAudio.instances.length;
      vi.advanceTimersByTime(1_500);
      // Still asleep: a fresh element continues the song without the graph.
      expect(FakeAudio.instances.length).toBe(before + 1);
      expect(engineInternals().el).not.toBe(el);
      expect((engineInternals().el as FakeAudio).crossOrigin).toBeNull();
      engineInternals().effectsMod = undefined;
    });

    it('keeps the graph when it wakes up in time', () => {
      const { el } = boot();
      audioEngine.load(track('a', ['u1']), 'high', true);
      const state = { v: 'suspended' };
      engineInternals().effectsMod = fakeEffects(state, () => el);
      el.paused = false;
      el.emit('playing');
      state.v = 'running';
      const before = FakeAudio.instances.length;
      vi.advanceTimersByTime(1_500);
      expect(FakeAudio.instances.length).toBe(before);
      expect(engineInternals().el).toBe(el);
      engineInternals().effectsMod = undefined;
    });

    it('a new song in the background does not join a sleeping graph', () => {
      const { el } = boot();
      const state = { v: 'interrupted' };
      engineInternals().effectsMod = fakeEffects(state, () => null);
      engineInternals().effectsOn = true;
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      try {
        audioEngine.load(track('b', ['u2']), 'high', true);
        expect((engineInternals().el as FakeAudio).crossOrigin).toBeNull();
        state.v = 'running';
        audioEngine.load(track('c', ['u3']), 'high', true);
        expect((engineInternals().el as FakeAudio).crossOrigin).toBe('anonymous');
      } finally {
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
        engineInternals().effectsOn = false;
        engineInternals().effectsMod = undefined;
        void el;
      }
    });
  });

  describe('playStubborn (Android presses play as a call ends)', () => {
    /** The song was playing, then the call paused it. */
    const pausedByCall = (): ReturnType<typeof boot> => {
      const b = boot();
      audioEngine.load(track('a', ['u1']), 'high', true);
      b.el.currentTime = 10;
      vi.advanceTimersByTime(5000);
      b.el.pause();
      return b;
    };

    it('tries again while the phone still holds the audio, then stops once it plays', async () => {
      const { el } = pausedByCall();
      const before = el.plays.length;
      audioEngine.playStubborn();
      expect(el.plays.length).toBe(before + 1);
      el.pause(); // the phone took the audio straight back
      vi.advanceTimersByTime(1_500);
      expect(el.plays.length).toBe(before + 2);
      // This one sticks: no more tries.
      vi.advanceTimersByTime(60_000);
      expect(el.plays.length).toBe(before + 2);
    });

    it('a refused play while trying counts as an interruption, not a pause by the listener', async () => {
      const { el, cb } = pausedByCall();
      audioEngine.playStubborn();
      cb.onPlayState.mockClear();
      el.paused = true;
      el.plays[el.plays.length - 1].reject(new DOMException('no focus', 'NotAllowedError'));
      await flush();
      expect(cb.onPlayState).toHaveBeenCalledWith(false);
      expect(audioEngine.lastInterruptionAt).toBeGreaterThan(0);
    });

    it('a deliberate pause or a new song ends the tries', () => {
      const { el } = pausedByCall();
      audioEngine.playStubborn();
      audioEngine.pause();
      const n = el.plays.length;
      vi.advanceTimersByTime(60_000);
      expect(el.plays.length).toBe(n);
      audioEngine.playStubborn();
      audioEngine.load(track('b', ['u2']), 'high', false);
      const m = el.plays.length;
      vi.advanceTimersByTime(60_000);
      expect(el.plays.length).toBe(m);
    });

    it('gives up after its last try', () => {
      const { el } = pausedByCall();
      const before = el.plays.length;
      // The phone never gives the audio back: every play leaves it paused.
      el.play = () => new Promise<void>((resolve, reject) => { el.plays.push({ resolve, reject }); });
      audioEngine.playStubborn();
      vi.advanceTimersByTime(120_000);
      expect(el.plays.length).toBe(before + 6); // the first play and five tries
    });
  });

  describe('stale play() promises', () => {
    it('ignores a rejection from a superseded load', async () => {
      const { el, cb } = boot();
      audioEngine.load(track('a', ['u1']), 'high', true);
      audioEngine.load(track('b', ['u2']), 'high', true);
      cb.onPlayState.mockClear();
      cb.onBlocked.mockClear();
      el.plays[0].reject(new DOMException('blocked', 'NotAllowedError'));
      await flush();
      expect(cb.onPlayState).not.toHaveBeenCalled();
      expect(cb.onBlocked).not.toHaveBeenCalled();
    });

    it('ignores AbortError from the current load and from play()', async () => {
      const { el, cb } = boot();
      audioEngine.load(track('a', ['u1']), 'high', true);
      audioEngine.play();
      cb.onPlayState.mockClear();
      el.plays[0].reject(new DOMException('interrupted', 'AbortError'));
      el.plays[1].reject(new DOMException('interrupted', 'AbortError'));
      await flush();
      expect(cb.onPlayState).not.toHaveBeenCalled();
    });

    it('still reports a genuine autoplay block', async () => {
      const { el, cb } = boot();
      audioEngine.load(track('a', ['u1']), 'high', true);
      el.plays[0].reject(new DOMException('blocked', 'NotAllowedError'));
      await flush();
      expect(cb.onPlayState).toHaveBeenCalledWith(false);
      expect(cb.onBlocked).toHaveBeenCalledTimes(1);
    });
  });

  describe('position survives a second recovery hop', () => {
    it('keeps lastTime while a recovery seek is pending', () => {
      const { el } = boot();
      audioEngine.load(track('a', ['u1', 'u2', 'u3']), 'high', true);
      el.currentTime = 60;
      el.emit('timeupdate');
      el.fail(); // same-source retry, pendingSeek = 60
      el.currentTime = 0;
      el.emit('timeupdate'); // fresh load reports 0:00 before the seek lands
      el.fail(); // second hop → u2
      expect(el.src).toBe('u2');
      el.emit('loadeddata');
      expect(el.currentTime).toBe(60);
    });

    it('reloadWithSources resumes at the last position', () => {
      const { el } = boot();
      audioEngine.load(track('a', ['u1']), 'high', true);
      el.currentTime = 75;
      el.emit('timeupdate');
      expect(audioEngine.reloadWithSources(['fresh'])).toBe(true);
      el.currentTime = 0;
      el.emit('loadeddata');
      expect(el.src).toBe('fresh');
      expect(el.currentTime).toBe(75);
    });
  });

  describe('disco lights and the sound chain', () => {
    afterEach(() => {
      audioEngine.setAnalysisEnabled(false);
      audioEngine.setEffectsEnabled(false);
    });

    it('opening the lights reloads the song in CORS mode at the same spot', () => {
      const { el } = boot();
      audioEngine.load(track('a', ['u1']), 'high', true);
      el.currentTime = 42;
      const loads = el.loads;
      audioEngine.setAnalysisEnabled(true);
      expect(el.crossOrigin).toBe('anonymous');
      expect(el.loads).toBe(loads + 1);
      el.currentTime = 0; // the fresh load starts at 0:00 until the seek lands
      el.emit('loadeddata');
      expect(el.currentTime).toBe(42);
    });

    it('the Sound effects switch going off does not take the chain from open lights', () => {
      const { el } = boot();
      audioEngine.load(track('a', ['u1']), 'high', true);
      audioEngine.setAnalysisEnabled(true);
      audioEngine.setEffectsEnabled(false);
      expect(el.crossOrigin).toBe('anonymous');
    });

    it('closing the lights never interrupts the song', () => {
      const { el } = boot();
      audioEngine.load(track('a', ['u1']), 'high', true);
      audioEngine.setAnalysisEnabled(true);
      const loads = el.loads;
      audioEngine.setAnalysisEnabled(false);
      expect(el.loads).toBe(loads);
      expect(FakeAudio.instances).toHaveLength(1);
      expect(el.paused).toBe(false);
    });
  });
});

describe('rampAt', () => {
  it('is a straight line from `from` to `to`, clamped to the fade and to 0..1', () => {
    expect(rampAt(1, 0, 1000, 4000, 1000)).toBe(1);
    expect(rampAt(1, 0, 1000, 4000, 2000)).toBe(0.75);
    expect(rampAt(0, 0.8, 0, 5000, 2500)).toBeCloseTo(0.4);
    expect(rampAt(1, 0, 1000, 4000, 9000)).toBe(0);
    expect(rampAt(1, 0, 1000, 4000, 0)).toBe(1); // a clock that went backwards
    expect(rampAt(0, 1.5, 0, 0, 0)).toBe(1); // no length: the target, clamped
  });
});

describe('mediaErrorDetail', () => {
  it('names the failure and where the source lives, without ids', async () => {
    const { mediaErrorDetail } = await import('./engine');
    expect(mediaErrorDetail({ code: 2 }, 'https://aac.saavncdn.com/208/abc_320.mp4')).toBe('network (aac.saavncdn.com)');
    expect(mediaErrorDetail({ code: 4, message: 'MEDIA_ELEMENT_ERROR: Format error' }, 'blob:https://x/1')).toBe(
      'unsupported source (saved song (blob)): MEDIA_ELEMENT_ERROR: Format error',
    );
    expect(mediaErrorDetail({ code: 3 }, 'https://localhost/_capacitor_file_/data/user/0/a.mp4')).toBe('decode (saved song (file))');
    expect(mediaErrorDetail(null, undefined)).toBe('unknown (no source)');
  });
});
