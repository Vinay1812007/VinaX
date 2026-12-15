import { useLayoutEffect, useState, type RefObject } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import * as m from 'motion/react-m';
import { useMotionValueEvent, useScroll, useTransform } from 'motion/react';
import { cn } from '@/utils/cn';
import { DOCK_NAV } from '@/constants/nav';
import { haptic } from '@/services/native';
import { useT } from '@/i18n';
import { SPRING } from '@/motion/presets';
import { useReducedMotionPref } from '@/motion/useReducedMotionPref';

/** Which destination the path belongs to (Home is exact; the rest own their sub-paths). */
export function dockIndex(pathname: string): number {
  return DOCK_NAV.findIndex(({ to }) => (to === '/' ? pathname === '/' : pathname === to || pathname.startsWith(`${to}/`)));
}

/** How far down the page (px) before scrolling on shrinks the dock, and how far a scroll back up must go to open it. */
const SHRINK_AFTER = 120;
const SCROLL_SLOP = 6;

/**
 * The one navigation (2026-12-15 liquid glass brief): a floating glass dock,
 * centred at the bottom on every screen size. Home, Search, Flow, Library,
 * VinaX AI (constants/nav.ts DOCK_NAV).
 *
 * Scrolling down the page shrinks it to icons; scrolling back up, hovering,
 * focusing or tapping it opens it again. The scroll is read with Motion's
 * useScroll on the page scroller, and a useTransform settles the dock a
 * little lower and smaller as the page moves, so it gets out of the way. The
 * current destination sits on a lit pill that moves from tab to tab as a
 * shared layout element. Transform and opacity only; under reduced motion it
 * stays open and nothing moves.
 */
export function Dock() {
  const t = useT();
  const { pathname } = useLocation();
  const index = dockIndex(pathname);
  const reduced = useReducedMotionPref();

  // The scroller is handed to Motion only once it is there (an empty
  // container ref makes useScroll throw in development and tests).
  const [container, setContainer] = useState<RefObject<HTMLElement | null> | undefined>(undefined);
  useLayoutEffect(() => {
    const main = document.getElementById('main-content');
    if (main) setContainer({ current: main });
  }, []);
  const { scrollY } = useScroll(container ? { container } : {});
  const settle = useTransform(scrollY, [0, SHRINK_AFTER], [1, 0.96], { clamp: true });

  const [shrunk, setShrunk] = useState(false);
  const [held, setHeld] = useState(false);
  useMotionValueEvent(scrollY, 'change', (y) => {
    const prev = scrollY.getPrevious() ?? 0;
    if (y < SHRINK_AFTER / 2 || y < prev - SCROLL_SLOP) setShrunk(false);
    else if (y > SHRINK_AFTER && y > prev + SCROLL_SLOP) setShrunk(true);
  });
  // A new page opens the dock again.
  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setShrunk(false);
  }
  const small = shrunk && !held && !reduced;

  return (
    <m.nav
      aria-label="Main navigation"
      className={cn('vx-dock', small && 'is-small')}
      style={reduced ? undefined : { scale: settle }}
      layout={!reduced}
      transition={SPRING.smooth}
      onPointerEnter={(e) => e.pointerType !== 'touch' && setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setHeld(false)}
      // A tap on the shrunk dock opens it (the tap's own link still goes).
      onPointerDown={(e) => e.pointerType === 'touch' && small && setShrunk(false)}
    >
      <ul className="vx-dock-list">
        {DOCK_NAV.map(({ to, label, icon: Icon }, i) => {
          const on = i === index;
          return (
            <m.li key={to} layout={!reduced ? 'position' : false} transition={SPRING.smooth} className="vx-dock-cell">
              <NavLink
                to={to}
                end={to === '/'}
                onClick={() => haptic('light')}
                aria-label={t(label)}
                className={cn('vx-dock-item', on && 'vx-dock-active')}
              >
                {on && <m.span layoutId={reduced ? undefined : 'vx-dock-pill'} transition={SPRING.snappy} className="vx-dock-pill" aria-hidden />}
                <Icon className="vx-dock-icon" filled={on} />
                <span className="vx-dock-label" aria-hidden>{t(label)}</span>
              </NavLink>
            </m.li>
          );
        })}
      </ul>
    </m.nav>
  );
}
