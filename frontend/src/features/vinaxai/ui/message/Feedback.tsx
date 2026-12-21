/**
 * VinaX AI replies — thumbs up and down. A second press on the same thumb
 * takes the rating back. A thumbs down asks what went wrong: four reasons
 * and an optional note. The rating shows at once and is saved in the
 * background (engine/api.ts sendFeedback); if saving fails it goes back.
 */
import { useEffect, useId, useState, type ReactNode } from 'react';
import { ThumbDownIcon, ThumbUpIcon } from '@/components/Icons';
import { useT } from '@/i18n';
import { sendFeedback } from '../../engine/api';
import { useChatStore } from '../../engine/store';
import type { ChatMessage, FeedbackReason, MessageFeedback } from '../../engine/types';

export const NOTE_MAX = 300;
const REASONS: ReadonlyArray<{ value: FeedbackReason; label: string }> = [
  { value: 'wrong', label: 'Wrong' },
  { value: 'not_helpful', label: 'Not helpful' },
  { value: 'too_slow', label: 'Too slow' },
  { value: 'other', label: 'Other' },
];

/** What a press makes the rating: the same thumb again takes it back. */
export function nextRating(current: MessageFeedback | null | undefined, pressed: 'up' | 'down'): MessageFeedback | null {
  return current?.rating === pressed ? null : { rating: pressed };
}

const shownFor = (messageId: string): MessageFeedback | null => useChatStore.getState().messages[messageId]?.feedback ?? null;

/** Show `next` now and save it; on failure the reply goes back to `before`. Resolves true when saved. */
export async function rateReply(conversationId: string, messageId: string, next: MessageFeedback | null, before: MessageFeedback | null): Promise<boolean> {
  const { dispatch } = useChatStore.getState();
  dispatch({ type: 'feedback', messageId, feedback: next });
  try {
    const r = await sendFeedback({ conversationId, messageId, rating: next?.rating ?? null, ...(next?.reason ? { reason: next.reason } : {}), ...(next?.note ? { note: next.note } : {}) });
    if (shownFor(messageId) === next) dispatch({ type: 'feedback', messageId, feedback: r.feedback ?? null });
    return true;
  } catch {
    if (shownFor(messageId) === next) dispatch({ type: 'feedback', messageId, feedback: before });
    return false;
  }
}

/** The thumbs (`buttons`, in the action row) and the "What went wrong?" panel or a short status (`panel`, below it). */
export function useReplyFeedback(message: ChatMessage, conversationId: string | null): { buttons: ReactNode; panel: ReactNode } {
  const t = useT();
  const current = message.feedback ?? null;
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState<FeedbackReason | null>(null);
  const [note, setNote] = useState('');
  const [said, setSaid] = useState<'thanks' | 'failed' | null>(null);
  const id = useId();
  useEffect(() => {
    if (said !== 'thanks') return;
    const timer = setTimeout(() => setSaid(null), 4_000);
    return () => clearTimeout(timer);
  }, [said]);
  if (!conversationId || message.local) return { buttons: null, panel: null };

  const press = (pressed: 'up' | 'down') => {
    const next = nextRating(current, pressed);
    setSaid(null);
    setAsking(next?.rating === 'down');
    setReason(null);
    setNote('');
    void rateReply(conversationId, message.id, next, current).then((ok) => {
      if (!ok) { setAsking(false); setSaid('failed'); } else if (next?.rating === 'up') setSaid('thanks');
    });
  };
  const sendWhy = () => {
    const next: MessageFeedback = { rating: 'down', ...(reason ? { reason } : {}), ...(note.trim() ? { note: note.trim().slice(0, NOTE_MAX) } : {}) };
    setAsking(false);
    void rateReply(conversationId, message.id, next, current).then((ok) => setSaid(ok ? 'thanks' : 'failed'));
  };
  const up = current?.rating === 'up';
  const down = current?.rating === 'down';
  const buttons = (
    <>
      <button type="button" className={`axm-act${up ? ' is-on' : ''}`} onClick={() => press('up')} aria-label={t('Good reply')} aria-pressed={up} title={t('Good reply')}>
        <ThumbUpIcon className="ax-ico-sm" filled={up} />
      </button>
      <button type="button" className={`axm-act${down ? ' is-on' : ''}`} onClick={() => press('down')} aria-label={t('Bad reply')} aria-pressed={down} title={t('Bad reply')}>
        <ThumbDownIcon className="ax-ico-sm" filled={down} />
      </button>
    </>
  );
  const panel = asking ? (
    <div className="axm-fb" role="group" aria-labelledby={`${id}-q`}>
      <p id={`${id}-q`} className="axm-fb-q">{t('What went wrong?')}</p>
      <div className="axm-fb-reasons">
        {REASONS.map((r) => (
          <button key={r.value} type="button" className={`ax-chip${reason === r.value ? ' is-primary' : ''}`} aria-pressed={reason === r.value} onClick={() => setReason(reason === r.value ? null : r.value)}>
            {t(r.label)}
          </button>
        ))}
      </div>
      <label className="sr-only" htmlFor={`${id}-note`}>{t('Tell us more (optional)')}</label>
      <textarea
        id={`${id}-note`}
        className="axm-fb-note"
        value={note}
        maxLength={NOTE_MAX}
        rows={2}
        placeholder={t('Tell us more (optional)')}
        onChange={(e) => setNote(e.target.value.slice(0, NOTE_MAX))}
        onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); setAsking(false); } }}
      />
      <div className="axm-fb-row">
        <button type="button" className="ax-chip" onClick={() => setAsking(false)}>{t('Skip')}</button>
        <button type="button" className="ax-chip is-primary" onClick={sendWhy} disabled={!reason && !note.trim()}>{t('Send')}</button>
      </div>
    </div>
  ) : said ? (
    <p className="axm-meta" role="status">{said === 'thanks' ? t('Thanks for telling us.') : t('Couldn’t save that. Try again.')}</p>
  ) : null;
  return { buttons, panel };
}
