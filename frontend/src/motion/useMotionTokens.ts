import { useMemo, useSyncExternalStore } from 'react';
import { useLayoutClass } from '@/hooks/useLayoutClass';
import { normalizeTemplate, type TemplateId } from '@/utils/theme';
import { motionSet, type MotionSet } from './tokens';
import { useReducedMotionPref } from './useReducedMotionPref';

function subscribeTemplate(onChange: () => void): () => void {
  if (typeof MutationObserver === 'undefined' || typeof document === 'undefined') return () => {};
  const mo = new MutationObserver(onChange);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-template'] });
  return () => mo.disconnect();
}

function readTemplate(): TemplateId {
  return normalizeTemplate(typeof document === 'undefined' ? undefined : document.documentElement.dataset.template);
}

/**
 * The motion tokens for here and now: the app style's own feel, sized for the
 * layout class (shorter staggers and no parallax on compact), and stripped of
 * travel under reduced motion (the OS or Settings).
 */
export function useMotionTokens(): MotionSet {
  const template = useSyncExternalStore(subscribeTemplate, readTemplate, readTemplate);
  const layout = useLayoutClass();
  const reduced = useReducedMotionPref();
  return useMemo(() => motionSet({ template, layout, reduced }), [template, layout, reduced]);
}
