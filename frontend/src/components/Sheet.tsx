import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useFocusTrap } from '@/hooks/useFocusTrap';
import { useDismissOnBack } from '@/hooks/useDismissOnBack';
import { cn } from '@/utils/cn';
import { IconButton } from './IconButton';
import { XIcon } from './Icons';
// 1.23 Aurora — enter and exit with Motion (this chunk is lazy; see the bundle note in check-bundle-size.mjs).
import { AnimatePresence, useDragControls, type PanInfo } from 'motion/react';
import * as m from 'motion/react-m';
import { fade } from '@/motion/presets';
import { useOverlayMotion } from '@/motion/overlay';
import { useReducedMotionPref } from '@/motion/useReducedMotionPref';
// The overlay language (sheet shell, header, menus) ships with this chunk, not first load.
import '@/styles/overlays.css';

export interface SheetProps {
  /** Defaults to true — most sheets only mount while they are open. */
  open?: boolean;
  /** Escape, hardware back and (unless disabled) a backdrop click. A sheet
   *  that must not be dismissed passes a callback that declines. */
  onClose: () => void;
  /** Id of the visible heading. Prefer this over `label`. */
  labelledBy?: string;
  /** Accessible name when the sheet has no visible heading to point at. */
  label?: string;
  /** Panel max width from `sm` up (full width bottom sheet below that). */
  size?: 'sm' | 'md' | 'lg' | '2xl';
  /** Panel padding. The bottom edge always clears the home indicator. */
  padding?: 'md' | 'lg';
  /** `scroll`: the panel itself scrolls. `column`: the panel is a flex column
   *  and one of its children owns the scrolling (pinned header / footer). */
  layout?: 'scroll' | 'column';
  /** Panel max height: `tall` = 92% of the viewport, `medium` = 85%. */
  maxHeight?: 'tall' | 'medium';
  /** Stacking tier. 70 is the default sheet tier; 60 sits under it (boot
   *  overlays), 80 above it (the update gate). */
  z?: 60 | 70 | 80;
  /** Backdrop paint. No default background is applied besides this one. */
  backdropClassName?: string;
  closeOnBackdrop?: boolean;
  /** Extra panel classes. `cn` does not merge conflicts — do not pass
   *  padding, max-width, max-height or radius here; use the props. */
  className?: string;
  children: ReactNode;
}

const SIZE = { sm: 'medium:max-w-sm', md: 'medium:max-w-md', lg: 'medium:max-w-lg', '2xl': 'medium:max-w-2xl' } as const;
// Phones get a taller top edge: the grab handle sits in it.
const PADDING = {
  md: 'px-5 pt-7 pb-[max(1.25rem,var(--safe-bottom))] medium:p-6',
  lg: 'px-6 pt-8 pb-[max(1.5rem,var(--safe-bottom))] medium:p-7',
} as const;
const MAX_HEIGHT = { tall: 'max-h-[92dvh]', medium: 'max-h-[85dvh]' } as const;
const Z = { 60: 'z-[60]', 70: 'z-[70]', 80: 'z-[80]' } as const;

// Body scroll lock is reference-counted: sheets stack (a confirm over a
// sheet), and the first one to close must not unlock the page for the rest.
let locks = 0;
let previousOverflow = '';
function lockBodyScroll(): () => void {
  if (locks === 0) {
    previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }
  locks += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    locks -= 1;
    if (locks === 0) document.body.style.overflow = previousOverflow;
  };
}

/** Drag a phone sheet down this far, or flick it this fast, and it closes. */
const DISMISS_PX = 120;
const DISMISS_VELOCITY = 500;

