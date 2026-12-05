/**
 * The small set of motion building blocks pages use. Each one is an `m.*`
 * element on the Aurora presets, so pages never hand-tune a spring.
 */
import { createContext, useContext, useEffect, useRef, useState, type ComponentPropsWithoutRef, type ReactNode } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { PRESS_SCALE, SPRING, STAGGER_MAX, STAGGER_STEP, fade, lift, morph, rise, staggerDelay } from './presets';
import { DEFAULT_MOTION, type MotionSet } from './tokens';
import { useMotionTokens } from './useMotionTokens';
import { useReducedMotionPref } from './useReducedMotionPref';

type DivProps = ComponentPropsWithoutRef<typeof m.div>;

/**
 * Rises into place when it first scrolls into view. `slideOnly` keeps
 * opacity at 1 (text that an accessibility scan may read mid-animation, and
 * anything on the first screen: content shows at once even before the lazy
 * Motion features arrive, so it never holds back the largest paint).
 * Under reduced motion everything renders in its final state: Motion's own
 * reduced mode still fades opacity, which is still movement on the screen.
 */
export function Reveal({ slideOnly = false, delay = 0, children, ...rest }: DivProps & { slideOnly?: boolean; delay?: number }) {
  const reduced = useReducedMotionPref();
  return (
    <m.div
      variants={slideOnly ? lift : rise}
      initial={reduced ? false : 'hidden'}
      whileInView="shown"
      viewport={{ once: true, margin: '0px 0px -8% 0px' }}
      custom={delay}
      {...rest}
    >
      {children}
    </m.div>
  );
}

/**
 * A list whose items rise one after another when it first scrolls into view.
 * The step and the cap follow the layout class (useMotionTokens: shorter on
 * compact, none under reduced motion), so only the first screenful staggers
 * and the rest arrive at once.
 */
const StaggerTokens = createContext<Pick<MotionSet, 'stagger'>>(DEFAULT_MOTION);

export function Stagger({ children, ...rest }: DivProps) {
  const reduced = useReducedMotionPref();
  const tokens = useMotionTokens();
  return (
    <StaggerTokens.Provider value={tokens}>
      <m.div initial={reduced ? false : 'hidden'} whileInView="shown" viewport={{ once: true }} {...rest}>
        {children}
      </m.div>
    </StaggerTokens.Provider>
  );
}

export function StaggerItem({ index, slideOnly = false, children, ...rest }: DivProps & { index: number; slideOnly?: boolean }) {
  const tokens = useContext(StaggerTokens);
  return (
    <m.div variants={slideOnly ? lift : rise} custom={staggerDelay(index, tokens)} {...rest}>
      {children}
    </m.div>
  );
}

/** A button that sinks a little when pressed and springs back (press scale from the tokens; none under reduced motion). */
export function Pressable({ children, ...rest }: ComponentPropsWithoutRef<typeof m.button>) {
  const reduced = useReducedMotionPref();
  return (
    <m.button whileTap={reduced ? undefined : { scale: PRESS_SCALE }} transition={SPRING.snappy} {...rest}>
      {children}
    </m.button>
  );
}

/**
 * Swaps one icon for another with a little spring (play ↔ pause, like ↔
 * liked). `state` names the icon showing; change it and the old one leaves
 * as the new one arrives. The first render never animates.
 */
export function IconMorph({ state, children, className }: { state: string; children: ReactNode; className?: string }) {
  const reduced = useReducedMotionPref();
  return (
    <span className={className ? `vx-morph ${className}` : 'vx-morph'}>
      <AnimatePresence initial={false} mode="popLayout">
        <m.span key={state} className="vx-morph-icon" variants={morph} initial={reduced ? false : 'hidden'} animate="shown" exit={reduced ? undefined : 'gone'}>
          {children}
        </m.span>
      </AnimatePresence>
    </span>
  );
}

/**
 * Skeleton to content: both sit in the same grid cell and cross-fade, so the
 * box keeps its size and nothing below it jumps. Give the skeleton the
 * content's real dimensions.
 */
export function SkeletonSwap({ loading, skeleton, children, className }: { loading: boolean; skeleton: ReactNode; children: ReactNode; className?: string }) {
  const reduced = useReducedMotionPref();
  return (
    <div className={className ? `vx-swap ${className}` : 'vx-swap'} aria-busy={loading || undefined}>
      <AnimatePresence initial={false}>
        {loading ? (
          <m.div key="skeleton" className="vx-swap-layer" aria-hidden variants={fade} initial={false} animate="shown" exit={reduced ? undefined : 'gone'}>
            {skeleton}
          </m.div>
        ) : (
          <m.div key="content" className="vx-swap-layer" variants={fade} initial={reduced ? false : 'hidden'} animate="shown">
            {children}
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/**
 * Enter and exit for things that come and go (sheets, menus, toasts).
 * Children must be `m.*` elements with a `key` and the hidden/shown/gone
 * variants (presets.ts `pop`, `sheet`, `fade`).
 */
export function Presence({ children, initial = true }: { children: ReactNode; initial?: boolean }) {
  return (
    <AnimatePresence initial={initial} mode="popLayout">
      {children}
    </AnimatePresence>
  );
}

/** A number that counts up to `value` (stats, Recap). Shows the final value at once when motion is reduced. */
export function CountUp({ value, duration = 900, format = (n: number) => Math.round(n).toLocaleString() }: { value: number; duration?: number; format?: (n: number) => string }) {
  const reduced = useReducedMotionPref();
  const [shown, setShown] = useState(reduced ? value : 0);
  const from = useRef(0);
  useEffect(() => {
    if (reduced || typeof requestAnimationFrame === 'undefined') {
      setShown(value);
      from.current = value;
      return;
    }
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - start) / duration);
      const eased = 1 - Math.pow(1 - k, 3);
      setShown(a + (value - a) * eased);
      if (k < 1) raf = requestAnimationFrame(tick);
      else from.current = value;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration, reduced]);
  return <span style={{ fontVariantNumeric: 'tabular-nums' }}>{format(shown)}</span>;
}

export { STAGGER_MAX, STAGGER_STEP };
