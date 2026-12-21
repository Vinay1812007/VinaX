/**
 * VinaX AI — the one modal dialog (rename, delete, search, share, move to a
 * project, project details): portalled to <body> with a dialog role, focus
 * held inside and given back on close, Escape and Android's back close it.
 * Centred on a wide screen, a sheet from the bottom on a phone; `top` keeps
 * it near the top (search, where the keyboard needs the room).
 */
import { useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { XIcon } from './aiIcons';
import { useDismissOnBack } from '@/hooks/useDismissOnBack';
import { useFocusTrap } from '@/hooks/useFocusTrap';
import { useT } from '@/i18n';

interface Props {
  title: string;
  onClose(): void;
  children: ReactNode;
  /** Mounted but hidden while false (default: open). */
  open?: boolean;
  /** Shown visually; without it the title is only read out. */
  showTitle?: boolean;
  /** A Close (×) button beside the title. */
  closeButton?: boolean;
  /** Near the top of the screen instead of centred (a sheet on a phone). */
  top?: boolean;
  className?: string;
}

export function Dialog({ title, onClose, children, open = true, showTitle = true, closeButton = false, top = false, className }: Props): ReactNode {
  const t = useT();
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useFocusTrap(panel, open, onClose);
  useDismissOnBack(open, onClose);
  if (!open) return null;
  const heading = <h2 id={titleId} className={showTitle ? 'ax-dialog-title' : 'sr-only'}>{title}</h2>;
  return createPortal(
    <div className={top ? 'ax-dialog-layer is-top' : 'ax-dialog-layer'} data-vx-overlay>
      <button type="button" className="ax-dialog-scrim" onClick={onClose} aria-label={t('Close')} tabIndex={-1} />
      <div ref={panel} role="dialog" aria-modal="true" aria-labelledby={titleId} className={className ? `ax-dialog ${className}` : 'ax-dialog'}>
        {closeButton ? (
          <div className="ax-dialog-head">
            {heading}
            <button type="button" className="ax-icon-btn" onClick={onClose} aria-label={t('Close')}><XIcon className="ax-ico" /></button>
          </div>
        ) : heading}
        {children}
      </div>
    </div>,
    document.body,
  );
}

/** "Delete this chat?" with Cancel first, so Enter on open never deletes. */
export function ConfirmDialog({ title, body, confirm, busy, error, onConfirm, onClose }: {
  title: string; body: string; confirm: string; busy?: boolean; error?: string | null; onConfirm(): void; onClose(): void;
}): ReactNode {
  const t = useT();
  return (
    <Dialog title={title} onClose={onClose}>
      <p className="ax-dialog-body">{body}</p>
      {error && <p className="ax-dialog-error" role="alert">{error}</p>}
      <div className="ax-dialog-actions">
        <button type="button" className="ax-chip" onClick={onClose}>{t('Cancel')}</button>
        <button type="button" className="ax-chip axc-danger" onClick={onConfirm} aria-disabled={busy || undefined} disabled={busy}>{confirm}</button>
      </div>
    </Dialog>
  );
}
