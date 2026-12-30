import { lazy, Suspense, useState } from 'react';
import { UsersIcon } from '@/components/Icons';
import { Sheet } from '@/components/Sheet';
import { partyYear } from '@/features/together/season';
import { useT } from '@/i18n';
import { useTogether } from '@/services/together/session';
import { cn } from '@/utils/cn';

const TogetherPanel = lazy(() => import('@/features/together/TogetherPanel'));

/**
 * Listen Together beside Shuffle and Repeat. In the New Year season the word
 * under it turns every second between its name and "2027 party" (CSS; still
 * under reduced motion). A phone opens the room in a sheet; a computer has
 * the Together tab right there (`onWide`).
 */
export function TogetherButton({ onWide }: { onWide: () => void }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const live = useTogether((s) => s.mode !== 'idle');
  const unread = useTogether((s) => s.unread);
  const [year] = useState(partyYear);
  const name = t('Listen Together');
  const party = year ? t('{year} party', { year }) : null;
  return (
    <>
      <button
        type="button"
        className={cn('vx-ibtn vx-icon-btn vx-ibtn--lg vx-np-mode vx-np-together', live && 'is-live')}
        aria-label={[name, party, live && t('Live')].filter(Boolean).join(', ')}
        aria-haspopup="dialog"
        onClick={() => (window.innerWidth >= 1024 ? onWide() : setOpen(true))}
      >
        <span className="vx-np-together-icon">
          <UsersIcon className="w-6 h-6" />
          {live && (unread > 0 ? <span className="vx-np-tab-badge" aria-hidden>{unread > 9 ? '9+' : unread}</span> : <span className="vx-np-tab-live" aria-hidden />)}
        </span>
        <span className={cn('vx-np-tool-label', party && 'is-turning')} aria-hidden>
          {/* The first word again at the end, so the turn has no seam. */}
          {party ? <span className="vx-np-turn"><span>{name}</span><span>{party}</span><span>{name}</span></span> : name}
        </span>
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} label={name}>
        <Suspense fallback={<div className="min-h-[320px]" />}>
          <TogetherPanel inputId="vx-ltp-sheet-code" />
        </Suspense>
      </Sheet>
    </>
  );
}
