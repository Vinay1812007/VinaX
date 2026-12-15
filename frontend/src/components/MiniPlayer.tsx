import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import * as m from 'motion/react-m';
import { usePlayerStore, useCurrentSong } from '@/store/playerStore';
import { useCastStore } from '@/services/cast';
import { bestImage, FALLBACK_ART } from '@/utils/images';
import { cn } from '@/utils/cn';
import { FavButton } from './FavButton';
import { IconButton } from './IconButton';
import { Marquee } from './Marquee';
import { IconMorph } from '@/motion/IconMorph';
import { PRESS_SCALE, SPRING } from '@/motion/presets';
import { useReducedMotionPref } from '@/motion/useReducedMotionPref';
import { useT } from '@/i18n';
import { usePointerLight } from './glass/usePointerLight';
import { loadNowPlaying } from '@/features/player/nowPlayingLoader';
import { ClockIcon, DevicesIcon, ExpandIcon, MicIcon, NextIcon, PauseIcon, PlayIcon, PrevIcon, QueueIcon } from './Icons';
const DeviceSheet = lazy(() => import('./DeviceSheet').then((mod) => ({ default: mod.DeviceSheet })));

/**
 * The progress line along the capsule's foot, in its own component so the
 * ~4×/s time updates re-render only this line. scaleX, not width: it stays
 * on the compositor inside the blurred capsule.
 */
function ProgressLine() {
  const currentTime = usePlayerStore((s) => s.currentTime);
  const duration = usePlayerStore((s) => s.duration);
  const progress = duration > 0 ? Math.min(1, currentTime / duration) : 0;
  return (
    <div className="np-mini-progress" aria-hidden>
      <i style={{ transform: `scaleX(${progress})` }} />
    </div>
  );
}

/**
 * The mini player (2026-12-15 liquid glass brief): a floating capsule of
 * glass above the dock, on every screen size, never a bar across the
 * window. The cover, the song (a marquee), like, play; from 600px also
 * previous and next; from 1024px lyrics, the queue and a device picker.
 * Tap the song, or swipe up, to open Now Playing; swipe sideways to skip.
 * It presses like glass (a spring squish) and its light follows the pointer.
 */
