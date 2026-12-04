import { useSyncExternalStore } from 'react';
import { reducedMotion } from '@/utils/motion';

/**
 * True when the OS asks for reduced motion OR the in-app switch
 * (html.reduce-motion, Settings › Accessibility) is on. Re-renders when
 * either changes. utils/motion.ts reducedMotion() is the one answer.
 */
function subscribe(onChange: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  mq?.addEventListener?.('change', onChange);
  const mo = typeof MutationObserver === 'undefined' ? null : new MutationObserver(onChange);
  mo?.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  return () => {
    mq?.removeEventListener?.('change', onChange);
    mo?.disconnect();
  };
}

export function useReducedMotionPref(): boolean {
  return useSyncExternalStore(subscribe, reducedMotion, () => false);
}
