/**
 * Snowfall (2026-12): soft flakes drifting down over the app.
 *
 * One fixed canvas over the window (under menus, sheets and dialogs), never
 * in the way of a tap. It falls with the Christmas app style, or in every
 * style, as Settings › Appearance › Snowfall says, and never with Reduce
 * motion (the app's or the device's) or Data saver.
 *
 * Cost: main.tsx loads this module only after the first tap, click or key
 * and an idle moment, so the first paint and the first song never wait for
 * it (a full-screen canvas that paints on its own became the page's largest
 * paint once: README.md › Performance). Flakes are one pre-drawn sprite,
 * stamped with drawImage; the canvas runs at 30 frames a second on touch
 * devices, sleeps while the tab is hidden, and a device whose frames run
 * long gets fewer flakes, then none for the session.
 */
import { useSettingsStore, type SnowfallPref } from '../store/settingsStore';
import type { TemplateId } from './theme';

export interface Flake {
  x: number;
  y: number;
  /** Radius in CSS pixels. */
  r: number;
  /** Fall speed, px/s. */
  vy: number;
  /** Sideways sway: amplitude (px) and how fast it swings (rad/s). */
  sway: number;
  swaySpeed: number;
  phase: number;
  /** 0.35–0.9: small flakes are far away, dimmer and slower. */
  alpha: number;
}

/** Whether snow should fall right now. Pure. */
export function snowWanted(o: { pref: SnowfallPref; template: TemplateId; reduceMotion: boolean; dataSaver: boolean; systemReduce: boolean }): boolean {
  if (o.reduceMotion || o.dataSaver || o.systemReduce) return false;
  if (o.pref === 'always') return true;
  if (o.pref === 'christmas') return o.template === 'christmas';
  return false;
}

/** How many flakes a window this size gets: denser on a big screen, never a blizzard. */
export function flakeCount(w: number, h: number, coarse: boolean): number {
  const n = Math.round((w * h) / (coarse ? 11000 : 9000));
  return Math.max(24, Math.min(coarse ? 90 : 160, n));
}

/** One flake somewhere in the window (`top`: start above it instead, to fall in). */
export function makeFlake(w: number, h: number, rand: () => number, top = false): Flake {
  const depth = rand();
  return {
    x: rand() * w,
    y: top ? -10 - rand() * 40 : rand() * h,
    r: 0.8 + depth * 2.6,
    vy: 18 + depth * 46,
    sway: 6 + rand() * 18,
    swaySpeed: 0.4 + rand() * 0.9,
    phase: rand() * Math.PI * 2,
    alpha: 0.35 + depth * 0.55,
  };
}

/**
 * Move every flake on by `dt` seconds with a sideways `wind` (px/s); a flake
 * that leaves the window comes back in at the top, and one blown off a side
 * wraps to the other. Pure apart from mutating `flakes`.
 */
export function stepFlakes(flakes: Flake[], dt: number, w: number, h: number, wind: number, rand: () => number): void {
  for (const f of flakes) {
    f.phase += f.swaySpeed * dt;
    // Near flakes (bigger) feel the wind more.
    f.x += (wind * (0.4 + f.r / 3.4) + Math.cos(f.phase) * f.sway * f.swaySpeed) * dt;
    f.y += f.vy * dt;
    if (f.y - f.r > h) Object.assign(f, makeFlake(w, h, rand, true));
    if (f.x < -10) f.x += w + 20;
    else if (f.x > w + 10) f.x -= w + 20;
  }
}

/** A soft round flake, drawn once and stamped for every flake. */
function makeSprite(rgb: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d');
  if (g) {
    const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, `rgb(${rgb} / 1)`);
    grad.addColorStop(0.45, `rgb(${rgb} / 0.85)`);
    grad.addColorStop(1, `rgb(${rgb} / 0)`);
    g.fillStyle = grad;
    g.fillRect(0, 0, 32, 32);
  }
  return c;
}

/** Crisp on a 2x phone, never the cost of 3x. */
const DPR_CAP = 1.5;
/** Average draw cost (ms) a frame may take before the snow thins out. */
const SLOW_FRAME_MS = 4;

/** This device could not afford the snow: not tried again until the next launch. */
let tooSlow = false;

