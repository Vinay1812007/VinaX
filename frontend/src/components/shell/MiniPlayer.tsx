import { lazy, Suspense, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import * as m from 'motion/react-m';
import { usePlayerStore, useCurrentSong } from '@/store/playerStore';
import { useCastStore } from '@/services/cast';
import { bestImage, FALLBACK_ART } from '@/utils/images';
import { cn } from '@/utils/cn';
import { IconMorph } from '@/motion/IconMorph';
import { PRESS_SCALE, SPRING } from '@/motion/presets';
import { useReducedMotionPref } from '@/motion/useReducedMotionPref';
import { useT } from '@/i18n';
import { loadNowPlaying } from '@/features/player/nowPlayingLoader';
import { FavButton } from '../FavButton';
import { IconButton } from '../IconButton';
import { Marquee } from '../Marquee';
import { ClockIcon, DevicesIcon, NextIcon, PauseIcon, PlayIcon, PrevIcon } from '../Icons';
import { useSleepStatus } from './useSleepStatus';
import { useSongChange } from './useSongChange';

const DeviceSheet = lazy(() => import('../DeviceSheet').then((mod) => ({ default: mod.DeviceSheet })));

/**
 * The progress line along the foot, in its own component so the ~4×/s time
 * updates re-render only this line. scaleX, not width: it stays on the
 * compositor.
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
 * The player under 1024px: a card in the playing cover's colour above the
 * tab bar on a phone, a bar along the window's foot on a tablet (where it
 * also skips). Tap the song, or swipe up, to open Now Playing; swipe
 * sideways to skip. Wider windows have PlayerBar.
 */
export function MiniPlayer() {
  const t = useT();
  const navigate = useNavigate();
  const song = useCurrentSong();
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const isBuffering = usePlayerStore((s) => s.isBuffering);
  const castAvailable = useCastStore((s) => s.available && !s.native);
  const sleep = useSleepStatus();
  const changed = useSongChange(song?.id);
  const reduced = useReducedMotionPref();
  const [devicesOpen, setDevicesOpen] = useState(false);
  const { togglePlay, next, prev } = usePlayerStore.getState();

  // Now Playing grows out of this card (shared layoutIds np-shell and
  // np-art): its chunk must be there when the card goes, or the morph has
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

  if (!song) return null;

  return (
    <div className="vx-mini-slot" data-tour="player">
      <div
        className={cn('np-mini', changed && 'np-changed')}
        data-buffering={isBuffering ? 'true' : undefined}
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
      >
        {/* The card's surface: Now Playing's whole window grows out of it. */}
        <m.span layoutId="np-shell" transition={SPRING.smooth} className="np-mini-glass" style={{ borderRadius: 10 }} aria-hidden />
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
            <m.span layoutId="np-art" transition={SPRING.smooth} className="np-mini-thumb" style={{ borderRadius: 6 }}>
              <img
                src={bestImage(song.images, 150)}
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
          {sleep && (
            <button type="button" onClick={sleep.cancel} aria-label={t('Cancel sleep timer')} className="np-mini-sleep">
              <ClockIcon className="w-3.5 h-3.5" /> {sleep.label}
            </button>
          )}
          {castAvailable && (
            <div className="np-mini-cast">
              {/* @ts-expect-error custom element (the Cast SDK's) */}
              <cast-media-route-button style={{ width: '24px', height: '24px', '--connected-color': 'rgb(var(--ember-400))', '--disconnected-color': 'currentColor' }} />
            </div>
          )}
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
        </div>
        <ProgressLine />
      </div>
      {devicesOpen && <Suspense fallback={null}><DeviceSheet open onClose={() => setDevicesOpen(false)} /></Suspense>}
    </div>
  );
}
