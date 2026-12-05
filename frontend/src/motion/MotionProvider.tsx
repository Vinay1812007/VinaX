import { useEffect, useMemo, type ReactNode } from 'react';
import { LazyMotion, MotionConfigContext } from 'motion/react';
import { useReducedMotionPref } from './useReducedMotionPref';
import { applyStyleSprings } from './tokens';
import { normalizeTemplate } from '@/utils/theme';

/** The feature bundle arrives after first paint (its own lazy chunk). */
const loadFeatures = () => import('./features').then((mod) => mod.default);

/**
 * Wraps the app once (App.tsx). `strict` makes any full `motion.*` component
 * throw, so nothing can quietly pull the whole library into first load:
 * always use `m.*` from 'motion/react-m'. Reduced motion (the OS or the
 * in-app switch) turns every transform and layout animation off; opacity
 * still cross-fades so state changes stay visible.
 *
 * The config goes in through MotionConfigContext rather than <MotionConfig>:
 * this is the root, so there is nothing to merge, and <MotionConfig> brings
 * its transition resolver into first load for nothing.
 */
export function MotionProvider({ children }: { children: ReactNode }) {
  const reduced = useReducedMotionPref();
  // The app style's own spring feel (motion/tokens.ts STYLE_MOTION), kept in
  // step with html[data-template].
  useEffect(() => {
    const root = document.documentElement;
    const apply = () => applyStyleSprings(normalizeTemplate(root.dataset.template));
    apply();
    if (typeof MutationObserver === 'undefined') return;
    const mo = new MutationObserver(apply);
    mo.observe(root, { attributes: true, attributeFilter: ['data-template'] });
    return () => mo.disconnect();
  }, []);
  const config = useMemo(() => ({ transformPagePoint: (p: { x: number; y: number }) => p, isStatic: false, reducedMotion: reduced ? ('always' as const) : ('never' as const) }), [reduced]);
  return (
    <LazyMotion features={loadFeatures} strict>
      <MotionConfigContext.Provider value={config}>{children}</MotionConfigContext.Provider>
    </LazyMotion>
  );
}
