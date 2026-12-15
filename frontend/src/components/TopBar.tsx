import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ChevronDownIcon, IdeaIcon, PlayIcon, SearchIcon } from './Icons';
import { IconButton } from './IconButton';
import { DOCK_NAV, NAV_GROUPS, PRIMARY_NAV } from '@/constants/nav';
import { ThemeToggle } from './glass/ThemeToggle';
import { KEYS } from '@/constants/storage-keys';
import { getLocal } from '@/services/storage/local';
import { cn } from '@/utils/cn';
import { useAccount } from './useAccount';
import { useUiStore } from '@/store/uiStore';
import { useLayoutClass } from '@/hooks/useLayoutClass';

const ACTIONS_SLOT = 'vx-topbar-actions';
// 13.4.0 — the avatar's menu loads the first time it opens.
const ProfileMenu = lazy(() => import('./ProfileMenu'));
// The "Music languages" button and its picker: their own chunk, so the app shell stays small.
const LanguageButton = lazy(() => import('./LanguageButton'));
// 1.12 — Ideas & bugs: the popup behind the lightbulb, loaded when it is first opened.
const FeedbackSheet = lazy(() => import('./FeedbackSheet'));

/** Ideas & bugs, the language button, the ⌘K key and the avatar (or Sign in). */
function AccountTools({ onCommands }: { onCommands: () => void }) {
  const { pathname } = useLocation();
  // 13.0 — the signed-in Google account's photo; its initial when there is none.
  const account = useAccount();
  const name = (account?.user.name ?? getLocal<string>(KEYS.userName, '')).trim();
  const initial = name ? name.slice(0, 1).toUpperCase() : '';
  const [photoFailed, setPhotoFailed] = useState(false);
  const photo = !photoFailed && account?.user.picture ? account.user.picture : null;
  const [menuOpen, setMenuOpen] = useState(false);
  const avatarRef = useRef<HTMLButtonElement>(null);
  const closeMenu = useCallback((refocus: boolean) => {
    setMenuOpen(false);
    if (refocus) avatarRef.current?.focus();
  }, []);
  // A new page closes the menu.
  useEffect(() => setMenuOpen(false), [pathname]);
  const face = photo ? <img src={photo} alt="" width={32} height={32} referrerPolicy="no-referrer" onError={() => setPhotoFailed(true)} /> : initial || <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="w-5 h-5" aria-hidden><circle cx="12" cy="8.5" r="3.8" /><path d="M4.5 20c1.2-3.6 4.1-5.5 7.5-5.5s6.3 1.9 7.5 5.5" /></svg>;
  // 13.9 — a visitor browsing signed out gets a Sign in button where the avatar goes.
  const openSignIn = useUiStore((s) => s.openSignIn);
  // 1.12 — the lightbulb opens Ideas & bugs (feature ideas and bug reports), on every platform.
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  // Compact and signed in: Ideas & bugs moves into the profile menu, so the
  // phone's top bar keeps four tools (a visitor keeps the button: there is no menu).
  const feedbackInMenu = useLayoutClass() === 'compact' && !!account;
  return (
    <>
      {!feedbackInMenu && <button
        type="button"
        className="vx-topbar-feedback"
        aria-label="Ideas &amp; bugs: suggest a feature or report a bug"
        aria-haspopup="dialog"
        aria-expanded={feedbackOpen}
        onClick={() => setFeedbackOpen(true)}
      >
        <IdeaIcon className="vx-topbar-feedback-icon" />
        <span>Ideas &amp; bugs</span>
      </button>}
      {feedbackOpen && (
        <Suspense fallback={null}>
          <FeedbackSheet onClose={() => setFeedbackOpen(false)} />
        </Suspense>
      )}
      <Suspense fallback={null}>
        <LanguageButton />
      </Suspense>
      <button type="button" className="vx-command-key hidden lg:inline-flex" onClick={onCommands} aria-label="Open command palette, ⌘K" aria-keyshortcuts="Meta+K Control+K"><kbd>⌘</kbd><kbd>K</kbd></button>
      {!account ? (
        <button type="button" className="vx-topbar-signin" onClick={() => openSignIn('account')}>
          Sign in
        </button>
      ) : (
        <span className="vx-avatar-wrap">
          {/* No title tooltip: it sat over the Now playing panel. The label carries the name. */}
          <button
            ref={avatarRef}
            type="button"
            className={cn('vx-avatar', photo && 'has-photo', menuOpen && 'is-open')}
            aria-label={name ? `${name} — profile and settings` : 'Profile and settings'}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-controls={menuOpen ? 'vx-profile-menu' : undefined}
            onClick={() => setMenuOpen((o) => !o)}
          >
            {face}
          </button>
          {menuOpen && (
            <Suspense fallback={null}>
              <ProfileMenu account={account} name={name} avatar={face} onClose={closeMenu} onFeedback={feedbackInMenu ? () => setFeedbackOpen(true) : undefined} />
            </Suspense>
          )}
        </span>
      )}
    </>
  );
}

