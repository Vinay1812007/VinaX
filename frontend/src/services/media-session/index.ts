/* eslint-disable @typescript-eslint/no-explicit-any */
import { traceStart, traceStep } from '@/services/audio/callTrace';
import { registerPlugin } from '@capacitor/core';
import type { Song } from '@/types';
import { bestImage } from '@/utils/images';
import { artworkDataUrl } from '@/utils/artwork';
import { isNativePlatform } from '@/services/native';

export interface MediaHandlers {
  play(): void;
  pause(): void;
  next(): void;
  prev(): void;
  seekTo(seconds: number): void;
  /** Relative seek — lock screens and headsets send ±10s jumps. */
  seekBy(delta: number): void;
}

export interface MediaSessionLogEntry {
  ts: number;
  call: string;
  ok: boolean;
  detail?: string;
}

/** VinaX's own native plugin (android/native-android/VinaxMediaPlugin.java). */
interface VinaxMediaPlugin {
  setMetadata(o: { title: string; artist: string; album: string; artwork: string }): Promise<void>;
  /** `interrupted`: a pause the player did not ask for (a call took the
   *  audio) — the service plays again once the call ends. */
  setPlaybackState(o: { playbackState: 'playing' | 'paused' | 'none'; interrupted?: boolean }): Promise<void>;
  setPosition(o: { duration: number; position: number; playbackRate: number }): Promise<void>;
  /** 13.0.2 — sleep-timer line on the playback notification ('' = off). */
  setSleepLabel(o: { label: string }): Promise<void>;
  provideChildren(o: { parentId: string; items: { id: string; title: string; subtitle: string; iconUrl?: string; playable: boolean }[] }): Promise<void>;
  stop(): Promise<void>;
  addListener(
    event: 'action' | 'requestChildren',
    cb: (data: any) => void,
  ): Promise<{ remove: () => void }>;
}

const native = isNativePlatform();
const VinaxMedia = native ? registerPlugin<VinaxMediaPlugin>('VinaxMedia') : null;

const log: MediaSessionLogEntry[] = [];
function record(call: string, ok: boolean, detail?: string): void {
  log.push({ ts: Date.now(), call, ok, detail });
  if (log.length > 12) log.shift();
}
export function getMediaSessionLog(): MediaSessionLogEntry[] {
  return [...log].reverse();
}

void (async () => {
  try {
    const { Capacitor } = await import('@capacitor/core');
    record(
      `env: platform=${Capacitor.getPlatform()} native=${native} pluginAvailable=${Capacitor.isPluginAvailable('VinaxMedia')}`,
      native && Capacitor.isPluginAvailable('VinaxMedia'),
    );
  } catch (err) {
    record('env-check', false, String(err));
  }
})();

let _actionListenerHandle: { remove: () => void } | null = null;
let _childrenListenerHandle: { remove: () => void } | null = null;
// In-flight guard: two quick setMediaHandlers() calls (e.g. store rehydrate +
// first-play) can both slip past the remove() before either resolves, leaving
// stale duplicate listeners that fire play/pause twice per remote press.
let _pendingActionHandlerSetup: Promise<{ remove: () => void }> | null = null;
let _pendingChildrenHandlerSetup: Promise<{ remove: () => void }> | null = null;

const webSupported = (): boolean => typeof navigator !== 'undefined' && 'mediaSession' in navigator;

