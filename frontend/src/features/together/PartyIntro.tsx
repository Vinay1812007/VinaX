import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import * as m from 'motion/react-m';
import { useDismissOnBack } from '@/hooks/useDismissOnBack';
import { useFocusTrap } from '@/hooks/useFocusTrap';
import { useT } from '@/i18n';
import { fade } from '@/motion/presets';
import { useReducedMotionPref } from '@/motion/useReducedMotionPref';
import { useTogether } from '@/services/together/session';
import { usePlayerStore } from '@/store/playerStore';
import { toast } from '@/store/toastStore';
import { runPartyScene } from './partyScene';
import '@/styles/pages/partyintro.css';

const order = (i: number): CSSProperties => ({ '--i': i }) as CSSProperties;

/**
 * Listen Together, introduced for the New Year: four phones find each other
 * and become the year, all beating together (partyScene.ts), with the tagline
 * and the two ways in under them. "Start the party" makes the room at once,
 * so the next thing on screen is the QR to share.
 */
export default function PartyIntro({ year, onClose }: { year: number; onClose: () => void }) {
  const t = useT();
  const navigate = useNavigate();
  const still = useReducedMotionPref();
  const root = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [starting, setStarting] = useState(false);
  useFocusTrap(root, true, onClose);
  useDismissOnBack(true, onClose);
  // It opens by itself: the dialog takes focus, not a button, so no ring greets a thumb. Tab goes to the first button.
  useEffect(() => root.current?.focus({ preventScroll: true }), []);

  useEffect(() => (stage.current ? runPartyScene(stage.current, String(year), still) : undefined), [year, still]);

  const go = (to: string) => {
    onClose();
    navigate(to);
  };
  const start = async (): Promise<void> => {
    if (useTogether.getState().mode !== 'idle') return go('/together');
    setStarting(true);
    const s = usePlayerStore.getState();
    const engine = await import('./engine').catch(() => null);
    const r = await engine?.startHosting(s.queue[s.index] ?? null);
    if (r?.ok) engine?.setRoom({ vibe: 'festival' });
    else toast(r?.message ?? t('Couldn’t start a session — check your connection and try again.'));
    go(r?.ok ? '/together#share' : '/together');
  };

  return createPortal(
    <m.div
      ref={root}
      className="vx-party"
      data-vx-overlay
      role="dialog"
      tabIndex={-1}
      aria-modal="true"
      aria-labelledby="vx-party-title"
      aria-describedby="vx-party-text"
      variants={fade}
      initial={still ? false : 'hidden'}
      animate="shown"
      exit={still ? undefined : 'gone'}
    >
      <div ref={stage} className="vx-party-stage" aria-hidden />
      <div className="vx-party-copy">
        <p className="vx-party-name" style={order(0)}>{t('Listen Together')}</p>
        <h2 id="vx-party-title" className="vx-party-title" style={order(1)}>{t('Vibe the new year with VinaX')}</h2>
        <p id="vx-party-text" className="vx-party-text" style={order(2)}>
          {t('No music speaker? Don’t worry. Create a room, share the QR with your friends, and every phone plays the same song at the same second.')}
        </p>
        <div className="vx-party-go" style={order(3)}>
          <button type="button" className="vx-party-start" disabled={starting} onClick={() => void start()}>
            {starting ? t('Starting…') : t('Start the {year} party', { year })}
          </button>
          <button type="button" className="vx-party-join" disabled={starting} onClick={() => go('/together#join')}>{t('Join a room')}</button>
        </div>
        <button type="button" className="vx-party-later" style={order(4)} onClick={onClose}>{t('Maybe later')}</button>
      </div>
    </m.div>,
    document.body,
  );
}
