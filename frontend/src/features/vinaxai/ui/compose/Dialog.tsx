/**
 * VinaX AI — a small modal dialog (rename, delete, search): portalled,
 * focus held inside and given back on close, Escape and Android back
 * close it.
 */
import { useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useDismissOnBack } from '@/hooks/useDismissOnBack';
import { useFocusTrap } from '@/hooks/useFocusTrap';
import { useT } from '@/i18n';
import '@/styles/pages/vinaxai-compose.css';

interface Props {
  title: string;
  onClose(): void;
  children: ReactNode;
  /** Shown visually; without it the title is only read out. */
  showTitle?: boolean;
  className?: string;
}

/** Mounted only while open. */
export function Dialog({ title, onClose, children, showTitle = true, className }: Props): ReactNode {
  const t = useT();
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useFocusTrap(panel, true, onClose);
  useDismissOnBack(true, onClose);
  return createPortal(
    <div className="axc-dialog-layer" data-vx-overlay>
      <button type="button" className="axc-scrim" onClick={onClose} aria-label={t('Close')} tabIndex={-1} />
      <div ref={panel} role="dialog" aria-modal="true" aria-labelledby={titleId} className={className ? `axc-dialog ${className}` : 'axc-dialog'}>
        <h2 id={titleId} className={showTitle ? 'axc-dialog-title' : 'sr-only'}>{title}</h2>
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
      <p className="axc-dialog-body">{body}</p>
      {error && <p className="axc-dialog-error" role="alert">{error}</p>}
      <div className="axc-dialog-actions">
        <button type="button" className="ax-chip" onClick={onClose}>{t('Cancel')}</button>
        <button type="button" className="ax-chip axc-danger" onClick={onConfirm} aria-disabled={busy || undefined} disabled={busy}>{confirm}</button>
      </div>
    </Dialog>
  );
}
