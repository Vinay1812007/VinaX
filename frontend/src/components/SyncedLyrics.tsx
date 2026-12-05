import { useEffect, useRef, useState } from 'react';
import { useCurrentSong, usePlayerStore } from '@/store/playerStore';
import { useLyricsOffsetStore } from '@/store/lyricsOffsetStore';
import { activeLyricIndex } from '@/features/lyrics/activeLine';
import type { LrcLine } from '@/services/lyrics/lrclib';
import { cn } from '@/utils/cn';
import { animate, type AnimationPlaybackControls } from 'motion/react';
import { reducedMotion } from '@/utils/motion';
import { SPRING } from '@/motion/presets';

interface Props {
  lines: LrcLine[];
  /** Live mode highlights + follows playback and seeks on click. */
  live: boolean;
  /** `stage`: the player's big bold lines, sized by player.css (.vx-lyrics-stage). */
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'stage';
  className?: string;
}

/**
 * Every line keeps one font size; the active line is emphasised by scale
 * (ui.css .vx-lyric-line), so a new line never reflows the list.
 */
const SIZE_CLASSES: Record<NonNullable<Props['size']>, string> = {
  sm: 'text-base leading-relaxed',
  md: 'text-lg leading-relaxed',
  lg: 'text-2xl leading-relaxed',
  xl: 'text-3xl leading-relaxed',
  stage: '',
};

/** Nearest scrollable ancestor — so following lyrics never scrolls the page. */
function scrollContainerOf(el: HTMLElement): HTMLElement | null {
  let node: HTMLElement | null = el.parentElement;
  while (node && node !== document.body) {
    const { overflowY } = window.getComputedStyle(node);
    if ((overflowY === 'auto' || overflowY === 'scroll') && node.scrollHeight > node.clientHeight) {
      return node;
    }
    node = node.parentElement;
  }
  return null;
}

interface TimeAnchor {
  t: number;
  at: number;
  playing: boolean;
}

/** Playback position right now: the last store tick plus wall-clock drift while playing. */
function clockNow(a: TimeAnchor): number {
  return a.t + (a.playing ? (performance.now() - a.at) / 1000 : 0);
}

/**
 * v5.6.0 — a smooth karaoke fill. The store ticks currentTime a few
 * times a second; animating the sweep off those ticks looked steppy and lagged
 * the voice. The active line now runs its own requestAnimationFrame loop that
 * interpolates wall-clock time from the last store tick and writes --kfill
 * straight to the span's style — 60fps, zero React re-renders.
 *
 * The loop only exists while audio is actually playing. Paused, nothing moves,
 * so a 60fps loop was pure battery drain: the fill is painted once, and again
 * only if the position changes (a seek while paused).
 */
function KaraokeLine({ text, start, est, anchor, playing }: { text: string; start: number; est: number; anchor: React.MutableRefObject<TimeAnchor>; playing: boolean }) {
  const spanRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const paint = (t: number) => {
      const pct = Math.max(0, Math.min(100, ((t - start) / est) * 100));
      spanRef.current?.style.setProperty('--kfill', `${pct.toFixed(1)}%`);
    };
    if (!playing) {
      paint(usePlayerStore.getState().currentTime);
      return usePlayerStore.subscribe((s, prev) => {
        if (s.currentTime !== prev.currentTime) paint(s.currentTime);
      });
    }
    let raf = 0;
    const tick = () => {
      paint(clockNow(anchor.current));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [text, start, est, anchor, playing]);
  return (
    <span ref={spanRef} className="karaoke-fill" style={{ '--kfill': '0%' } as React.CSSProperties}>
      {text}
    </span>
  );
}

