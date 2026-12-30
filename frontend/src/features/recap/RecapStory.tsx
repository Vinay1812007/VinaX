import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useMotionValue } from 'motion/react';
import { reducedMotion } from '@/utils/motion';
import { cn } from '@/utils/cn';
import { ChevronRightIcon, PauseIcon, PlayIcon, PlusIcon, RefreshIcon, ShareIcon, VolumeIcon, XIcon } from '@/components/Icons';
import { initialOf } from '@/features/stats/artwork';
import { coverOf, recapCovers } from './covers';
import { Enter } from './Enter';
import { artistLine, buildSlides, GUESS_MS, type Slide } from './slides';
import { soundtrack } from './soundtrack';
import { StageContext, useLevels } from './stage';
import { useRecapSound } from './useRecapSound';
import { Letters, Strips, Wipe } from './visuals';
import type { YearRecap } from './recap';

/**
 * VinaX Recap as a story: one idea per screen, with the listener's own songs
 * playing behind it (soundtrack.ts picks them, useRecapSound.ts plays them).
 * It moves on by itself (SLIDE_MS a screen), and a tap on the right or left
 * goes forward or back, as do the arrow keys. Holding a finger down, the
 * Pause button or Space pauses it, music and all; it also waits while the tab
 * is hidden. M or the speaker turns the music off. With reduced motion on it
 * never moves by itself, the bars do not run and the letters stand still.
 *
 * The screens' pictures stand on the music's levels (stage.ts), and each new
 * screen is uncovered by the last one's colour drawing back in columns.
 */
export const SLIDE_MS = 7000;
/** How long the answer to the guess stays before the reveal. */
const ANSWER_MS = 1200;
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
  /** Keep the top songs as a playlist. */
  onSave: () => void;
}

