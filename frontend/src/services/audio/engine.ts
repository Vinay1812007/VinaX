import { traceEnd, traceStart, traceStep } from './callTrace';
import type { Song } from '@/types';
import { dropBrokenCachedAudio, getOfflineSources } from '@/services/downloads';
import { useSettingsStore } from '@/store/settingsStore';

import { networkFacts, orderByQuality, resolveStreamQuality, type AudioQualityPref, type StreamQualityPref } from './quality';
import { iosWeb } from '@/utils/platform';

export type { AudioQualityPref, StreamQualityPref };

/**
 * Order a song's audio variants by the user's quality preference — by NUMERIC
 * bitrate, so it's robust to however each upstream labels its streams (some
 * return "320kbps", some "320", some list them low-to-high). "high" always puts
 * the highest available bitrate first; "medium"/"low" target ~160/~96 kbps and
 * fall back to the nearest. Previously an unrecognized label sorted the LOWEST
 * bitrate first, so headphones/Bluetooth got 48-96 kbps even on "high".
 */
/**
 * Bluetooth/output-handoff recovery policy: a source that has actually played
 * gets ONE same-position retry before stepping down a tier; a URL that never
 * played advances immediately. Pure so the rule is locked by unit tests.
 */
export function recoveryAction(srcPlayedOk: boolean, retriedCurrentSrc: boolean): 'retry-same' | 'advance' {
  return srcPlayedOk && !retriedCurrentSrc ? 'retry-same' : 'advance';
}

/**
 * A fade's volume at `now`: a straight line from `from` (at `t0`) to `to`
 * (`ms` later), clamped. Read from the clock, so the once-a-second timer of a
 * hidden tab or a phone with the screen off still lands on time.
 */
export function rampAt(from: number, to: number, t0: number, ms: number, now: number): number {
  const t = ms > 0 ? Math.min(1, Math.max(0, (now - t0) / ms)) : 1;
  return Math.min(1, Math.max(0, from + (to - from) * t));
}

/** HTMLMediaElement.NETWORK_NO_SOURCE — no usable source on the element. */
const NETWORK_NO_SOURCE = 3;
/** HTMLMediaElement.HAVE_FUTURE_DATA — enough is buffered to keep playing. */
const HAVE_FUTURE_DATA = 3;

/** playStubborn: how long it keeps trying, and the waits between its tries. */
const STUBBORN_MS = 30_000;
const STUBBORN_STEPS_MS = [1_500, 3_000, 5_000, 8_000, 12_000];

/** play() rejects with AbortError when a newer load()/pause() interrupted it. */
function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError';
}

export function orderedSources(song: Song, pref: StreamQualityPref): string[] {
  // A song that arrived without its streams (a Listen Together room keeps
  // only the id and artwork; a playlist saved from one did too) has no
  // sources: the player then looks the song up again instead of crashing.
  const audio = Array.isArray(song.audio) ? song.audio : [];
  return orderByQuality(audio.filter((v) => v?.url), resolveStreamQuality(pref)).map((v) => v.url);
}

export interface EngineCallbacks {
  onTime(current: number, duration: number): void;
  onPlayState(playing: boolean): void;
  onBuffering(buffering: boolean): void;
  onEnded(): void;
  /** All audio sources for the current song failed; `detail` is the last failure in words (absent when it only stalled). */
  onFatalError(songId: string, detail?: string): void;
  /** Fired whenever the active stream changes — bitrate (kbps) or null if unknown/offline. */
  onSource?(bitrate: number | null): void;
  /** Autoplay was blocked by the browser (needs a user gesture). */
  onBlocked?(): void;
}

/**
 * Singleton playback engine over a single HTMLAudioElement. Owns source
 * fallback (a bad CDN URL silently advances to the next quality variant),
 * keeps listeners attached exactly once, and reports state upward through
 * callbacks — the Zustand player store is the single consumer.
 */
/** How long a woken Web Audio graph may take before the song plays straight instead (ms). */
const AUDIBLE_CHECK_MS = 1500;

class AudioEngine {
  private el: HTMLAudioElement | null = null;
  private sinkId = '';
  private cb: EngineCallbacks | null = null;
  private song: Song | null = null;
  private sources: string[] = [];
  private sourceIdx = 0;
  /** Set on element pauses we didn't request — call / audio-focus loss. */
  lastInterruptionAt = 0;
  private lastIntentionalPause = 0;
  /** playStubborn: when its tries end (0 = not trying), the next try's timer and the tries made. */
  private stubbornUntil = 0;
  private stubbornTimer: ReturnType<typeof setTimeout> | null = null;
  private stubbornTries = 0;
  private wantAutoplay = false;
  private lastTime = 0;
  private srcPlayedOk = false;
  private retriedCurrentSrc = false;
  /** The current song's last media error, for the report if nothing plays it. */
  private lastFailure: string | undefined;
  private pendingSeek = 0;
  private stallTimer: number | null = null;
  /** Bumped per applySource so a superseded play() promise can tell it is stale. */
  private loadToken = 0;

