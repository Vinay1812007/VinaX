import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { formatDuration } from '@/utils/format';

const STEP_S = 5;

/**
 * 1.35 — the reel's timeline. It used to be a line that only showed how far
 * the clip was; now it can be dragged, tapped and moved with the keyboard,
 * and says the time.
 */
export function ReelScrubber({ time, length, onSeek }: { time: number; length: number; onSeek: (seconds: number) => void }) {
  const track = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const at = drag ?? time;
  const ratio = length > 0 ? Math.min(1, Math.max(0, at / length)) : 0;

  const from = (clientX: number): number => {
    const box = track.current?.getBoundingClientRect();
    return box && box.width > 0 ? Math.min(1, Math.max(0, (clientX - box.left) / box.width)) * length : 0;
  };
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (!(length > 0) || e.button > 0) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setDrag(from(e.clientX));
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (drag !== null) setDrag(from(e.clientX));
  };
  const up = (e: PointerEvent<HTMLDivElement>) => {
    if (drag === null) return;
    onSeek(from(e.clientX));
    setDrag(null);
  };
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    const to = { ArrowRight: time + STEP_S, ArrowUp: time + STEP_S, ArrowLeft: time - STEP_S, ArrowDown: time - STEP_S, Home: 0, End: length }[e.key];
    if (to === undefined || !(length > 0)) return;
    e.preventDefault();
    onSeek(to);
  };

  return (
    <>
      <div
        ref={track}
        role="slider"
        tabIndex={0}
        aria-label="Video timeline"
        aria-valuemin={0}
        aria-valuemax={Math.round(length)}
        aria-valuenow={Math.round(at)}
        aria-valuetext={`${formatDuration(at)} of ${formatDuration(length)}`}
        className={drag === null ? 'vx-flow-progress' : 'vx-flow-progress is-dragging'}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={() => setDrag(null)}
        onKeyDown={key}
      >
        <span className="vx-flow-track"><span style={{ transform: `scaleX(${ratio})` }} /></span>
        <span className="vx-flow-knob" style={{ left: `${ratio * 100}%` }} aria-hidden />
      </div>
      <span className="vx-flow-time" aria-hidden>{formatDuration(at)} / {formatDuration(length)}</span>
    </>
  );
}
