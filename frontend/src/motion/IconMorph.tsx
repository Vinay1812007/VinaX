import type { ReactNode } from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { morph } from './presets';
import { useReducedMotionPref } from './useReducedMotionPref';

/**
 * Swaps one icon for another with a little spring (play ↔ pause, like ↔
 * liked). `state` names the icon showing; change it and the old one leaves
 * as the new one arrives. The first render never animates. Its own file:
 * the player bar and like buttons ship in first load.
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

