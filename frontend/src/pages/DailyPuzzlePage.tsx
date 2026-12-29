import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { usePageTitle } from '@/hooks/usePageTitle';
import { pageSeo } from '@/seo';
import { languageLabel } from '@/constants/languages';
import { PlayIcon, SearchIcon, ShareIcon, XIcon } from '@/components/Icons';
import { Chip } from '@/components/Chip';
import { useClip } from '@/features/daily/useClip';
import { NEW_RECORD, streakOn, triesOn, usePuzzleStore } from '@/features/daily/store';
import { FriendScores } from '@/features/daily/FriendScores';
import { PastPuzzles } from '@/features/daily/PastPuzzles';
import {
  CLIPS, PUZZLE_LANGUAGES, TRIES, cluesFor, isPuzzleLanguage, judge, loadPool, msToNextPuzzle, outcomeOf, puzzleDay, shareText as wordsToShare, songForDay, suggest,
  type Guess, type Mark, type PuzzleLanguage, type PuzzleSong,
} from '@/features/daily/puzzle';
import { canShareText, copyText, shareText } from '@/features/library/collectionText';
import { usePlayerStore } from '@/store/playerStore';
import { useSettingsStore } from '@/store/settingsStore';
import { toast } from '@/store/toastStore';
import { bestImage, FALLBACK_ART } from '@/utils/images';
import { songPath } from '@/utils/slug';
import '@/styles/pages/library.css';
import '@/styles/pages/daily.css';

const onPhone = (): boolean => window.matchMedia('(pointer: coarse)').matches;

const MARK_WORDS: Record<Mark, string> = { right: 'Correct', film: 'Same film or album', artist: 'Same singer or composer', wrong: 'Not this one', skipped: 'Skipped' };

