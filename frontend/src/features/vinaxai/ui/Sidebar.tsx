/**
 * VinaX AI — the sidebar (README.md (VinaX AI) "The page"): new chat,
 * search, chats, projects and artifacts, then starred and recent chats, then
 * the music that is playing and the account. Each chat has a ⋯ menu
 * (rename, star, delete). Collapsed on a wide screen it
 * is a rail of icons; below 1024px it opens as a drawer.
 */
import { useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AiSparkIcon, ChatsIcon, ClockIcon, FolderIcon, GridIcon, PanelLeftIcon, PlusIcon, SearchIcon, SettingsIcon, StarIcon } from './aiIcons';
import { useAccount } from '@/components/useAccount';
import { useFocusTrap } from '@/hooks/useFocusTrap';
import { useDismissOnBack } from '@/hooks/useDismissOnBack';
import { useT } from '@/i18n';
import { CONVERSATIONS_KEY, listConversations } from '../engine/api';
import { ChatRowMenu } from './compose/ChatMenus';
import { NowPlaying } from './NowPlaying';

/** How many chats the sidebar lists; the rest are on the Chats page. */
const RECENT_MAX = 30;

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
export const SEARCH_KEYS = isMac ? '⌘K' : 'Ctrl K';

function Account({ compact = false, onPick }: { compact?: boolean; onPick?: () => void }): ReactNode {
  const t = useT();
  const account = useAccount();
  const name = account?.user.name?.trim() || account?.user.email || '';
  const initial = (name[0] ?? '?').toUpperCase();
  if (compact) {
    return (
      <Link to="/vinaxai/settings/general" onClick={onPick} className="ax-avatar-link" aria-label={t('Settings')}>
        <span className="ax-avatar" aria-hidden="true">{initial}</span>
      </Link>
    );
  }
  return (
    <div className="ax-account">
      <span className="ax-avatar" aria-hidden="true">{initial}</span>
      <span className="ax-account-name">{name}</span>
      <Link to="/vinaxai/settings/general" onClick={onPick} className="ax-icon-btn" aria-label={t('Settings')}><SettingsIcon className="ax-ico" /></Link>
    </div>
  );
}

function ChatList({ currentId, onPick }: { currentId: string | null; onPick?: () => void }): ReactNode {
  const t = useT();
  const list = useQuery({ queryKey: [...CONVERSATIONS_KEY, 'recent'], queryFn: () => listConversations({}), staleTime: 30_000 });
  const items = Array.isArray(list.data?.items) ? list.data.items.slice(0, RECENT_MAX) : [];
  const starred = items.filter((c) => c.starred);
  const recent = items.filter((c) => !c.starred);
  const row = (c: (typeof items)[number], star = false) => (
    <div key={c.id} className="axc-chat-row">
      <Link to={`/vinaxai/c/${c.id}`} onClick={onPick} className="ax-chat" aria-current={c.id === currentId ? 'page' : undefined}>
        {star && <StarIcon className="ax-ico-xs" />}
        <span className="ax-chat-title">{c.title || t('New chat')}</span>
      </Link>
      <ChatRowMenu chat={{ id: c.id, title: c.title, starred: c.starred }} onPick={onPick} />
    </div>
  );
  if (list.isPending) return <div className="ax-chats-wait" aria-busy="true"><span className="sr-only">{t('Loading')}</span></div>;
  if (list.isError) return <p className="ax-side-note">{t('Chats didn’t load.')}</p>;
  if (!items.length) return <p className="ax-side-note">{t('Your chats will appear here.')}</p>;
  return (
    <>
      {starred.length > 0 && (
        <section aria-label={t('Starred')}>
          <h2 className="ax-overline">{t('Starred')}</h2>
          {starred.map((c) => row(c, true))}
        </section>
      )}
      {recent.length > 0 && (
        <section aria-label={t('Recent')}>
          <h2 className="ax-overline">{t('Recent')}</h2>
          {recent.map((c) => row(c))}
        </section>
      )}
    </>
  );
}

interface SideProps {
  currentId: string | null;
  onSearch(): void;
  onCollapse?: () => void;
  /** In the drawer: close it after a pick. */
  onPick?: () => void;
}

