import type { Song } from '@/types';
import { getSong } from '@/services/api';
import { findTwins } from '@/services/api/twin';
import { orderedSources } from '@/services/audio/engine';
import { getOfflineSources } from '@/services/downloads';
import { useSettingsStore } from '@/store/settingsStore';
import { iosWeb } from '@/utils/platform';
import { BandMeter } from './levels';
import { clipStart } from './soundtrack';

/**
 * The music behind the recap: two audio elements of its own that cross-fade
 * from one screen's song to the next. Not the player, which would put every
 * clip in the listener's history, their queue and the lock screen.
 *
 * The song on screen keeps playing until the next one has really started, so
 * a slow connection stretches a song instead of leaving a silence. A browser
 * that wants a tap first says `blocked`; `unlock` (called from that tap)
 * starts it. Where Web Audio is safe (not on an iPhone or iPad in Safari,
 * services/audio/engine.ts), `read` also tells how loud each band is now.
 */
const FADE_IN_MS = 900;
const FADE_OUT_MS = 700;
const PAUSE_MS = 180;
/** How long to wait for Web Audio before the songs play straight from their elements. */
const GRAPH_WAIT_MS = 400;

export interface SoundState {
  /** What is heard now. */
  song: Song | null;
  /** The browser wants a tap before it plays anything. */
  blocked: boolean;
}

interface Deck {
  el: HTMLAudioElement;
  gain: GainNode | null;
  song: Song | null;
  ready: boolean;
  /** Bumped by every load, so an answer for an older song is ignored. */
  token: number;
  level: number;
  raf: number;
  onError: () => void;
}

export class RecapSound {
  private readonly decks: [Deck, Deck];
  /** The deck being heard, or -1 before the first song. */
  private active = -1;
  private want: Song | null = null;
  private next: Song | null = null;
  private running = false;
  private opened = false;
  private closed = false;
  private blocked = false;
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private bins = new Uint8Array(0);
  private readonly meter = new BandMeter();
  private told: SoundState = { song: null, blocked: false };

  constructor(private readonly volume: number, private readonly onState: (s: SoundState) => void) {
    this.decks = [this.deck(), this.deck()];
    void this.open();
  }

  /** The screen's song, and the one after it (loaded ahead). */
  show(song: Song | null, next: Song | null): void {
    this.want = song;
    this.next = next;
    this.attempt();
  }

  /** False while the story is paused or the tab is hidden. */
  setRunning(on: boolean): void {
    if (this.running === on) return;
    this.running = on;
    if (on) {
      if (this.ctx?.state !== 'running') void this.ctx?.resume().catch(() => undefined);
      this.attempt();
      return;
    }
    for (const d of this.decks) {
      if (d.el.paused) continue;
      if (document.visibilityState === 'hidden') {
        cancelAnimationFrame(d.raf);
        this.setLevel(d, 0);
        d.el.pause();
      } else this.fade(d, 0, PAUSE_MS, () => d.el.pause());
    }
  }

  /** Call from a tap or a key press: that is what lets a careful browser play. */
  unlock(): void {
    if (!this.blocked || this.closed) return;
    this.blocked = false;
    // load() inside the gesture frees both elements for the rest of the story.
    for (const d of this.decks) {
      d.song = null;
      d.token += 1;
      d.el.load();
    }
    void this.open();
  }

  /** Writes the loudness of each band (0 to 1) and answers true, or false when the browser cannot tell. */
  read(out: number[]): boolean {
    if (!this.analyser || !this.running || this.active < 0 || this.ctx?.state !== 'running') return false;
    this.analyser.getByteFrequencyData(this.bins);
    this.meter.read(this.bins, out);
    return true;
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    const end = () => {
      for (const d of this.decks) {
        cancelAnimationFrame(d.raf);
        d.token += 1;
        d.el.pause();
        d.el.removeAttribute('src');
      }
      void this.ctx?.close().catch(() => undefined);
    };
    const d = this.decks[this.active];
    if (!d || d.el.paused || document.visibilityState === 'hidden') end();
    else this.fade(d, 0, PAUSE_MS, end);
  }

  private deck(): Deck {
    const el = new Audio();
    el.preload = 'auto';
    el.loop = true;
    const d: Deck = { el, gain: null, song: null, ready: false, token: 0, level: 0, raf: 0, onError: () => undefined };
    el.addEventListener('loadedmetadata', () => {
      el.currentTime = clipStart(el.duration);
      d.ready = true;
      this.attempt();
    });
    el.addEventListener('error', () => d.onError());
    return d;
  }

