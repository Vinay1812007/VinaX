import { useCallback, useEffect, useRef, useState } from 'react';
import { getSong } from '@/services/api';
import { findTwins } from '@/services/api/twin';
import { orderedSources } from '@/services/audio/engine';
import { usePlayerStore } from '@/store/playerStore';
import type { Song } from '@/types';
import type { PuzzleSong } from './puzzle';

export type ClipState = 'loading' | 'ready' | 'playing' | 'error';

/**
 * Plays the first seconds of the day's song on an audio element of its own:
 * not the player, which would show the answer on the lock screen, put it in
 * the history and teach the taste profile a song nobody chose.
 */
export function useClip(puzzle: PuzzleSong | null): { state: ClipState; at: number; song: Song | null; play: (seconds: number) => void; stop: () => void; retry: () => void } {
  const [state, setState] = useState<ClipState>('loading');
  const [at, setAt] = useState(0);
  const [song, setSong] = useState<Song | null>(null);
  const [attempt, setAttempt] = useState(0);
  const audio = useRef<HTMLAudioElement | null>(null);
  const limit = useRef(0);
  const raf = useRef(0);
  const start = puzzle?.start ?? 0;

  const stop = useCallback(() => {
    cancelAnimationFrame(raf.current);
    limit.current = 0;
    setAt(0);
    const el = audio.current;
    if (!el) return;
    el.pause();
    if (el.readyState >= 1) el.currentTime = start;
    setState((s) => (s === 'playing' ? 'ready' : s));
  }, [start]);

  useEffect(() => {
    if (!puzzle) return;
    let live = true;
    const el = new Audio();
    el.preload = 'auto';
    audio.current = el;
    setState('loading');
    setSong(null);
    setAt(0);
    let urls: string[] = [];
    let twinsAsked = false;
    let full: Song | null = null;
    const next = async (): Promise<void> => {
      if (!urls.length && full && !twinsAsked) {
        // The file is gone from the catalogue: the same recording under another id.
        twinsAsked = true;
        urls = (await findTwins(full)).flatMap((t) => orderedSources(t, 'medium'));
      }
      if (!live) return;
      const url = urls.shift();
      if (!url) {
        setState('error');
        return;
      }
      el.src = url;
      el.load();
    };
    el.addEventListener('loadedmetadata', () => {
      if (puzzle.start) el.currentTime = puzzle.start;
      if (live) setState((s) => (s === 'playing' ? s : 'ready'));
    });
    el.addEventListener('error', () => void next());
    // A hidden tab gets no animation frames; this still ends the clip on time (within a quarter second).
    el.addEventListener('timeupdate', () => {
      if (limit.current && el.currentTime - puzzle.start >= limit.current) stop();
    });
    getSong(puzzle.id)
      .then((s) => {
        if (!live) return;
        full = s;
        setSong(s);
        urls = orderedSources(s, 'medium');
        return next();
      })
      .catch(() => live && setState('error'));
    return () => {
      live = false;
      cancelAnimationFrame(raf.current);
      el.pause();
      el.removeAttribute('src');
      audio.current = null;
    };
  }, [puzzle, attempt, stop]);

  const play = useCallback(
    (seconds: number) => {
      const el = audio.current;
      if (!el) return;
      const player = usePlayerStore.getState();
      if (player.isPlaying) player.togglePlay();
      cancelAnimationFrame(raf.current);
      el.volume = player.muted ? 0.8 : Math.max(0.2, player.volume);
      el.currentTime = start;
      limit.current = seconds;
      setAt(0);
      setState('playing');
      const tick = (): void => {
        const heard = Math.max(0, el.currentTime - start);
        if (!limit.current) return;
        if (heard >= limit.current || el.ended) {
          stop();
          return;
        }
        setAt(heard);
        raf.current = requestAnimationFrame(tick);
      };
      el.play().then(
        () => {
          raf.current = requestAnimationFrame(tick);
        },
        () => stop(),
      );
    },
    [start, stop],
  );
  return { state, at, song, play, stop, retry: () => setAttempt((n) => n + 1) };
}
