import { useCallback, useEffect, useMemo, useRef, type RefObject } from 'react';

/**
 * Callback signature for shared-loop subscribers.
 * Return `true` to keep the loop running on the next frame, or `false` when settled.
 */
export type RafSubscriber = (dt: number, nowMs: number) => boolean;

export interface AdaptiveQualityState {
  /** Smallest dither cell in CSS px (2.5, stepping up to 6 under load). */
  cellSize: number;
  /** Whether pointer depth parallax/tilt is disabled by the governor. */
  disablePointerDepth: boolean;
  /** Whether the background dither animation is frozen by the governor. */
  freezeBackground: boolean;
}

export interface SharedRafController {
  /** Register a frame callback. Returns an unsubscribe function. */
  subscribe: (id: string, fn: RafSubscriber) => () => void;
  /** Request the loop to wake up (e.g., on pointer move, hover, or playback start). */
  wake: () => void;
  /** Current adaptive quality state. */
  getQuality: () => AdaptiveQualityState;
  /** Subscribe to quality downgrades. */
  onQualityChange: (listener: (q: AdaptiveQualityState) => void) => () => void;
}

/**
 * 1.35.7 — phones (a coarse pointer) and small CPUs draw the dotted player at
 * most ~30 times a second. Field data showed taps on Now Playing taking
 * ~0.8 s on Android: the canvases, the progress EQ and the breathing artwork
 * kept the main thread busy every frame, so a tap waited behind them. Half
 * the frames is invisible on these visuals and frees the thread for taps.
 */
function lowPowerDevice(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const cores = navigator.hardwareConcurrency || 8;
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
  const coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  return coarse || cores <= 4 || memory <= 4;
}
/** Shortest gap between two drawn frames on a low-power device (ms; a 60 Hz frame is ~16.7). */
const LOW_POWER_GAP_MS = 30;

/**
 * One shared `requestAnimationFrame` loop for all canvases & physics inside the dotted player.
 * - Stops completely when all subscribers return `false` (zero idle CPU).
 * - Pauses when `document.hidden` or when the player is off-screen.
 * - Includes an adaptive frame-time governor (steps down after 2s over budget).
 */
export function useRafLoop(containerRef: RefObject<HTMLElement | null>): SharedRafController {
  const subscribersRef = useRef<Map<string, RafSubscriber>>(new Map());
  const qualityListenersRef = useRef<Set<(q: AdaptiveQualityState) => void>>(new Set());
  const rafIdRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number>(0);
  const visibleRef = useRef<boolean>(true);
  const onScreenRef = useRef<boolean>(true);
  const overBudgetMsRef = useRef<number>(0);
  const minGapMsRef = useRef<number>(lowPowerDevice() ? LOW_POWER_GAP_MS : 0);

  const qualityRef = useRef<AdaptiveQualityState>({
    cellSize: 2.5,
    disablePointerDepth: false,
    freezeBackground: false,
  });

  const emitQuality = useCallback((next: AdaptiveQualityState) => {
    qualityRef.current = next;
    for (const listener of qualityListenersRef.current) {
      listener(next);
    }
  }, []);

  const stop = useCallback(() => {
    if (rafIdRef.current !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    lastTimeRef.current = 0;
  }, []);

  const tick = useCallback(
    (nowMs: number) => {
      rafIdRef.current = null;
      if (!visibleRef.current || !onScreenRef.current) {
        lastTimeRef.current = 0;
        return;
      }

      // Low-power devices skip a frame that comes too soon after the last drawn one.
      if (minGapMsRef.current && lastTimeRef.current && nowMs - lastTimeRef.current < minGapMsRef.current) {
        rafIdRef.current = requestAnimationFrame(tick);
        return;
      }
      const prev = lastTimeRef.current || nowMs;
      const rawDt = Math.max(0, (nowMs - prev) / 1000);
      lastTimeRef.current = nowMs;
      // Clamp dt for stability across tab switches while keeping 60Hz/120Hz identical.
      const dt = Math.min(rawDt, 1 / 30);

      const frameStart = typeof performance !== 'undefined' ? performance.now() : nowMs;
      let keepAlive = false;
      for (const fn of subscribersRef.current.values()) {
        if (fn(dt, nowMs)) {
          keepAlive = true;
        }
      }
      const frameCost = (typeof performance !== 'undefined' ? performance.now() : nowMs) - frameStart;

      // Adaptive governor: if frame work or cadence stays over budget for 2s, step down cleanly.
      // (A low-power device's own 30 fps cadence is not "over budget".)
      const slowCadence = (minGapMsRef.current ? minGapMsRef.current / 1000 : 0) + 0.022;
      if (rawDt > 0 && (rawDt > slowCadence || frameCost > 10)) {
        overBudgetMsRef.current += rawDt * 1000;
        if (overBudgetMsRef.current >= 2000) {
          overBudgetMsRef.current = 0;
          const q = qualityRef.current;
          if (q.cellSize < 6) {
            emitQuality({ ...q, cellSize: 6 });
          } else if (!q.disablePointerDepth) {
            emitQuality({ ...q, disablePointerDepth: true });
          } else if (!q.freezeBackground) {
            emitQuality({ ...q, freezeBackground: true });
          }
        }
      } else {
        overBudgetMsRef.current = Math.max(0, overBudgetMsRef.current - rawDt * 500);
      }

      if (keepAlive && typeof requestAnimationFrame !== 'undefined') {
        rafIdRef.current = requestAnimationFrame(tick);
      } else {
        lastTimeRef.current = 0;
      }
    },
    [emitQuality],
  );

  const wake = useCallback(() => {
    if (typeof window === 'undefined' || typeof requestAnimationFrame === 'undefined') return;
    if (!visibleRef.current || !onScreenRef.current) return;
    if (rafIdRef.current !== null) return;
    lastTimeRef.current = performance.now();
    rafIdRef.current = requestAnimationFrame(tick);
  }, [tick]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onVisibility = () => {
      visibleRef.current = !document.hidden;
      if (!visibleRef.current) {
        stop();
      } else {
        wake();
      }
    };
    visibleRef.current = !document.hidden;
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [stop, wake]);

  useEffect(() => {
    const node = containerRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        onScreenRef.current = entry.isIntersecting;
        if (!entry.isIntersecting) {
          stop();
        } else {
          wake();
        }
      },
      { threshold: 0.01 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [containerRef, stop, wake]);

  useEffect(() => () => stop(), [stop]);

  return useMemo(
    () => ({
      subscribe: (id: string, fn: RafSubscriber) => {
        subscribersRef.current.set(id, fn);
        wake();
        return () => {
          subscribersRef.current.delete(id);
        };
      },
      wake,
      getQuality: () => qualityRef.current,
      onQualityChange: (listener: (q: AdaptiveQualityState) => void) => {
        qualityListenersRef.current.add(listener);
        return () => {
          qualityListenersRef.current.delete(listener);
        };
      },
    }),
    [wake],
  );
}
