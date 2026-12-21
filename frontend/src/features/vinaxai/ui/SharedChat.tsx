/**
 * VinaX AI — a shared chat (/vinaxai/share/:shareId), read-only and open
 * signed out: the snapshot taken when it was shared or last updated.
 * "Continue this chat" copies it into a chat of your own (signing in first
 * when needed). The shell marks the page noindex.
 */
import { useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AiSparkIcon, ChatsIcon } from '@/components/Icons';
import { useAccount } from '@/components/useAccount';
import { usePageTitle } from '@/hooks/usePageTitle';
import { useT } from '@/i18n';
import { AiError, continueSharedChat, getSharedChat, noticeFor } from '../engine/api';
import { parseArtifacts } from '../engine/artifacts';
import type { SharedMessage } from '../engine/types';
import { Skeleton, StateView } from './StateView';
import { useAction } from './projects/common';
import '@/styles/pages/vinaxai-projects.css';

type Block = { kind: 'text'; text: string } | { kind: 'code'; lang: string; code: string; title?: string };

/** A reply's text as paragraphs and code blocks (fenced blocks and artifacts); never HTML. */
export function blocksOf(text: string): Block[] {
  const out: Block[] = [];
  const pushText = (s: string) => {
    for (const p of s.split(/\n{2,}/)) if (p.trim()) out.push({ kind: 'text', text: p.trim() });
  };
  const segments = (() => { try { return parseArtifacts(text); } catch { return [{ kind: 'text' as const, text }]; } })();
  for (const seg of segments) {
    if (seg.kind === 'artifact') { out.push({ kind: 'code', lang: seg.artifact.language ?? seg.artifact.type, code: seg.artifact.content, title: seg.artifact.title }); continue; }
    const fence = /^(`{3,}|~{3,})([^\n`]*)\n([\s\S]*?)(?:\n\1[ \t]*(?=\n|$)|$)/gm;
    let at = 0;
    for (let m = fence.exec(seg.text); m; m = fence.exec(seg.text)) {
      pushText(seg.text.slice(at, m.index));
      out.push({ kind: 'code', lang: m[2].trim().split(/\s+/)[0] ?? '', code: m[3] });
      at = m.index + m[0].length;
    }
    pushText(seg.text.slice(at));
  }
  return out;
}

function Turn({ m }: { m: SharedMessage }): ReactNode {
  const t = useT();
  const files = Array.isArray(m.files) ? m.files : [];
  const sources = m.sources?.items ?? [];
  if (m.role === 'user') {
    return (
      <div className="axp-shared-user">
        {files.length > 0 && <ul className="axp-filechips">{files.map((f, i) => <li key={i}>{f.name}</li>)}</ul>}
        {m.text && <div className="ax-user">{m.text}</div>}
      </div>
    );
  }
  return (
    <article className="ax-reply">
      <div className="ax-prose">
        {blocksOf(m.text).map((b, i) => b.kind === 'text'
          ? <p key={i}>{b.text}</p>
          : (
            <figure key={i} className="axp-code">
              {(b.title || b.lang) && <figcaption className="axp-code-cap">{b.title || b.lang}</figcaption>}
              <pre tabIndex={0}><code>{b.code}</code></pre>
            </figure>
          ))}
      </div>
      {sources.length > 0 && (
        <div className="axp-sources">
          <p className="axp-label">{t('Sources')}</p>
          <ol>{sources.map((s) => <li key={s.n}><a href={s.url} target="_blank" rel="noopener noreferrer nofollow" className="axp-link">{s.title || s.site || s.url}</a></li>)}</ol>
        </div>
      )}
    </article>
  );
}

export function SharedChat(): ReactNode {
  const t = useT();
  const { shareId = '' } = useParams();
  const navigate = useNavigate();
  const account = useAccount();
  const [notice, setNotice] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ['vinaxai', 'shared', shareId], queryFn: () => getSharedChat(shareId), staleTime: 60_000,
    retry: (n, e) => !(e instanceof AiError && e.status < 500) && n < 1,
  });
  usePageTitle(q.data?.share.title || t('Shared chat'));
  const cont = useAction({
    mutationFn: () => continueSharedChat(shareId),
    onMutate: () => setNotice(null),
    onSuccess: (r) => navigate(`/vinaxai/c/${r.conversationId}`),
    onError: (e) => {
      const code = e instanceof AiError ? e.code : 'network';
      if (code === 'signed_out') navigate(`/login?next=${encodeURIComponent(`/vinaxai/share/${shareId}`)}`);
      else setNotice(noticeFor(code));
    },
  });
  const onContinue = () => {
    if (!account) navigate(`/login?next=${encodeURIComponent(`/vinaxai/share/${shareId}`)}`);
    else cont.mutate();
  };

  let body: ReactNode;
  if (q.isPending) body = <Skeleton shape="chat" />;
  else if (q.isError) {
    const gone = q.error instanceof AiError && q.error.status >= 400 && q.error.status < 500;
    body = gone
      ? <StateView kind="empty" title={t('This shared chat isn’t available')} body={t('The link may have been turned off, or the chat deleted.')} action={<Link to="/vinaxai" className="ax-chip is-primary">{t('Open VinaX AI')}</Link>} />
      : <StateView kind={q.error instanceof AiError ? 'error' : 'offline'} title={t('This shared chat didn’t load')} action={<button type="button" className="ax-chip is-primary" onClick={() => void q.refetch()}>{t('Try again')}</button>} />;
  } else {
    const share = q.data.share;
    const messages = Array.isArray(share.messages) ? share.messages : [];
    const date = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(share.updatedAt));
    body = (
      <div className="axp-shared-main">
        <header className="axp-shared-head">
          <h1 className="axp-shared-title">{share.title || t('Shared chat')}</h1>
          <p className="axp-row-meta">{t('Shared {date}', { date })} · {t('Read only')}</p>
        </header>
        <div className="ax-thread axp-shared-thread" role="region" aria-label={t('Shared conversation')}>
          {messages.map((m, i) => <Turn key={i} m={m} />)}
        </div>
        <footer className="axp-shared-foot">
          <p className="axp-muted">{account ? t('Continue this chat as your own. The person who shared it won’t see what you send.') : t('Sign in to continue this chat as your own.')}</p>
          {notice && <p className="axp-notice" role="alert">{notice}</p>}
          <button type="button" className="ax-chip is-primary" onClick={onContinue} disabled={cont.isPending}><ChatsIcon className="ax-ico-sm" />{cont.isPending ? t('Opening…') : t('Continue this chat')}</button>
        </footer>
      </div>
    );
  }
  return (
    <div className="ax ax-shared axp-shared">
      <div className="axp-shared-bar">
        <Link to="/vinaxai" className="ax-mark"><AiSparkIcon className="ax-ico ax-spark" />VinaX AI</Link>
      </div>
      {body}
    </div>
  );
}
