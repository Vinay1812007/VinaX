import { Link } from 'react-router-dom';
import { MusicIcon } from '@/components/Icons';
import { useFeature } from '@/features/flags';
import { languageLabel } from '@/constants/languages';
import { useSettingsStore } from '@/store/settingsStore';
import { isPuzzleLanguage, outcomeOf, puzzleDay, TRIES } from './puzzle';
import { NEW_RECORD, streakOn, usePuzzleStore } from './store';

/** Home's way into the Daily Puzzle: today's number, how it went, and the streak worth keeping. */
export function PuzzleHomeCard() {
  const saved = usePuzzleStore((s) => s.language);
  const records = usePuzzleStore((s) => s.records);
  const pinned = useSettingsStore((s) => s.pinnedLanguages);
  const language = saved ?? pinned.find(isPuzzleLanguage) ?? 'hindi';
  const on = useFeature('puzzle');
  const day = puzzleDay();
  const r = records[language] ?? NEW_RECORD;
  const guesses = r.day === day ? r.guesses : [];
  const outcome = outcomeOf(guesses);
  const streak = streakOn(r, day);
  const line =
    outcome === 'won' ? `Solved in ${guesses.length} of ${TRIES}. A new song comes at midnight.`
    : outcome === 'lost' ? 'Not today. A new song comes at midnight.'
    : guesses.length ? `${TRIES - guesses.length} ${TRIES - guesses.length === 1 ? 'try' : 'tries'} left`
    : `Guess the ${languageLabel(language)} song from its first seconds`;
  if (!on) return null;
  return (
    <div className="vxh-daily">
      <Link to="/daily" className="vxh-card">
        <span className="vxh-card-art"><MusicIcon className="w-6 h-6" /></span>
        <span className="min-w-0 flex-1">
          <span className="vxh-card-label">Daily Puzzle #{day}{streak > 1 ? ` · ${streak} days in a row` : ''}</span>
          <span className="vxh-card-title">{outcome === 'playing' ? 'Guess today’s song' : 'Today’s puzzle'}</span>
          <span className="vxh-card-sub">{line}</span>
        </span>
      </Link>
    </div>
  );
}
