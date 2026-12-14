import { useSyncExternalStore } from 'react';

function subscribe(onChange: () => void): () => void {
  if (typeof MutationObserver === 'undefined') return () => undefined;
  const mo = new MutationObserver(onChange);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  return () => mo.disconnect();
}

/** The painted theme, for things CSS cannot colour (a canvas). Follows Settings and the device. */
export function useIsLight(): boolean {
  return useSyncExternalStore(subscribe, () => document.documentElement.classList.contains('light'), () => false);
}
