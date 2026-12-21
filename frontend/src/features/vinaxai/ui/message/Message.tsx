/**
 * VinaX AI replies — one message. Yours sits in a soft bubble with Copy and
 * Edit under it (an edit sends a new version beside the old one). VinaX AI's
 * is full-width prose: thinking and steps above, artifacts as cards, sources
 * under it, then its actions: Copy, Read aloud, thumbs, Retry, Continue when
 * it was cut off, and the model that wrote it. A message with more than one
 * version gets ‹ 2 / 3 ›. Finished messages are memoised; only the reply
 * being written re-renders as words arrive.
 */
import { memo, useContext, useId, useMemo, useState, type KeyboardEvent, type ReactNode } from 'react';
import '@/styles/pages/vinaxai-message.css';
import { ChevronRightIcon, CopyIcon, RetryIcon, StopIcon, VolumeIcon, WriteIcon } from '../aiIcons';
import { useT } from '@/i18n';
import { mayHaveArtifacts, parseArtifacts } from '../../engine/artifacts';
import { isImageReply } from '../../engine/chatState';
import { readAloud, stopReading, useReadAloud } from '../../engine/readAloud';
import { IMAGE_REQUEST_PREFIX, useChatStore, type ModelChoice } from '../../engine/store';
import type { ChatMessage } from '../../engine/types';
import { ArtifactSlot } from './artifactSlot';
import { ReplyActionsContext, type ReplyActions } from './blocks';
import { SourcesRow } from './Citations';
import { copyText } from './copy';
import { useReplyFeedback } from './Feedback';
import { MadeImages, MakingImage, MessageFiles } from './Files';
import { Md } from './LazyMarkdown';
import { LiveStep, SearchedStep, ThinkingFold, ToolSteps } from './Steps';
import { copyableText, modelLabel, timeLabel } from './text';

/** Where a message sits among its versions (edits of a question, retries of an answer). */
export interface BranchInfo { n: number; count: number; prev: string | null; next: string | null }

export function BranchNav({ branch, disabled, onSelect }: { branch: BranchInfo | null; disabled: boolean; onSelect(id: string): void }): ReactNode {
  const t = useT();
  if (!branch || branch.count < 2) return null;
  return (
    <span className="axm-branch" role="group" aria-label={t('Versions')}>
      <button type="button" className="axm-act" aria-label={t('Previous version')} disabled={disabled || !branch.prev} onClick={() => branch.prev && onSelect(branch.prev)}>
        <ChevronRightIcon className="ax-ico-sm axm-flip" />
      </button>
      <span className="axm-branch-n">{branch.n} / {branch.count}</span>
      <button type="button" className="axm-act" aria-label={t('Next version')} disabled={disabled || !branch.next} onClick={() => branch.next && onSelect(branch.next)}>
        <ChevronRightIcon className="ax-ico-sm" />
      </button>
    </span>
  );
}

interface UserProps {
  m: ChatMessage;
  branch: BranchInfo | null;
  busy: boolean;
  onEdit(m: ChatMessage, text: string): void;
  onSelect(id: string): void;
}

export const UserMessage = memo(function UserMessage({ m, branch, busy, onEdit, onSelect }: UserProps): ReactNode {
  const t = useT();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(m.text);
  const id = useId();
  const save = () => {
    const text = draft.trim();
    if (!text) return;
    setEditing(false);
    if (text !== m.text.trim()) onEdit(m, text);
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); save(); }
    else if (e.key === 'Escape') { e.preventDefault(); setEditing(false); }
  };
  if (editing) {
    return (
      <div className="axm-user is-editing">
        <label className="sr-only" htmlFor={id}>{t('Edit your message')}</label>
        <textarea id={id} className="axm-edit" value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={onKey} rows={Math.min(10, Math.max(2, draft.split('\n').length))} autoFocus />
        <div className="axm-edit-row">
          <button type="button" className="ax-chip" onClick={() => setEditing(false)}>{t('Cancel')}</button>
          <button type="button" className="ax-chip is-primary" onClick={save} disabled={!draft.trim() || busy}>{t('Send')}</button>
        </div>
      </div>
    );
  }
  return (
    <div className="axm-user" data-message-id={m.id}>
      <h2 className="sr-only">{t('You said')}</h2>
      {m.files?.length ? <MessageFiles files={m.files} /> : null}
      {m.text && <div className="ax-user">{m.text}</div>}
      {/* No empty row (a message of files only, nothing to switch between): it would only add space. */}
      {(m.text || (branch && branch.count > 1)) && <div className="axm-actions is-user">
        <BranchNav branch={branch} disabled={busy} onSelect={onSelect} />
        {m.text && (
          <button type="button" className="axm-act" onClick={() => void copyText(m.text)} aria-label={t('Copy message')} title={t('Copy')}>
            <CopyIcon className="ax-ico-sm" />
          </button>
        )}
        {!m.local && m.text && (
          <button type="button" className="axm-act" onClick={() => { setDraft(m.text); setEditing(true); }} disabled={busy} aria-label={t('Edit message')} title={t('Edit')}>
            <WriteIcon className="ax-ico-sm" />
          </button>
        )}
      </div>}
    </div>
  );
});