export function Sidebar({ currentId, onSearch, onCollapse, onPick }: SideProps): ReactNode {
  const t = useT();
  const nav = (to: string, label: string, Icon: (p: { className?: string }) => ReactNode) => (
    <NavLink to={to} onClick={onPick} className="ax-row" end>
      <Icon className="ax-ico" />{label}
    </NavLink>
  );
  return (
    <div className="ax-side">
      <div className="ax-side-head">
        <Link to="/vinaxai" onClick={onPick} className="ax-mark"><AiSparkIcon className="ax-ico-sm ax-spark" />VinaX AI</Link>
        {onCollapse && (
          <button type="button" className="ax-icon-btn" onClick={onCollapse} aria-label={t('Collapse sidebar')}><PanelLeftIcon className="ax-ico" /></button>
        )}
      </div>
      <nav className="ax-side-nav" aria-label={t('VinaX AI')}>
        <Link to="/" onClick={onPick} className="ax-row ax-row-music"><img src={APP_LOGO} alt="" width={20} height={20} className="ax-app-logo" />{t('VinaX Music')}</Link>
        <Link to="/vinaxai" onClick={onPick} className="ax-row ax-row-new"><span className="ax-new-dot"><PlusIcon className="ax-ico-sm" /></span>{t('New chat')}</Link>
        <button type="button" className="ax-row" onClick={() => { onPick?.(); onSearch(); }} aria-keyshortcuts={isMac ? 'Meta+K' : 'Control+K'}>
          <SearchIcon className="ax-ico" />{t('Search')}<kbd aria-hidden="true">{SEARCH_KEYS}</kbd>
        </button>
        {nav('/vinaxai/chats', t('Chats'), ChatsIcon)}
        {nav('/vinaxai/projects', t('Projects'), FolderIcon)}
        {nav('/vinaxai/artifacts', t('Artifacts'), GridIcon)}
        {nav('/vinaxai/tasks', t('Tasks'), ClockIcon)}
      </nav>
      <div className="ax-side-scroll"><ChatList currentId={currentId} onPick={onPick} /></div>
      <div className="ax-side-foot">
        <NowPlaying shape="card" onPick={onPick} />
        <Account onPick={onPick} />
      </div>
    </div>
  );
}

/** The music app's own logo, the same file as the tab icon (cached already). */
const APP_LOGO = '/icons/icon.svg?v=14';

export function Rail({ onSearch, onExpand }: { onSearch(): void; onExpand(): void }): ReactNode {
  const t = useT();
  const navigate = useNavigate();
  return (
    <nav className="ax-rail" aria-label={t('VinaX AI')}>
      <button type="button" className="ax-icon-btn" onClick={onExpand} aria-label={t('Open sidebar')}><PanelLeftIcon className="ax-ico" /></button>
      <Link to="/" className="ax-icon-btn" aria-label={t('VinaX Music')}><img src={APP_LOGO} alt="" width={20} height={20} className="ax-app-logo" /></Link>
      <button type="button" className="ax-icon-btn ax-rail-new" onClick={() => navigate('/vinaxai')} aria-label={t('New chat')}><PlusIcon className="ax-ico" /></button>
      <button type="button" className="ax-icon-btn" onClick={onSearch} aria-label={t('Search')}><SearchIcon className="ax-ico" /></button>
      <Link to="/vinaxai/chats" className="ax-icon-btn" aria-label={t('Chats')}><ChatsIcon className="ax-ico" /></Link>
      <Link to="/vinaxai/projects" className="ax-icon-btn" aria-label={t('Projects')}><FolderIcon className="ax-ico" /></Link>
      <Link to="/vinaxai/artifacts" className="ax-icon-btn" aria-label={t('Artifacts')}><GridIcon className="ax-ico" /></Link>
      <span className="ax-rail-gap" />
      <NowPlaying shape="thumb" />
      <Account compact />
    </nav>
  );
}

/** The sidebar as a drawer, below 1024px: a modal dialog with its focus held inside. */
export function Drawer({ open, onClose, ...side }: SideProps & { open: boolean; onClose(): void }): ReactNode {
  const t = useT();
  const panel = useRef<HTMLDivElement>(null);
  useFocusTrap(panel, open, onClose);
  useDismissOnBack(open, onClose);
  if (!open) return null;
  return createPortal(
    <div className="ax-drawer" data-vx-overlay>
      <button type="button" className="ax-drawer-scrim" onClick={onClose} aria-label={t('Close menu')} tabIndex={-1} />
      <div ref={panel} className="ax-drawer-panel" role="dialog" aria-modal="true" aria-label={t('VinaX AI menu')}>
        <Sidebar {...side} onPick={onClose} />
      </div>
    </div>,
    document.body,
  );
}