  init(cb: EngineCallbacks): void {
    this.cb = cb;
    if (this.el) return;
    this.el = this.createElement();
    // v5.19.0 — effects persisted on: pull the lazy chain in now so the first
    // track already plays through it (the bridge wires the settings sub).
    if (useSettingsStore.getState().soundEffects) this.setEffectsEnabled(true);
  }

  /** Build a playback element with every listener attached. Listeners are
   *  bound to an AbortController so a replaced element (effects toggle /
   *  bypass) stops reporting the moment it is retired. */
  private createElement(el: HTMLAudioElement = new Audio()): HTMLAudioElement {
    this.elAbort?.abort();
    const ac = new AbortController();
    this.elAbort = ac;
    const on = { signal: ac.signal };
    this.applySink(el);
    el.preload = 'auto';
    el.addEventListener('timeupdate', () => {
      this.clearStall();
      // Media events keep coming where timers may be held (a WebView with the
      // screen off): they move a running fade and crossfade tail on too.
      this.fadeTick?.();
      this.tailTick?.();
      // While a recovery seek is still pending the element reports the fresh
      // load's 0:00 — recording that would lose the position on a second hop.
      if (this.pendingSeek === 0) this.lastTime = el.currentTime;
      if (el.currentTime > 1.5) this.srcPlayedOk = true;
      this.cb?.onTime(el.currentTime, Number.isFinite(el.duration) ? el.duration : 0);
    }, on);
    el.addEventListener('durationchange', () =>
      this.cb?.onTime(el.currentTime, Number.isFinite(el.duration) ? el.duration : 0),
    on);
    el.addEventListener('play', () => this.cb?.onPlayState(true), on);
    el.addEventListener('pause', () => {
      this.clearStall();
      // A pause we didn't ask for (phone call, audio-focus loss): remember it
      // so the app can auto-resume once it regains the foreground.
      if (Date.now() - this.lastIntentionalPause > 1500 && !el.ended && el.currentTime > 0) {
        this.lastInterruptionAt = Date.now();
        traceStart('P');
      }
      this.cb?.onPlayState(false);
    }, on);
    el.addEventListener('waiting', () => {
      this.cb?.onBuffering(true);
      this.armStall();
    }, on);
    el.addEventListener('playing', () => {
      this.ensureAudible(el);
      traceStep('L');
      traceEnd('ok');
      this.srcPlayedOk = true;
      this.clearStall();
      this.cb?.onBuffering(false);
    }, on);
    el.addEventListener('canplay', () => {
      this.clearStall();
      this.cb?.onBuffering(false);
    }, on);
    el.addEventListener('loadedmetadata', () => this.wireEffects(), on);
    el.addEventListener('loadeddata', () => {
      // Resume position after a mid-track source switch (quality fallback or a
      // transient Bluetooth/output-handoff error) so the track never restarts.
      if (this.pendingSeek > 0 && Number.isFinite(el.duration)) {
        try {
          el.currentTime = Math.min(this.pendingSeek, Math.max(0, el.duration - 0.3));
        } catch {
          /* ignore */
        }
        this.pendingSeek = 0;
      }
    }, on);
    el.addEventListener('ended', () => {
      this.clearStall();
      this.cb?.onEnded();
    }, on);
    el.addEventListener('error', () => this.handleMediaError(), on);
    return el;
  }

  // ── v5.19.0 — sound effects (EQ / balance / mono / loudness) ─────────────
  // The graph lives in ./effects (lazy). The element only gets
  // crossOrigin='anonymous' while effects are on — a CORS-mode load is what
  // lets createMediaElementSource hear the stream instead of silence.
  /** The chain is running (for the listener's sound effects, disco lights, or both). */
  private effectsOn = false;
  /** Settings > Sound > Sound effects. */
  private userEffects = false;
  /** Disco lights are open and want to hear the music (the chain's analyser). */
  private analysisWanted = false;
  private effectsMod: typeof import('./effects') | null = null;
  private elAbort: AbortController | null = null;

  /** Master switch for the listener's sound effects. */
  setEffectsEnabled(on: boolean): void {
    this.userEffects = on;
    this.syncChain('user');
  }

