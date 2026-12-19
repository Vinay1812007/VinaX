/**
 * VinaX AI — the conversation (README.md (VinaX AI) "The page"): your
 * messages as bubbles, replies as prose. The view follows a reply as it is
 * written only while you are at the bottom; scroll up to read and it stays
 * put, with a button back to the latest.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowDownIcon, RetryIcon } from '@/components/Icons';
import { useT } from '@/i18n';
import type { ChatMessage } from '../engine/types';

/** Within this many pixels of the end counts as "at the bottom". */
const NEAR_BOTTOM = 80;

/** Keeps a scroller pinned to its end while new content arrives, unless the reader has scrolled up. */
export function useStickToBottom(dep: unknown): { ref: (el: HTMLDivElement | null) => void; atBottom: boolean; toBottom: () => void } {
  const el = useRef<HTMLDivElement | null>(null);
  const pinned = useRef(true);
  const [atBottom, setAtBottom] = useState(true);
  const onScroll = useCallback(() => {
    const s = el.current;
    if (!s) return;
    const near = s.scrollHeight - s.scrollTop - s.clientHeight < NEAR_BOTTOM;
    pinned.current = near;
    setAtBottom(near);
  }, []);
  const ref = useCallback((node: HTMLDivElement | null) => {
    el.current?.removeEventListener('scroll', onScroll);
    el.current = node;
    node?.addEventListener('scroll', onScroll, { passive: true });
  }, [onScroll]);
  useLayoutEffect(() => {
    const s = el.current;
    if (s && pinned.current) s.scrollTop = s.scrollHeight;
  }, [dep]);
  const toBottom = useCallback(() => {
    const s = el.current;
    if (!s) return;
    pinned.current = true;
    setAtBottom(true);
    s.scrollTo({ top: s.scrollHeight, behavior: document.documentElement.classList.contains('reduce-motion') ? 'auto' : 'smooth' });
  }, []);
  return { ref, atBottom, toBottom };
}

/** Plain text as paragraphs, keeping line breaks (the full Markdown renderer arrives with the conversation core). */
function Prose({ text }: { text: string }): ReactNode {
  const paras = text.split(/\n{2,}/).filter((p) => p.trim());
  return <>{paras.map((p, i) => <p key={i}>{p}</p>)}</>;
}

function Reply({ m, writing, onRetry }: { m: ChatMessage; writing: boolean; onRetry?: () => void }): ReactNode {
  const t = useT();
  const thinkingNow = writing && !m.text && !!m.thinking;
  const waiting = writing && !m.text && !m.thinking;
  return (
    <article className="ax-reply" aria-busy={writing || undefined}>
      {thinkingNow && <p className="ax-step">{t('Thinking')}</p>}
      {!writing && m.thinkingMs != null && m.thinkingMs >= 1000 && (
        <p className="ax-step">{t('Thought for {n} seconds', { n: Math.round(m.thinkingMs / 1000) })}</p>
      )}
      {waiting && <span className="ax-dots" aria-label={t('Writing a reply')}><i /><i /><i /></span>}
      {m.text && <div className="ax-prose"><Prose text={m.text} /></div>}
      {m.error && (
        <div className="ax-inline-error" role="alert">
          <span>{m.error.message}</span>
          {m.error.retryable && onRetry && (
            <button type="button" className="ax-chip" onClick={onRetry}><RetryIcon className="ax-ico-xs" />{t('Retry')}</button>
          )}
        </div>
      )}
      {!writing && m.stopReason === 'aborted' && !m.error && <p className="ax-step">{t('Stopped')}</p>}
    </article>
  );
}

export function Thread({ messages, replyId, streaming, onRetry }: { messages: ChatMessage[]; replyId: string | null; streaming: boolean; onRetry(userId: string): void }): ReactNode {
  const t = useT();
  const last = messages[messages.length - 1];
  const { ref, atBottom, toBottom } = useStickToBottom(`${messages.length}:${last?.text.length ?? 0}:${last?.thinking.length ?? 0}`);
  // A different chat opens at its latest message.
  const firstId = messages[0]?.id;
  useEffect(() => { toBottom(); }, [firstId, toBottom]);
  return (
    <div className="ax-scroll" ref={ref}>
      <div className="ax-thread" role="log" aria-label={t('Conversation')}>
        {messages.map((m) => (m.role === 'user'
          ? <div key={m.id} className="ax-user">{m.text}</div>
          : <Reply key={m.id} m={m} writing={streaming && m.id === replyId} onRetry={m.parentId ? () => onRetry(m.parentId!) : undefined} />))}
      </div>
      {!atBottom && (
        <button type="button" className="ax-jump" onClick={toBottom} aria-label={t('Jump to the latest message')}><ArrowDownIcon className="ax-ico-sm" /></button>
      )}
    </div>
  );
}
