/**
 * VinaX AI — search your chats (Ctrl/Cmd+K, or Search in the sidebar):
 * recent chats at once, then chats whose title or messages have the words
 * (GET /api/ai/conversations?q). Arrow keys move, Enter opens, Escape or
 * Android back closes.
 */
import { useEffect, useId, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ChatsIcon, SearchIcon, StarIcon } from '../aiIcons';
import { useT } from '@/i18n';
import { CONVERSATIONS_KEY, listConversations } from '../../engine/api';
import { Dialog } from '../Dialog';

/** Recent chats shown before anything is typed. */
const RECENT_SHOWN = 8;

export function SearchDialog({ onClose }: { onClose(): void }): ReactNode {
  const t = useT();
  const navigate = useNavigate();
  const listId = useId();
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  useEffect(() => { const id = setTimeout(() => setQuery(q.trim()), 200); return () => clearTimeout(id); }, [q]);
  const list = useQuery({
    queryKey: [...CONVERSATIONS_KEY, query ? 'search' : 'recent', ...(query ? [query] : [])],
    queryFn: () => listConversations(query ? { q: query } : {}),
    staleTime: 15_000,
    placeholderData: (prev) => prev,
  });
  const all = Array.isArray(list.data?.items) ? list.data.items : [];
  const items = query ? all : all.slice(0, RECENT_SHOWN);
  useEffect(() => { setActive(0); }, [query]);
  const at = Math.min(active, Math.max(0, items.length - 1));

  const open = (id: string) => { onClose(); navigate(`/vinaxai/c/${id}`); };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => Math.min(items.length - 1, i + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(0, i - 1)); }
    else if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); if (items[at]) open(items[at].id); }
  };
  useEffect(() => { document.getElementById(`${listId}-${at}`)?.scrollIntoView({ block: 'nearest' }); }, [at, listId]);

  const fmt = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });
  const optionId = (i: number) => `${listId}-${i}`;
  return (
    <Dialog title={t('Search chats')} onClose={onClose} showTitle={false} top className="axc-search-dialog">
      <div className="axc-search-box">
        <SearchIcon className="ax-ico axc-search-ico" />
        <input
          type="text" role="combobox" autoComplete="off" spellCheck={false}
          aria-label={t('Search chats')} aria-expanded={items.length > 0} aria-controls={listId} aria-autocomplete="list"
          aria-activedescendant={items.length ? optionId(at) : undefined}
          className="axc-search-input" placeholder={t('Search chats')} value={q}
          onChange={(e) => setQ(e.target.value)} onKeyDown={onKey}
        />
      </div>
      <div className="axc-search-body">
        <p className="axc-search-head" id={`${listId}-label`}>{query ? t('Results') : t('Recent')}</p>
        {list.isError ? (
          <p className="axc-search-empty" role="status">{t('Chats didn’t load.')}</p>
        ) : list.isPending ? (
          <p className="axc-search-empty" role="status">{t('Loading')}</p>
        ) : !items.length ? (
          <p className="axc-search-empty" role="status">{query ? t('No chats match “{q}”', { q: query }) : t('No chats yet')}</p>
        ) : (
          <ul id={listId} role="listbox" aria-labelledby={`${listId}-label`} className="axc-search-list">
            {items.map((c, i) => (
              <li
                key={c.id} id={optionId(i)} role="option" aria-selected={i === at}
                className={i === at ? 'axc-search-row is-active' : 'axc-search-row'}
                onMouseMove={() => { if (i !== at) setActive(i); }}
                onClick={() => open(c.id)}
              >
                {c.starred ? <StarIcon className="ax-ico-xs axc-search-star" filled /> : <ChatsIcon className="ax-ico-xs" />}
                <span className="axc-search-title">{c.title || t('New chat')}</span>
                <span className="axc-search-meta">{fmt.format(new Date(c.updatedAt))}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="axc-search-foot">
        <Link to="/vinaxai/chats" className="ax-chip" onClick={onClose}>{t('See all chats')}</Link>
      </div>
    </Dialog>
  );
}