export function SyncedLyrics({ lines, live, size = 'md', className }: Props) {
  const isPlaying = usePlayerStore((s) => (live ? s.isPlaying : false));
  // The per-song sync nudge lives in ONE store and applies on EVERY live
  // surface — before v3.1.1 the full-screen player ignored it, so a saved
  // nudge only worked in karaoke and the lyrics page drifted apart.
  const song = useCurrentSong();
  const offset = useLyricsOffsetStore((s) => (live && song ? s.offsets[song.id] ?? 0 : 0));
  const containerRef = useRef<HTMLDivElement>(null);
  /** While the user is scrolling the lyrics themselves, pause auto-follow. */
  const userScrollUntil = useRef(0);
  /** Wall-clock anchor for rAF interpolation between store time ticks. */
  const anchor = useRef<TimeAnchor>({ t: 0, at: 0, playing: false });
  /** The follow scroll in flight; a finger or wheel on the lyrics stops it at once. */
  const follow = useRef<AnimationPlaybackControls | null>(null);

  useEffect(() => {
    const root = containerRef.current;
    if (!root || !live) return;
    const scroller = scrollContainerOf(root);
    if (!scroller) return;
    const markUserScroll = () => {
      userScrollUntil.current = Date.now() + 4000;
      follow.current?.stop();
      follow.current = null;
    };
    scroller.addEventListener('wheel', markUserScroll, { passive: true });
    scroller.addEventListener('touchmove', markUserScroll, { passive: true });
    return () => {
      scroller.removeEventListener('wheel', markUserScroll);
      scroller.removeEventListener('touchmove', markUserScroll);
      follow.current?.stop();
    };
  }, [live]);

  // The active line advances the moment its timestamp passes — driven by the
  // same interpolated clock as the fill, not the store's coarse ticks, so the
  // highlight lands ON the beat instead of up to a quarter-second after it.
  //
  // The store clock is read through a plain subscription (no React state), so
  // its ~4 ticks a second re-anchor the interpolation without re-rendering the
  // whole lyric list. Frames are only scheduled while playing; paused, the
  // index is settled once and again whenever the position moves (a seek).
  const [activeIndex, setActiveIndex] = useState(-1);
  useEffect(() => {
    if (!live) {
      setActiveIndex(-1);
      return;
    }
    const settle = (t: number) => {
      const idx = activeLyricIndex(lines, t, offset);
      setActiveIndex((prev) => (prev === idx ? prev : idx));
    };
    const reanchor = (t: number) => {
      anchor.current = { t, at: performance.now(), playing: isPlaying };
    };
    reanchor(usePlayerStore.getState().currentTime);
    settle(anchor.current.t);
    const unsubscribe = usePlayerStore.subscribe((s, prev) => {
      if (s.currentTime === prev.currentTime) return;
      reanchor(s.currentTime);
      if (!isPlaying) settle(s.currentTime);
    });
    if (!isPlaying) return unsubscribe;
    let raf = 0;
    const tick = () => {
      settle(clockNow(anchor.current));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      unsubscribe();
    };
  }, [live, lines, offset, isPlaying]);

  useEffect(() => {
    if (activeIndex < 0) return;
    if (Date.now() < userScrollUntil.current) return;
    const el = containerRef.current?.querySelector<HTMLElement>(`[data-line="${activeIndex}"]`);
    if (!el) return;
    const scroller = scrollContainerOf(el);
    if (!scroller) return;
    // Scroll ONLY the lyrics container — scrollIntoView would also scroll
    // every ancestor (the whole page jumped to the lyrics card on seek).
    const cRect = scroller.getBoundingClientRect();
    const eRect = el.getBoundingClientRect();
    const target =
      scroller.scrollTop + (eRect.top - cRect.top) - scroller.clientHeight / 2 + eRect.height / 2;
    const to = Math.min(Math.max(0, target), scroller.scrollHeight - scroller.clientHeight);
    follow.current?.stop();
    if (reducedMotion()) {
      scroller.scrollTop = to;
      return;
    }
    // A spring from wherever the list is (it picks up a follow already in
    // flight), so a fast run of short lines glides instead of stepping.
    follow.current = animate(scroller.scrollTop, to, { ...SPRING.scroll, onUpdate: (v) => { scroller.scrollTop = v; } });
  }, [activeIndex]);

  // Estimated singing duration for a line: text length paced (~85ms/glyph
  // tracks Telugu syllables well), clamped to the real gap to the next line.
  const estFor = (i: number): number => {
    const line = lines[i];
    const start = line.t + offset;
    const gap = i + 1 < lines.length ? lines[i + 1].t + offset - start : 5;
    return Math.min(Math.max(1.2, line.text.length * 0.085), Math.max(1.2, gap));
  };

  const sizes = SIZE_CLASSES[size];

  return (
    <div ref={containerRef} className={cn(size === 'stage' ? 'vx-lyrics-stage space-y-0.5' : 'space-y-1', className)}>
      {lines.map((line, i) => (
        <button
          key={`${line.t}-${i}`}
          data-line={i}
          onClick={() => live && usePlayerStore.getState().seek(Math.max(0, line.t + offset))}
          disabled={!live}
          className={cn(
            'vx-lyric-line block w-full text-left rounded-xl px-3 py-1.5',
            live && 'hover:bg-ink-800/60',
            sizes,
            i === activeIndex ? 'vx-lyric-active' : live && activeIndex >= 0 && i < activeIndex ? 'vx-lyric-passed' : 'vx-lyric-dim',
          )}
        >
          {i === activeIndex && live && line.text ? (
            <KaraokeLine text={line.text} start={line.t + offset} est={estFor(i)} anchor={anchor} playing={isPlaying} />
          ) : (
            line.text || '♪'
          )}
        </button>
      ))}
    </div>
  );
}
