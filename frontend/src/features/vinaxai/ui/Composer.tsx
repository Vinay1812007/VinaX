/**
 * VinaX AI — the composer (README.md (VinaX AI) "The page"): a box that
 * grows with the text; Enter sends, Shift+Enter starts a new line (and never
 * while an input method is composing); the send button becomes Stop while a
 * reply is written.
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
  /** The box may not send right now (signed out, a limit reached). */
  disabled?: boolean;
  autoFocus?: boolean;
}

/** The box grows to this height, then scrolls. */
const MAX_HEIGHT = 240;

export const Composer = forwardRef<ComposerHandle, Props>(function Composer({ value, onChange, onSend, onStop, streaming, placeholder, disabled, autoFocus }, ref): ReactNode {
  const t = useT();
  const box = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle(ref, () => ({ focus: () => box.current?.focus() }), []);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, MAX_HEIGHT)}px`;
  }, [value]);
  const canSend = !disabled && !streaming && value.trim().length > 0;
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (canSend) onSend();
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
        disabled={disabled}
        autoFocus={autoFocus}
        enterKeyHint="send"
      />
      <div className="ax-composer-row">
        <span className="ax-grow" />
        {streaming ? (
          <button type="button" className="ax-send is-stop" onClick={onStop} aria-label={t('Stop')}><StopIcon className="ax-ico-sm" /></button>
        ) : (
          <button type="submit" className="ax-send" disabled={!canSend} aria-label={t('Send')}><SendIcon className="ax-ico" /></button>
        )}
      </div>
    </form>
  );
});
