import { createContext, useContext, useEffect, useMemo } from 'react';
import { motionValue, type MotionValue } from 'motion/react';
import { FOLLOW } from '@/motion/story';
import { BANDS, REST, sway } from './levels';

/**
 * What every picture of the recap moves on: the screen's own clock
 * (`playhead`, 0 → 1) and the music's six bands (`levels`, 0 → 1). Both are
 * motion values written straight to the elements, so nothing re-renders per
 * frame, and Pause or a held finger stops everything at once.
 */
export interface Stage {
  playhead: MotionValue<number>;
  levels: ReadonlyArray<MotionValue<number>>;
}

export const StageContext = createContext<Stage | null>(null);

export function useStage(): Stage {
  const stage = useContext(StageContext);
  if (!stage) throw new Error('useStage: only inside the recap');
  return stage;
}

/** The band a column stands on: neighbours never share one. */
export function useLevel(i: number): MotionValue<number> {
  const { levels } = useStage();
  return levels[(i * 2 + Math.floor(i / 3)) % levels.length];
}

const FRAME_MS = 1000 / 60;

/** The six bands, following `read` (the music) or a slow sway when it answers false. Still while not `running`. */
export function useLevels(running: boolean, read: (out: number[]) => boolean): Stage['levels'] {
  const levels = useMemo(() => Array.from({ length: BANDS }, () => motionValue(REST)), []);
  useEffect(() => {
    if (!running) return;
    const target = new Array<number>(BANDS).fill(REST);
    let raf = 0;
    let prev = performance.now();
    const tick = (now: number) => {
      const frames = Math.min(6, (now - prev) / FRAME_MS);
      prev = now;
      if (!read(target)) sway(now / 1000, target);
      levels.forEach((v, b) => {
        const gap = target[b] - v.get();
        v.set(v.get() + gap * (1 - (1 - (gap > 0 ? FOLLOW.up : FOLLOW.down)) ** frames));
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [running, read, levels]);
  return levels;
}