async function handleAutomotiveBrowse(parentId: string): Promise<void> {
  if (!native || !VinaxMedia) return;
  const items: { id: string; title: string; subtitle: string; iconUrl?: string; playable: boolean }[] = [];
  
  try {
    if (parentId === 'vinax_root') {
      items.push(
        { id: 'cat_nowplaying', title: 'Now Playing Queue', subtitle: 'Current session', playable: false },
        { id: 'cat_favorites', title: 'Favorites', subtitle: 'Saved songs', playable: false }
      );
    } else if (parentId === 'cat_nowplaying') {
      const { usePlayerStore } = await import('@/store/playerStore');
      const queue = usePlayerStore.getState().queue;
      for (const song of queue) {
        items.push({
          id: `song_${song.id}`,
          title: song.title,
          subtitle: song.subtitle,
          iconUrl: bestImage(song.images, 300),
          playable: true,
        });
      }
    } else if (parentId === 'cat_favorites') {
      const { useLibraryStore } = await import('@/store/libraryStore');
      const favs = useLibraryStore.getState().favorites;
      for (const song of favs) {
        items.push({
          id: `song_${song.id}`,
          title: song.title,
          subtitle: song.subtitle,
          iconUrl: bestImage(song.images, 300),
          playable: true,
        });
      }
    }
  } catch (e) {
    record('autoBrowse', false, String(e));
  }
  
  void VinaxMedia.provideChildren({ parentId, items });
}

export async function setMediaHandlers(h: MediaHandlers): Promise<void> {
  if (native && VinaxMedia) {
    // Wait for any in-flight setup to settle so its handle is caught by the
    // remove() below instead of leaking as a duplicate listener.
    if (_pendingActionHandlerSetup) {
      try { await _pendingActionHandlerSetup; } catch { /* ignore */ }
    }
    if (_pendingChildrenHandlerSetup) {
      try { await _pendingChildrenHandlerSetup; } catch { /* ignore */ }
    }
    _actionListenerHandle?.remove();
    _actionListenerHandle = null;
    _childrenListenerHandle?.remove();
    _childrenListenerHandle = null;

    _pendingActionHandlerSetup = VinaxMedia.addListener('action', (d: any) => {
      // 1.35.7 — extra call steps from the service (m<mode>, q, p) for the timeline.
      if (typeof d.action === 'string' && d.action.startsWith('callstep:')) {
        traceStep(d.action.slice(9, 13));
        return;
      }
      switch (d.action) {
        case 'play': traceStep('A'); h.play(); break;
        // 1.35.6 — the service saw a call begin / end (callTrace.ts).
        case 'callstart': traceStart('C'); break;
        case 'callend': traceStep('E'); break;
        case 'pause': h.pause(); break;
        case 'nexttrack': h.next(); break;
        case 'previoustrack': h.prev(); break;
        case 'stop': h.pause(); break;
        case 'seekto': if (d.seekTime != null) h.seekTo(d.seekTime); break;
        case 'seekbackward': h.seekBy(-10); break;
        case 'seekforward': h.seekBy(10); break;
        case 'openplayer':
          // Notification body tapped (4.16.1): MainActivity relays the launch
          // intent's open-player extra here — AppLayout listens on 'vx:np'
          // (short name: this chunk is first-load-budgeted) and navigates to
          // the full-screen player.
          window.dispatchEvent(new CustomEvent('vx:np'));
          break;
        case 'resync':
          // The native side lost a push (Android 12+ refuses to start the
          // foreground service from the background) and the activity is
          // visible again: replay everything it holds.
          resyncNative();
          break;
        case 'playFromId':
          if (d.mediaId && d.mediaId.startsWith('song_')) {
            const id = d.mediaId.replace('song_', '');
            void import('@/services/api')
              .then(({ getSong }) =>
                getSong(id).then((song) => {
                  void import('@/store/playerStore').then(({ usePlayerStore }) => {
                    usePlayerStore.getState().playSong(song);
                  });
                }),
              )
              .catch((err) => {
                // Auto browse "play from id" can miss (network drop, deleted song, dynamic
                // import failure) — log instead of exploding as an unhandled rejection.
                console.warn('[media-session] playFromId failed', err);
              });
          }
          break;
      }
    });
    try {
      const handle = await _pendingActionHandlerSetup;
      _actionListenerHandle = handle;
      record('addListener(action)', true);
    } finally {
      _pendingActionHandlerSetup = null;
    }

    _pendingChildrenHandlerSetup = VinaxMedia.addListener('requestChildren', (d: any) => {
      if (d.parentId) void handleAutomotiveBrowse(d.parentId);
    });
    try {
      const handle = await _pendingChildrenHandlerSetup;
      _childrenListenerHandle = handle;
    } finally {
      _pendingChildrenHandlerSetup = null;
    }
    return;
  }
  if (!webSupported()) return;
  const ms = navigator.mediaSession;
  try {
    ms.setActionHandler('play', () => h.play());
    ms.setActionHandler('pause', () => h.pause());
    ms.setActionHandler('nexttrack', () => h.next());
    ms.setActionHandler('previoustrack', () => h.prev());
    ms.setActionHandler('seekto', (e) => { if (e.seekTime != null) h.seekTo(e.seekTime); });
    ms.setActionHandler('seekbackward', (e) => h.seekBy(-(e.seekOffset ?? 10)));
    ms.setActionHandler('seekforward', (e) => h.seekBy(e.seekOffset ?? 10));
  } catch {
    /* per-browser support varies */
  }
}

