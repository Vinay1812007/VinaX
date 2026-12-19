/**
 * VinaX AI — one calm, centred state for whatever is not the conversation:
 * loading, empty, error, offline, a limit reached, VinaX AI switched off,
 * signed out (README.md (VinaX AI) "The page").
 */
import type { ReactNode } from 'react';
import { AiSparkIcon, AlertIcon, HourglassIcon, OfflineIcon, PowerOffIcon, SignInIcon } from '@/components/Icons';
import { useT } from '@/i18n';

export type StateKind = 'empty' | 'error' | 'offline' | 'limited' | 'off' | 'signed-out';

const ICON: Record<StateKind, (p: { className?: string }) => ReactNode> = {
  empty: AiSparkIcon, error: AlertIcon, offline: OfflineIcon, limited: HourglassIcon, off: PowerOffIcon, 'signed-out': SignInIcon,
};

export function StateView({ kind, title, body, action }: { kind: StateKind; title: string; body?: string; action?: ReactNode }): ReactNode {
  const Icon = ICON[kind];
  return (
    <div className="ax-state" role={kind === 'error' || kind === 'offline' ? 'alert' : 'status'}>
      <span className={`ax-state-icon is-${kind}`}><Icon className="ax-ico-lg" /></span>
      <h2 className="ax-state-title">{title}</h2>
      {body && <p className="ax-state-body">{body}</p>}
      {action && <div className="ax-state-action">{action}</div>}
    </div>
  );
}

/** A loading placeholder in the shape of what is coming: a conversation, a list, or a new chat. */
export function Skeleton({ shape }: { shape: 'chat' | 'list' | 'new' }): ReactNode {
  const t = useT();
  return (
    <div className={`ax-skel ax-skel-${shape}`} aria-busy="true" aria-live="polite">
      <span className="sr-only">{t('Loading')}</span>
      {shape === 'chat' && (
        <>
          <span className="ax-skel-bar is-user" />
          <span className="ax-skel-bar is-long" />
          <span className="ax-skel-bar is-mid" />
          <span className="ax-skel-bar is-short" />
        </>
      )}
      {shape === 'list' && Array.from({ length: 6 }, (_, i) => <span key={i} className="ax-skel-bar is-row" />)}
      {shape === 'new' && (
        <>
          <span className="ax-skel-bar is-title" />
          <span className="ax-skel-box" />
        </>
      )}
    </div>
  );
}
