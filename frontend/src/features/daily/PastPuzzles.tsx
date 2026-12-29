import { useState } from 'react';
import { usePuzzleStore, triesOn } from './store';
import { TRIES, dateOfPuzzle, outcomeOf, type PuzzleLanguage } from './puzzle';

const PAGE = 14;

/** The days gone by, newest first: solved ones say in how many tries. */
export function PastPuzzles({ language, today, day, onPick }: { language: PuzzleLanguage; today: number; day: number; onPick: (day: number) => void }) {
  const records = usePuzzleStore((s) => s.records);
  const past = usePuzzleStore((s) => s.past);
  const [shown, setShown] = useState(PAGE);
  const count = today - 1;
  if (count < 1) return null;
  return (
    <section className="vx-daily-past" aria-labelledby="vx-daily-past">
      <h2 id="vx-daily-past">Earlier puzzles</h2>
      <ul>
        {Array.from({ length: Math.min(count, shown) }, (_, i) => today - 1 - i).map((d) => {
          const tries = triesOn({ records, past }, language, d);
          const outcome = tries.length ? outcomeOf(tries) : null;
          const words = outcome === 'won' ? `${tries.length}/${TRIES}` : outcome === 'lost' ? `X/${TRIES}` : outcome === 'playing' ? 'Not finished' : 'Play';
          return (
            <li key={d}>
              <button type="button" onClick={() => onPick(d)} aria-current={d === day ? 'true' : undefined} data-outcome={outcome ?? undefined}>
                <b>#{d}</b>
                <span>{dateOfPuzzle(d).toLocaleDateString([], { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' })}</span>
                <small>{words}</small>
              </button>
            </li>
          );
        })}
      </ul>
      {count > shown && <button type="button" className="vx-quiet-btn" onClick={() => setShown((n) => n + PAGE * 2)}>Show more</button>}
    </section>
  );
}
