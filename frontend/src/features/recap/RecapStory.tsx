import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useMotionValue } from 'motion/react';
import type { Song } from '@/types';
import { bestImage, FALLBACK_ART } from '@/utils/images';
import { reducedMotion } from '@/utils/motion';
import { cn } from '@/utils/cn';
import { initialOf } from '@/features/stats/artwork';
import { PauseIcon, PlayIcon, ShareIcon, XIcon, RefreshIcon } from '@/components/Icons';
import { ScrollMorphHero } from '@/components/ui/scroll-morph-hero';
import { recapCovers } from './covers';
import type { RecapArtist, YearRecap } from './recap';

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
 */
export const SLIDE_MS = 7000;
/** The opening has more to show than a screen of words. */
export const INTRO_MS = 12_000;
/** What is left of it once the covers were scrolled to the end by hand. */
const INTRO_TAIL_MS = 4000;
const HOLD_MS = 220;

const fmt = (n: number): string => n.toLocaleString();
const dateLong = (ts: number): string => new Date(ts).toLocaleDateString(undefined, { day: 'numeric', month: 'long' });
const monthName = (year: number, m: number): string => new Date(year, m, 1).toLocaleDateString(undefined, { month: 'long' });
const monthShort = (year: number, m: number): string => new Date(year, m, 1).toLocaleDateString(undefined, { month: 'narrow' });
const artistLine = (s: Song): string => s.artists?.map((a) => a.name).filter(Boolean).join(', ') || s.subtitle || '';
const plural = (n: number, one: string, many = `${one}s`): string => `${fmt(n)} ${n === 1 ? one : many}`;

function Cover({ song, size }: { song: Song; size: 'sm' | 'lg' }) {
  const src = bestImage(song.images, size === 'lg' ? 500 : 150);
  return src && src !== FALLBACK_ART ? (
    <img className={cn('vxr-cover', size === 'lg' && 'is-lg')} src={src} alt="" />
  ) : (
    <span className={cn('vxr-cover is-blank', size === 'lg' && 'is-lg')} aria-hidden>{initialOf(song.title)}</span>
  );
}

function Avatar({ artist, lg }: { artist: RecapArtist; lg?: boolean }) {
  return artist.image ? (
    <img className={cn('vxr-avatar', lg && 'is-lg')} src={artist.image} alt="" />
  ) : (
    <span className={cn('vxr-avatar is-blank', lg && 'is-lg')} aria-hidden>{initialOf(artist.name)}</span>
  );
}

interface Slide {
  id: string;
  label: string;
  tone: 1 | 2 | 3;
  body: ReactNode;
}

export interface RecapStoryProps {
  recap: YearRecap;
  /** The year is still running: the copy says "so far". */
  soFar: boolean;
  /** How far back the record reaches, when not to 1 January. */
  note: string | null;
  onClose: () => void;
  onPlay: () => void;
  onShare: () => Promise<void>;
}

