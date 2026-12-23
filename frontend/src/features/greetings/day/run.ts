/**
 * The canvas the day's effect is painted on: over the app and the player,
 * under menus, sheets and notices, and never in the way of a tap. It sleeps
 * in a hidden tab, runs at 30 frames a second on touch devices, and a device
 * whose frames take too long gets less of it, then a still picture.
 */
import { birthdayDay, christmasDay, newYearDay, type Effect, type Room } from './effects';
import type { OccasionId } from '../occasions';
import '@/styles/pages/day.css';

const MAKE: Record<OccasionId, () => Effect> = { christmas: christmasDay, 'new-year': newYearDay, birthday: birthdayDay };
/** Crisp on a 2x phone, never the cost of 3x. */
const RATIO_CAP = 1.5;
/** Average paint cost (ms) before the effect thins out. */
const SLOW_MS = 5;
const LEDGES = ['.vx-pb', '.np-mini', '.vx-bottom-chrome'];

export function runDay(id: OccasionId): () => void {
  const canvas = document.createElement('canvas');
  canvas.className = 'vx-day';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.dataset.day = id;
  document.body.append(canvas);
  const g = canvas.getContext('2d');
  if (!g) {
    canvas.remove();
    return () => undefined;
  }
  const root = document.documentElement;
  const effect = MAKE[id]();
  const touch = window.matchMedia('(pointer: coarse)').matches;
  const gap = touch ? 1000 / 30 - 4 : 0;
  const room: Room = { w: 1, h: 1, top: 0, k: Math.min(RATIO_CAP, window.devicePixelRatio || 1), light: false, touch, ledges: [], mouse: null };

  const fit = () => {
    room.w = window.innerWidth;
    room.h = window.innerHeight;
    canvas.width = Math.round(room.w * room.k);
    canvas.height = Math.round(room.h * room.k);
  };
  // Theme, safe area and the player's place change rarely: look now and then, not every frame.
  const look = () => {
    room.light = root.classList.contains('light');
    room.top = parseFloat(getComputedStyle(canvas).scrollMarginTop) || 0;
    const el = LEDGES.map((s) => document.querySelector(s)).find(Boolean);
    const r = el?.getBoundingClientRect();
    // In from rounded corners, so it lies on the flat of the edge.
    const inset = el ? Math.min(16, parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0) * 0.6 : 0;
    room.ledges = r && r.width > 40 && r.top > 0 && r.top < room.h ? [{ x: r.left + inset, y: r.top, w: r.width - inset * 2 }] : [];
  };
  fit();
  look();

  let raf = 0;
  let last = 0;
  let looked = 0;
  let t = Math.random() * 60;
  let amount = 1;
  let cost = 0;
  let frames = 0;
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    if (last && now - last < gap) return;
    const dt = last ? Math.min(0.06, (now - last) / 1000) : 0.016;
    last = now;
    t += dt;
    if (now - looked > 400) {
      looked = now;
      look();
    }
    const from = performance.now();
    if (room.mouse) room.mouse.vx *= 0.9;
    effect.step(dt, t, room, amount);
    g.setTransform(room.k, 0, 0, room.k, 0, 0);
    g.clearRect(0, 0, room.w, room.h);
    effect.paint(g, t, room);
    cost += performance.now() - from;
    if (++frames < 60) return;
    if (cost / frames > SLOW_MS) {
      amount *= 0.6;
      if (amount < 0.2) cancelAnimationFrame(raf);
    }
    cost = frames = 0;
  };
  const wake = () => {
    cancelAnimationFrame(raf);
    last = 0;
    if (!document.hidden) raf = requestAnimationFrame(frame);
  };
  const move = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    room.mouse = { x: e.clientX, y: e.clientY, vx: (room.mouse?.vx ?? 0) * 0.5 + e.movementX * 20 };
  };
  const leave = () => {
    room.mouse = null;
  };
  window.addEventListener('resize', fit);
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('pointermove', move, { passive: true });
  root.addEventListener('pointerleave', leave);
  wake();
  return () => {
    cancelAnimationFrame(raf);
    window.removeEventListener('resize', fit);
    document.removeEventListener('visibilitychange', wake);
    window.removeEventListener('pointermove', move);
    root.removeEventListener('pointerleave', leave);
    canvas.remove();
  };
}
