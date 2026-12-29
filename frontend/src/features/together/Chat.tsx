import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTogether } from '@/services/together/session';
import { useFeature } from '@/features/flags';
import { toast } from '@/store/toastStore';
import { FlagIcon, PhotoIcon } from '@/components/Icons';
import { photoUrl } from '@/services/together';
import { Dialog } from '@/components/ui/Dialog';
import { openChat, retryPhoto, say, sayPhoto, sentLines, typing, unsay } from './engine';
import { readyPhoto } from './photo';
import { chatRows, typingText, useRoom, type ChatRow } from './room';
import { ReportDialog, useReported, type ReportTarget } from './Report';

/** A photo in the chat: its box has the picture's shape before it loads, so the chat never jumps. Tap to see it whole. */
function Photo({ row, src, onOpen }: { row: ChatRow; src: string; onOpen: () => void }): ReactNode {
  const [gone, setGone] = useState(false);
  const size = row.photo ?? row.local;
  if (gone || !size) return <span className="vx-lt-bubble">This photo is gone</span>;
  return (
    <button type="button" className="vx-lt-photo" onClick={onOpen} aria-label={row.mine ? 'Open your photo' : `Open the photo from ${row.by}`}>
      <img src={src} alt="" width={size.w} height={size.h} style={{ aspectRatio: `${size.w} / ${size.h}` }} onError={() => setGone(true)} />
    </button>
  );
}

const clock = (at: number | null): string => (at === null ? '' : new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }));

/**
 * 1.13 — the room's chat, rebuilt. A line used to appear only when the next
 * poll brought it back (up to four seconds, for the sender too) and each new
 * line scrolled the whole page. Now a line is on the sender's screen as it is
 * sent and on everyone else's a moment later (the live line); the room shows
 * who is typing; each person's lines are bubbles, yours on the right; and only
 * the chat itself scrolls, and only when you are already at its end.
 */