function ReadAloudButton({ id, text }: { id: string; text: string }): ReactNode {
  const t = useT();
  const phase = useReadAloud((s) => (s.messageId === id ? s.phase : 'idle'));
  const on = phase !== 'idle';
  return (
    <button type="button" className={`axm-act${on ? ' is-on' : ''}`} onClick={() => (on ? stopReading() : void readAloud(id, text))} aria-label={on ? t('Stop reading') : t('Read aloud')} aria-pressed={on} title={on ? t('Stop reading') : t('Read aloud')}>
      {on ? <StopIcon className="ax-ico-sm" /> : <VolumeIcon className="ax-ico-sm" />}
    </button>
  );
}

interface ReplyProps {
  m: ChatMessage;
  writing: boolean;
  branch: BranchInfo | null;
  busy: boolean;
  conversationId: string | null;
  canReadAloud: boolean;
  onRetry(userId: string, choice?: ModelChoice): void;
  onContinue(messageId: string): void;
  onSelect(id: string): void;
  /** The latest reply only: a questions block's answers are sent as your next message. */
  onAnswer?(text: string): void;
}

export const Reply = memo(function Reply({ m, writing, branch, busy, conversationId, canReadAloud, onRetry, onContinue, onSelect, onAnswer }: ReplyProps): ReactNode {
  const t = useT();
  const slot = useContext(ArtifactSlot);
  const picture = isImageReply(m);
  const prompt = useChatStore((s) => {
    const q = picture && m.parentId ? s.messages[m.parentId]?.text ?? '' : '';
    return q.startsWith(IMAGE_REQUEST_PREFIX) ? q.slice(IMAGE_REQUEST_PREFIX.length) : q;
  });
  const actions = useMemo<ReplyActions>(() => ({ live: writing, answer: onAnswer }), [writing, onAnswer]);
  const feedback = useReplyFeedback(m, conversationId);
  const { text, error, stopReason } = m;
  const waiting = writing && !picture && !text && !m.thinking && !error && !m.status && !m.progress && !m.tools?.length;
  const cutOff = !writing && !!text && stopReason === 'length';
  const rateable = !writing && !!text && !picture && !error;
  const label = modelLabel(m.model);
  const when = timeLabel(m.createdAt);
  const sources = m.sources?.items;
  return (
    <ReplyActionsContext.Provider value={actions}>
      <article className="ax-reply axm-reply" data-message-id={m.id} aria-busy={writing || undefined}>
        <h2 className="sr-only">{t('VinaX AI said')}</h2>
        <ThinkingFold message={m} live={writing} />
        {writing && !text && <LiveStep status={m.status} progress={m.status ? null : m.progress} />}
        {!writing && m.sources && <SearchedStep sources={m.sources} />}
        {m.tools?.length ? <ToolSteps calls={m.tools} /> : null}
        {waiting && (
          <span className="ax-dots">
            <i aria-hidden="true" /><i aria-hidden="true" /><i aria-hidden="true" />
            <span className="sr-only">{t('Writing a reply')}</span>
          </span>
        )}
        {picture && writing && m.imaging && <MakingImage />}
        {text && (mayHaveArtifacts(text)
          ? parseArtifacts(text).map((seg, i) => (seg.kind === 'text'
            ? <Md key={i} text={seg.text} sources={sources} streaming={writing} />
            : <div key={i} className="axm-artifact-slot">{slot(seg.artifact, m.id)}</div>))
          : <Md text={text} sources={sources} streaming={writing} />)}
        {picture && m.files?.length ? <MadeImages files={m.files} prompt={prompt} /> : null}
        {!writing && m.sources && <SourcesRow sources={m.sources} />}
        {!writing && cutOff && !error && <p className="axm-note">{t('The reply was cut short.')}</p>}
        {!writing && stopReason === 'aborted' && !error && <p className="axm-note">{t('Stopped')}</p>}
        {error && (
          <div className="ax-inline-error" role="alert">
            <span>{error.message}</span>
            {error.retryable && m.parentId && (
              <span className="axm-error-actions">
                {cutOff && <button type="button" className="ax-chip is-primary" onClick={() => onContinue(m.id)}>{t('Continue')}</button>}
                <button type="button" className="ax-chip" onClick={() => onRetry(m.parentId!)}><RetryIcon className="ax-ico-xs" />{t('Retry')}</button>
                {error.alternatives?.map((a) => (
                  <button key={a.id} type="button" className="ax-chip" onClick={() => onRetry(m.parentId!, { mode: 'model', model: a.id })}>{t('Try {name}', { name: a.name })}</button>
                ))}
              </span>
            )}
          </div>
        )}
        {!writing && (text || label) && (
          <div className="axm-actions">
            <BranchNav branch={branch} disabled={busy} onSelect={onSelect} />
            {text && !picture && (
              <button type="button" className="axm-act" onClick={() => void copyText(copyableText(text))} aria-label={t('Copy reply')} title={t('Copy')}>
                <CopyIcon className="ax-ico-sm" />
              </button>
            )}
            {canReadAloud && text && !picture && <ReadAloudButton id={m.id} text={text} />}
            {rateable && feedback.buttons}
            {!error && !picture && m.parentId && !m.local && (
              <button type="button" className="axm-act" onClick={() => onRetry(m.parentId!)} disabled={busy} aria-label={t('Retry')} title={t('Retry')}>
                <RetryIcon className="ax-ico-sm" />
              </button>
            )}
            {cutOff && !error && <button type="button" className="ax-chip axm-continue" onClick={() => onContinue(m.id)} disabled={busy}>{t('Continue')}</button>}
            {label && <span className="axm-model" title={when ?? undefined}>{label}</span>}
          </div>
        )}
        {rateable && feedback.panel}
      </article>
    </ReplyActionsContext.Provider>
  );
});
