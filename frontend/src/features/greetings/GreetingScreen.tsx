import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import * as m from 'motion/react-m';
import { useDismissOnBack } from '@/hooks/useDismissOnBack';
import { useFocusTrap } from '@/hooks/useFocusTrap';
import { useT } from '@/i18n';
import { fade } from '@/motion/presets';
import { useReducedMotionPref } from '@/motion/useReducedMotionPref';
import type { Occasion } from './occasions';
import { run, type Engine } from './photo/engine';
import { shotFor } from './photo/shots';
import { useWords } from './useWords';
import '@/styles/pages/greeting.css';

const order = (i: number): CSSProperties => ({ '--i': i }) as CSSProperties;

/**
 * The greeting, over the whole app: a photographed 3D scene that comes alive
 * (photo/engine.ts) and a few words. A finger or the pointer moves the camera.
 * The words and the backdrop never wait for the pictures, and are all there is
 * on a device without WebGL2. Reduced motion gets the finished scene as a still.
 */
export default function GreetingScreen({ occasion, onClose }: { occasion: Occasion; onClose: () => void }) {
  const t = useT();
  const words = useWords(occasion);
  const still = useReducedMotionPref();
  const root = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const engine = useRef<Engine | null>(null);
  const [tall, setTall] = useState<boolean | null>(null);
  useFocusTrap(root, true, onClose);
  useDismissOnBack(true, onClose);

  useEffect(() => {
    const box = stage.current;
    if (!box) return;
    const fit = () => {
      // Upright pictures for upright windows.
      const all = root.current;
      setTall(!!all && all.clientWidth < all.clientHeight * 0.95);
      engine.current?.resize();
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(box);
    if (root.current) watch.observe(root.current);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    const box = host.current;
    if (!box || tall === null) return;
    let canvas: HTMLCanvasElement | null = null;
    // A frame later: the words are on the glass before the shapes are built.
    const id = window.requestAnimationFrame(() => {
      canvas = document.createElement('canvas');
      box.append(canvas);
      try {
        engine.current = run(canvas, shotFor(occasion, tall), {
          still,
          stage: () => {
            const a = box.getBoundingClientRect();
            const b = stage.current?.getBoundingClientRect() ?? a;
            return { x: b.left - a.left, y: b.top - a.top, w: b.width || 1, h: b.height || 1 };
          },
        });
      } catch (e) {
        console.warn('greeting scene', e);
      }
      if (!engine.current) canvas.remove();
    });
    return () => {
      window.cancelAnimationFrame(id);
      engine.current?.stop();
      engine.current = null;
      canvas?.remove();
    };
  }, [occasion, tall, still]);

  const from = useRef<{ x: number; y: number } | null>(null);
  const down = (e: PointerEvent<HTMLDivElement>) => {
    from.current = { x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
    engine.current?.hold(true);
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (from.current) {
      engine.current?.pull((e.clientX - from.current.x) / w, (e.clientY - from.current.y) / h);
      from.current = { x: e.clientX, y: e.clientY };
    } else if (e.pointerType === 'mouse') engine.current?.lean((e.clientX / w) * 2 - 1, (e.clientY / h) * 2 - 1);
  };
  const up = () => {
    from.current = null;
    engine.current?.hold(false);
  };

  return createPortal(
    <m.div
      ref={root}
      className="vx-wish"
      data-occasion={occasion.id}
      data-vx-overlay
      role="dialog"
      aria-modal="true"
      aria-labelledby="vx-wish-title"
      aria-describedby="vx-wish-text"
      variants={fade}
      initial={still ? false : 'hidden'}
      animate="shown"
      exit={still ? undefined : 'gone'}
    >
      <div ref={host} className="vx-wish-canvas" aria-hidden onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
      <div ref={stage} className="vx-wish-stage" aria-hidden />
      <div className="vx-wish-copy">
        <h2 id="vx-wish-title" className="vx-wish-title" style={order(0)}>
          {words.name ? <span className="vx-wish-lead">{words.title}</span> : words.title}
          {words.name && <span className="vx-wish-name"> {words.name}</span>}
        </h2>
        {words.role && <p className="vx-wish-role" style={order(1)}>{words.role}</p>}
        <p id="vx-wish-text" className="vx-wish-text" style={order(2)}>{words.text}</p>
        <button type="button" className="vx-wish-go" style={order(3)} onClick={onClose}>
          {t('Continue')}
        </button>
      </div>
    </m.div>,
    document.body,
  );
}
