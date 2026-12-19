/**
 * VinaX AI — every chat, newest first, with search by title and message
 * text (GET /api/ai/conversations?q). Ctrl/Cmd+K lands here with the search
 * box focused.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { SearchIcon, StarIcon } from '@/components/Icons';
import { useT } from '@/i18n';
import { listConversations } from '../engine/api';
import { CONVERSATIONS_KEY } from './Sidebar';
import { Skeleton, StateView } from './StateView';

export function ChatsPage(): ReactNode {
  const t = useT();
  const { state, search } = useLocation();
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const box = useRef<HTMLInputElement>(null);
  // Ctrl/Cmd+K lands here asking for the box; pressing it again asks again (a new state each time).
  const focusAsk = (state as { focusSearch?: number } | null)?.focusSearch ?? (search.includes('search=1') ? 1 : 0);
  useEffect(() => { if (focusAsk) box.current?.focus(); }, [focusAsk]);
  // Searching waits for a pause in typing.
  useEffect(() => { const id = setTimeout(() => setQuery(q.trim()), 250); return () => clearTimeout(id); }, [q]);
  const list = useQuery({ queryKey: [...CONVERSATIONS_KEY, 'all', query], queryFn: () => listConversations(query ? { q: query } : {}), staleTime: 15_000 });
  const items = Array.isArray(list.data?.items) ? list.data.items : [];
  const fmt = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });
  return (
    <div className="ax-page">
      <section className="ax-page-inner" aria-labelledby="ax-chats-title">
        <h1 className="ax-page-title" id="ax-chats-title">{t('Chats')}</h1>
        <label className="ax-search">
          <SearchIcon className="ax-ico-sm" />
          <span className="sr-only">{t('Search chats')}</span>
          <input ref={box} type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Search chats')} />
        </label>
        {list.isPending ? <Skeleton shape="list" />
          : list.isError ? <StateView kind="error" title={t('Chats didn’t load.')} action={<button type="button" className="ax-chip is-primary" onClick={() => void list.refetch()}>{t('Try again')}</button>} />
          : !items.length ? <StateView kind="empty" title={query ? t('No chats match “{q}”', { q: query }) : t('No chats yet')} body={query ? undefined : t('Start one and it will appear here.')} />
          : (
            <ul className="ax-list">
              {items.map((c) => (
                <li key={c.id}>
                  <Link to={`/vinaxai/c/${c.id}`} className="ax-list-row">
                    {c.starred && <StarIcon className="ax-ico-xs" filled />}
                    <span className="ax-list-title">{c.title || t('New chat')}</span>
                    <span className="ax-list-meta">{fmt.format(new Date(c.updatedAt))}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
      </section>
    </div>
  );
}
