/**
 * VinaX AI — every chat, newest first, with search by title and message
 * text (GET /api/ai/conversations?q), a Starred filter, a ⋯ menu on each
 * chat, and Select: pick chats (or all of them) and delete them at once.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { SearchIcon, StarIcon, TrashIcon } from '@/components/Icons';
import { useT } from '@/i18n';
import { listConversations } from '../engine/api';
import { ChatRowMenu, useChatActions } from './compose/ChatMenus';
import { ConfirmDialog } from './compose/Dialog';
import { CONVERSATIONS_KEY } from './Sidebar';
import { Skeleton, StateView } from './StateView';
import '@/styles/pages/vinaxai-compose.css';

export function ChatsPage(): ReactNode {
  const t = useT();
  const { state, search } = useLocation();
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [starredOnly, setStarredOnly] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const actions = useChatActions();
  const box = useRef<HTMLInputElement>(null);
  const selectAll = useRef<HTMLInputElement>(null);
  // An old link (or a bookmark) can still ask for the box focused.
  const focusAsk = (state as { focusSearch?: number } | null)?.focusSearch ?? (search.includes('search=1') ? 1 : 0);
  useEffect(() => { if (focusAsk) box.current?.focus(); }, [focusAsk]);
  // Searching waits for a pause in typing.
  useEffect(() => { const id = setTimeout(() => setQuery(q.trim()), 250); return () => clearTimeout(id); }, [q]);
  const list = useQuery({ queryKey: [...CONVERSATIONS_KEY, 'all', query], queryFn: () => listConversations(query ? { q: query } : {}), staleTime: 15_000 });
  const loaded = Array.isArray(list.data?.items) ? list.data.items : [];
  const items = starredOnly ? loaded.filter((c) => c.starred) : loaded;
  const chosen = items.filter((c) => picked.has(c.id));
  const allOn = items.length > 0 && chosen.length === items.length;
  useEffect(() => { if (selectAll.current) selectAll.current.indeterminate = chosen.length > 0 && !allOn; }, [chosen.length, allOn]);
  const fmt = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });

  const toggle = (id: string) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const stopSelecting = () => { setSelecting(false); setPicked(new Set()); };
  const remove = () => {
    setBusy(true);
    setError(null);
    actions.remove(chosen.map((c) => c.id)).then(
      () => { setBusy(false); setConfirm(false); stopSelecting(); },
      () => { setBusy(false); setError(t('That didn’t work. Try again.')); },
    );
  };

  return (
    <div className="ax-page">
      <section className="ax-page-inner" aria-labelledby="ax-chats-title">
        <div className="axc-page-head">
          <h1 className="ax-page-title" id="ax-chats-title">{t('Chats')}</h1>
          {!selecting && loaded.length > 0 && <button type="button" className="ax-chip" onClick={() => setSelecting(true)}>{t('Select')}</button>}
        </div>
        <label className="ax-search">
          <SearchIcon className="ax-ico-sm" />
          <span className="sr-only">{t('Search chats')}</span>
          <input ref={box} type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Search chats')} />
        </label>
        <div className="axc-filter" role="group" aria-label={t('Show')}>
          <button type="button" className={starredOnly ? 'axc-seg' : 'axc-seg is-on'} aria-pressed={!starredOnly} onClick={() => setStarredOnly(false)}>{t('All')}</button>
          <button type="button" className={starredOnly ? 'axc-seg is-on' : 'axc-seg'} aria-pressed={starredOnly} onClick={() => setStarredOnly(true)}>
            <StarIcon className="ax-ico-xs" filled={starredOnly} />{t('Starred')}
          </button>
        </div>
        {selecting && (
          <div className="axc-bulk" role="toolbar" aria-label={t('Selected chats')}>
            <label className="axc-checkline">
              <input
                ref={selectAll} type="checkbox" checked={allOn} disabled={!items.length}
                onChange={() => setPicked(allOn ? new Set() : new Set(items.map((c) => c.id)))}
              />
              <span>{t('Select all')}</span>
            </label>
            <span className="axc-bulk-count" aria-live="polite">{t('{n} selected', { n: chosen.length })}</span>
            <span className="ax-grow" />
            <button type="button" className="ax-chip axc-danger" disabled={!chosen.length} onClick={() => { setError(null); setConfirm(true); }}>
              <TrashIcon className="ax-ico-sm" />{t('Delete')}
            </button>
            <button type="button" className="ax-chip" onClick={stopSelecting}>{t('Cancel')}</button>
          </div>
        )}
        {list.isPending ? <Skeleton shape="list" />
          : list.isError ? <StateView kind="error" title={t('Chats didn’t load.')} action={<button type="button" className="ax-chip is-primary" onClick={() => void list.refetch()}>{t('Try again')}</button>} />
          : !items.length ? (
            <StateView
              kind="empty"
              title={query ? t('No chats match “{q}”', { q: query }) : starredOnly ? t('No starred chats') : t('No chats yet')}
              body={query ? undefined : starredOnly ? t('Star a chat from its menu to keep it here.') : t('Start one and it will appear here.')}
            />
          ) : (
            <ul className="ax-list">
              {items.map((c) => (
                <li key={c.id} className="axc-list-item">
                  {selecting ? (
                    <label className="ax-list-row axc-pick">
                      <input type="checkbox" checked={picked.has(c.id)} onChange={() => toggle(c.id)} />
                      <span className="ax-list-title">{c.title || t('New chat')}</span>
                      {c.starred && <StarIcon className="ax-ico-xs" filled />}
                      <span className="ax-list-meta">{fmt.format(new Date(c.updatedAt))}</span>
                    </label>
                  ) : (
                    <>
                      <Link to={`/vinaxai/c/${c.id}`} className="ax-list-row">
                        {c.starred && <StarIcon className="ax-ico-xs" filled />}
                        <span className="ax-list-title">{c.title || t('New chat')}</span>
                        <span className="ax-list-meta">{fmt.format(new Date(c.updatedAt))}</span>
                      </Link>
                      <ChatRowMenu chat={{ id: c.id, title: c.title, starred: c.starred }} />
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
      </section>
      {confirm && (
        <ConfirmDialog
          title={chosen.length === 1 ? t('Delete this chat?') : t('Delete {n} chats?', { n: chosen.length })}
          body={chosen.length === 1 ? t('This chat and its files will be deleted for good.') : t('These chats and their files will be deleted for good.')}
          confirm={t('Delete')} busy={busy} error={error}
          onClose={() => setConfirm(false)} onConfirm={remove}
        />
      )}
    </div>
  );
}