// Cached current metadata so the lyric line can be pushed cheaply to BOTH the
// native notification and the web Media Session (lock-screen / OS media UI),
// and so a native "resync" can replay the whole session after a lost push.
let _song: Song | null = null;
let _artwork = '';
let _lyricLine: string | null = null;
let _sleepLabel = '';
let _playing = false;
let _interrupted = false;
let _position: { duration: number; position: number; rate: number } | null = null;
// Last position handed to native; ticks closer than 1 s to it are skipped.
let lastSentPosition = -10;

function pushNativeMetadata(): void {
  if (!native || !VinaxMedia || !_song) return;
  void VinaxMedia.setMetadata({
    title: _song.title,
    artist: _lyricLine || _song.subtitle,
    album: _song.album?.name ?? 'VinaX',
    artwork: _artwork,
  })
    .then(() => record('setMetadata', true))
    .catch((e) => record('setMetadata', false, String(e)));
}

function pushNativeState(): void {
  if (!native || !VinaxMedia) return;
  const state = _playing ? 'playing' : 'paused';
  const interrupted = !_playing && _interrupted;
  void VinaxMedia.setPlaybackState(interrupted ? { playbackState: state, interrupted: true } : { playbackState: state })
    .then(() => record(`setPlaybackState(${state})`, true))
    .catch((e) => record('setPlaybackState', false, String(e)));
}

function pushNativePosition(): void {
  if (!native || !VinaxMedia || !_position) return;
  lastSentPosition = _position.position;
  void VinaxMedia.setPosition({
    duration: _position.duration,
    position: _position.position,
    playbackRate: _position.rate,
  }).catch((e) => record('setPosition', false, String(e)));
}

function pushNativeSleep(): void {
  if (!native || !VinaxMedia) return;
  void VinaxMedia.setSleepLabel({ label: _sleepLabel })
    .then(() => record(`setSleepLabel(${_sleepLabel || 'off'})`, true))
    // An APK older than 13.0.2 has no such method — recorded, never surfaced.
    .catch((e) => record('setSleepLabel', false, String(e)));
}

/**
 * 13.0.2 — the sleep timer on the playback notification: a short line such
 * as "Sleeps in 14 min" in the notification's sub-text, '' / null to clear.
 * Native only (the web lock screen has no free slot); no-op off-device and
 * when nothing changed.
 */
export function setSleepNotificationLabel(label: string | null): void {
  const next = label && label.trim() ? label.trim() : '';
  if (next === _sleepLabel) return;
  _sleepLabel = next;
  pushNativeSleep();
}

/** Replay metadata, state and position — the native side asked for it. */
function resyncNative(): void {
  if (!native || !VinaxMedia || !_song) return;
  record('resync', true);
  pushNativeMetadata();
  pushNativeState();
  pushNativePosition();
  if (_sleepLabel) pushNativeSleep();
}

