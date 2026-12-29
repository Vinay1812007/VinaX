import { NavLink, useLocation } from 'react-router-dom';
import { DOCK_NAV, ownsPath } from '@/constants/nav';
import { haptic } from '@/services/native';
import { useT } from '@/i18n';
import { cn } from '@/utils/cn';
import { usePageOn } from '@/features/flags';
import { useGuestNavClick } from './guestNav';

/**
 * The phone's navigation: five tabs across the foot of the window, each an
 * icon over its label, under the mini player. Phones only (under 600px);
 * wider windows have the sidebar.
 */
export function BottomNav() {
  const t = useT();
  const { pathname } = useLocation();
  const guestClick = useGuestNavClick();
  const pageOn = usePageOn();
  return (
    <nav aria-label="Main navigation" className="vx-dock">
      <ul className="vx-dock-list">
        {DOCK_NAV.filter((i) => pageOn(i.to)).map(({ to, label, icon: Icon }) => {
          const on = ownsPath(to, pathname);
          return (
            <li key={to} className="vx-dock-cell">
              <NavLink
                to={to}
                end={to === '/'}
                onClick={(e) => {
                  haptic('light');
                  guestClick(e, to);
                }}
                className={cn('vx-dock-item', on && 'vx-dock-active')}
              >
                <Icon className="vx-dock-icon" filled={on} />
                <span className="vx-dock-label">{t(label)}</span>
              </NavLink>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
