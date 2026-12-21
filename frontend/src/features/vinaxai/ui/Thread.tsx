/**
 * VinaX AI — the conversation (README.md (VinaX AI) "The page"): your
 * messages as bubbles, replies rendered by ui/message/. The view follows a reply as it is
 * written only while you are at the bottom; scroll up to read and it stays
 * put, with a button back to the latest. Sending pins it again. Screen
 * readers hear each reply once, when it is finished, not word by word.
 */
import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type Ref, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowDownIcon } from '@/components/Icons';
import { useT } from '@/i18n';
import { scrollBehavior } from '@/utils/motion';
import { dismissReadNotice, useReadAloud } from '../engine/readAloud';
import { continueReply, retryReply, selectBranch, sendMessage, useChatStore, type ModelChoice } from '../engine/store';
import type { ChatMessage, ModelsResponse } from '../engine/types';
import { Reply, UserMessage, type BranchInfo } from './message/Message';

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

/** Where each message sits among its versions: one pass over every message of the chat. */
export function branchMap(all: Record<string, ChatMessage>): Map<string, BranchInfo> {
  const groups = new Map<string, ChatMessage[]>();
  for (const m of Object.values(all)) {
    const k = `${m.parentId ?? ''}\u0000${m.role}`;
    const g = groups.get(k);
    if (g) g.push(m); else groups.set(k, [m]);
  }
  const out = new Map<string, BranchInfo>();
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    g.sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0));
    g.forEach((m, i) => out.set(m.id, { n: i + 1, count: g.length, prev: g[i - 1]?.id ?? null, next: g[i + 1]?.id ?? null }));
  }
  return out;
}

/** Read aloud is offered when the models answer says it has a voice. */
function useReadAloudOffered(): boolean {
  const qc = useQueryClient();
  return qc.getQueriesData<ModelsResponse>({ queryKey: ['vinaxai', 'models'] }).some(([, d]) => !!d?.voice?.readAloud);
}

function ReadNotice(): ReactNode {
  const t = useT();
  const notice = useReadAloud((s) => s.notice);
  if (!notice) return null;
  return (
    <div className="ax-inline-error" role="alert">
      <span>{t(notice)}</span>
      <button type="button" className="ax-chip" onClick={dismissReadNotice}>{t('Dismiss')}</button>
    </div>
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

  // Versions: worked out again only when the set of messages changes, not on every word.
  const all = useChatStore((s) => s.messages);
  const conversationId = useChatStore((s) => s.conversationId);
  const shape = Object.keys(all).join();
  const allRef = useRef(all);
  allRef.current = all;
  const branches = useMemo(() => branchMap(allRef.current), [shape]); // eslint-disable-line react-hooks/exhaustive-deps
  const canReadAloud = useReadAloudOffered();

  // Stable callbacks, so finished messages are not drawn again while a reply streams.
  const retryRef = useRef(onRetry);
  retryRef.current = onRetry;
  const pin = useRef(() => toBottom(false));
  pin.current = () => toBottom(false);
  const retry = useCallback((userId: string, choice?: ModelChoice) => {
    if (choice) { pin.current(); void retryReply(userId, choice); } else retryRef.current(userId);
  }, []);
  const resume = useCallback((id: string) => { pin.current(); void continueReply(id); }, []);
  const edit = useCallback((m: ChatMessage, text: string) => { pin.current(); void sendMessage(text, { parentId: m.parentId }); }, []);
  const answer = useCallback((text: string) => { pin.current(); void sendMessage(text); }, []);
  const select = useCallback((id: string) => selectBranch(id), []);

  return (
    <div className="ax-scroll" ref={ref}>
      <section className="ax-thread" aria-label={t('Conversation')}>
        {messages.map((m) => (m.role === 'user'
          ? <UserMessage key={m.id} m={m} branch={branches.get(m.id) ?? null} busy={streaming} onEdit={edit} onSelect={select} />
          : (
            <Reply
              key={m.id}
              m={m}
              writing={streaming && m.id === replyId}
              branch={branches.get(m.id) ?? null}
              busy={streaming}
              conversationId={conversationId}
              canReadAloud={canReadAloud}
              onRetry={retry}
              onContinue={resume}
              onSelect={select}
              onAnswer={m === last ? answer : undefined}
            />
          )))}
        <ReadNotice />
      </section>
      <div className="sr-only" aria-live="polite">{said}</div>
      {!atBottom && (
        <button type="button" className="ax-jump" onClick={() => toBottom()} aria-label={t('Jump to the latest message')}><ArrowDownIcon className="ax-ico-sm" /></button>
      )}
    </div>
  );
}