function pushWebMetadata(): void {
  if (!webSupported()) return;
  navigator.mediaSession.metadata = _song
    ? new MediaMetadata({
        title: _song.title,
        artist: _lyricLine || _song.subtitle,
        album: _song.album?.name ?? 'VinaX',
        artwork: [{ src: bestImage(_song.images, 500), sizes: '500x500', type: 'image/jpeg' }],
      })
    : null;
}

export function updateMediaMetadata(song: Song | null): void {
  const changed = song?.id !== _song?.id;
  _song = song;
  _lyricLine = null;
  _artwork = '';
  if (changed) {
    // A new track starts at 0: let its first tick through the 1 s gate so
    // the lock-screen seek bar gets the new duration at once.
    _position = null;
    lastSentPosition = -10;
  }
  if (native && VinaxMedia) {
    if (!song) {
      // Nothing to show: end the session, which also clears the widget.
      _playing = false;
      void VinaxMedia.stop()
        .then(() => record('stop', true))
        .catch((e) => record('stop', false, String(e)));
      return;
    }
    pushNativeMetadata(); // show immediately; artwork fills in once decoded
    // A timer armed before anything played was a quiet no-op (no session to
    // annotate) — the session exists now, so the line goes up with it.
    if (changed && _sleepLabel) pushNativeSleep();
    const artUrl = bestImage(song.images, 500);
    void artworkDataUrl(artUrl)
      .catch(() => null)
      .then((dataUri) => {
        // The decode can outlive the song: a late cover for A must not land
        // under B's title (or re-push after the session was cleared).
        if (_song?.id !== song.id) return;
        _artwork = dataUri ?? '';
        pushNativeMetadata();
      });
    return;
  }
  pushWebMetadata();
}

/**
 * Lock-screen lyrics: show the current synced line where the artist name
 * normally appears on the lock screen / media controls (native AND web). Pass
 * null to restore the artist name. Only re-sends when the line changes.
 */
export function setLockScreenLyricLine(line: string | null): void {
  if (!_song) return;
  const next = line && line.trim() ? line.trim() : null;
  if (next === _lyricLine) return;
  _lyricLine = next;
  if (native && VinaxMedia) pushNativeMetadata();
  else pushWebMetadata();
}

/**
 * `interrupted` marks a pause nobody asked for — a phone or VoIP call took
 * the audio. The Android service then watches the call and presses play for
 * the listener when it ends, without the app being opened.
 */
export function updatePlaybackState(playing: boolean, interrupted = false): void {
  _playing = playing;
  _interrupted = !playing && interrupted;
  if (native && VinaxMedia) {
    pushNativeState();
    // The session's PlaybackState carries the position it was set with: send
    // the current one so the seek bar does not jump after a pause / resume,
    // and let the next tick through regardless of the 1 s gate.
    pushNativePosition();
    lastSentPosition = -10;
    return;
  }
  if (!webSupported()) return;
  navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
}

export function updatePositionState(duration: number, position: number, rate: number): void {
  if (!(duration > 0) || position > duration) return;
  if (native && VinaxMedia) {
    _position = { duration, position, rate };
    if (Math.abs(position - lastSentPosition) < 1) return;
    pushNativePosition();
    return;
  }
  if (!webSupported() || !navigator.mediaSession.setPositionState) return;
  try {
    navigator.mediaSession.setPositionState({ duration, position, playbackRate: rate });
  } catch {
    /* transient invalid states */
  }
}

export async function runNotificationSelfTest(): Promise<boolean> {
  if (!native || !VinaxMedia) return false;
  try {
    await VinaxMedia.setMetadata({ title: 'VinaX Test Tone', artist: 'Notification self-test', album: 'VinaX', artwork: '' });
    await VinaxMedia.setPlaybackState({ playbackState: 'playing' });
    record('selfTest(start)', true);
    window.setTimeout(() => {
      void VinaxMedia.setPlaybackState({ playbackState: 'paused' }).catch(() => undefined);
    }, 6000);
    return true;
  } catch (err) {
    record('selfTest', false, String(err));
    return false;
  }
}