  /**
   * Disco lights read the beat from the chain's analyser, so they need the
   * chain even with Sound effects off. The chain then runs flat (no EQ,
   * balance, mono or loudness), so the song sounds exactly as before.
   * Turning it off leaves a flat chain in place until the next song loads,
   * so closing the lights never interrupts the song.
   */
  setAnalysisEnabled(on: boolean): void {
    this.analysisWanted = on;
    this.syncChain('analysis');
  }

  /** Mid-play changes keep position and play state: ON reloads the same
   *  element in CORS mode; OFF swaps in a fresh element because the Web
   *  Audio API binds an element to its context for good. */
  private syncChain(changed: 'user' | 'analysis'): void {
    // 1.12 — an iPhone or iPad in Safari: audio routed through Web Audio
    // goes quiet when the screen locks or the app goes to the background.
    // The song plays straight from the element there; the equaliser, balance,
    // mono, loudness and live disco beat wait for the Android app or a
    // desktop browser.
    const on = (this.userEffects || this.analysisWanted) && !iosWeb();
    this.effectsMod?.setProcessing(this.userEffects);
    if (on === this.effectsOn) return;
    this.effectsOn = on;
    if (on) {
      void Promise.all([import('./effects'), import('./effectsBridge')])
        .then(([mod, bridge]) => {
          mod.setProcessing(this.userEffects);
          bridge.initSoundEffects();
          if (!this.effectsOn) return; // toggled back off while loading
          this.effectsMod = mod;
          this.wireEffects();
          this.watchVisibility();
        })
        .catch(() => undefined);
      const el = this.el;
      if (el && el.crossOrigin !== 'anonymous') {
        el.crossOrigin = 'anonymous';
        this.reloadInPlace();
      }
      return;
    }
    const el = this.el;
    if (!el) return;
    if (this.effectsMod?.isAttached(el)) {
      // Only the listener's own switch interrupts the song to take the chain
      // off; after disco lights the flat chain stays until the next load.
      if (changed === 'user') {
        this.effectsMod.detachEffects();
        this.rebuildElement();
      }
    } else {
      el.crossOrigin = null; // takes effect on the next load; nothing to redo now
    }
  }

  /** A flat chain left behind by disco lights comes off before a new song
   *  loads, on a fresh element, so the next song plays straight again. */
  private dropIdleChain(): void {
    const old = this.el;
    if (this.effectsOn || !old || !this.effectsMod?.isAttached(old)) return;
    this.effectsMod.detachEffects();
    const el = this.createElement(); // aborts the old element's listeners
    old.pause();
    old.removeAttribute('src');
    old.load();
    el.volume = old.volume;
    el.muted = old.muted;
    el.playbackRate = old.playbackRate;
    this.el = el;
  }

  private watchingVisibility = false;