export function RecapStory(props: RecapStoryProps) {
  const { recap: r, onClose, onPlay, onShare, onSave, soFar, note } = props;
  /** The screen shown, and the one before it (its colour is wiped away). */
  const [{ index, before }, setAt] = useState<{ index: number; before: number | null }>({ index: 0, before: null });
  const [paused, setPaused] = useState(false);
  const [holding, setHolding] = useState(false);
  const [hidden, setHidden] = useState(() => typeof document !== 'undefined' && document.visibilityState === 'hidden');
  const [sharing, setSharing] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [reduced] = useState(reducedMotion);
  const fillRef = useRef<HTMLSpanElement | null>(null);
  /** This screen's clock, 0 → 1. */
  const playhead = useMotionValue(0);
  const elapsed = useRef(0);
  const holdTimer = useRef<number | null>(null);
  const held = useRef(false);

  const awake = !paused && !holding && !hidden;
  const covers = useMemo(() => recapCovers(r.topSongs), [r.topSongs]);

  // The order of the screens never depends on the guess, so the soundtrack is settled once.
  const ids = useMemo(() => {
    const middle = buildSlides(r, covers, { picked: null, onPick: () => undefined, heard: false }).map((s) => s.id);
    return ['intro', ...middle, 'summary'] as const;
  }, [r, covers]);
  const songs = useMemo(() => soundtrack(r, ids), [r, ids]);
  const last = ids.length - 1;
  const sound = useRecapSound(songs[index] ?? null, songs[index + 1] ?? null, awake);
  const levels = useLevels(awake && !reduced, sound.read);
  const stage = useMemo(() => ({ playhead, levels }), [playhead, levels]);

  const running = awake && !reduced && index < last;
  const pick = useCallback((id: string) => {
    setPicked((was) => was ?? id);
    // The clock carries on from just before the end: long enough to see the answer.
    elapsed.current = Math.max(elapsed.current, GUESS_MS - ANSWER_MS);
  }, []);

  const jump = useCallback((to: number) => {
    // Before the next screen is drawn: it starts from the clock it finds.
    playhead.set(0);
    elapsed.current = 0;
    if (to === 0) setPicked(null);
    setAt((was) => ({ index: to, before: was.index }));
  }, [playhead]);
  const share = useCallback(async () => {
    setSharing(true);
    try {
      await onShare();
    } finally {
      setSharing(false);
    }
  }, [onShare]);
  const middle = useMemo(
    () => buildSlides(r, covers, { picked, onPick: pick, heard: sound.playing?.id === r.topSongs[0]?.song.id }),
    [r, covers, picked, pick, sound.playing],
  );
  const lead = r.topArtists[0];
  const intro: Slide = {
    id: 'intro',
    label: `VinaX Recap ${r.year}`,
    palette: 'night',
    ms: 8000,
    copy: (
      <>
        <h2 className="vxr-opening"><Letters text={String(r.year)} /><span className="sr-only">{r.year}</span></h2>
        <Enter as="p" className="vxr-title" slot={4}>{soFar ? 'Your year in music so far' : 'Your year in music'}</Enter>
        <Enter as="p" className="vxr-lede" slot={5}>
          {sound.blocked && !note ? 'Best with the sound on. ' : ''}{note ?? 'Played back with your own songs.'}{reduced && ' Tap to go on.'}
        </Enter>
      </>
    ),
  };
  const summary: Slide = {
    id: 'summary',
    label: `Your ${r.year} at a glance`,
    palette: 'night',
    copy: <Enter as="h2" className="vxr-title">Your {r.year} at a glance</Enter>,
    visual: (
      <Enter className="vxr-card" move="rise" slot={1}>
        <div className="vxr-card-head">
          {lead && <Strips src={lead.image ?? coverOf(lead.song, 500)} initial={initialOf(lead.name)} />}
          <span className="vxr-card-year" aria-hidden><Letters text={String(r.year)} slot={2} /></span>
        </div>
        <div className="vxr-card-cols">
          <section aria-label="Top artists">
            <h3>Top artists</h3>
            <ol>{r.topArtists.slice(0, 5).map((a) => <li key={a.name}>{a.name}</li>)}</ol>
          </section>
          <section aria-label="Top songs">
            <h3>Top songs</h3>
            <ol>{r.topSongs.slice(0, 5).map((t) => <li key={t.song.id}>{t.song.title}</li>)}</ol>
          </section>
        </div>
        <dl className="vxr-card-facts">
          <div><dt>{r.estimated ? 'Minutes (about)' : 'Minutes'}</dt><dd>{fmt(r.minutes)}</dd></div>
          <div><dt>Top language</dt><dd>{r.languages[0]?.label ?? '—'}</dd></div>
          <div><dt>Listener type</dt><dd>{r.listenerType.title.replace(/^The /, '')}</dd></div>
        </dl>
      </Enter>
    ),
    more: (
      <Enter className="vxr-actions" slot={3}>
        <button type="button" className="vxr-btn is-primary" onClick={() => void share()} disabled={sharing} aria-busy={sharing}>
          <ShareIcon className="w-5 h-5" /> {sharing ? 'Making your picture…' : 'Share'}
        </button>
        <button type="button" className="vxr-btn" onClick={onPlay}>
          <PlayIcon className="w-5 h-5" /> Play my top songs
        </button>
        <button type="button" className="vxr-btn" onClick={onSave}>
          <PlusIcon className="w-5 h-5" /> Save as playlist
        </button>
        <button type="button" className="vxr-btn" onClick={() => jump(0)}>
          <RefreshIcon className="w-5 h-5" /> Watch again
        </button>
      </Enter>
    ),
  };
  const slides: Slide[] = [intro, ...middle, summary];
  const current = slides[Math.min(index, last)];
  const slideMs = current.ms ?? SLIDE_MS;
  const wiped = before === null ? null : slides[before]?.palette;

  const go = useCallback((step: number) => {
    const to = Math.max(0, Math.min(last, index + step));
    if (to !== index) jump(to);
  }, [index, jump, last]);

  // Nothing moves the story on while it is paused or motion is reduced, so an answer does.
  useEffect(() => {
    if (picked && current.id === 'guess' && !running && !holding && !hidden) go(1);
    // Only when an answer arrives, not when they come back to the question later.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picked]);

  const togglePause = useCallback(() => setPaused((was) => !was), []);

  // Each screen starts its bar from empty.
  useEffect(() => {
    if (fillRef.current) fillRef.current.style.transform = `scaleX(${reduced ? 1 : 0})`;
  }, [index, reduced]);

  useEffect(() => {
    const onVis = () => setHidden(document.visibilityState === 'hidden');
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  useEffect(() => {
    if (!running) return;
    let raf = 0;
    let prev: number | null = null;
    const tick = (now: number) => {
      // A long gap (a frozen tab) counts as one frame, not as the whole gap.
      elapsed.current += prev === null ? 0 : Math.min(now - prev, 100);
      prev = now;
      const p = Math.min(1, elapsed.current / slideMs);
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
  }, [running, index, go, slideMs, playhead]);

  // Keys anywhere while the recap is open (it is a full-screen dialog).
  const { toggle: toggleSound, unlock, available } = sound;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented) return;
      unlock();
      const t = e.target as HTMLElement | null;
      if (t?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown') go(1);
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') go(-1);
      else if (e.key === 'Home') jump(0);
      else if (e.key === 'End') jump(last);
      else if (e.key.toLowerCase() === 'm' && available) toggleSound();
      else if (e.key === ' ' && !t?.closest?.('button, a')) togglePause();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, jump, last, togglePause, toggleSound, unlock, available]);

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
  const isPaused = paused || holding;
  const heard = sound.on ? sound.playing : null;
  const secret = current.id === 'guess' && !picked;

  return (
    <StageContext.Provider value={stage}>
      {/* Any tap is the gesture a browser may be waiting for before it plays sound. */}
      <div className="vxr-stage" data-palette={current.palette} onClickCapture={unlock}>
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
            <div className="vxr-brand">
              <span className="vxr-brand-name">VinaX Recap {r.year}</span>
              {heard && (
                <span key={secret ? 'secret' : heard.id} className="vxr-track">
                  {secret ? 'Your number one is playing' : `${heard.title} · ${artistLine(heard)}`}
                </span>
              )}
            </div>
            {available && (
              <button
                type="button"
                className={cn('vxr-icon', sound.blocked && 'is-wide')}
                onClick={sound.blocked ? undefined : toggleSound}
                aria-label={sound.blocked ? 'Tap for sound' : sound.on ? 'Turn the music off' : 'Turn the music on'}
              >
                <VolumeIcon className="w-5 h-5" muted={!sound.on || sound.blocked} />
                {sound.blocked && <span>Tap for sound</span>}
              </button>
            )}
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
          <div className="vxr-copy">{current.copy}</div>
          {current.visual && <div className="vxr-visual">{current.visual}</div>}
          {current.more && <div className="vxr-more">{current.more}</div>}
        </div>
        {wiped && wiped !== current.palette && <Wipe key={`wipe-${current.id}`} palette={wiped} />}
      </div>
    </StageContext.Provider>
  );
}
