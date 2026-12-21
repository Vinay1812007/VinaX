/**
 * VinaX AI projects and sharing — one calm dialog: centred on a wide
 * screen, a sheet from the bottom on a phone. Portalled to <body> with a
 * dialog role; focus is trapped inside, Escape and Android's back close it,
 * and focus returns to the control that opened it.
 */
import { useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { XIcon } from '@/components/Icons';
import { useDismissOnBack } from '@/hooks/useDismissOnBack';
import { useFocusTrap } from '@/hooks/useFocusTrap';
import { useT } from '@/i18n';
import '@/styles/pages/vinaxai-projects.css';

export function Dialog({ open, onClose, title, children }: { open: boolean; onClose(): void; title: string; children: ReactNode }): ReactNode {
  const t = useT();
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useFocusTrap(panel, open, onClose);
  useDismissOnBack(open, onClose);
  if (!open) return null;
  return createPortal(
    <div className="axp-dialog" data-vx-overlay>
      <button type="button" className="axp-scrim" onClick={onClose} aria-label={t('Close')} tabIndex={-1} />
      <div ref={panel} className="axp-panel" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="axp-panel-head">
          <h2 id={titleId} className="axp-panel-title">{title}</h2>
          <button type="button" className="ax-icon-btn" onClick={onClose} aria-label={t('Close')}><XIcon className="ax-ico" /></button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}