function startSnow(): () => void {
  const canvas = document.createElement('canvas');
  canvas.className = 'vx-snow';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.dataset.testid = 'snowfall';
  // Over the window and the player, under menus, sheets, dialogs and toasts.
  Object.assign(canvas.style, {
    position: 'fixed',
    inset: '0',
    width: '100%',
    height: '100%',
    pointerEvents: 'none',
    zIndex: 'calc(var(--z-player, 40) + 5)',
    opacity: '0',
    transition: 'opacity var(--dur-page, 420ms) var(--ease-standard, ease)',
  } satisfies Partial<CSSStyleDeclaration>);
  document.body.appendChild(canvas);
  const ctx = canvas.getContext('2d', { alpha: true });
  if (!ctx) {
    canvas.remove();
    return () => undefined;
  }

  const rand = Math.random;
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const interval = coarse ? 1000 / 30 : 0;
  const dpr = Math.min(DPR_CAP, window.devicePixelRatio || 1);
  // White flakes by night; by day a cool blue-grey, so they show on white.
  const sprites = { dark: makeSprite('255 255 255'), light: makeSprite('150 178 205') };
  let w = 0;
  let h = 0;
  let max = 0;
  const flakes: Flake[] = [];

  const fit = (): void => {
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    max = tooSlow ? 0 : Math.min(max || Infinity, flakeCount(w, h, coarse));
    while (flakes.length < max) flakes.push(makeFlake(w, h, rand));
    flakes.length = Math.min(flakes.length, max);
  };

  let raf = 0;
  let last = 0;
  let acc = 0;
  let costSum = 0;
  let costN = 0;
  let slow = 0;
  let t = rand() * 100;
  const frame = (now: number): void => {
    raf = requestAnimationFrame(frame);
    if (document.hidden) { last = now; return; }
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0.016;
    last = now;
    acc += dt * 1000;
    if (acc < interval) return;
    const step = Math.max(dt, interval / 1000);
    acc = 0;
    const t0 = performance.now();
    t += step;
    // A breeze that comes and goes.
    const wind = Math.sin(t * 0.13) * 14 + Math.sin(t * 0.041 + 1.7) * 9;
    stepFlakes(flakes, step, w, h, wind, rand);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const sprite = document.documentElement.classList.contains('light') ? sprites.light : sprites.dark;
    for (const f of flakes) {
      ctx.globalAlpha = f.alpha;
      const d = f.r * 4;
      ctx.drawImage(sprite, f.x - d / 2, f.y - d / 2, d, d);
    }
    ctx.globalAlpha = 1;
    costSum += performance.now() - t0;
    if (++costN >= 45) {
      const avg = costSum / costN;
      costSum = 0;
      costN = 0;
      if (avg > SLOW_FRAME_MS) {
        if (max > 24) {
          max = Math.max(24, Math.round(max * 0.6));
          flakes.length = Math.min(flakes.length, max);
        } else if (++slow >= 2) {
          tooSlow = true;
          stop();
        }
      } else slow = 0;
    }
  };

  fit();
  window.addEventListener('resize', fit);
  raf = requestAnimationFrame(frame);
  requestAnimationFrame(() => { canvas.style.opacity = '1'; });

  let stopped = false;
  function stop(): void {
    if (stopped) return;
    stopped = true;
    cancelAnimationFrame(raf);
    window.removeEventListener('resize', fit);
    canvas.remove();
  }
  return stop;
}

let installed = false;

/** Watch the settings and the device's motion preference; start and stop the snow to match. Idempotent. */
export function installSnowfall(): void {
  if (installed || typeof window === 'undefined' || typeof document === 'undefined') return;
  installed = true;
  const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  let stop: (() => void) | null = null;
  const sync = (): void => {
    const s = useSettingsStore.getState();
    const want = !tooSlow && snowWanted({ pref: s.snowfall, template: s.template, reduceMotion: s.reduceMotion, dataSaver: s.dataSaver, systemReduce: mq?.matches === true });
    if (want && !stop) stop = startSnow();
    else if (!want && stop) {
      stop();
      stop = null;
    }
  };
  useSettingsStore.subscribe((s, prev) => {
    if (s.snowfall !== prev.snowfall || s.template !== prev.template || s.reduceMotion !== prev.reduceMotion || s.dataSaver !== prev.dataSaver) sync();
  });
  mq?.addEventListener?.('change', sync);
  sync();
}