/** Today's number, moving on by itself at midnight while the page is open. */
function useDay(): number {
  const [day, setDay] = useState(() => puzzleDay());
  useEffect(() => {
    const check = (): void => setDay(puzzleDay());
    const t = window.setInterval(check, 30_000);
    document.addEventListener('visibilitychange', check);
    return () => {
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);
  return day;
}

/** Daily Puzzle: guess the song of the day from its first seconds (features/daily). */
export default function DailyPuzzlePage() {
  usePageTitle('Daily Puzzle', pageSeo('/daily')?.title);
  const [params, setParams] = useSearchParams();
  const saved = usePuzzleStore((s) => s.language);
  const pinned = useSettingsStore((s) => s.pinnedLanguages);
  const asked = params.get('lang');
  const language: PuzzleLanguage = isPuzzleLanguage(asked) ? asked : saved ?? pinned.find(isPuzzleLanguage) ?? 'hindi';
  const today = useDay();
  // ?day=3 opens a day gone by; anything else is today.
  const wanted = Number(params.get('day'));
  const day = Number.isInteger(wanted) && wanted >= 1 && wanted < today ? wanted : today;
  const [pool, setPool] = useState<{ language: PuzzleLanguage; songs: PuzzleSong[] } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    setFailed(false);
    loadPool(language).then((songs) => live && setPool({ language, songs })).catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [language]);
  const songs = pool?.language === language ? pool.songs : null;
  const go = (l: PuzzleLanguage, d: number): void => setParams({ lang: l, ...(d < today ? { day: String(d) } : {}) }, { replace: true });
  const pick = (l: PuzzleLanguage): void => {
    usePuzzleStore.getState().setLanguage(l);
    go(l, day);
  };

  return (
    <div className="vx-daily">
      <header className="vx-daily-head">
        <p className="vx-daily-kicker">Puzzle #{day}</p>
        <h1>Daily Puzzle</h1>
        <p className="vx-daily-intro">{day < today ? 'An earlier puzzle, just for fun: it does not change your streak.' : 'Guess the song from its first seconds. Six tries, and everyone gets the same song today.'}</p>
        {day < today && <button type="button" className="vx-quiet-btn" onClick={() => go(language, today)}>Back to today’s puzzle</button>}
      </header>
      <div className="vx-daily-langs" role="group" aria-label="Puzzle language">
        {PUZZLE_LANGUAGES.map((l) => <Chip key={l} active={l === language} onClick={() => pick(l)}>{languageLabel(l)}</Chip>)}
      </div>
      {songs ? (
        <>
          <Board key={`${language}-${day}`} language={language} day={day} today={day === today} pool={songs} />
          <PastPuzzles language={language} today={today} day={day} onPick={(d) => { go(language, d); window.scrollTo({ top: 0 }); }} />
        </>
      ) : failed ? (
        <p className="vx-daily-note" role="alert">The puzzle did not load. Check your connection and open this page again.</p>
      ) : (
        <div className="vx-daily-wait" aria-busy="true" />
      )}
    </div>
  );
}

function Board({ language, day, today, pool }: { language: PuzzleLanguage; day: number; today: boolean; pool: PuzzleSong[] }) {
  const guesses = usePuzzleStore((s) => triesOn(s, language, day));
  const answer = useMemo(() => songForDay(pool, day), [pool, day]);
  const byId = useMemo(() => new Map(pool.map((s) => [s.id, s])), [pool]);
  const outcome = outcomeOf(guesses);
  const over = outcome !== 'playing';
  const clip = useClip(answer);
  const seconds = CLIPS[Math.min(guesses.length, TRIES - 1)];
  const clues = over ? [] : cluesFor(answer, guesses.length);

  const take = (song: PuzzleSong | null): void => {
    clip.stop();
    const g: Guess = { id: song?.id ?? null, mark: judge(song, answer) };
    if (!today) return usePuzzleStore.getState().guessPast(language, day, g);
    usePuzzleStore.getState().guess(language, day, g);
  };

  return (
    <>
      <ol className="vx-daily-tries" aria-label="Your tries">
        {CLIPS.slice(0, over ? guesses.length : TRIES).map((_, i) => {
          const g: Guess | undefined = guesses[i];
          const song = g?.id ? byId.get(g.id) : null;
          return (
            <li key={i} data-mark={g?.mark ?? (i === guesses.length && !over ? 'now' : 'empty')}>
              {g ? (
                <>
                  <span className="vx-daily-try">{song ? song.title : 'Skipped'}{song?.film && <small> · {song.film}</small>}</span>
                  <span className="vx-daily-mark">{g.mark === 'skipped' ? '' : MARK_WORDS[g.mark]}</span>
                </>
              ) : (
                <span className="sr-only">Try {i + 1}, not used</span>
              )}
            </li>
          );
        })}
      </ol>

      {over ? (
        <Result language={language} day={day} today={today} guesses={guesses} answer={answer} song={clip.song} won={outcome === 'won'} />
      ) : (
        <>
          {clues.length > 0 && <ul className="vx-daily-clues" aria-label="Clues">{clues.map((c) => <li key={c}>{c}</li>)}</ul>}
          <Player clip={clip} seconds={seconds} />
          <GuessBox pool={pool} used={guesses} onGuess={take} onSkip={() => take(null)} next={CLIPS[guesses.length + 1]} seconds={seconds} />
        </>
      )}
      <p className="sr-only" role="status">{guesses.length ? `Try ${guesses.length}: ${MARK_WORDS[guesses[guesses.length - 1].mark]}.` : ''}</p>
    </>
  );
}
/** Play, and a bar of the whole 30 seconds with a line where each try ends. */
function Player({ clip, seconds }: { clip: ReturnType<typeof useClip>; seconds: number }) {
  const whole = CLIPS[TRIES - 1];
  if (clip.state === 'error') {
    return (
      <div className="vx-daily-player" role="alert">
        <p className="vx-daily-note">The song did not load.</p>
        <button type="button" className="vx-quiet-btn" onClick={clip.retry}>Try again</button>
      </div>
    );
  }
  const playing = clip.state === 'playing';
  return (
    <div className="vx-daily-player">
      <div className="vx-daily-bar" aria-hidden>
        <i className="is-open" style={{ transform: `scaleX(${seconds / whole})` }} />
        <i className="is-heard" style={{ transform: `scaleX(${clip.at / whole})` }} />
        {CLIPS.slice(0, -1).map((c) => <b key={c} style={{ left: `${(c / whole) * 100}%` }} />)}
      </div>
      <button type="button" className="vx-play-fab is-lg" disabled={clip.state === 'loading'} onClick={() => (playing ? clip.stop() : clip.play(seconds))} aria-label={playing ? 'Stop' : `Play the first ${seconds} seconds`}>
        {playing ? <span className="vx-daily-stop" aria-hidden /> : <PlayIcon />}
      </button>
      <p className="vx-daily-note" aria-hidden>{clip.state === 'loading' ? 'Loading the song…' : `First ${seconds} seconds`}</p>
    </div>
  );
}

function GuessBox({ pool, used, onGuess, onSkip, seconds, next }: { pool: PuzzleSong[]; used: Guess[]; onGuess: (s: PuzzleSong) => void; onSkip: () => void; seconds: number; next: number | undefined }) {
  const [text, setText] = useState('');
  const [at, setAt] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const tried = useMemo(() => new Set(used.map((g) => g.id)), [used]);
  const options = useMemo(() => suggest(pool.filter((s) => !tried.has(s.id)), text), [pool, tried, text]);
  const choose = (s: PuzzleSong): void => {
    setText('');
    setAt(0);
    onGuess(s);
    // A phone's keyboard goes away, so the longer clip can be played; a computer stays ready to type.
    if (onPhone()) input.current?.blur();
    else input.current?.focus({ preventScroll: true });
  };
  const onKey = (e: React.KeyboardEvent): void => {
    if (!options.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setAt((n) => (n + (e.key === 'ArrowDown' ? 1 : options.length - 1)) % options.length);
    } else if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
      e.preventDefault();
      choose(options[at] ?? options[0]);
    }
  };
  return (
    <div className="vx-daily-guess">
      <label htmlFor={`${listId}-in`} className="sr-only">Which song is it?</label>
      <span className="vx-lfield">
        <SearchIcon />
        <input
          ref={input}
          id={`${listId}-in`}
          type="text"
          role="combobox"
          aria-expanded={options.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={options.length ? `${listId}-${at}` : undefined}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setAt(0);
          }}
          onKeyDown={onKey}
          onFocus={(e) => {
            // The keyboard covers half the page: the box goes to the top, its songs fit under it.
            const box = e.currentTarget.closest('.vx-daily-guess');
            if (onPhone()) window.setTimeout(() => box?.scrollIntoView({ block: 'start' }), 250);
          }}
          placeholder="Song, film or artist"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          maxLength={60}
        />
        {text && (
          <button type="button" onClick={() => setText('')} aria-label="Clear" className="vx-lfield-clear"><XIcon className="w-4 h-4" /></button>
        )}
      </span>
      <ul id={listId} role="listbox" aria-label="Songs" className="vx-daily-options" hidden={!options.length}>
        {options.map((s, i) => (
          <li key={s.id} id={`${listId}-${i}`} role="option" aria-selected={i === at} onPointerDown={(e) => e.preventDefault()} onClick={() => choose(s)}>
            <span>{s.title}</span>
            <small>{[s.film, s.artists[0]].filter(Boolean).join(' · ')}</small>
          </li>
        ))}
      </ul>
      {text.trim() !== '' && !options.length && <p className="vx-daily-note">No song like that in the puzzle. Try part of the name.</p>}
      <button type="button" className="vx-quiet-btn vx-daily-skip" onClick={onSkip}>{next ? `Skip (hear ${next - seconds} more seconds)` : 'Give up'}</button>
    </div>
  );
}

