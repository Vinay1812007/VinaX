import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useHistoryStore } from '@/store/historyStore';
import { HISTORY_CAP } from '@/features/stats/listening';
import { KEYS } from '@/constants/storage-keys';
import { getLocal, setLocal } from '@/services/storage/local';
import { WaveIcon, XIcon } from '@/components/Icons';
import { showRecapCard } from './season';

/**
 * VinaX Recap's card on Home: only in season (1 Dec – 15 Jan), only with
 * enough plays in the year, and gone for that year once hidden. Utility
 * classes only, like the Flow card, so Home's stylesheet stays as it is; the
 * recap itself is a lazy page (/recap/<year>).
 */
export function RecapHomeCard() {
  const history = useHistoryStore((s) => s.entries);
  const [hidden, setHidden] = useState(() => getLocal<number | null>(KEYS.recapHidden, null));
  const year = showRecapCard({ now: Date.now(), history, dismissedYear: hidden, historyFull: history.length >= HISTORY_CAP - 10 });
  if (year === null) return null;
  const hide = () => {
    setLocal(KEYS.recapHidden, year);
    setHidden(year);
  };
  return (
    <section aria-label={`VinaX Recap ${year}`} className="relative my-6">
      <Link
        to={`/recap/${year}`}
        className="group flex items-center gap-4 p-4 pr-14 rounded-[var(--vx-radius-panel)] overflow-hidden bg-ink-850 border border-ember-500/40 hover:border-ember-500/80 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-ember-500"
        style={{ backgroundImage: 'radial-gradient(120% 160% at 0% 0%, rgb(var(--ember-500) / 0.28), transparent 60%), radial-gradient(100% 140% at 100% 100%, rgb(var(--tide-500) / 0.2), transparent 60%)' }}
      >
        <span aria-hidden className="grid place-items-center w-12 h-12 shrink-0 rounded-2xl bg-ember-500 text-[var(--vx-on-accent)]">
          <WaveIcon className="w-6 h-6" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-ink-100 font-bold text-[17px] leading-tight" style={{ fontFamily: 'var(--vx-font-display)' }}>
            Your VinaX Recap {year} is here
          </span>
          <span className="block text-ink-300 text-sm leading-snug mt-0.5">Your top songs, artists and listening habits of the year.</span>
        </span>
        <span className="hidden sm:inline-block shrink-0 rounded-full px-4 py-2 text-sm font-bold bg-ember-500 text-[var(--vx-on-accent)] group-hover:brightness-110">Open</span>
      </Link>
      <button
        type="button"
        onClick={hide}
        aria-label={`Hide the Recap ${year} card`}
        className="absolute top-2 right-2 grid place-items-center w-11 h-11 rounded-full text-ink-300 hover:text-ink-100 hover:bg-ink-700/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ember-500"
      >
        <XIcon className="w-5 h-5" />
      </button>
    </section>
  );
}
