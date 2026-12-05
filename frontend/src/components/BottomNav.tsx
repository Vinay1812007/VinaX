import type { CSSProperties } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { cn } from '@/utils/cn';
import { DOCK_NAV } from '@/constants/nav';
import { haptic } from '@/services/native';
import { useT } from '@/i18n';

/** Which tab the path belongs to (the same rule NavLink uses: Home is exact, the rest own their sub-paths). */
export function dockIndex(pathname: string): number {
  return DOCK_NAV.findIndex(({ to }) => (to === '/' ? pathname === '/' : pathname === to || pathname.startsWith(`${to}/`)));
}

/** The phone tab bar: each tab an icon over its label. 2.0 — Home, Search,
 *  Library and VinaX AI; 1.14.4 — Flow in the middle (constants/nav.ts
 *  DOCK_NAV). 1.23 Aurora — a floating capsule; the current tab sits on a
 *  lit pill that slides from tab to tab (CSS only: the tab bar ships in
 *  first load, so it costs no script). */
export function BottomNav() {
  const t = useT();
  const { pathname } = useLocation();
  const index = dockIndex(pathname);
  const style = { '--dock-n': DOCK_NAV.length, '--dock-i': Math.max(0, index) } as CSSProperties;
  return (
    <nav
      aria-label="Main navigation"
      // No bottom safe-area padding here: the fixed wrapper in AppLayout applies
      // the inset ONCE for the player bar + dock.
      className="vx-dock vx-mat-chrome medium:hidden"
    >
      <ul className="vx-dock-list flex items-stretch justify-around" style={style} data-active={index >= 0 || undefined}>
        <li className="vx-dock-slider" aria-hidden><i /></li>
        {DOCK_NAV.map(({ to, label, icon: Icon }) => (
          <li key={to} className="min-w-0 flex-1">
            <NavLink
              to={to}
              end={to === '/'}
              onClick={() => haptic('light')}
              className={({ isActive }) => cn('vx-dock-item', isActive && 'vx-dock-active')}
            >
              {({ isActive }) => (
                <>
                  <span className="vx-dock-pill" aria-hidden><Icon className="w-6 h-6 shrink-0" filled={isActive} /></span>
                  <span className="whitespace-nowrap truncate max-w-full">{t(label)}</span>
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
