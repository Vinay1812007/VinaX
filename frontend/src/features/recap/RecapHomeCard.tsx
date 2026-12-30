import { useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { useHistoryStore } from '@/store/historyStore';
import { HISTORY_CAP } from '@/features/stats/listening';
import { KEYS } from '@/constants/storage-keys';
import { getLocal, setLocal } from '@/services/storage/local';
import { XIcon } from '@/components/Icons';
import { showRecapCard } from './season';

/** The recap's marigold screen in small (styles/pages/recap.css): each digit's paint, height, and which end it stands on. */
const DIGITS: ReadonlyArray<readonly [color: string, stretch: number, from: 'bottom' | 'top']> = [
  ['rgb(30 12 56)', 1.7, 'bottom'],
  ['rgb(190 10 84)', 2.15, 'top'],
  ['rgb(62 44 190)', 1.45, 'bottom'],
  ['rgb(0 88 94)', 1.95, 'top'],
];
const DIGIT_BOX = 32;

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
  const digit = ([color, stretch, from]: (typeof DIGITS)[number]): CSSProperties => ({
    color,
    fontSize: 45,
    lineHeight: `${DIGIT_BOX}px`,
    transform: `scaleY(${stretch})`,
    transformOrigin: from,
    alignSelf: from === 'top' ? 'flex-start' : 'flex-end',
  });
  return (
    <section aria-label={`VinaX Recap ${year}`} className="relative my-6">
      <Link
        to={`/recap/${year}`}
        className="group flex items-center gap-5 p-5 pr-14 rounded-[var(--vx-radius-panel)] overflow-hidden focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember-500"
        style={{ background: 'rgb(255 182 30)', color: 'rgb(30 12 56)' }}
      >
        <span aria-hidden className="flex shrink-0 font-black tracking-tighter" style={{ height: DIGIT_BOX * 2.15 }}>
          {[...String(year)].map((d, i) => <span key={i} style={digit(DIGITS[i])}>{d}</span>)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-black text-xl leading-tight tracking-tight">Your VinaX Recap {year} is here</span>
          <span className="block text-sm font-semibold leading-snug mt-1">Your year in music, with your own songs playing.</span>
        </span>
      </Link>
      <button
        type="button"
        onClick={hide}
        aria-label={`Hide the Recap ${year} card`}
        className="absolute top-2 right-2 grid place-items-center w-11 h-11 rounded-full focus-visible:outline focus-visible:outline-2"
        style={{ color: 'rgb(30 12 56)' }}
      >
        <XIcon className="w-5 h-5" />
      </button>
    </section>
  );
}
