/**
 * VinaX AI replies — what happened before the answer, kept small above it:
 * the thinking fold ("Thinking" with a timer while it streams, then
 * "Thought for 12 seconds", opened with a tap), the live line while it
 * searches or reads files, the finished search as a step that opens to its
 * searches, and each tool call as a row that opens to what it sent and got.
 */
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { CheckIcon, ChevronDownIcon, FolderIcon, GlobeIcon, IdeaIcon, SettingsIcon, XIcon } from '@/components/Icons';
import { useT } from '@/i18n';
import type { ChatMessage, ReplyProgress, SearchStatus, SourcesInfo, ToolCall } from '../../engine/types';
import { durationText, progressText, searchedText, statusLive, statusText, thoughtSeconds, toolLine } from './text';

/** Seconds since this fold appeared, ticking while `running`. */
function useElapsed(running: boolean): number {
  const [start] = useState(() => Date.now());
  const [now, setNow] = useState(start);
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, [running]);
  return Math.max(0, Math.round((now - start) / 1_000));
}

export function ThinkingFold({ message, live }: { message: ChatMessage; live: boolean }): ReactNode {
  const t = useT();
  const [choice, setChoice] = useState<boolean | null>(null);
  const thinking = message.thinking;
  const stillThinking = live && !message.text && !message.error;
  const elapsed = useElapsed(stillThinking);
  const open = !!thinking && (choice ?? false);
  const body = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const id = useId();
  useLayoutEffect(() => {
    const el = body.current;
    if (el && stillThinking && follow.current) el.scrollTop = el.scrollHeight;
  }, [thinking, stillThinking, open]);
  if (!thinking) return null;
  const secs = thoughtSeconds(message.thinkingMs);
  const label = stillThinking ? t('Thinking') : secs != null ? t('Thought for {n} seconds', { n: secs }) : t('Thought process');
  return (
    <div className={`axm-think${open ? ' is-open' : ''}${stillThinking ? ' is-live' : ''}`}>
      <button type="button" className="axm-step-head" aria-expanded={open} aria-controls={id} onClick={() => setChoice(!open)}>
        <IdeaIcon className="ax-ico-sm" />
        <span className={stillThinking ? 'axm-shimmer' : undefined}>{label}</span>
        {stillThinking && elapsed > 0 && <span className="axm-meta" aria-hidden="true">{elapsed}s</span>}
        <ChevronDownIcon className="ax-ico-xs axm-chev" />
      </button>
      {open && (
        <div
          id={id}
          ref={body}
          className="axm-think-body"
          onScroll={(e) => {
            const el = e.currentTarget;
            follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
          }}
        >
          {thinking}
        </div>
      )}
    </div>
  );
}

/** While the reply searches or reads its files. */
export function LiveStep({ status, progress }: { status?: SearchStatus | null; progress?: ReplyProgress | null }): ReactNode {
  if (status) {
    const live = statusLive(status);
    return (
      <p className="axm-live-step" role="status">
        <GlobeIcon className="ax-ico-sm" /><span className={live ? 'axm-shimmer' : undefined}>{statusText(status)}</span>
      </p>
    );
  }
  if (progress) {
    return (
      <p className="axm-live-step" role="status">
        <FolderIcon className="ax-ico-sm" /><span className="axm-shimmer">{progressText(progress)}</span>
      </p>
    );
  }
  return null;
}

/** The finished search: one step that opens to the searches it ran. */
export function SearchedStep({ sources }: { sources: SourcesInfo }): ReactNode {
  const [open, setOpen] = useState(false);
  const id = useId();
  if (!sources.items.length) return null;
  const queries = sources.queries ?? [];
  const label = searchedText(sources);
  if (!queries.length) return <p className="axm-step-head is-static"><GlobeIcon className="ax-ico-sm" /><span>{label}</span></p>;
  return (
    <div className={`axm-step${open ? ' is-open' : ''}`}>
      <button type="button" className="axm-step-head" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>
        <GlobeIcon className="ax-ico-sm" /><span>{label}</span><ChevronDownIcon className="ax-ico-xs axm-chev" />
      </button>
      {open && <ul id={id} className="axm-step-body axm-queries">{queries.map((q) => <li key={q}>{q}</li>)}</ul>}
    </div>
  );
}

function ToolRow({ call }: { call: ToolCall }): ReactNode {
  const t = useT();
  const [open, setOpen] = useState(false);
  const id = useId();
  const live = call.status === 'calling';
  return (
    <li className={`axm-step${open ? ' is-open' : ''}${call.status === 'error' ? ' is-error' : ''}`}>
      <button type="button" className="axm-step-head" aria-expanded={live ? undefined : open} aria-controls={live ? undefined : id} disabled={live} onClick={() => setOpen((o) => !o)}>
        {live ? <SettingsIcon className="ax-ico-sm" /> : call.status === 'error' ? <XIcon className="ax-ico-sm" /> : <CheckIcon className="ax-ico-sm" />}
        <span className={live ? 'axm-shimmer' : undefined}>{toolLine(call)}</span>
        {!live && call.ms > 0 && <span className="axm-meta">{durationText(call.ms)}</span>}
        {!live && <ChevronDownIcon className="ax-ico-xs axm-chev" />}
      </button>
      {open && !live && (
        <div id={id} className="axm-step-body">
          {call.input && call.input !== '{}' && (
            <>
              <p className="axm-step-k">{t('Sent')}</p>
              <pre className="axm-step-pre" tabIndex={0}>{call.input}</pre>
            </>
          )}
          <p className="axm-step-k">{call.status === 'error' ? t('Problem') : t('Answer')}</p>
          <pre className="axm-step-pre" tabIndex={0}>{call.output || '—'}</pre>
        </div>
      )}
    </li>
  );
}

export function ToolSteps({ calls }: { calls: ToolCall[] }): ReactNode {
  const t = useT();
  if (!calls.length) return null;
  return <ul className="axm-steps" aria-label={t('Steps')}>{calls.map((c) => <ToolRow key={c.id} call={c} />)}</ul>;
}
