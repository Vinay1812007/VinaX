import { lazy, Suspense } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { SIDEBAR_NAV, ownsPath } from '@/constants/nav';
import { useLayoutClass } from '@/hooks/useLayoutClass';
import { useSettingsStore } from '@/store/settingsStore';
import { useT } from '@/i18n';
import { cn } from '@/utils/cn';
import { PanelIcon } from '../Icons';
import '@/styles/shell/sidebar.css';
import { usePageOn } from '@/features/flags';
import { useGuestNavClick } from './guestNav';

// Its own chunk: the destinations paint first, the library right after.
const LibraryPanel = lazy(() => import('./LibraryPanel').then((m) => ({ default: m.LibraryPanel })));

/**
 * The left of the frame (styles/shell/sidebar.css), from 600px up:
 *
 *   medium    an icon rail (72px): the destinations, then library covers
 *   expanded  two panels: the destinations with their labels, then Your
 *   large     Library. The button beside the logo folds it to the rail,
 *             and that is remembered (settings: sidebarCollapsed).
 */
export function Sidebar() {
  const t = useT();
  const guestClick = useGuestNavClick();
  const pageOn = usePageOn();
  const { pathname } = useLocation();
  const folded = useSettingsStore((s) => s.sidebarCollapsed);
  const toggle = useSettingsStore((s) => s.toggleSidebar);
  const layout = useLayoutClass();
  const canFold = layout === 'expanded' || layout === 'large';
  const collapsed = !canFold || folded;
  const foldLabel = collapsed ? 'Expand the sidebar' : 'Collapse the sidebar';
  return (
    <aside className={cn('vx-sidebar', collapsed && 'is-collapsed')} aria-label="Sidebar">
      <nav aria-label="Main navigation" className="vx-nav">
        <div className="vx-nav-top">
          <Link to="/" className="vx-nav-brand" aria-label="VinaX Music home">
            <img src="/icons/icon.svg?v=15" alt="" width={32} height={32} />
            {!collapsed && <span className="vx-wordmark" aria-hidden>VinaX <em>Music</em></span>}
          </Link>
          {canFold && (
            <button type="button" className="vx-nav-fold" onClick={toggle} aria-label={foldLabel} title={foldLabel} aria-expanded={!collapsed}>
              <PanelIcon className="w-5 h-5" />
            </button>
          )}
        </div>
        <ul className="vx-nav-list">
          {SIDEBAR_NAV.filter((i) => pageOn(i.to)).map(({ to, label, icon: Icon }) => {
            const on = ownsPath(to, pathname);
            return (
              <li key={to}>
                <NavLink to={to} end={to === '/'} onClick={(e) => guestClick(e, to)} className={cn('vx-nav-item', on && 'is-active')} title={collapsed ? t(label) : undefined}>
                  <Icon className="vx-nav-icon" filled={on} />
                  <span className="vx-nav-label">{t(label)}</span>
                </NavLink>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="vx-sidebar-library">
        <Suspense fallback={null}><LibraryPanel collapsed={collapsed} /></Suspense>
      </div>
    </aside>
  );
}
