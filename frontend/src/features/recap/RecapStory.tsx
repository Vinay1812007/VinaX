import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useMotionValue } from 'motion/react';
import { reducedMotion } from '@/utils/motion';
import { cn } from '@/utils/cn';
import { ChevronRightIcon, PauseIcon, PlayIcon, PlusIcon, ShareIcon, XIcon, RefreshIcon } from '@/components/Icons';
import { ScrollMorphHero } from '@/components/ui/scroll-morph-hero';
import { recapCovers } from './covers';
import { Enter } from './Enter';
import { buildSlides, plural, type Slide } from './slides';
import { Avatar, Shapes } from './visuals';
import type { YearRecap } from './recap';

/**
 * VinaX Recap as a story: one idea per screen. It moves on by itself
 * (SLIDE_MS a screen), and a tap on the right or left goes forward or back,
 * as do the arrow keys. Holding a finger down, the Pause button or Space
 * pauses it; it also waits while the tab is hidden. With reduced motion on it
 * never moves by itself and the bars do not run. The last screen is the
 * summary, with Share and Play my top songs.
 *
 * It opens on the year's covers (ScrollMorphHero): they close into a ring
 * round the year, then open into an arc and turn. The screen's own clock
 * plays it, so Pause and a held finger stop it too; a wheel or a drag takes
 * it over, and the clock waits until the last cover or Resume.
 *
 * Every screen has its own entrance (slides.tsx, Enter) and two layouts, in
 * CSS: stacked edge to edge on phones and tablets, a wide two-column stage
 * with arrows at its sides on computers.
 */
export const SLIDE_MS = 7000;
/** The opening has more to show than a screen of words. */
export const INTRO_MS = 12_000;
/** What is left of it once the covers were scrolled to the end by hand. */
const INTRO_TAIL_MS = 4000;
const HOLD_MS = 220;

const fmt = (n: number): string => n.toLocaleString();

export interface RecapStoryProps {
  recap: YearRecap;
  /** The year is still running: the copy says "so far". */
  soFar: boolean;
  /** How far back the record reaches, when not to 1 January. */
  note: string | null;
  onClose: () => void;
  onPlay: () => void;
  onShare: () => Promise<void>;
  /** 1.35.9 — keep the top songs as a playlist (YouTube Music Recap's "Save"). */
  onSave: () => void;
}

