import { useEffect, useRef } from 'react';
import { AnimatePresence, useIsPresent, type PanInfo } from 'motion/react';
import * as m from 'motion/react-m';
import { SPRING, TWEEN } from '@/motion/presets';
import { useReducedMotionPref } from '@/motion/useReducedMotionPref';
import { useInRouterContext, useNavigate } from 'react-router-dom';
import { setToastNavigator, useToastStore, type Toast } from '@/store/toastStore';
import { useT } from '@/i18n';

/** Drag a snackbar this far, down or up, or flick it this fast, and let go to dismiss it. Up counts too: a thumb scrolling the page often starts on the snackbar, and it must not hold the page still. */
const SWIPE_PX = 36;
const SWIPE_VELOCITY = 400;

/** Whether a released drag dismisses the snackbar (offset in px, velocity in px/s, down or up). */
export function swipeDismisses(offsetY: number, velocityY: number): boolean {
  return Math.abs(offsetY) >= SWIPE_PX || Math.abs(velocityY) >= SWIPE_VELOCITY;
}

/** Hands the router to toast actions fired from outside React ("View" → /queue). */
function NavigatorBridge() {
  const navigate = useNavigate();
  useEffect(() => {
    setToastNavigator((to) => navigate(to));
    return () => setToastNavigator(null);
  }, [navigate]);
  return null;
}

const snackVariants = {
  hidden: { opacity: 0, y: 16, scale: 0.96 },
  shown: { opacity: 1, y: 0, scale: 1, transition: SPRING.bouncy },
  gone: { opacity: 0, y: 12, scale: 0.98, transition: TWEEN.exit },
};

/**
 * One snackbar. It springs up into place, sinks away when it goes (hidden
 * from assistive tech while it does), and drags away to dismiss: a short
 * drag springs back, a long one or a flick lets it go.
 */
function Snack({ toast: t, label, actionLabel, onDismiss }: { toast: Toast; label: string; actionLabel?: string; onDismiss: () => void }) {
  const present = useIsPresent();
  const reduced = useReducedMotionPref();
  const onDragEnd = (_: unknown, info: PanInfo) => {
    if (swipeDismisses(info.offset.y, info.velocity.y)) onDismiss();
  };
  return (
    <m.div
      layout={reduced ? false : 'position'}
      className={present ? 'vx-snack vx-mat-thick' : 'vx-snack vx-mat-thick is-leaving'}
      aria-hidden={present ? undefined : true}
      variants={snackVariants}
      initial={reduced ? false : 'hidden'}
      animate="shown"
      exit={reduced ? undefined : 'gone'}
      drag={present ? 'y' : false}
      dragConstraints={{ top: 0, bottom: 0 }}
      dragElastic={{ top: 0.05, bottom: 0.8 }}
      dragSnapToOrigin
      onDragEnd={onDragEnd}
    >
      {t.image && <img className="vx-snack-art" src={t.image} alt="" width={36} height={36} decoding="async" />}
      <p className="vx-snack-text">{label}</p>
      {t.action && (
        <button
          type="button"
          tabIndex={present ? undefined : -1}
          onClick={() => {
            t.action?.onClick();
            onDismiss();
          }}
          className="vx-snack-action"
        >
          {actionLabel}
        </button>
      )}
    </m.div>
  );
}

/**
 * 10.1.0 — snackbars. A compact frosted pill (dark glass, white glass in the
 * light theme) that rises above the player and the tab bar: an optional
 * artwork thumbnail, the message, and at most one action. Two at most; each
 * leaves on its own after ~4 s, holds while hovered or focused, and goes
 * early on a swipe down or up, or Escape. Motion runs the enter, the exit and
 * the drag (springs keep the finger's speed); the stack glides when one goes.
 */
export function Toasts() {
  const toasts = useToastStore((s) => s.toasts);
  const dismiss = useToastStore((s) => s.dismiss);
  const pause = useToastStore((s) => s.pause);
  const resume = useToastStore((s) => s.resume);
  const inRouter = useInRouterContext();
  const region = useRef<HTMLDivElement>(null);
  // Messages are English keys; a known one shows in the app language (a
  // message with numbers or names was translated where it was made, with tr() from @/i18n).
  const tx = useT();

  // Dismissing the snackbar that holds focus removes the element, and with
  // it the blur that would have resumed the others' timers.
  const dismissFromInside = (id: number): void => {
    dismiss(id);
    resume();
  };

  // Escape dismisses the newest — unless a sheet or menu is open and the
  // key belongs to it.
  useEffect(() => {
    if (!toasts.length) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const inside = !!region.current?.contains(document.activeElement);
      if (!inside && document.querySelector('[aria-modal="true"], [role="menu"]')) return;
      dismissFromInside(toasts[toasts.length - 1].id);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- dismissFromInside only closes over stable store actions
  }, [toasts]);

  // The live region is ALWAYS in the DOM: a region that mounts together with
  // its first message is not announced by most screen readers. One polite
  // region for the stack — no per-toast role, which double-announced.
  // Newest at the bottom, nearest the thumb.
  return (
    <div
      ref={region}
      role="status"
      aria-live="polite"
      onPointerEnter={pause}
      onPointerLeave={resume}
      onFocus={pause}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) resume();
      }}
      className="vx-snackbar-region"
    >
      {inRouter && <NavigatorBridge />}
      <AnimatePresence initial={false}>
        {toasts.map((t) => (
          <Snack key={t.id} toast={t} label={tx(t.message)} actionLabel={t.action ? tx(t.action.label) : undefined} onDismiss={() => dismissFromInside(t.id)} />
        ))}
      </AnimatePresence>
    </div>
  );
}
