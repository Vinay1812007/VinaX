import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import * as m from 'motion/react-m';
import { useDismissOnBack } from '@/hooks/useDismissOnBack';
import { useFocusTrap } from '@/hooks/useFocusTrap';
import { useT } from '@/i18n';
import { fade } from '@/motion/presets';
import { useReducedMotionPref } from '@/motion/useReducedMotionPref';
import { useSettingsStore } from '@/store/settingsStore';
import { MAKER, makerAge, ordinal, type Occasion } from './occasions';
import { birthdayScene } from './scene/birthday';
import { christmasScene } from './scene/christmas';
import { run, type Engine, type Scene } from './scene/engine';
import { newYearScene } from './scene/newYear';
import '@/styles/pages/greeting.css';

/** A drag across the whole window turns the scene about once. */
const TURN_PER_PX = 0.008;

function sceneFor(o: Occasion, tall: boolean): Scene {
  if (o.id === 'christmas') return christmasScene();
  if (o.id === 'new-year') return newYearScene(o.year, tall);
  return birthdayScene(makerAge(o.year));
}

const order = (i: number): CSSProperties => ({ '--i': i }) as CSSProperties;

/**
 * The greeting, over the whole app: a 3D scene the listener can turn with a
 * finger, and a few words. The words and the backdrop never wait for the
 * scene, and are all there is on a device without WebGL2. Reduced motion
 * gets the finished scene as a still.
 */
export default function GreetingScreen({ occasion, onClose }: { occasion: Occasion; onClose: () => void }) {
  const t = useT();
  const english = useSettingsStore((s) => s.uiLanguage) === 'en';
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
      setTall(box.clientWidth < box.clientHeight * 1.15);
      engine.current?.resize();
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(box);
    if (root.current) watch.observe(root.current);
    return () => watch.disconnect();
  }, []);

  // Only the New Year's digits stand differently on a tall screen.
  const layout = occasion.id === 'new-year' ? tall : tall !== null;
  useEffect(() => {
    const box = host.current;
    if (!box || layout === null || tall === null) return;
    let canvas: HTMLCanvasElement | null = null;
    // A frame later: the words are on the glass before the shapes are built.
    const id = window.requestAnimationFrame(() => {
      canvas = document.createElement('canvas');
      box.append(canvas);
      try {
        engine.current = run(canvas, sceneFor(occasion, layout), () => {
          const a = box.getBoundingClientRect();
          const b = stage.current?.getBoundingClientRect() ?? a;
          return { x: b.left - a.left, y: b.top - a.top, w: b.width || 1, h: b.height || 1 };
        }, still);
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
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `tall` only gates the first run; `layout` carries it where it matters
  }, [occasion, layout, still]);

  const from = useRef<number | null>(null);
  const down = (e: PointerEvent<HTMLDivElement>) => {
    from.current = e.clientX;
    e.currentTarget.setPointerCapture(e.pointerId);
    engine.current?.hold(true);
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (from.current === null) return;
    engine.current?.turnBy((e.clientX - from.current) * TURN_PER_PX);
    from.current = e.clientX;
  };
  const up = () => {
    from.current = null;
    engine.current?.hold(false);
  };

  const age = makerAge(occasion.year);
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
        {occasion.id === 'birthday' ? (
          <h2 id="vx-wish-title" className="vx-wish-title" style={order(0)}>
            <span className="vx-wish-lead">{t('Happy {nth} Birthday', { nth: english ? ordinal(age) : age })}</span>{' '}
            <span className="vx-wish-name">{MAKER.name}</span>
          </h2>
        ) : (
          <h2 id="vx-wish-title" className="vx-wish-title" style={order(0)}>
            {occasion.id === 'christmas' ? t('Merry Christmas') : t('Happy New Year')}
          </h2>
        )}
        {occasion.id === 'birthday' && <p className="vx-wish-role" style={order(1)}>{t('Admin and developer of VinaX')}</p>}
        <p id="vx-wish-text" className="vx-wish-text" style={order(2)}>
          {occasion.id === 'christmas' && t('Warm lights, good company and your favourite songs. Have a lovely day.')}
          {occasion.id === 'new-year' && t('Thank you for listening with VinaX. May {year} sound wonderful.', { year: occasion.year })}
          {occasion.id === 'birthday' && t('Every song you play here runs on something Vinay built. Here’s to a wonderful year ahead.')}
        </p>
        <button type="button" className="vx-wish-go" style={order(3)} onClick={onClose}>
          {t('Continue')}
        </button>
      </div>
    </m.div>,
    document.body,
  );
}
