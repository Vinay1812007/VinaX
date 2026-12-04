/**
 * 1.23 Aurora — where the playing artwork was when the full player was
 * opened from the phone's mini player, so Now Playing (a lazy page, with
 * Motion) can grow its artwork out of that spot. The shell only records a
 * rectangle: no animation code ships in first load.
 *
 * A computer opens Now Playing inside a View Transition that already morphs
 * the player bar's artwork (shell.css › vx-np-art), so only the mini player
 * records an origin.
 */
let origin: { x: number; y: number; w: number; h: number } | null = null;
let at = 0;

/** Remember the element's on-screen box (the mini player's thumbnail). */
export function rememberArtOrigin(el: Element | null | undefined): void {
  if (!el) return;
  const r = el.getBoundingClientRect();
  origin = { x: r.left, y: r.top, w: r.width, h: r.height };
  at = Date.now();
}

/** The remembered box, once: it is cleared on read and goes stale after a second and a half. */
export function takeArtOrigin(now = Date.now()): { x: number; y: number; w: number; h: number } | null {
  const o = origin;
  origin = null;
  return o && now - at < 1500 ? o : null;
}
