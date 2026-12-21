/**
 * VinaX AI — share a chat (the chat menu's Share): make a read-only link to
 * the chat as it is now, copy it, update it to the chat as it is later (the
 * link stays the same), or stop sharing. Anyone with the link can read the
 * snapshot, signed out too; nothing sent after it is shared until it is updated.
 */
import { useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckIcon, CopyIcon, ShareIcon } from '../aiIcons';
import { useT } from '@/i18n';
import { listShares, shareConversation, shareNotice, shareUrl, stopSharing } from '../../engine/api';
import type { ShareSummary } from '../../engine/types';
import { codeOf, copyToClipboard, sharesKey, useAction } from './common';
import { Dialog } from '../Dialog';
import '@/styles/pages/vinaxai-projects.css';

export function ShareDialog({ conversationId, open, onClose }: { conversationId: string; open: boolean; onClose(): void }): ReactNode {
  const t = useT();
  return (
    <Dialog open={open} onClose={onClose} title={t('Share chat')} closeButton>
      {open && <ShareBody conversationId={conversationId} />}
    </Dialog>
  );
}

function ShareBody({ conversationId }: { conversationId: string }): ReactNode {
  const t = useT();
  const qc = useQueryClient();
  const [notice, setNotice] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [updated, setUpdated] = useState(false);
  const list = useQuery({ queryKey: sharesKey(conversationId), queryFn: () => listShares(conversationId), staleTime: 0 });
  const share: ShareSummary | undefined = (Array.isArray(list.data?.items) ? list.data.items : []).find((s) => s.conversationId === conversationId);
  const refresh = () => qc.invalidateQueries({ queryKey: ['vinaxai', 'shares'] });

  const make = useAction({
    mutationFn: () => shareConversation(conversationId),
    onMutate: () => { setNotice(null); setUpdated(false); },
    onSuccess: (r) => {
      qc.setQueryData(sharesKey(conversationId), { items: [r.share] });
      void refresh();
      if (share) setUpdated(true);
    },
    onError: (e) => setNotice(shareNotice(codeOf(e))),
  });
  const stop = useAction({
    mutationFn: (id: string) => stopSharing(id),
    onMutate: () => setNotice(null),
    onSuccess: () => { qc.setQueryData(sharesKey(conversationId), { items: [] }); void refresh(); },
    onError: (e) => setNotice(shareNotice(codeOf(e))),
  });
  const copy = async (url: string) => {
    if (await copyToClipboard(url)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2_000);
    } else {
      setNotice(t('Couldn’t copy. Select the link and copy it yourself.'));
    }
  };
  const busy = make.isPending || stop.isPending;
  const fmt = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

  if (list.isPending) return <p className="axp-muted" role="status">{t('Loading')}</p>;
  if (list.isError) {
    return (
      <div className="axp-stack">
        <p className="axp-notice" role="alert">{shareNotice(codeOf(list.error))}</p>
        <div className="axp-actions"><button type="button" className="ax-chip is-primary" onClick={() => void list.refetch()}>{t('Try again')}</button></div>
      </div>
    );
  }
  return (
    <div className="axp-stack">
      {share ? (
        <>
          <p className="axp-muted">{t('Anyone with the link can read this chat as it was when you last updated the link.')}</p>
          <label className="axp-field">
            <span className="axp-label">{t('Link')}</span>
            <span className="axp-linkbox">
              <ShareIcon className="ax-ico-sm" />
              <input readOnly value={shareUrl(share.id)} onFocus={(e) => e.currentTarget.select()} />
            </span>
          </label>
          <p className="axp-muted axp-small">
            {t('Updated {date} · {n} messages', { date: fmt.format(new Date(share.updatedAt)), n: share.messageCount })}
          </p>
          {updated && <p className="axp-ok" role="status">{t('The link now shows the chat as it is.')}</p>}
          <div className="axp-actions">
            <button type="button" className="ax-chip is-primary" onClick={() => void copy(shareUrl(share.id))} disabled={busy}>
              {copied ? <CheckIcon className="ax-ico-sm" /> : <CopyIcon className="ax-ico-sm" />}{copied ? t('Copied') : t('Copy link')}
            </button>
            <button type="button" className="ax-chip" onClick={() => make.mutate()} disabled={busy}>{make.isPending ? t('Updating…') : t('Update link')}</button>
            <button type="button" className="ax-chip axp-danger" onClick={() => stop.mutate(share.id)} disabled={busy}>{stop.isPending ? t('Stopping…') : t('Stop sharing')}</button>
          </div>
        </>
      ) : (
        <>
          <p className="axp-muted">{t('Make a link anyone can use to read this chat as it is now. What you send later stays private until you update the link.')}</p>
          <div className="axp-actions">
            <button type="button" className="ax-chip is-primary" onClick={() => make.mutate()} disabled={busy}>
              <ShareIcon className="ax-ico-sm" />{make.isPending ? t('Making link…') : t('Create link')}
            </button>
          </div>
        </>
      )}
      {copied && <span className="sr-only" role="status">{t('Link copied')}</span>}
      {notice && <p className="axp-notice" role="alert">{notice}</p>}
    </div>
  );
}
