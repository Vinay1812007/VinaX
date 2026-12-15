import { useCallback, type PointerEvent } from 'react';

/**
 * The glass highlight follows the pointer on desktop: a mouse or pen over
 * the pane writes its position into --mx / --my (styles/glass.css draws a
 * soft light there, and fades it in with opacity). Touch never does: there
 * is no hover to follow, and a finger would leave the light behind.
 * Writing two custom properties is all it does; no React render.
 */
export function usePointerLight(enabled = true): { onPointerMove?: (e: PointerEvent<HTMLElement>) => void } {
  const onPointerMove = useCallback((e: PointerEvent<HTMLElement>) => {
    if (e.pointerType === 'touch') return;
    const el = e.currentTarget;
    const r = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${Math.round(e.clientX - r.left)}px`);
    el.style.setProperty('--my', `${Math.round(e.clientY - r.top)}px`);
  }, []);
  return enabled ? { onPointerMove } : {};
}