export function Chat({ compact = false }: { compact?: boolean } = {}): ReactNode {
  const headingId = useId();
  const messages = useTogether((s) => s.messages);
  const extra = useRoom((s) => s.extra);
  const typers = useRoom((s) => s.typing);
  const [draft, setDraft] = useState('');
  const code = useTogether((s) => s.code);
  const host = useTogether((s) => s.mode === 'host');
  const photosHere = useFeature('roomPhotos');
  const photos = useTogether((s) => s.photos) && photosHere;
  const picker = useRef<HTMLInputElement>(null);
  const [preparing, setPreparing] = useState(false);
  const [open, setOpen] = useState<ChatRow | null>(null);
  const [report, setReport] = useState<ReportTarget | null>(null);
  const reported = useReported();
  const canReport = (r: ChatRow): boolean => !r.mine && r.state === 'sent' && !!r.h;
  const srcOf = (r: ChatRow): string => r.local?.src ?? (r.photo ? photoUrl(code, r.photo.id) : '');
  const tell = (problem: string | null): void => {
    if (problem) toast(problem);
  };
  const sendPhoto = async (file: File | undefined): Promise<void> => {
    if (!file) return;
    setPreparing(true);
    const pic = await readyPhoto(file);
    setPreparing(false);
    if (!pic) {
      toast('That file is not a picture this device can open');
      return;
    }
    atEnd.current = true;
    tell(await sayPhoto(pic));
  };
  const list = useRef<HTMLUListElement>(null);
  /** True while the listener is reading the end of the chat (not scrolled up into it). */
  const atEnd = useRef(true);
  const rows = useMemo(() => chatRows(messages.filter((m) => !(m.id && reported.lines.includes(m.id)) && !(m.h && reported.people.includes(m.h))), extra.filter((x) => !reported.lines.includes(x.id)), sentLines()), [messages, extra, reported]);
  const who = typingText(typers);

  // 1.14 — while the chat is on screen nothing is unread.
  useEffect(() => openChat(), []);

  useEffect(() => {
    const el = list.current;
    if (el && atEnd.current) el.scrollTop = el.scrollHeight;
  }, [rows.length, who]);

  const send = (): void => {
    const words = draft.trim();
    if (!words) return;
    setDraft('');
    atEnd.current = true;
    void say(words).then((ok) => {
      if (!ok) toast('Could not send that — tap the message to try again');
    });
  };

  return (
    <section className={compact ? 'vx-lt-block is-compact' : 'vx-lt-block'} aria-labelledby={headingId}>
      <h2 id={headingId} className="vx-lt-h2">Chat</h2>
      <div className="vx-lt-chatbox">
        <ul
          ref={list}
          className="vx-lt-chat"
          aria-live="polite"
          onScroll={(e) => {
            const el = e.currentTarget;
            atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
          }}
        >
          {rows.length === 0 && <li className="vx-lt-chat-empty">Say hello — everyone in the room sees it.</li>}
          {rows.map((r, i) => {
            const last = !rows[i + 1]?.joined;
            return (
              <li key={r.key} className="vx-lt-msg" data-mine={r.mine ? 'true' : undefined} data-joined={r.joined ? 'true' : undefined} data-state={r.state}>
                {!r.mine && !r.joined && <span className="vx-lt-msg-by">{r.by}</span>}
                <span className="vx-lt-line">
                  {r.photo || r.local ? <Photo row={r} src={srcOf(r)} onOpen={() => setOpen(r)} /> : <span className="vx-lt-bubble">{r.text}</span>}
                  {canReport(r) && (
                    <button type="button" className="vx-lt-report is-line" onClick={() => setReport({ id: r.key, name: r.by, photo: !!r.photo })} aria-label={`Report ${r.photo ? 'the photo' : `“${r.text}”`} from ${r.by}`} title="Report">
                      <FlagIcon />
                    </button>
                  )}
                </span>
                {r.state === 'failed' ? (
                  <button type="button" className="vx-lt-msg-retry" onClick={() => (r.local ? void retryPhoto(r.key).then(tell) : void say(r.text, r.key))}>
                    Not sent · Tap to try again
                  </button>
                ) : (
                  last && <span className="vx-lt-msg-meta">{r.state === 'sending' ? 'Sending…' : clock(r.at)}</span>
                )}
              </li>
            );
          })}
        </ul>
        <p className="vx-lt-typing" role="status" data-on={who ? 'true' : undefined}>
          {who && (
            <>
              <span className="vx-lt-typing-dots" aria-hidden><i /><i /><i /></span>
              {who}
            </>
          )}
        </p>
        <form
          className="vx-lt-chat-form"
          data-tour="lt-chat"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          {photos && (
            <>
              <input
                ref={picker}
                type="file"
                accept="image/*"
                hidden
                aria-label="Choose a photo"
                onChange={(e) => {
                  const file = e.currentTarget.files?.[0];
                  // The same photo can be chosen again.
                  e.currentTarget.value = '';
                  void sendPhoto(file);
                }}
              />
              <button type="button" className="vx-lt-photo-btn" onClick={() => picker.current?.click()} disabled={preparing} aria-label="Add a photo" title="Add a photo">
                <PhotoIcon className="w-5 h-5" />
              </button>
            </>
          )}
          <input
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              typing(e.target.value.trim().length > 0);
            }}
            onBlur={() => typing(false)}
            maxLength={200}
            placeholder="Say something"
            aria-label="Chat message"
            autoComplete="off"
            enterKeyHint="send"
            className="vx-lt-code-input is-chat"
          />
          <button type="submit" className="vx-lt-send" disabled={!draft.trim()}>Send</button>
        </form>
        {photos && <p className="vx-lt-photo-note">Photos are deleted when the room ends.</p>}
      </div>
      <Dialog
        open={open !== null}
        onClose={() => setOpen(null)}
        size="md"
        title={open?.mine ? 'Your photo' : `Photo from ${open?.by ?? ''}`}
        subtitle="Deleted when the room ends"
        actions={open && open.state === 'sent' && (open.mine || host || canReport(open)) ? (
          <>
            {canReport(open) && (
              <button
                type="button"
                className="vx-sec-pill"
                onClick={() => {
                  setReport({ id: open.key, name: open.by, photo: true });
                  setOpen(null);
                }}
              >
                Report photo
              </button>
            )}
            {(open.mine || host) && (
              <button
                type="button"
                className="vx-sec-pill is-danger"
                onClick={() => {
                  void unsay(open.key);
                  setOpen(null);
                }}
              >
                Remove for everyone
              </button>
            )}
          </>
        ) : undefined}
      >
        {open && <img src={srcOf(open)} alt={open.mine ? 'Your photo' : `Photo from ${open.by}`} className="vx-lt-photo-full" />}
      </Dialog>
      <ReportDialog target={report} onClose={() => setReport(null)} />
    </section>
  );
}