function useSlides({ recap: r }: Pick<RecapStoryProps, 'recap'>, summary: ReactNode): Slide[] {
  return useMemo(() => {
    const out: Slide[] = [];
    const year = r.year;
    // The opening is drawn by RecapStory itself: it runs on the story's clock.
    out.push({ id: 'intro', label: `VinaX Recap ${year}`, tone: 1, body: null });
    out.push({
      id: 'minutes',
      label: 'Minutes listened',
      tone: 2,
      body: (
        <>
          <p className="vxr-over">Time well spent</p>
          <h2 className="vxr-big">
            {r.estimated && <span className="vxr-approx" aria-label="about">≈</span>}
            {fmt(r.minutes)}
          </h2>
          <p className="vxr-big-unit">minutes of music</p>
          <p className="vxr-lede">
            {plural(r.plays, 'play')} across {plural(r.activeDays, 'day')}: {plural(r.uniqueSongs, 'different song')} from {plural(r.uniqueArtists, 'artist')}.
          </p>
          {r.estimated && <p className="vxr-note">≈ Some minutes are estimated from song lengths.</p>}
        </>
      ),
    });
    if (r.firstSong) {
      const f = r.firstSong;
      out.push({
        id: 'first',
        label: `First song of ${year}`,
        tone: 3,
        body: (
          <>
            <p className="vxr-over">Where it started</p>
            <h2 className="vxr-title">Your first song of {year}</h2>
            <div className="vxr-feature">
              <Cover song={f.song} size="lg" />
              <p className="vxr-feature-title">{f.song.title}</p>
              <p className="vxr-feature-sub">{artistLine(f.song)}</p>
              <p className="vxr-note">
                {dateLong(f.ts)}, {new Date(f.ts).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
              </p>
            </div>
          </>
        ),
      });
    }
    if (r.topSongs.length) {
      out.push({
        id: 'songs',
        label: 'Your top songs',
        tone: 1,
        body: (
          <>
            <p className="vxr-over">On repeat</p>
            <h2 className="vxr-title">Your top songs</h2>
            <ol className="vxr-list">
              {r.topSongs.slice(0, 5).map((t, i) => (
                <li key={t.song.id} className={cn('vxr-row', i === 0 && 'is-first')}>
                  <span className="vxr-rank">{i + 1}</span>
                  <Cover song={t.song} size="sm" />
                  <span className="vxr-row-text">
                    <span className="vxr-row-title">{t.song.title}</span>
                    <span className="vxr-row-sub">{artistLine(t.song)}</span>
                  </span>
                  <span className="vxr-row-count">{plural(t.plays, 'play')}</span>
                </li>
              ))}
            </ol>
          </>
        ),
      });
    }
    if (r.topArtists.length) {
      const [lead, ...rest] = r.topArtists;
      out.push({
        id: 'artists',
        label: 'Your top artists',
        tone: 2,
        body: (
          <>
            <p className="vxr-over">The voices of your year</p>
            <h2 className="vxr-title">Your top artists</h2>
            <div className="vxr-feature">
              <Avatar artist={lead} lg />
              <p className="vxr-feature-title">{lead.name}</p>
              <p className="vxr-feature-sub">{plural(lead.plays, 'play')}</p>
            </div>
            {rest.length > 0 && (
              <ol className="vxr-list" start={2}>
                {rest.map((a, i) => (
                  <li key={a.name} className="vxr-row">
                    <span className="vxr-rank">{i + 2}</span>
                    <Avatar artist={a} />
                    <span className="vxr-row-text"><span className="vxr-row-title">{a.name}</span></span>
                    <span className="vxr-row-count">{plural(a.plays, 'play')}</span>
                  </li>
                ))}
              </ol>
            )}
          </>
        ),
      });
    }
    if (r.languages.length) {
      const shown = r.languages.slice(0, 4);
      out.push({
        id: 'languages',
        label: 'Your languages',
        tone: 3,
        body: (
          <>
            <p className="vxr-over">Your languages</p>
            <h2 className="vxr-title">{shown[0].label} led the way</h2>
            <p className="vxr-lede">
              {r.languages.length === 1 ? 'One language, all year.' : `You listened in ${r.languages.length} languages.`}
            </p>
            <ul className="vxr-bars">
              {shown.map((l, i) => (
                <li key={l.id} className={cn('vxr-bar-row', i === 0 && 'is-first')}>
                  <span className="vxr-bar-label">{l.label}</span>
                  <span className="vxr-bar" aria-hidden><span style={{ width: `${Math.max(4, l.pct)}%` }} /></span>
                  <span className="vxr-bar-value">{l.pct}%</span>
                </li>
              ))}
            </ul>
          </>
        ),
      });
    }
    if (r.topMonth !== null) {
      const max = Math.max(1, ...r.months);
      out.push({
        id: 'months',
        label: 'Your busiest month',
        tone: 1,
        body: (
          <>
            <p className="vxr-over">Your busiest month</p>
            <h2 className="vxr-title">{monthName(year, r.topMonth)}</h2>
            <p className="vxr-lede">{plural(r.months[r.topMonth], 'play')} that month.</p>
            <div className="vxr-months" role="img" aria-label={`Plays per month: ${r.months.map((n, m) => `${monthName(year, m)} ${n}`).join(', ')}`}>
              {r.months.map((n, m) => (
                <span key={m} className={cn('vxr-month', m === r.topMonth && 'is-top')}>
                  <span className="vxr-month-col"><span className="vxr-month-bar" style={{ height: `${Math.max(3, (n / max) * 100)}%` }} /></span>
                  <span className="vxr-month-label">{monthShort(year, m)}</span>
                </span>
              ))}
            </div>
            {r.busiestDay && (
              <p className="vxr-note">
                Your biggest day: {dateLong(r.busiestDay.ts)}, with {plural(r.busiestDay.plays, 'play')}.
              </p>
            )}
          </>
        ),
      });
    }
    out.push({
      id: 'habits',
      label: 'Your listening habits',
      tone: 2,
      body: (
        <>
          <p className="vxr-over">Your rhythm</p>
          <h2 className="vxr-title">{r.daypart ? `You played most in the ${r.daypart.label.toLowerCase()}` : 'Your rhythm'}</h2>
          <dl className="vxr-facts">
            {r.streak && (
              <div className="vxr-fact">
                <dt>Longest streak</dt>
                <dd>{r.streak.days > 1 ? `${plural(r.streak.days, 'day')} in a row` : '1 day'}</dd>
                {r.streak.days > 1 && <dd className="vxr-fact-sub">{dateLong(r.streak.from)} – {dateLong(r.streak.to)}</dd>}
              </div>
            )}
            {r.daypart && (
              <div className="vxr-fact">
                <dt>{r.daypart.label}</dt>
                <dd>{r.daypart.pct}% of your plays</dd>
              </div>
            )}
            <div className="vxr-fact">
              <dt>Days with music</dt>
              <dd>{fmt(r.activeDays)}</dd>
            </div>
          </dl>
        </>
      ),
    });
    out.push({
      id: 'type',
      label: 'Your listener type',
      tone: 3,
      body: (
        <>
          <p className="vxr-over">Your listener type</p>
          <h2 className="vxr-type">{r.listenerType.title}</h2>
          <p className="vxr-lede">{r.listenerType.line}</p>
        </>
      ),
    });
    out.push({ id: 'summary', label: `Your ${year} at a glance`, tone: 1, body: summary });
    return out;
  }, [r, summary]);
}

export function RecapStory(props: RecapStoryProps) {
  const { recap: r, onClose, onPlay, onShare, soFar, note } = props;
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
  /** The opening's clock, 0 → 1. */
  const playhead = useMotionValue(0);
  const elapsed = useRef(0);
  const holdTimer = useRef<number | null>(null);
  const held = useRef(false);

  const jump = useCallback((to: number) => {
    setScrubbed(false);
    setIndex(to);
  }, []);

  const share = useCallback(async () => {
    setSharing(true);
    try {
      await onShare();
    } finally {
      setSharing(false);
    }
  }, [onShare]);

  const summary = useMemo(
    () => (
      <>
        <p className="vxr-over">VinaX Recap {r.year}{soFar ? ' · so far' : ''}</p>
        <h2 className="vxr-title">Your {r.year} at a glance</h2>
        <div className="vxr-summary">
          <div className="vxr-summary-cols">
            <section aria-label="Top songs">
              <h3>Top songs</h3>
              <ol>{r.topSongs.slice(0, 5).map((t) => <li key={t.song.id}>{t.song.title}</li>)}</ol>
            </section>
            <section aria-label="Top artists">
              <h3>Top artists</h3>
              <ol>{r.topArtists.slice(0, 5).map((a) => <li key={a.name}>{a.name}</li>)}</ol>
            </section>
          </div>
          <dl className="vxr-summary-tiles">
            <div><dt>{r.estimated ? 'Minutes (about)' : 'Minutes'}</dt><dd>{fmt(r.minutes)}</dd></div>
            <div><dt>Top language</dt><dd>{r.languages[0]?.label ?? '—'}</dd></div>
            <div><dt>Listener type</dt><dd>{r.listenerType.title.replace(/^The /, '')}</dd></div>
          </dl>
        </div>
        <div className="vxr-actions">
          <button type="button" className="vxr-btn is-primary" onClick={onPlay}>
            <PlayIcon className="w-5 h-5" /> Play my top songs
          </button>
          <button type="button" className="vxr-btn" onClick={() => void share()} disabled={sharing} aria-busy={sharing}>
            <ShareIcon className="w-5 h-5" /> {sharing ? 'Making your picture…' : 'Share'}
          </button>
          <button type="button" className="vxr-btn is-quiet" onClick={() => jump(0)}>
            <RefreshIcon className="w-5 h-5" /> Watch again
          </button>
        </div>
      </>
    ),
    [r, soFar, onPlay, share, sharing, jump],
  );
  const slides = useSlides(props, summary);
  const last = slides.length - 1;
  const current = slides[Math.min(index, last)];

  const go = useCallback((step: number) => {
    setScrubbed(false);
    setIndex((i) => Math.max(0, Math.min(last, i + step)));
  }, [last]);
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
    elapsed.current = 0;
    playhead.set(0);
    if (fillRef.current) fillRef.current.style.transform = `scaleX(${reduced ? 1 : 0})`;
  }, [index, reduced, playhead]);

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
      if (onIntro) playhead.set(p);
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

  const covers = useMemo(() => recapCovers(r.topSongs), [r.topSongs]);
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
          <div className="vxr-ring-text">
            <p className="vxr-over">VinaX Recap</p>
            <h2 className="vxr-year">{r.year}</h2>
            <p className="vxr-lede">{soFar ? 'Your year in music so far.' : 'Your year in music.'}</p>
          </div>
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
      <div className="vxr-intro-foot">
        {note && <p className="vxr-note">{note}</p>}
        <p className="vxr-hint" aria-hidden>{reduced ? 'Tap to continue' : 'Scroll to explore, tap to continue'}</p>
      </div>
    </>
  );

  return (
    <div ref={stageRef} className="vxr-stage" data-tone={current.tone}>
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
      <button type="button" className="vxr-zone is-prev" aria-label="Previous" disabled={index === 0} onClick={() => tap(-1)} {...press} />
      <button type="button" className="vxr-zone is-next" aria-label="Next" disabled={index === last} onClick={() => tap(1)} {...press} />

      {/* One status line that outlives the screens, so a screen reader hears each change. */}
      <p className="sr-only" aria-live="polite">{`Screen ${index + 1} of ${slides.length}: ${current.label}`}</p>
      <div key={current.id} className={cn('vxr-slide', current.id === 'summary' && 'is-summary', onIntro && 'is-intro')} role="group" aria-roledescription="slide" aria-label={`${index + 1} of ${slides.length}: ${current.label}`}>
        {onIntro ? intro : current.body}
      </div>
    </div>
  );
}
