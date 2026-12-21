/**
 * VinaX AI — the composer (README.md (VinaX AI) "The page"): a box that
 * grows with the text; Enter sends, Shift+Enter starts a new line (and never
 * while an input method is composing); Escape stops a reply. One button is
 * Send, and Stop while a reply is written, so focus stays on it.
 */
import { forwardRef, useImperativeHandle, useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { SendIcon, StopIcon } from '@/components/Icons';
import { useT } from '@/i18n';

export interface ComposerHandle { focus(): void }

interface Props {
  value: string;
  onChange(v: string): void;
  onSend(): void;
  onStop(): void;
  streaming: boolean;
  placeholder: string;
  autoFocus?: boolean;
  /** The voice controls (mic, Live voice), shown just left of Send. */
  voice?: ReactNode;
}

/** The box grows to this height, then scrolls. */
const MAX_HEIGHT = 240;

export const Composer = forwardRef<ComposerHandle, Props>(function Composer({ value, onChange, onSend, onStop, streaming, placeholder, autoFocus, voice }, ref): ReactNode {
  const t = useT();
  const box = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle(ref, () => ({ focus: () => box.current?.focus() }), []);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, MAX_HEIGHT)}px`;
  }, [value]);
  const canSend = !streaming && value.trim().length > 0;
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (canSend) onSend();
    } else if (e.key === 'Escape' && streaming) {
      e.preventDefault();
      onStop();
    }
  };
  return (
    <form className="ax-composer" onSubmit={(e) => { e.preventDefault(); if (canSend) onSend(); }}>
      <label className="sr-only" htmlFor="ax-input">{t('Message VinaX AI')}</label>
      <textarea
        id="ax-input"
        ref={box}
        className="ax-input"
        value={value}
        rows={1}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKey}
        autoFocus={autoFocus}
        enterKeyHint="send"
      />
      <div className="ax-composer-row">
        <span className="ax-grow" />
        {voice}
        <button
          type={streaming ? 'button' : 'submit'}
          className={streaming ? 'ax-send is-stop' : 'ax-send'}
          // Stopping turns this back into Send within the same click, so the click must not also submit.
          onClick={streaming ? (e) => { e.preventDefault(); onStop(); } : undefined}
          aria-disabled={!streaming && !canSend}
          aria-label={streaming ? t('Stop') : t('Send')}
        >
          {streaming ? <StopIcon className="ax-ico-sm" /> : <SendIcon className="ax-ico" />}
        </button>
      </div>
    </form>
  );
});