export function RecapStory(props: RecapStoryProps) {
  const { recap: r, onClose, onPlay, onShare, onSave, soFar, note } = props;
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [holding, setHolding] = useState(false);
  /** The opening was moved by hand: the clock waits. */
  const [scrubbed, setScrubbed] = useState(false);
  const [hidden, setHidden] = useState(() => typeof document !== 'undefined' && document.visibilityState === 'hidden');
  const [sharing, setSharing] = useState(false);
  const [reduced] = useState(reducedMotion);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const fillRef = useRef<HTMLSpanElement | null>(null);
  /** This screen's clock, 0 → 1: the opening, and whatever keeps moving on the others. */
  const playhead = useMotionValue(0);
  const elapsed = useRef(0);
  const holdTimer = useRef<number | null>(null);
  const held = useRef(false);

  const jump = useCallback((to: number) => {
    setScrubbed(false);
    // Before the next screen is drawn: it starts from the clock it finds.
    playhead.set(0);
    elapsed.current = 0;
    setIndex(to);
  }, [playhead]);

  const share = useCallback(async () => {
    setSharing(true);
    try {
      await onShare();
    } finally {
      setSharing(false);
    }
  }, [onShare]);

  const covers = useMemo(() => recapCovers(r.topSongs), [r.topSongs]);
  const middle = useMemo(() => buildSlides(r, covers, playhead), [r, covers, playhead]);
  const lead = r.topArtists[0];
  // 1.35.9 — the summary is a card like Wrapped's: the top artist's picture,
  // two numbered columns, the minutes and the top language, in one bold colour.
  const summary: Slide = {
    id: 'summary',
    label: `Your ${r.year} at a glance`,
    palette: 'night',
    copy: (
      <>
        <Enter as="p" className="vxr-over">VinaX Recap {r.year}{soFar ? ' · so far' : ''}</Enter>
        <Enter as="h2" className="vxr-title" slot={1}>Your {r.year} at a glance</Enter>
      </>
    ),
    visual: (
      <Enter className="vxr-summary" move="pop" slot={2}>
        <div className="vxr-summary-head">
          {lead && <Avatar artist={lead} lg />}
          <span className="vxr-summary-brand" aria-hidden>
            <span>VinaX</span>
            <span>Recap</span>
            <span>{r.year}</span>
          </span>
        </div>
        <div className="vxr-summary-cols">
          <section aria-label="Top artists">
            <h3>Top artists</h3>
            <ol>{r.topArtists.slice(0, 5).map((a, i) => <Enter as="li" key={a.name} move="fly" slot={3 + i * 0.5}>{a.name}</Enter>)}</ol>
          </section>
          <section aria-label="Top songs">
            <h3>Top songs</h3>
            <ol>{r.topSongs.slice(0, 5).map((t, i) => <Enter as="li" key={t.song.id} move="fly" slot={4 + i * 0.5}>{t.song.title}</Enter>)}</ol>
          </section>
        </div>
        <dl className="vxr-summary-tiles">
          <Enter move="pop" slot={7}><dt>{r.estimated ? 'Minutes (about)' : 'Minutes listened'}</dt><dd>{fmt(r.minutes)}</dd></Enter>
          <Enter move="pop" slot={8}><dt>Top language</dt><dd>{r.languages[0]?.label ?? '—'}</dd></Enter>
          <Enter move="pop" slot={9}><dt>Listener type</dt><dd>{r.listenerType.title.replace(/^The /, '')}</dd></Enter>
        </dl>
        <p className="vxr-summary-foot" aria-hidden>vinaxmusic.online</p>
      </Enter>
    ),
    more: (
      <Enter className="vxr-actions" slot={3}>
        <button type="button" className="vxr-btn is-primary" onClick={onPlay}>
          <PlayIcon className="w-5 h-5" /> Play my top songs
        </button>
        <button type="button" className="vxr-btn" onClick={() => void share()} disabled={sharing} aria-busy={sharing}>
          <ShareIcon className="w-5 h-5" /> {sharing ? 'Making your picture…' : 'Share'}
        </button>
        <button type="button" className="vxr-btn" onClick={onSave}>
          <PlusIcon className="w-5 h-5" /> Save as playlist
        </button>
        <button type="button" className="vxr-btn is-quiet" onClick={() => jump(0)}>
          <RefreshIcon className="w-5 h-5" /> Watch again
        </button>
      </Enter>
    ),
  };
  // The opening is drawn below: it takes the taps and the wheel as well.
  const slides: Slide[] = [{ id: 'intro', label: `VinaX Recap ${r.year}`, palette: 'night' }, ...middle, summary];
  const last = slides.length - 1;
  const current = slides[Math.min(index, last)];

  const go = useCallback((step: number) => {
    const to = Math.max(0, Math.min(last, index + step));
    if (to !== index) jump(to);
  }, [index, jump, last]);
  const togglePause = useCallback(() => {
    setPaused(!(paused || scrubbed));
    setScrubbed(false);
  }, [paused, scrubbed]);
  const onScrub = useCallback((atEnd: boolean) => {
    if (atEnd) elapsed.current = Math.max(elapsed.current, INTRO_MS - INTRO_TAIL_MS);
    setScrubbed(!atEnd);
  }, []);

  // Each screen starts its bar from empty.
  useEffect(() => {
    if (fillRef.current) fillRef.current.style.transform = `scaleX(${reduced ? 1 : 0})`;
  }, [index, reduced]);

  useEffect(() => {
    const onVis = () => setHidden(document.visibilityState === 'hidden');
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  const onIntro = current.id === 'intro';
  const running = !paused && !holding && !scrubbed && !hidden && !reduced && index < last;
  useEffect(() => {
    if (!running) return;
    let raf = 0;
    let prev: number | null = null;
    const tick = (now: number) => {
      // A long gap (a frozen tab) counts as one frame, not as the whole gap.
      elapsed.current += prev === null ? 0 : Math.min(now - prev, 100);
      prev = now;
      const p = Math.min(1, elapsed.current / (onIntro ? INTRO_MS : SLIDE_MS));
      playhead.set(p);
      if (fillRef.current) fillRef.current.style.transform = `scaleX(${p})`;
      if (p >= 1) {
        go(1);
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [running, index, go, onIntro, playhead]);

  // Keys anywhere while the recap is open (it is a full-screen dialog).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown') go(1);
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') go(-1);
      else if (e.key === 'Home') jump(0);
      else if (e.key === 'End') jump(last);
      else if (e.key === ' ' && !t?.closest?.('button, a')) togglePause();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, jump, last, togglePause]);

  // Hold to pause: a press that lasts HOLD_MS pauses until it lifts, and is not a tap.
  const pressStart = () => {
    held.current = false;
    if (holdTimer.current) window.clearTimeout(holdTimer.current);
    holdTimer.current = window.setTimeout(() => {
      held.current = true;
      setHolding(true);
    }, HOLD_MS);
  };
  const pressEnd = () => {
    if (holdTimer.current) window.clearTimeout(holdTimer.current);
    holdTimer.current = null;
    setHolding(false);
  };
  useEffect(() => () => { if (holdTimer.current) window.clearTimeout(holdTimer.current); }, []);
  const tap = (step: number) => {
    if (held.current) {
      held.current = false;
      return;
    }
    go(step);
  };
  const press = { onPointerDown: pressStart, onPointerUp: pressEnd, onPointerCancel: pressEnd, onPointerLeave: pressEnd, onContextMenu: (e: React.MouseEvent) => e.preventDefault() };
  const isPaused = paused || holding || scrubbed;

  const intro = onIntro && (
    <>
      <ScrollMorphHero
        className="vxr-hero"
        cards={covers}
        playhead={playhead}
        scrollArea={stageRef}
        onScrub={onScrub}
        still={reduced}
        center={
          <>
            <div className="vxr-ring-text">
              <p className="vxr-over">VinaX Recap</p>
              <h2 className="vxr-year">{r.year}</h2>
              <p className="vxr-lede">{soFar ? 'Your year in music so far.' : 'Your year in music.'}</p>
            </div>
            {/* Leaves with the words in the ring: the arc needs the room. */}
            <div className="vxr-intro-foot">
              {note && <p className="vxr-note">{note}</p>}
              <p className="vxr-hint" aria-hidden>
                {!reduced && 'Scroll to explore, '}
                <span className="vxr-touch-only">{reduced ? 'Tap' : 'tap'}</span><span className="vxr-wide-only">{reduced ? 'Click' : 'click'}</span> to continue
              </p>
            </div>
          </>
        }
        caption={
          <div className="vxr-arc-text">
            <p className="vxr-over">Your year in covers</p>
            <p className="vxr-title">{plural(r.uniqueSongs, 'different song')}</p>
            <p className="vxr-lede">Here are the ones you played most.</p>
          </div>
        }
        // A mouse over a cover is over the hero, not the tap zone below it.
        onClick={() => tap(1)}
        {...press}
      />
    </>
  );

  return (
    <div ref={stageRef} className="vxr-stage" data-palette={current.palette}>
      <div className="vxr-top">
        <div className="vxr-progress" aria-hidden>
          {slides.map((s, i) => (
            <span key={s.id} className="vxr-progress-track">
              <span
                ref={i === index ? fillRef : undefined}
                className="vxr-progress-fill"
                style={{ transform: `scaleX(${i < index || (i === index && reduced) ? 1 : 0})` }}
              />
            </span>
          ))}
        </div>
        <div className="vxr-top-row">
          <span className="vxr-brand">VinaX Recap {r.year}</span>
          <span className="vxr-count" aria-hidden>{index + 1} / {slides.length}</span>
          {index < last && !reduced && (
            <button type="button" className="vxr-icon" onClick={togglePause} aria-label={isPaused ? 'Resume the recap' : 'Pause the recap'} aria-pressed={isPaused}>
              {isPaused ? <PlayIcon className="w-5 h-5" /> : <PauseIcon className="w-5 h-5" />}
            </button>
          )}
          <button type="button" className="vxr-icon" onClick={onClose} aria-label="Close the recap">
            <XIcon className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* The tap zones sit under the content; the content lets taps through except on its own buttons. */}
      <button type="button" className="vxr-zone is-prev" aria-label="Previous" disabled={index === 0} onClick={() => tap(-1)} {...press}>
        <ChevronRightIcon className="vxr-arrow rotate-180" />
      </button>
      <button type="button" className="vxr-zone is-next" aria-label="Next" disabled={index === last} onClick={() => tap(1)} {...press}>
        <ChevronRightIcon className="vxr-arrow" />
      </button>

      {/* One status line that outlives the screens, so a screen reader hears each change. */}
      <p className="sr-only" aria-live="polite">{`Screen ${index + 1} of ${slides.length}: ${current.label}`}</p>
      <div key={current.id} className={cn('vxr-slide', `is-${current.id}`)} role="group" aria-roledescription="slide" aria-label={`${index + 1} of ${slides.length}: ${current.label}`}>
        {onIntro ? intro : (
          <>
            {current.id !== 'summary' && <Shapes variant={index} playhead={playhead} />}
            {current.behind}
            <div className="vxr-copy">{current.copy}</div>
            {current.visual && <div className="vxr-visual">{current.visual}</div>}
            {current.more && <div className="vxr-more">{current.more}</div>}
          </>
        )}
      </div>
    </div>
  );
}