/**
 * The one overlay shell every sheet used to re-type: bottom sheet on compact
 * screens (under 600px), centred dialog from medium up.
 *
 * Portalled to <body> on purpose — a sheet rendered inside a page sits inside
 * whatever containing block / stacking context the page happens to create
 * (an animated wrapper, a transformed card), so `fixed inset-0` stops meaning
 * "the viewport". In <body> it always does.
 *
 * Owns: dialog semantics, focus trap + focus return, Escape, hardware back,
 * backdrop dismissal, body scroll lock, the bottom safe-area inset and the
 * max-height / internal scroll.
 *
 * Motion runs the entrance and the exit (useOverlayMotion). Compact: the
 * panel springs up from the bottom edge and drags down to close from its
 * handle (a fling closes it too); from medium up it pops in as a dialog; the
 * backdrop fades. A sheet driven by `open` plays its exit before it leaves
 * the DOM (a sheet its parent unmounts simply goes). Under reduced motion it
 * appears and goes at once.
 */
export function Sheet({
  open = true,
  onClose,
  labelledBy,
  label,
  size = 'md',
  padding = 'md',
  layout = 'scroll',
  maxHeight = 'tall',
  z = 70,
  backdropClassName = 'bg-black/60',
  closeOnBackdrop = true,
  className,
  children,
}: SheetProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  useFocusTrap(panelRef, open, onClose);
  useDismissOnBack(open, onClose);
  useEffect(() => (open ? lockBodyScroll() : undefined), [open]);
  const reduced = useReducedMotionPref();
  const { asSheet, variants } = useOverlayMotion();
  const drag = useDragControls();
  const onDragEnd = (_: unknown, info: PanInfo) => {
    if (info.offset.y > DISMISS_PX || info.velocity.y > DISMISS_VELOCITY) onClose();
  };

  return createPortal(
    <AnimatePresence>
      {open && (
        <m.div
          key="vx-sheet"
          // Marks this as VinaX's own overlay: AppLayout's wheel rescue must not scroll the page behind it.
          data-vx-overlay
          className={cn('fixed inset-0 flex items-end medium:items-center justify-center p-0 medium:p-6', Z[z], backdropClassName)}
          variants={fade}
          initial={reduced ? false : 'hidden'}
          animate="shown"
          exit={reduced ? undefined : 'gone'}
          // Portals still bubble through the REACT tree: without this, a backdrop
          // click also fires whatever clickable row the sheet was rendered inside.
          onClick={(e) => {
            e.stopPropagation();
            if (closeOnBackdrop) onClose();
          }}
        >
          <m.div
            variants={variants}
            ref={panelRef}
            drag={asSheet && !reduced ? 'y' : false}
            dragListener={false}
            dragControls={drag}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.7 }}
            onDragEnd={onDragEnd}
            role="dialog"
            aria-modal="true"
            aria-labelledby={labelledBy}
            aria-label={labelledBy ? undefined : label}
            className={cn(
              'vx-sheet is-motion vx-mat-thick w-full overscroll-contain',
              SIZE[size],
              PADDING[padding],
              MAX_HEIGHT[maxHeight],
              layout === 'scroll' ? 'overflow-y-auto' : 'flex flex-col',
              className,
            )}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Compact only: the grab handle. Drag it down to close (Escape, back and the backdrop also dismiss, so it stays hidden from assistive tech). */}
            <span aria-hidden className="vx-sheet-grab" data-drag={asSheet && !reduced ? '' : undefined} onPointerDown={asSheet && !reduced ? (e) => drag.start(e) : undefined} />
            {children}
          </m.div>
        </m.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/**
 * The standard sheet header: title (18px / 750) on the left, a close button
 * on the right. Pass the same `id` to the Sheet's `labelledBy`.
 */
export function SheetHeader({
  id,
  title,
  subtitle,
  onClose,
  closeLabel = 'Close',
  className,
}: {
  id: string;
  title: ReactNode;
  subtitle?: ReactNode;
  /** Omit for a sheet that must be answered (no close button). */
  onClose?: () => void;
  closeLabel?: string;
  className?: string;
}) {
  return (
    <div className={cn('vx-sheet-head', className)}>
      <div className="min-w-0">
        <h2 id={id} className="vx-sheet-title">{title}</h2>
        {subtitle && <p className="vx-sheet-sub">{subtitle}</p>}
      </div>
      {onClose && (
        <IconButton label={closeLabel} size="sm" onClick={onClose} className="vx-sheet-close">
          <XIcon className="w-5 h-5" />
        </IconButton>
      )}
    </div>
  );
}
