/**
 * The theme switch reveals the new theme in a circle growing from the
 * button that was pressed (2026-12-15 brief). ThemeToggle records where it
 * was pressed; the theme effect in AppLayout, which runs the View
 * Transition, asks for that point and, if it is fresh, grows the new
 * theme's snapshot from it (shell.css › html.vx-theme-reveal). A change that
 * did not come from a toggle (the device at dusk, Settings' picker) keeps the
 * plain cross-fade.
 */

let origin: { x: number; y: number; at: number } | null = null;

/** How long a pressed point stays good for (the store update and the effect run within a frame or two). */
const FRESH_MS = 1500;

export function setRevealOrigin(x: number, y: number, now: number = Date.now()): void {
  origin = { x, y, at: now };
}

/** The pressed point, once: it is cleared on read. Null when nothing fresh was pressed. */
export function takeRevealOrigin(now: number = Date.now()): { x: number; y: number } | null {
  const o = origin;
  origin = null;
  return o && now - o.at <= FRESH_MS ? { x: o.x, y: o.y } : null;
}

/** The circle's final radius: from the point to the farthest corner of the window. */
export function revealRadius(x: number, y: number, w: number, h: number): number {
  return Math.ceil(Math.hypot(Math.max(x, w - x), Math.max(y, h - y)));
}