  /** Routes both decks through one analyser when Web Audio runs; otherwise they play as they are. */
  private async open(): Promise<void> {
    if (!this.analyser && this.active < 0 && !iosWeb() && typeof AudioContext !== 'undefined') {
      try {
        const ctx = (this.ctx ??= new AudioContext());
        if (ctx.state !== 'running') await Promise.race([ctx.resume(), new Promise((done) => window.setTimeout(done, GRAPH_WAIT_MS))]);
        if (!this.closed && (ctx.state as AudioContextState) === 'running') this.wire(ctx);
      } catch {
        // No Web Audio: the songs still play, and the levels keep time by themselves.
      }
    }
    if (this.closed) return;
    this.opened = true;
    this.attempt();
  }

  private wire(ctx: AudioContext): void {
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    analyser.smoothingTimeConstant = 0.6;
    analyser.connect(ctx.destination);
    for (const d of this.decks) {
      d.el.crossOrigin = 'anonymous';
      d.gain = ctx.createGain();
      d.gain.gain.value = 0;
      ctx.createMediaElementSource(d.el).connect(d.gain).connect(analyser);
    }
    this.bins = new Uint8Array(analyser.frequencyBinCount);
    this.analyser = analyser;
  }

  private attempt(): void {
    const want = this.want;
    if (this.closed || !this.opened || !this.running || this.blocked || !want) return;
    const cur = this.decks[this.active];
    if (cur?.song?.id === want.id) {
      void this.start(this.active);
      return;
    }
    // Paused half way through a change: the old song carries on until the new one is there.
    if (cur?.el.paused) void this.start(this.active);
    const i = this.active === 0 ? 1 : 0;
    const d = this.decks[i];
    if (d.song?.id !== want.id) this.load(d, want);
    else if (d.ready) void this.start(i);
  }

  private async start(i: number): Promise<void> {
    const d = this.decks[i];
    const token = d.token;
    try {
      await d.el.play();
    } catch (e) {
      if (d.token !== token || this.closed) return;
      if ((e as DOMException)?.name === 'NotAllowedError') {
        this.blocked = true;
        this.report();
      }
      return;
    }
    if (d.token !== token) return;
    const old = this.decks[this.active];
    if (this.closed || !this.running || (i !== this.active && d.song?.id !== this.want?.id)) {
      if (!this.running || this.closed || d !== old) d.el.pause();
      return;
    }
    this.active = i;
    this.fade(d, 1, FADE_IN_MS);
    if (old && old !== d) this.fade(old, 0, FADE_OUT_MS, () => { old.el.pause(); this.preload(); });
    else this.preload();
    this.report();
  }

  /** The next screen's song, on the deck nobody hears. */
  private preload(): void {
    const idle = this.decks[this.active === 0 ? 1 : 0];
    const cur = this.decks[this.active];
    if (!this.next || this.closed || !idle.el.paused || this.want?.id !== cur?.song?.id) return;
    if (this.next.id === cur?.song?.id || this.next.id === idle.song?.id) return;
    this.load(idle, this.next);
  }

  private load(d: Deck, song: Song): void {
    const token = (d.token += 1);
    d.song = song;
    d.ready = false;
    cancelAnimationFrame(d.raf);
    this.setLevel(d, 0);
    d.el.pause();
    const quality = useSettingsStore.getState().dataSaver ? 'low' : 'medium';
    const tried = new Set<string>();
    let full = song;
    // The copy at hand, then the catalogue's own, then the same recording under another id.
    const places: Array<() => string[] | Promise<string[]>> = [
      () => [...getOfflineSources(song.id), ...orderedSources(song, quality)],
      async () => orderedSources((full = await getSong(song.id)), quality),
      async () => (await findTwins(full)).flatMap((t) => orderedSources(t, quality)),
    ];
    let urls: string[] = [];
    const advance = async (): Promise<void> => {
      let url = urls.find((u) => !tried.has(u));
      while (!url && places.length) {
        urls = await Promise.resolve(places.shift()!()).catch(() => []);
        if (d.token !== token) return;
        url = urls.find((u) => !tried.has(u));
      }
      // Nothing left to try: the song before it simply plays on.
      if (!url) return;
      tried.add(url);
      d.el.src = url;
      d.el.load();
    };
    d.onError = () => { if (d.token === token) void advance(); };
    void advance();
  }

  private setLevel(d: Deck, level: number): void {
    d.level = level;
    const v = level * this.volume;
    if (d.gain) d.gain.gain.value = v;
    else d.el.volume = v;
  }

  private fade(d: Deck, to: number, ms: number, done?: () => void): void {
    cancelAnimationFrame(d.raf);
    const from = d.level;
    const t0 = performance.now();
    const tick = (now: number) => {
      const k = Math.min(1, Math.max(0, now - t0) / ms);
      this.setLevel(d, from + (to - from) * k);
      if (k < 1) d.raf = requestAnimationFrame(tick);
      else done?.();
    };
    d.raf = requestAnimationFrame(tick);
  }

  private report(): void {
    const song = this.blocked ? null : (this.decks[this.active]?.song ?? null);
    if (song === this.told.song && this.blocked === this.told.blocked) return;
    this.told = { song, blocked: this.blocked };
    this.onState(this.told);
  }
}

