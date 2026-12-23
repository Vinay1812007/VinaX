import { useEffect, useRef } from 'react';
import { useT } from '@/i18n';
import { useReducedMotionPref } from '@/motion/useReducedMotionPref';
import type { Occasion } from './occasions';
import { run, type Engine } from './scene/engine';
import { sceneFor } from './scenes';
import { showGreeting, useCovered } from './today';
import { useWords } from './useWords';

/** It moves this long after coming into view or being pointed at, then holds its pose: Home stays easy on a battery all day. */
const LIVELY_MS = 12_000;

/** Home's card on a greeting day: the scene in small, and the way back to the full one. */
export default function DayCard({ occasion }: { occasion: Occasion }) {
  const t = useT();
  const words = useWords(occasion);
  const still = useReducedMotionPref();
  const host = useRef<HTMLSpanElement>(null);
  const stir = useRef<() => void>(() => undefined);
  const covered = useCovered();
  const hidden = useRef(covered);

  useEffect(() => {
    const box = host.current;
    if (!box) return;
    const canvas = document.createElement('canvas');
    let engine: Engine | null = null;
    let failed = false;
    let timer = 0;
    let seen = false;
    const start = () => {
      box.append(canvas);
      // The narrow card has room for the year in two rows, beside the words.
      const narrow = box.clientWidth < 600;
      const from = narrow ? 0.56 : 0.46;
      try {
        engine = run(canvas, sceneFor(occasion, narrow), () => ({ x: box.clientWidth * from, y: 6, w: box.clientWidth * (0.98 - from), h: box.clientHeight - 12 }), still, 1.5);
      } catch (e) {
        console.warn('greeting card', e);
      }
      if (engine) return;
      failed = true;
      canvas.remove();
    };
    stir.current = () => {
      window.clearTimeout(timer);
      if (!seen || hidden.current) {
        engine?.rest(true);
        return;
      }
      if (!engine && !failed) start();
      engine?.rest(false);
      timer = window.setTimeout(() => engine?.rest(true), LIVELY_MS);
    };
    // The page draws itself first; the scene starts once it can be seen.
    let view: IntersectionObserver | null = null;
    const id = window.setTimeout(() => {
      view = new IntersectionObserver(([e]) => {
        seen = e.isIntersecting;
        stir.current();
      });
      view.observe(box);
    }, 300);
    const size = new ResizeObserver(() => engine?.resize());
    size.observe(box);
    return () => {
      window.clearTimeout(id);
      window.clearTimeout(timer);
      stir.current = () => undefined;
      view?.disconnect();
      size.disconnect();
      engine?.stop();
      canvas.remove();
    };
  }, [occasion, still]);

  // Under the full greeting it holds still: one moving scene at a time.
  useEffect(() => {
    hidden.current = covered;
    stir.current();
  }, [covered]);

  return (
    <section className="vx-daycard" data-occasion={occasion.id} aria-labelledby="vx-daycard-title" onPointerEnter={() => stir.current()}>
      <span ref={host} className="vx-daycard-scene" aria-hidden />
      <div className="vx-daycard-copy">
        <h2 id="vx-daycard-title" className="vx-daycard-title">
          {words.title}
          {words.name && <span className="vx-daycard-name"> {words.name}</span>}
        </h2>
        <p className="vx-daycard-text">{words.role ?? words.text}</p>
        <button type="button" className="vx-daycard-go" onClick={showGreeting}>{t('See the 3D greeting')}</button>
      </div>
    </section>
  );
}