function clock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((n) => String(n).padStart(2, '0')).join(':');
}
function NextIn() {
  const [left, setLeft] = useState(() => msToNextPuzzle());
  useEffect(() => {
    const t = window.setInterval(() => setLeft(msToNextPuzzle()), 1000);
    return () => window.clearInterval(t);
  }, []);
  return <p className="vx-daily-next">Next puzzle in <b>{clock(left)}</b></p>;
}

function Result({ language, day, today, guesses, answer, song, won }: { language: PuzzleLanguage; day: number; today: boolean; guesses: Guess[]; answer: PuzzleSong; song: ReturnType<typeof useClip>['song']; won: boolean }) {
  const record = usePuzzleStore((s) => s.records[language]) ?? NEW_RECORD;
  const streak = streakOn(record, day);
  const most = Math.max(1, ...record.spread);
  const share = async (): Promise<void> => {
    const text = wordsToShare({ day, label: languageLabel(language), language, guesses, streak: today ? streak : 0 });
    // A phone has a share sheet with WhatsApp in it; at a computer the text goes to the clipboard, ready to paste.
    if (canShareText() && onPhone()) {
      await shareText(`VinaX Daily Puzzle #${day}`, text);
      return;
    }
    toast((await copyText(text)) ? 'Result copied. Paste it anywhere.' : 'Could not copy the result');
  };
  return (
    <section className="vx-daily-result" aria-label="Result">
      <h2>{won ? (guesses.length === 1 ? 'First try!' : `Solved in ${guesses.length}`) : today ? 'Today’s song was' : 'The song was'}</h2>
      <div className="vx-daily-answer">
        <img src={song ? bestImage(song.images, 300) : FALLBACK_ART} onError={(e) => { e.currentTarget.src = FALLBACK_ART; }} alt="" width={96} height={96} />
        <div className="min-w-0">
          <p className="vx-daily-title">{song ? <Link to={songPath(song)}>{answer.title}</Link> : answer.title}</p>
          <p className="vx-daily-sub">{answer.film}</p>
          <p className="vx-daily-sub">{answer.artists.join(', ')}</p>
        </div>
      </div>
      <div className="vx-daily-actions">
        <button type="button" className="btn-primary vx-daily-share" onClick={() => void share()}><ShareIcon className="w-5 h-5" /> Share result</button>
        <button type="button" className="vx-quiet-btn" disabled={!song} onClick={() => song && usePlayerStore.getState().playQueue([song], 0, { from: null })}><PlayIcon className="w-4 h-4" /> Play the full song</button>
      </div>
      {today && <FriendScores language={language} day={day} guesses={guesses} />}
      {today && <>
      <dl className="vx-daily-stats">
        <div><dt>Played</dt><dd>{record.played}</dd></div>
        <div><dt>Won</dt><dd>{record.played ? Math.round((record.won / record.played) * 100) : 0}%</dd></div>
        <div><dt>Streak</dt><dd>{streak}</dd></div>
        <div><dt>Best</dt><dd>{record.best}</dd></div>
      </dl>
      <ol className="vx-daily-spread" aria-label="Wins by number of tries">
        {record.spread.map((n, i) => (
          <li key={i} data-now={won && i === guesses.length - 1 ? '' : undefined}>
            <span>{i + 1}</span>
            <i style={{ width: `${Math.max(7, (n / most) * 100)}%` }}>{n}</i>
          </li>
        ))}
      </ol>
      <NextIn />
      </>}
    </section>
  );
}