/** The destinations themselves have no back button: they are where the dock goes. */
function atRoot(pathname: string): boolean {
  return DOCK_NAV.some(({ to }) => to === pathname) || pathname === '/';
}

/**
 * The page's bar (2026-12-15 liquid glass brief), the same at every width:
 * a back button (or the mark on a destination), the page's name once the
 * page scrolls, the page's own actions, Search, the theme toggle and the
 * account tools. It is clear at the top of the page, so artwork headers run
 * up behind it, and floats as a capsule of glass once content scrolls under.
 * There is no sidebar and no window bar: the dock is the navigation.
 * Pages add buttons through <TopBarActions>.
 */
export function TopBar({ onCommands }: { onCommands: () => void }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const navTitle = [...PRIMARY_NAV, ...NAV_GROUPS.flatMap((g) => g.items)].find((i) => i.to === pathname)?.label;
  const pageTitle = useUiStore((s) => s.pageTitle);
  const pageTone = useUiStore((s) => s.pageTone);
  const pagePlay = useUiStore((s) => s.pagePlay);
  const title = navTitle ?? pageTitle ?? 'VinaX';
  const root = atRoot(pathname);
  const onSearch = pathname.startsWith('/search');
  const [scrolled, setScrolled] = useState(false);
  // 10.1 — "is anything under the bar?" comes from an IntersectionObserver on
  // a marker 8px into the page, not a scroll listener: no work per scroll
  // frame, one callback when the answer flips.
  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    const main = document.getElementById('main-content');
    if (!el || !main || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([entry]) => setScrolled(!entry.isIntersecting), { root: main });
    io.observe(el);
    return () => io.disconnect();
  }, [pathname]);
  return (
    <>
    <div ref={sentinel} className="vx-topbar-sentinel" aria-hidden />
    <header className={cn('vx-topbar', scrolled && 'is-scrolled')} style={pageTone ? ({ '--hero-rgb': pageTone } as CSSProperties) : undefined}>
      {root ? (
        <Link to="/" aria-label="VinaX Music home" className="vx-topbar-brand shrink-0">
          <img src="/icons/icon.svg?v=14" alt="" width={28} height={28} />
          {pathname === '/' && <span className="vx-wordmark" aria-hidden>VinaX <em>Music</em></span>}
        </Link>
      ) : (
        <IconButton size="sm" label="Go back" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))} className="vx-topbar-nav"><ChevronDownIcon className="w-5 h-5 rotate-90" /></IconButton>
      )}
      {pagePlay && (
        // A mouse shortcut that repeats the page's own play button (which keyboards and screen readers use), so it stays out of both.
        <button type="button" className="vx-topbar-play" aria-hidden title={pagePlay.label} onClick={pagePlay.run} tabIndex={-1}>
          <PlayIcon className="w-5 h-5" />
        </button>
      )}
      {pathname !== '/' && <span className="vx-topbar-context">{title}</span>}
      <div className="vx-topbar-actions">
        {/* Pages add their own actions here through <TopBarActions>. */}
        <div id={ACTIONS_SLOT} className="contents" />
        {!onSearch && (
          <Link to="/search" className="vx-topbar-search" aria-label="Search">
            <SearchIcon className="w-5 h-5 shrink-0" />
            <span aria-hidden>Search</span>
          </Link>
        )}
        <ThemeToggle className="vx-topbar-theme" />
        <AccountTools onCommands={onCommands} />
      </div>
    </header>
    </>
  );
}

/** Render a page's own actions (theme, notifications…) inside the top bar instead of in a row of their own. */
export function TopBarActions({ children }: { children: ReactNode }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => setSlot(document.getElementById(ACTIONS_SLOT)), []);
  return slot ? createPortal(children, slot) : null;
}
