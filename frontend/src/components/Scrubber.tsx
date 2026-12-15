import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { usePlayerStore } from '@/store/playerStore';
import { useSongLength } from '@/hooks/useSongLength';
import { formatDuration } from '@/utils/format';
import { cn } from '@/utils/cn';

/** How many bars the waveform has. */
export const BARS = 56;

/**
 * The waveform's shape for a song: BARS heights between 0.18 and 1, seeded
 * from its id, so a song always looks the same and two songs look different.
 * It is SHAPED, not measured: the app has no amplitude data for a stream it
 * does not decode (README.md › Player). A loud middle and softer ends, a few
 * peaks, smoothed so neighbours belong together.
 */
export function waveShape(seed: string, n = BARS): number[] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  const rand = () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
  const raw = Array.from({ length: n }, (_, i) => {
    const arc = Math.sin((Math.PI * (i + 0.5)) / n); // softer at the ends
    return 0.35 * arc + 0.65 * rand() * (0.55 + 0.45 * arc);
  });
  const smooth = raw.map((v, i) => (raw[Math.max(0, i - 1)] + v * 2 + raw[Math.min(n - 1, i + 1)]) / 4);
  const max = Math.max(...smooth) || 1;
  return smooth.map((v) => Math.round(Math.max(0.18, v / max) * 100) / 100);
}

/**
 * Now Playing's scrubber (2026-12-15 liquid glass brief): a liquid waveform.
 * The played part is the accent, the rest a soft glass tint, and a glass
 * drop rides the playhead. Everything moves by transform: the played bars
 * are revealed by a translated window (the window moves one way, its
 * content the other), never by width. Drag anywhere on it to scrub; the
 * value lives here while the pointer is down and ONE seek happens on
 * release (Seekbar's rule: a seek per pixel stutters playback). It is a
 * slider for the keyboard: arrows ±5 s, Page Up / Down ±30 s, Home / End.
 */
export function Scrubber({ songId, className }: { songId: string; className?: string }) {
  const currentTime = usePlayerStore((s) => s.currentTime);
  const duration = usePlayerStore((s) => s.duration);
  const length = useSongLength();
  const shape = useMemo(() => waveShape(songId), [songId]);
  const track = useRef<HTMLDivElement>(null);
  const [scrub, setScrub] = useState<number | null>(null);
  const scrubRef = useRef<number | null>(null);

  const at = scrub ?? currentTime;
  const p = duration > 0 ? Math.min(1, Math.max(0, at / duration)) : 0;

  const timeAt = useCallback((clientX: number): number => {
    const r = track.current?.getBoundingClientRect();
    if (!r || r.width <= 0 || duration <= 0) return 0;
    return Math.min(1, Math.max(0, (clientX - r.left) / r.width)) * duration;
  }, [duration]);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (duration <= 0 || e.button > 0) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const v = timeAt(e.clientX);
    scrubRef.current = v;
    setScrub(v);
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (scrubRef.current == null) return;
    const v = timeAt(e.clientX);
    scrubRef.current = v;
    setScrub(v);
  };
  const end = () => {
    const v = scrubRef.current;
    scrubRef.current = null;
    setScrub(null);
    if (v != null) usePlayerStore.getState().seek(v);
  };
  // A pointer that leaves the window mid-drag still lets go.
  useEffect(() => {
    if (scrub == null) return;
    window.addEventListener('pointercancel', end);
    return () => window.removeEventListener('pointercancel', end);
  });

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (duration <= 0) return;
    const step = { ArrowRight: 5, ArrowUp: 5, ArrowLeft: -5, ArrowDown: -5, PageUp: 30, PageDown: -30 }[e.key];
    let to: number | null = step != null ? currentTime + step : null;
    if (e.key === 'Home') to = 0;
    if (e.key === 'End') to = Math.max(0, duration - 1);
    if (to == null) return;
    e.preventDefault();
    usePlayerStore.getState().seek(Math.min(duration, Math.max(0, to)));
  };

  const left = Math.max(0, length - at);
  return (
    <div className={cn('vx-scrub', scrub != null && 'is-scrubbing', className)} style={{ '--p': p } as CSSProperties}>
      <div
        ref={track}
        className="vx-scrub-track"
        role="slider"
        tabIndex={0}
        aria-label="Seek"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={Math.round(at)}
        aria-valuetext={`${formatDuration(at)} of ${formatDuration(duration)}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={end}
        onKeyDown={onKeyDown}
      >
        <Bars shape={shape} className="vx-scrub-bars is-rest" />
        {/* The played part: a window slid in from the left, its bars slid back so they stay put. */}
        <span className="vx-scrub-window" style={{ transform: `translateX(${(p - 1) * 100}%)` }} aria-hidden>
          <span className="vx-scrub-window-in" style={{ transform: `translateX(${(1 - p) * 100}%)` }}>
            <Bars shape={shape} className="vx-scrub-bars is-played" />
          </span>
        </span>
        <span className="vx-scrub-head" style={{ transform: `translateX(calc(${p} * var(--scrub-w, 100cqw)))` }} aria-hidden>
          <i />
        </span>
      </div>
      <div className="vx-scrub-times" aria-hidden>
        <span>{formatDuration(at)}</span>
        <span>−{formatDuration(left)}</span>
      </div>
    </div>
  );
}

function Bars({ shape, className }: { shape: number[]; className: string }) {
  return (
    <span className={className} aria-hidden>
      {shape.map((h, i) => (
        <i key={i} style={{ transform: `scaleY(${h})` }} />
      ))}
    </span>
  );
}
