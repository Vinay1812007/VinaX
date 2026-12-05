import type { ReactNode } from 'react';
import { OfflineIcon, WaveIcon } from './Icons';
import { useT } from '@/i18n';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import '@/styles/ui.css';

/**
 * The state pattern every data surface uses (ui.css `.vx-state*`): an icon
 * in a quiet accent-washed badge, a title in the display face, one muted
 * line and at most one action, centred in the space it is given. Four kinds:
 * empty, error, offline (an error while the device has no connection says
 * so instead of blaming the servers) and the inline row for one failed
 * section. Loading is the matching skeleton (Skeletons.tsx).
 */
function StateView({ icon, title, message, action, kind }: { icon?: ReactNode; title: string; message: string; action?: ReactNode; kind: 'empty' | 'error' | 'offline' }) {
  return (
    <div className="vx-state" data-kind={kind}>
      <div className="vx-state-body">
        <span className="vx-state-badge" aria-hidden>
          {icon ?? <WaveIcon />}
        </span>
        <p className="vx-state-title">{title}</p>
        <p className="vx-state-text">{message}</p>
        {action && <div className="vx-state-action">{action}</div>}
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  message,
  action,
  icon,
}: {
  title: string;
  message: string;
  action?: ReactNode;
  /** Optional context illustration — defaults to the neutral wave. */
  icon?: ReactNode;
}) {
  // Pages pass English; a title or line the dictionary knows shows in the app language.
  const t = useT();
  return <StateView kind="empty" icon={icon} title={t(title)} message={t(message)} action={action} />;
}

function RetryButton({ retry }: { retry: () => void }) {
  const t = useT();
  return (
    <button type="button" onClick={retry} className="vx-btn vx-btn--primary">
      {t('Retry')}
    </button>
  );
}

/** The device has no connection: what still works, and a retry. */
export function OfflineState({ retry, message }: { retry?: () => void; message?: string }) {
  const t = useT();
  return (
    <StateView
      kind="offline"
      icon={<OfflineIcon />}
      title={t('You’re offline')}
      message={t(message ?? 'Your downloads and library still work. Connect to load this.')}
      action={retry ? <RetryButton retry={retry} /> : undefined}
    />
  );
}

export function ErrorState({
  retry,
  message,
  title,
  icon,
}: {
  retry?: () => void;
  message?: string;
  /** Optional heading override — defaults to the servers-unreachable copy. */
  title?: string;
  icon?: ReactNode;
}) {
  const t = useT();
  const online = useOnlineStatus();
  // No connection is not a server problem: say what is really wrong.
  if (!online && !title) return <OfflineState retry={retry} />;
  return (
    <StateView
      kind="error"
      icon={icon}
      title={t(title ?? 'Couldn’t reach the music servers')}
      message={t(message ?? 'Check your connection and try again.')}
      action={retry ? <RetryButton retry={retry} /> : undefined}
    />
  );
}

/**
 * One SECTION of a page failed (a shelf, a list) while the rest of the page is
 * fine — a quiet row with a retry instead of the full-page ErrorState, which
 * would stack once per shelf. `label` names what is missing.
 */
export function InlineError({ label, retry }: { label?: string; retry: () => void }) {
  const t = useT();
  return (
    <div role="alert" className="vx-state-inline">
      <span className="min-w-0">{label ? t('Couldn’t load {what}.', { what: t(label) }) : t('Couldn’t load this section.')}</span>
      <button type="button" onClick={retry} className="vx-btn vx-btn--ghost vx-btn--sm">
        {t('Retry')}
      </button>
    </div>
  );
}