export function MiniPlayer() {
  const t = useT();
  const [devicesOpen, setDevicesOpen] = useState(false);
  const song = useCurrentSong();
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const isBuffering = usePlayerStore((s) => s.isBuffering);
  const sleepAt = usePlayerStore((s) => s.sleepAt);
  const sleepAfterTrack = usePlayerStore((s) => s.sleepAfterTrack);
  const sleepSongsLeft = usePlayerStore((s) => s.sleepSongsLeft);
  const setSleepSongs = usePlayerStore((s) => s.setSleepSongs);
  const togglePlay = usePlayerStore((s) => s.togglePlay);
  const next = usePlayerStore((s) => s.next);
  const prev = usePlayerStore((s) => s.prev);
  const setSleepTimer = usePlayerStore((s) => s.setSleepTimer);
  const setSleepAfterTrack = usePlayerStore((s) => s.setSleepAfterTrack);
  const castAvailable = useCastStore((s) => s.available && !s.native);
  const reduced = useReducedMotionPref();
  const pointer = usePointerLight();
  const navigate = useNavigate();
  const { pathname } = useLocation();

  const sleepActive = sleepAt != null || sleepAfterTrack || sleepSongsLeft > 0;
  const sleepLabel = sleepAfterTrack
    ? t('end')
    : sleepSongsLeft > 0
      ? sleepSongsLeft === 1 ? t('1 song') : t('{n} songs', { n: sleepSongsLeft })
      : sleepAt
        ? `${Math.max(1, Math.ceil((sleepAt - Date.now()) / 60_000))}m`
        : '';
  const cancelSleep = () => {
    setSleepTimer(null);
    setSleepAfterTrack(false);
    setSleepSongs(0);
  };

  // Now Playing grows out of this capsule (shared layoutIds np-shell and
  // np-art): its chunk must be there when the capsule goes, or the morph has
  // nothing to grow into. AppLayout preloads it; this waits for it if not.
  const open = () => {
    void loadNowPlaying().catch(() => undefined).finally(() => navigate('/now-playing'));
  };
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const onTouchStart = (e: React.TouchEvent) => {
    touchStart.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    const start = touchStart.current;
    touchStart.current = null;
    if (!start) return;
    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    if (Math.abs(dx) > 64 && Math.abs(dy) < 48) {
      if (dx < 0) next(true);
      else prev();
    } else if (dy < -48 && Math.abs(dx) < 48) open();
  };

  // A new song: the cover and the words slide in (.np-changed, CSS, still under reduced motion).
  const [changed, setChanged] = useState(false);
  const songId = song?.id;
  useEffect(() => {
    if (!songId) return;
    setChanged(true);
    const timer = window.setTimeout(() => setChanged(false), 420);
    return () => window.clearTimeout(timer);
  }, [songId]);

  if (!song) return null;
  const artUrl = bestImage(song.images, 150);

  return (
    <div className="vx-mini-slot" data-tour="player">
      <div
        className={cn('np-mini is-lit', changed && 'np-changed')}
        data-buffering={isBuffering ? 'true' : undefined}
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
        {...pointer}
      >
        {/* The capsule's glass: Now Playing's whole window grows out of it. */}
        <m.span layoutId="np-shell" transition={SPRING.smooth} className="np-mini-glass" style={{ borderRadius: 28 }} aria-hidden />
        <div className="np-mini-row">
          <m.button
            type="button"
            onClick={open}
            whileTap={reduced ? undefined : { scale: PRESS_SCALE }}
            transition={SPRING.snappy}
            className="np-mini-open"
          >
            {/* The name starts with what it does and holds the words on show (WCAG 2.5.3, label in name). */}
            <span className="sr-only">{t('Open full screen player')}: </span>
            <m.span layoutId="np-art" transition={SPRING.smooth} className="np-mini-thumb" style={{ borderRadius: 14 }}>
              <img
                src={artUrl ?? FALLBACK_ART}
                onError={(e) => ((e.target as HTMLImageElement).src = FALLBACK_ART)}
                alt=""
                className={cn(isBuffering && 'opacity-50')}
              />
            </m.span>
            <span className="np-mini-words">
              <Marquee text={song.title} className="np-mini-title" />
              <span className="np-mini-sub">{song.subtitle}</span>
            </span>
          </m.button>
          {sleepActive && (
            <button type="button" onClick={cancelSleep} aria-label={t('Cancel sleep timer')} className="np-mini-sleep">
              <ClockIcon className="w-3.5 h-3.5" /> {sleepLabel}
            </button>
          )}
          {castAvailable && (
            <div className="np-mini-cast">
              {/* @ts-expect-error custom element (the Cast SDK's) */}
              <cast-media-route-button style={{ width: '24px', height: '24px', '--connected-color': 'rgb(var(--ember-400))', '--disconnected-color': 'currentColor' }} />
            </div>
          )}
          <div className="np-mini-wide">
            <Link to={`/lyrics/${song.id}`} aria-label={t('Lyrics')} title={t('Lyrics')} className="np-mini-link" aria-current={pathname.startsWith('/lyrics/') ? 'page' : undefined}><MicIcon className="w-[18px] h-[18px]" /></Link>
            <Link to="/queue" aria-label={t('Queue')} title={t('Queue')} className="np-mini-link" aria-current={pathname === '/queue' ? 'page' : undefined}><QueueIcon className="w-[18px] h-[18px]" /></Link>
          </div>
          <IconButton size="sm" label={t('Connect to a device')} onClick={() => setDevicesOpen(true)} className="np-mini-tool np-mini-devices"><DevicesIcon className="w-5 h-5" /></IconButton>
          <FavButton song={song} className="np-mini-tool" />
          <IconButton size="sm" label={t('Previous')} onClick={prev} className="np-mini-tool np-mini-skip"><PrevIcon className="w-5 h-5" /></IconButton>
          <m.button
            type="button"
            aria-label={t(isPlaying ? 'Pause' : 'Play')}
            title={t(isPlaying ? 'Pause' : 'Play')}
            onClick={togglePlay}
            whileTap={reduced ? undefined : { scale: PRESS_SCALE }}
            transition={SPRING.snappy}
            className="np-mini-play"
          >
            <IconMorph state={isPlaying ? 'pause' : 'play'}>{isPlaying ? <PauseIcon className="w-5 h-5" /> : <PlayIcon className="w-5 h-5 ml-0.5" />}</IconMorph>
          </m.button>
          <IconButton size="sm" label={t('Next')} onClick={() => next(true)} className="np-mini-tool np-mini-skip"><NextIcon className="w-5 h-5" /></IconButton>
          <button type="button" aria-label={t('Full screen player')} title={t('Full screen player')} className="np-mini-link np-mini-wide-only" onClick={open}><ExpandIcon className="w-4 h-4" /></button>
        </div>
        <ProgressLine />
      </div>
      {devicesOpen && <Suspense fallback={null}><DeviceSheet open onClose={() => setDevicesOpen(false)} /></Suspense>}
    </div>
  );
}
