/**
 * VinaX AI — every chat you have shared (Settings → Your data): open the
 * shared page, copy its link, or stop sharing it. Sits inside a settings
 * section, so its heading is an h2 (`headingLevel` to change that).
 */
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckIcon, CopyIcon } from '@/components/Icons';
import { useT } from '@/i18n';
import { listShares, shareNotice, shareUrl, stopSharing } from '../../engine/api';
import { codeOf, copyToClipboard, sharesKey, useAction } from './common';
import '@/styles/pages/vinaxai-projects.css';

export function SharedLinksList({ headingLevel = 2 }: { headingLevel?: 2 | 3 }): ReactNode {
  const t = useT();
  const qc = useQueryClient();
  const [notice, setNotice] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const list = useQuery({ queryKey: sharesKey(), queryFn: () => listShares(), staleTime: 15_000 });
  const items = Array.isArray(list.data?.items) ? list.data.items : [];
  const stop = useAction({
    mutationFn: (id: string) => stopSharing(id),
    onMutate: () => setNotice(null),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['vinaxai', 'shares'] }),
    onError: (e) => setNotice(shareNotice(codeOf(e))),
  });
  const copy = async (id: string) => {
    if (await copyToClipboard(shareUrl(id))) { setCopiedId(id); setTimeout(() => setCopiedId((c) => (c === id ? null : c)), 2_000); }
    else setNotice(t('Couldn’t copy. Open the chat and copy its address yourself.'));
  };
  const fmt = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  const Heading = headingLevel === 2 ? 'h2' : 'h3';

  return (
    <section className="axp-section" aria-labelledby="axp-shared-links">
      <Heading className="axp-h2" id="axp-shared-links">{t('Shared links')}</Heading>
      <p className="axp-muted">{t('Anyone with one of these links can read that chat. Stop sharing to turn a link off.')}</p>
      {list.isPending ? <p className="axp-muted" role="status">{t('Loading')}</p>
        : list.isError ? (
          <div className="axp-inline-state" role="alert">
            <span>{t('Shared links didn’t load.')}</span>
            <button type="button" className="ax-chip" onClick={() => void list.refetch()}>{t('Try again')}</button>
          </div>
        )
        : !items.length ? <p className="axp-muted axp-empty">{t('You haven’t shared any chats.')}</p>
        : (
          <ul className="axp-rows">
            {items.map((s) => (
              <li key={s.id} className="axp-row">
                <Link to={`/vinaxai/share/${s.id}`} className="axp-row-main">
                  <span className="axp-row-title">{s.title || t('New chat')}</span>
                  <span className="axp-row-meta">{t('Shared {date}', { date: fmt.format(new Date(s.updatedAt)) })}</span>
                </Link>
                <button type="button" className="ax-icon-btn" onClick={() => void copy(s.id)} aria-label={t('Copy link to {title}', { title: s.title || t('New chat') })}>
                  {copiedId === s.id ? <CheckIcon className="ax-ico-sm" /> : <CopyIcon className="ax-ico-sm" />}
                </button>
                <button type="button" className="ax-chip axp-danger" onClick={() => stop.mutate(s.id)} disabled={stop.isPending && stop.variables === s.id}>
                  {t('Stop sharing')}<span className="sr-only">: {s.title || t('New chat')}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      {copiedId && <span className="sr-only" role="status">{t('Link copied')}</span>}
      {notice && <p className="axp-notice" role="alert">{notice}</p>}
    </section>
  );
}
