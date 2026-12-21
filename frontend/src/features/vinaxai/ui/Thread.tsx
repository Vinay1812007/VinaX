/**
 * VinaX AI — the conversation (README.md (VinaX AI) "The page"): your
 * messages as bubbles, replies as prose. The view follows a reply as it is
 * written only while you are at the bottom; scroll up to read and it stays
 * put, with a button back to the latest. Sending pins it again. Screen
 * readers hear each reply once, when it is finished, not word by word.
 */
import { useCallback, useContext, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref, type ReactNode } from 'react';
import { ArrowDownIcon, RetryIcon } from '@/components/Icons';
import { useT } from '@/i18n';
import { scrollBehavior } from '@/utils/motion';
import { mayHaveArtifacts, parseArtifacts } from '../engine/artifacts';
import type { ChatMessage } from '../engine/types';
import { ArtifactSlot } from './message/artifactSlot';

/** Within this many pixels of the end counts as "at the bottom". */
const NEAR_BOTTOM = 80;

export interface ThreadHandle {
  /** Follow the conversation again (after sending), jumping to its end. */
  pin(): void;
}

/** Keeps a scroller pinned to its end while new content arrives, unless the reader has scrolled up. */
export function useStickToBottom(dep: unknown): { ref: (el: HTMLDivElement | null) => void; atBottom: boolean; toBottom: (smooth?: boolean) => void } {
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
  // The scroller shrinking (an on-screen keyboard opening) keeps a pinned view at its end.
  const resize = useRef<ResizeObserver | null>(null);
  const ref = useCallback((node: HTMLDivElement | null) => {
    el.current?.removeEventListener('scroll', onScroll);
    resize.current?.disconnect();
    el.current = node;
    if (!node) return;
    node.addEventListener('scroll', onScroll, { passive: true });
    if (typeof ResizeObserver !== 'undefined') {
      resize.current = new ResizeObserver(() => { if (pinned.current) node.scrollTop = node.scrollHeight; });
      resize.current.observe(node);
    }
  }, [onScroll]);
  useLayoutEffect(() => {
    const s = el.current;
    if (s && pinned.current) s.scrollTop = s.scrollHeight;
  }, [dep]);
  const toBottom = useCallback((smooth = true) => {
    const s = el.current;
    pinned.current = true;
    setAtBottom(true);
    if (s) s.scrollTo({ top: s.scrollHeight, behavior: smooth ? scrollBehavior() : 'auto' });
  }, []);
  return { ref, atBottom, toBottom };
}

/** Plain text as paragraphs, keeping line breaks (the full Markdown renderer arrives with the conversation core). */
function Prose({ text }: { text: string }): ReactNode {
  const paras = text.split(/\n{2,}/).filter((p) => p.trim());
  return <>{paras.map((p, i) => <p key={i}>{p}</p>)}</>;
}

/** Text as prose and artifacts as cards (from the artifact slot), in order. */
function ReplyBody({ m }: { m: ChatMessage }): ReactNode {
  const card = useContext(ArtifactSlot);
  if (!mayHaveArtifacts(m.text)) return <div className="ax-prose"><Prose text={m.text} /></div>;
  return <>{parseArtifacts(m.text).map((s, i) => (s.kind === 'text'
    ? <div key={i} className="ax-prose"><Prose text={s.text} /></div>
    : <div key={i} className="ax-art-slot">{card(s.artifact, m.id)}</div>))}</>;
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
      {waiting && (
        <span className="ax-dots">
          <i aria-hidden="true" /><i aria-hidden="true" /><i aria-hidden="true" />
          <span className="sr-only">{t('Writing a reply')}</span>
        </span>
      )}
      {m.text && <ReplyBody m={m} />}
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

interface Props {
  messages: ChatMessage[];
  replyId: string | null;
  streaming: boolean;
  /** Counts finished replies (chatState); each new one is announced once. */
  finished: number;
  onRetry(userId: string): void;
  handle?: Ref<ThreadHandle>;
}

export function Thread({ messages, replyId, streaming, finished, onRetry, handle }: Props): ReactNode {
  const t = useT();
  const last = messages[messages.length - 1];
  const { ref, atBottom, toBottom } = useStickToBottom(`${messages.length}:${last?.text.length ?? 0}:${last?.thinking.length ?? 0}`);
  useImperativeHandle(handle, () => ({ pin: () => toBottom(false) }), [toBottom]);
  // A different chat opens at its latest message, without animating.
  const firstId = messages[0]?.id;
  useEffect(() => { toBottom(false); }, [firstId, toBottom]);
  // The finished reply, for the live region (once per reply).
  const [said, setSaid] = useState('');
  const seen = useRef(finished);
  useEffect(() => {
    if (finished === seen.current) return;
    seen.current = finished;
    const reply = [...messages].reverse().find((m) => m.role === 'assistant');
    if (reply?.text) setSaid(reply.text.slice(0, 600));
  }, [finished, messages]);
  return (
    <div className="ax-scroll" ref={ref}>
      <section className="ax-thread" aria-label={t('Conversation')}>
        {messages.map((m) => (m.role === 'user'
          ? <div key={m.id} className="ax-user">{m.text}</div>
          : <Reply key={m.id} m={m} writing={streaming && m.id === replyId} onRetry={m.parentId ? () => onRetry(m.parentId!) : undefined} />))}
      </section>
      <div className="sr-only" aria-live="polite">{said}</div>
      {!atBottom && (
        <button type="button" className="ax-jump" onClick={() => toBottom()} aria-label={t('Jump to the latest message')}><ArrowDownIcon className="ax-ico-sm" /></button>
      )}
    </div>
  );
}