  /** Coming back to the tab: a context the browser suspended in the background is resumed, so the chain does not stay silent. */
  private watchVisibility(): void {
    if (this.watchingVisibility || typeof document === 'undefined') return;
    this.watchingVisibility = true;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && this.el && !this.el.paused) this.effectsMod?.resumeContext();
    });
  }

  /**
   * 1.35.8 — the element plays but its sound goes through the Web Audio
   * graph (sound settings, Disco lights, karaoke vocals). After a phone call
   * Android leaves that graph asleep: the notification said "playing", the
   * listener heard nothing until the app was opened. Wake it now; if it is
   * still asleep 1.5 s later, continue straight from a fresh element (the
   * effects come back with the next song).
   */
  private ensureAudible(el: HTMLAudioElement): void {
    const mod = this.effectsMod;
    if (!mod || !mod.isAttached(el)) return;
    const state = mod.contextState();
    if (state === 'running') return;
    traceStep(`X:${state}`);
    mod.resumeContext();
    window.setTimeout(() => {
      if (this.el !== el || el.paused || el.ended || !mod.isAttached(el)) return;
      if (mod.contextState() === 'running') return;
      traceStep('B');
      this.rebuildElement();
    }, AUDIBLE_CHECK_MS);
  }

  /** The graph exists but is asleep while the app is in the background: a new song would join it and stay silent. */
  private graphAsleepInBackground(): boolean {
    const mod = this.effectsMod;
    if (!mod || typeof document === 'undefined' || document.visibilityState !== 'hidden') return false;
    const state = mod.contextState();
    return state !== 'none' && state !== 'running';
  }

  /** Attach the chain to the current element once its media is known. */
  private wireEffects(): void {
    const el = this.el;
    const mod = this.effectsMod;
    if (!el || !mod || !this.effectsOn || el.crossOrigin !== 'anonymous' || el.readyState < 1) return;
    mod.attachEffects(el, { onBypass: () => this.handleEffectsBypass(), trackId: this.song?.id });
  }

  /** The probe heard silence through the chain (tainted source): the module
   *  has already detached; restore direct playback on a plain element. The
   *  next load() tries the chain again — a different source may be fine. */
  private handleEffectsBypass(): void {
    if (!this.el) return;
    this.rebuildElement();
  }

  /** Same element, same source, same position — re-run the load so a changed
   *  crossOrigin takes effect. */
  private reloadInPlace(): void {
    const el = this.el;
    if (!el || !this.song || this.sources.length === 0 || !el.currentSrc) return;
    this.pendingSeek = el.currentTime;
    this.wantAutoplay = !el.paused && !el.ended;
    this.applySource();
  }

  /** Retire the element and continue on a fresh one (no crossOrigin). */
  private rebuildElement(): void {
    const old = this.el;
    if (!old) return;
    const at = old.currentTime;
    const playing = !old.paused && !old.ended;
    this.lastIntentionalPause = Date.now();
    this.clearStall();
    const el = this.createElement(); // aborts the old element's listeners
    old.pause();
    old.removeAttribute('src');
    old.load();
    el.volume = old.volume;
    el.muted = old.muted;
    el.playbackRate = old.playbackRate;
    this.el = el;
    if (this.song && this.sources.length > 0) {
      this.pendingSeek = at;
      this.wantAutoplay = playing;
      this.applySource();
    }
  }

  get currentSongId(): string | null {
    return this.song?.id ?? null;
  }

  /**
   * The playhead right now (seconds), read from the element. The player
   * store's `currentTime` is only as fresh as the last `timeupdate` (up to a
   * quarter of a second old, a full second in a hidden tab), which is too
   * coarse for Listen Together. null before a song is loaded.
   */
  position(): number | null {
    const el = this.el;
    if (!el || !this.song) return null;
    // A start position or recovery seek that has not landed yet.
    if (this.pendingSeek > 0) return this.pendingSeek;
    return Number.isFinite(el.currentTime) ? el.currentTime : null;
  }

  /** How much of the song has loaded, 0…1 (the player's dotted line shows it). */
  bufferedRatio(): number {
    const el = this.el;
    if (!el || !Number.isFinite(el.duration) || el.duration <= 0 || !el.buffered.length) return 0;
    return Math.min(1, el.buffered.end(el.buffered.length - 1) / el.duration);
  }

  /** True while sound is actually coming out: not paused, not seeking, not waiting for data. */
  isAdvancing(): boolean {
    const el = this.el;
    return !!el && !el.paused && !el.ended && !el.seeking && el.readyState >= HAVE_FUTURE_DATA;
  }

  /**
   * Best-effort bitrate (kbps) of the stream playing right now, parsed from the
   * source URL — catalogue CDN urls embed it (e.g. ..._320.mp4). null when unknown
   * or playing an offline file.
   */
  currentBitrate(): number | null {
    const url = this.sources[this.sourceIdx];
    if (!url) return null;
    const m = url.match(/[_/](\d{2,3})\.(?:mp4|m4a|mp3|aac)(?:$|\?)/i);
    return m ? parseInt(m[1], 10) : null;
  }

  /** Re-apply the chosen output to a (possibly brand-new) element — without
   *  this, the gapless preload element plays on the default speaker and the
   *  output silently "reverts" on the next track. */
  private applySink(target: HTMLAudioElement): void {
    const s = target as HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> };
    if (this.sinkId && typeof s.setSinkId === 'function') {
      s.setSinkId(this.sinkId).catch(() => undefined);
    }
  }

  /** Route playback to a specific output device via setSinkId (Chrome/Edge).
   *  Empty id = system default. Returns false when unsupported or it fails. */
  async setOutputDevice(deviceId: string): Promise<boolean> {
    const el = this.el as (HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> }) | null;
    if (!el || typeof el.setSinkId !== 'function') return false;
    try {
      await el.setSinkId(deviceId);
    } catch {
      // Chrome may refuse until the page has a media grant — ask once
      // (explicit user action brought us here), then retry.
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach((t) => t.stop());
        await el.setSinkId(deviceId);
      } catch {
        return false;
      }
    }
    this.sinkId = deviceId;
    this.effectsMod?.setEffectsSink(deviceId); // the chain outputs via its context, not the element
    const pre = this.preloadEl as (HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> }) | null;
    if (pre && typeof pre.setSinkId === 'function') {
      try {
        await pre.setSinkId(deviceId);
      } catch {
        /* preload sink is best-effort */
      }
    }
    return true;
  }

  /** `startAt` (10.1 Flow previews, a restored queue) starts the song part-way in, once its data loads. */
  load(song: Song, pref: StreamQualityPref, autoplay: boolean, startAt = 0): void {
    if (!this.el) return;
    // A crossfade's incoming song keeps the outgoing one playing; any other
    // load (a skip during the overlap) stops it at once.
    const handoff = this.handoff;
    this.handoff = false;
    if (!handoff) this.endTail();
    this.song = song;
    this.lastFailure = undefined;
    this.pref = pref;
    this.watchConnection();
    this.lastInterruptionAt = 0; // a new load supersedes any pending auto-resume
    this.stopStubborn();
    const streaming = orderedSources(song, pref);
    // v5.6.0 — every offline source, best first (blob: → SW route → file
    // bridge), ahead of streaming: a saved song exhausts local copies before
    // it ever touches the network.
    const offline = getOfflineSources(song.id);
    this.sources = offline.length ? [...offline, ...streaming] : streaming;
    this.sourceIdx = 0;
    this.wantAutoplay = autoplay;
    this.lastTime = 0;
    this.srcPlayedOk = false;
    this.retriedCurrentSrc = false;
    this.pendingSeek = startAt > 0 && Number.isFinite(startAt) ? startAt : 0;
    this.lastTime = this.pendingSeek;
    if (this.sources.length === 0) {
      this.cb?.onFatalError(song.id);
      return;
    }
    // v5.19.0 — a new song gets a fresh go at the chain (a bypass rebuilt the
    // element without CORS mode; put it back before the load).
    this.dropIdleChain();
    // 1.35.8 — not into a graph Android left asleep in the background: this
    // song plays straight, the next one (or opening the app) brings effects back.
    if (this.effectsOn && !this.graphAsleepInBackground()) {
      this.el.crossOrigin = 'anonymous';
      this.effectsMod?.clearBypass();
    }
    this.applySource(handoff);
  }

  /** `keep`: the element is the preloaded one; if it already holds this source, its buffered data is used as is. */
  private applySource(keep = false): void {
    if (!this.el || !this.song) return;
    this.loadToken += 1;
    const token = this.loadToken;
    this.cb?.onBuffering(true);
    const url = this.sources[this.sourceIdx];
    if (!keep || this.el.src !== url) {
      this.el.src = url;
      this.el.load();
    }
    this.cb?.onSource?.(this.currentBitrate());
    if (this.wantAutoplay) {
      this.armStall();
      void this.el.play().catch((err: unknown) => {
        // A newer load (or the load() that interrupted this play) owns the
        // element now — its rejection says nothing about the current source.
        if (token !== this.loadToken || isAbortError(err)) return;
        // Autoplay policy rejection — surface paused state, user taps play.
        this.clearStall();
        this.cb?.onPlayState(false);
        this.cb?.onBuffering(false);
        if (err instanceof DOMException && err.name === 'NotAllowedError') this.cb?.onBlocked?.();
      });
    }
  }

  private clearStall(): void {
    if (this.stallTimer != null) {
      window.clearTimeout(this.stallTimer);
      this.stallTimer = null;
    }
  }

  /** Watchdog: if a source stalls with no progress for ~15s, step to the next
   *  source / song instead of hanging on a slow or dead stream. */
  private armStall(): void {
    this.clearStall();
    this.stallTimer = window.setTimeout(() => {
      this.stallTimer = null;
      this.advanceSource();
    }, 15000);
  }

  /**
   * An output/device handoff (e.g. Bluetooth A2DP) can momentarily error the
   * element even when the URL is fine. If the current source had been playing,
   * retry it once at the same position before stepping down a quality tier —
   * this stops a Bluetooth connect from restarting the track or dropping it to
   * a lower bitrate. Genuine bad URLs (never played) fall straight through.
   */
  private handleMediaError(): void {
    // Policy is pure + unit-tested (recoveryAction); this method only applies it.
    this.clearStall();
    if (!this.song) return;
    const action = recoveryAction(this.srcPlayedOk, this.retriedCurrentSrc);
    const detail = mediaErrorDetail(this.el?.error ?? null, this.sources[this.sourceIdx]);
    this.lastFailure = detail;
    const failing = this.song;
    // 1.19.2 — a saved copy the player cannot read will not get better on a
    // retry: drop it so the next play skips it (see dropBrokenCachedAudio).
    const failedSrc = this.sources[this.sourceIdx] ?? '';
    const code = this.el?.error?.code;
    if (failedSrc.includes('/offline-audio/') && (code === 3 || code === 4)) void dropBrokenCachedAudio(failing.id);
    // 1.37.3 — a stream that fails is not reported here: the next source, fresh
    // links or a twin usually play the song. The player store reports it once,
    // when nothing could. A saved copy that will not play is always worth a row.
    if (detail.includes('(saved song')) {
      void import('@/services/analytics/telemetry')
        .then((m) => m.reportError('playback', `audio element error: ${detail}; next source`, failing))
        .catch(() => undefined);
    }
    if (action === 'retry-same') {
      this.retriedCurrentSrc = true;
      this.srcPlayedOk = false;
      this.pendingSeek = this.lastTime;
      this.applySource();
      return;
    }
    this.advanceSource();
  }

  private advanceSource(): void {
    if (!this.song) return;
    if (this.sourceIdx < this.sources.length - 1) {
      this.sourceIdx += 1;
      this.retriedCurrentSrc = false;
      this.srcPlayedOk = false;
      this.pendingSeek = this.lastTime; // resume seamlessly at the new quality
      this.applySource();
    } else {
      this.cb?.onBuffering(false);
      this.cb?.onFatalError(this.song.id, this.lastFailure);
    }
  }

  /**
   * 1.11 — the player menu's Quality: restart the current song's stream at
   * another level, at the same position, playing only if it was. A song
   * playing from a download has nothing to switch (false).
   */
  switchQuality(pref: StreamQualityPref): boolean {
    if (!this.el || !this.song) return false;
    this.pref = pref;
    if (getOfflineSources(this.song.id).length) return false;
    const urls = orderedSources(this.song, pref);
    if (!urls.length || urls[0] === this.sources[this.sourceIdx]) return false;
    this.wantAutoplay = !this.el.paused && !this.el.ended;
    return this.reloadWithSources(urls);
  }

  /** The streaming choice the last load was made with ('auto' follows the connection). */
  private pref: StreamQualityPref = 'auto';
  private watchingConnection = false;
  private lastNet = '';

  /**
   * 1.12 — Auto: when the connection changes kind (Wi-Fi to mobile data, 4G
   * to 3G), restart the current stream at the level the new connection
   * earns, at the same position. Once, lazily, so a browser without the
   * Network Information API costs nothing.
   */
  private watchConnection(): void {
    if (this.watchingConnection || typeof navigator === 'undefined') return;
    const c = (navigator as Navigator & { connection?: EventTarget }).connection;
    if (!c || typeof c.addEventListener !== 'function') return;
    this.watchingConnection = true;
    this.lastNet = JSON.stringify(networkFacts());
    c.addEventListener('change', () => {
      const now = JSON.stringify(networkFacts());
      if (now === this.lastNet) return;
      this.lastNet = now;
      if (this.pref === 'auto') this.switchQuality('auto');
    });
  }

  /** Retry the current song with freshly-fetched URLs (details refetch). */
  reloadWithSources(urls: string[]): boolean {
    if (!this.el || !this.song || urls.length === 0) return false;
    this.sources = urls;
    this.sourceIdx = 0;
    this.srcPlayedOk = false;
    this.retriedCurrentSrc = false;
    this.pendingSeek = this.lastTime; // fresh URLs, same position
    this.applySource();
    return true;
  }

  play(): void {
    // v5.19.0 — play() is the user-gesture path: a suspended AudioContext
    // only resumes here, and a late-loaded chain attaches here too.
    this.effectsMod?.resumeContext();
    this.wireEffects();
    this.wantAutoplay = true; // every recovery path resumes only when this is set
    this.lastInterruptionAt = 0;
    const el = this.el;
    if (!el) return;
    // Every source failed earlier: the element sits in its error state and
    // el.play() would reject forever. Start over from the best source, at the
    // position the listener had reached.
    if ((el.error || el.networkState === NETWORK_NO_SOURCE) && this.song && this.sources.length > 0) {
      this.sourceIdx = 0;
      this.srcPlayedOk = false;
      this.retriedCurrentSrc = false;
      this.pendingSeek = this.lastTime;
      this.applySource();
      return;
    }
    traceStep('T');
    void el.play().catch((err: unknown) => {
      if (isAbortError(err)) return; // interrupted by a newer load / pause
      traceStep(`R:${err instanceof Error ? err.name : 'error'}`);
      // Refused while playStubborn is still trying (a call just ended): the
      // phone took the audio, not the listener, so it counts as an interruption
      // and Android's media service does not call its own resume off.
      if (this.stubbornUntil) this.lastInterruptionAt = Date.now();
      this.cb?.onPlayState(false);
      if (err instanceof DOMException && err.name === 'NotAllowedError') this.cb?.onBlocked?.();
    });
  }

  /**
   * Play, and keep trying for a while if the phone refuses it or pauses it
   * again. Android's media service presses play the moment a call ends, but
   * the phone often still holds the audio for a second or two: that first
   * play is refused and the song stayed paused until the app was opened.
   * Any deliberate pause or a new song ends the tries.
   */
  playStubborn(): void {
    this.stopStubborn();
    this.stubbornUntil = Date.now() + STUBBORN_MS;
    this.play();
    this.nextStubbornTry();
  }

  private nextStubbornTry(): void {
    const wait = STUBBORN_STEPS_MS[this.stubbornTries];
    if (wait == null || !this.stubbornUntil) return this.stopStubborn();
    this.stubbornTimer = setTimeout(() => {
      this.stubbornTimer = null;
      if (!this.stubbornUntil || Date.now() > this.stubbornUntil) return this.stopStubborn();
      if (this.el && !this.el.paused) return this.stopStubborn(); // it stuck
      this.stubbornTries += 1;
      this.play();
      this.nextStubbornTry();
    }, wait);
  }

  private stopStubborn(): void {
    if (this.stubbornTimer) clearTimeout(this.stubbornTimer);
    this.stubbornTimer = null;
    this.stubbornUntil = 0;
    this.stubbornTries = 0;
  }

  pause(): void {
    traceEnd('user');
    this.stopStubborn();
    this.lastIntentionalPause = Date.now();
    this.wantAutoplay = false; // a recovery reload must not restart a paused track
    this.lastInterruptionAt = 0; // a deliberate pause outranks a pending auto-resume
    this.endTail();
    this.el?.pause();
  }

  seek(seconds: number): void {
    if (this.el && Number.isFinite(seconds)) this.el.currentTime = Math.max(0, seconds);
  }

  /** User-intended volume; fades animate el.volume toward this. */
  private targetVolume = 1;
  private fadeTimer: number | null = null;

  setVolume(v: number): void {
    this.targetVolume = Math.min(1, Math.max(0, v));
    this.cancelFade();
    if (this.el) this.el.volume = this.targetVolume;
  }

  private cancelFade(): void {
    if (this.fadeTimer != null) window.clearInterval(this.fadeTimer);
    this.fadeTimer = null;
    this.fadeTick = null;
  }

  /**
   * Ramp el.volume from `from` to `to` over `ms`, then run `done`. Each tick
   * sets the volume the clock says (`rampAt`): a hidden tab or a phone with
   * the screen off ticks about once a second, and the fade still moves and
   * ends on time instead of snapping or stalling.
   */
  private fade(from: number, to: number, ms: number, done?: () => void): void {
    if (!this.el) return;
    this.cancelFade();
    const t0 = Date.now();
    const tick = (): void => {
      if (this.el) this.el.volume = rampAt(from, to, t0, ms, Date.now());
      if (Date.now() - t0 >= ms) {
        this.cancelFade();
        done?.();
      }
    };
    this.fadeTick = tick;
    this.fadeTimer = window.setInterval(tick, 50);
    tick();
  }

  /** The running fade's and crossfade tail's steps, also run on every timeupdate. */
  private fadeTick: (() => void) | null = null;
  private tailTick: (() => void) | null = null;

  /** 1.16 — the song going out while a crossfade overlaps it with the next one (it no longer reports to the store). */
  private tail: HTMLAudioElement | null = null;
  private tailTimer: number | null = null;
  /** The next load() is the crossfade's incoming song. */
  private handoff = false;

  /**
   * Crossfade: the playing song moves aside and fades out over `ms` while the
   * next load() starts the next song on another element, the preloaded one
   * (its data already buffered when it holds that song). Returns false, and
   * changes nothing, where songs cannot overlap: paused, iPhone Safari (its
   * el.volume cannot be set), or the Web Audio chain on (sound effects, disco
   * lights), which hears one element.
   */
  overlap(ms: number): boolean {
    const old = this.el;
    if (!old || old.paused || iosWeb() || this.effectsOn || this.effectsMod?.isAttached(old)) return false;
    this.endTail();
    this.cancelFade();
    this.clearStall();
    const el = this.createElement(this.preloadEl ?? undefined); // the old element stops reporting: its end is not the next song's
    this.preloadEl = null;
    el.muted = old.muted;
    el.playbackRate = old.playbackRate;
    el.volume = 0;
    this.el = el;
    this.tail = old;
    this.handoff = true;
    const from = old.volume;
    const t0 = Date.now();
    this.tailTick = () => {
      old.volume = rampAt(from, 0, t0, ms, Date.now());
      if (Date.now() - t0 >= ms) this.endTail();
    };
    this.tailTimer = window.setInterval(this.tailTick, 50);
    return true;
  }

  private endTail(): void {
    if (this.tailTimer != null) window.clearInterval(this.tailTimer);
    this.tailTimer = null;
    this.tailTick = null;
    const t = this.tail;
    this.tail = null;
    if (!t) return;
    t.pause();
    t.removeAttribute('src');
    t.load();
  }

  /** Fade the current track up from silence (crossfade-in on track start). */
  fadeIn(ms = 1200): void {
    this.fade(0, this.targetVolume, ms);
  }

  /** Fade the current track out to silence (crossfade tail). */
  fadeOut(ms = 1200): void {
    this.fade(this.el?.volume ?? this.targetVolume, 0, ms);
  }

  /** Sleep-fade: ramp to silence then pause + callback. */
  fadeOutAndPause(ms: number, done: () => void): void {
    if (!this.el) {
      done();
      return;
    }
    this.fade(this.el.volume, 0, ms, () => {
      // Mark this pause as INTENTIONAL before triggering it. Without this,
      // the `pause` event handler treated the fade's implicit pause as an
      // audio-focus interruption and set lastInterruptionAt — so the next
      // foreground within 30 min would call togglePlay() and defeat the
      // sleep timer (audit finding H3).
      this.lastIntentionalPause = Date.now();
      this.wantAutoplay = false;
      this.el?.pause();
      if (this.el) this.el.volume = this.targetVolume; // restore for next play
      done();
    });
  }

  setMuted(m: boolean): void {
    if (this.el) this.el.muted = m;
    if (this.tail) this.tail.muted = m;
  }

  setRate(r: number): void {
    if (this.el && this.el.playbackRate !== r) this.el.playbackRate = r;
  }

  /**
   * Prefetch the likely-next track's audio so track changes feel instant.
   * Uses a detached, muted element that fires no callbacks until a crossfade
   * takes it over as the playing element (`overlap`).
   */
  private preloadEl: HTMLAudioElement | null = null;

  preloadNext(url: string | null): void {
    if (!url) return;
    // Never burn mobile data on a preload the user won't hear soon: skip when
    // the tab is hidden. The next visibility-visible timeupdate will re-arm.
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
    if (!this.preloadEl) {
      this.preloadEl = new Audio();
      this.preloadEl.muted = true;
      this.preloadEl.preload = 'auto';
      this.applySink(this.preloadEl);
    }
    if (this.preloadEl.src !== url) {
      // A bad preload URL keeps a stale src on the element and blocks future
      // preloads. On error, clear the src so the next preloadNext() retries
      // cleanly instead of silently failing forever.
      const el = this.preloadEl;
      el.addEventListener(
        'error',
        () => {
          if (el !== this.preloadEl) return; // a crossfade made it the playing element: its errors are handled there
          el.removeAttribute('src');
          el.load();
        },
        { once: true },
      );
      el.src = url;
    }
  }

  destroy(): void {
    this.stopStubborn();
    this.cancelFade();
    this.endTail();
    this.handoff = false;
    this.clearStall();
    if (this.preloadEl) {
      this.preloadEl.pause();
      this.preloadEl.removeAttribute('src');
      this.preloadEl.load();
      this.preloadEl = null;
    }
    this.effectsMod?.detachEffects();
    if (this.el) {
      this.el.pause();
      this.el.src = '';
    }
    this.elAbort?.abort();
    this.elAbort = null;
    this.el = null;
    this.cb = null;
    this.song = null;
  }
}

const MEDIA_ERRORS: Record<number, string> = { 1: 'aborted', 2: 'network', 3: 'decode', 4: 'unsupported source' };

/**
 * What App Errors shows for a failed <audio> load: the kind of failure and
 * where the source lives, with no song ids or numbers, so the same failure
 * groups across songs.
 */
export function mediaErrorDetail(err: { code: number; message?: string } | null, src: string | undefined): string {
  const kind = err ? MEDIA_ERRORS[err.code] ?? 'unknown' : 'unknown';
  let where = 'no source';
  if (src) {
    if (src.startsWith('blob:')) where = 'saved song (blob)';
    else if (src.includes('/offline-audio/')) where = 'saved song (cache)';
    else if (/^(file|capacitor|https?:\/\/localhost)/.test(src) || src.includes('_capacitor_file_')) where = 'saved song (file)';
    else {
      try {
        where = new URL(src).hostname.replace(/[0-9]+/g, '');
      } catch {
        where = 'stream';
      }
    }
  }
  const msg = (err?.message ?? '').replace(/https?:\/\/\S+/g, '').trim().slice(0, 80);
  return msg ? `${kind} (${where}): ${msg}` : `${kind} (${where})`;
}

export const audioEngine = new AudioEngine();
