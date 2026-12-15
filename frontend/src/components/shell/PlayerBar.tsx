import { lazy, Suspense, useState, type CSSProperties, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import * as m from 'motion/react-m';
import { usePlayerStore, useCurrentSong } from '@/store/playerStore';
import { useUiStore } from '@/store/uiStore';
import { useCastStore } from '@/services/cast';
import { useRightPanel } from '@/hooks/useRightPanel';
import { loadNowPlaying } from '@/features/player/nowPlayingLoader';
import { IconMorph } from '@/motion/IconMorph';
import { SPRING } from '@/motion/presets';
import { useT } from '@/i18n';
import { bestImage, FALLBACK_ART } from '@/utils/images';
import { artistPath } from '@/utils/slug';
import { cn } from '@/utils/cn';
import type { Song } from '@/types';
import { Seekbar } from '../Seekbar';
import { FavButton } from '../FavButton';
import { IconButton } from '../IconButton';
import { Marquee } from '../Marquee';
import { ClockIcon, DevicesIcon, ExpandIcon, MicIcon, NextIcon, PanelIcon, PauseIcon, PlayIcon, PrevIcon, QueueIcon, RepeatIcon, ShuffleIcon, VolumeIcon } from '../Icons';
import { useSleepStatus } from './useSleepStatus';
import { useSongChange } from './useSongChange';
import '@/styles/shell/player-bar.css';

const DeviceSheet = lazy(() => import('../DeviceSheet').then((mod) => ({ default: mod.DeviceSheet })));

/** The artists under the title, each a link where the catalogue knows them. */
function ArtistLinks({ song }: { song: Song }) {
  const linked = song.artists.filter((a) => a.id);
  if (!linked.length) return <p className="vx-pb-sub">{song.subtitle}</p>;
  return (
    <p className="vx-pb-sub">
      {linked.slice(0, 3).map((a, i) => (
        <span key={a.id}>{i > 0 && ', '}<Link to={artistPath(a)}>{a.name}</Link></span>
      ))}
    </p>
  );
}

/** Shuffle, previous, play, next, repeat. */
function Transport() {
  const t = useT();
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const repeat = usePlayerStore((s) => s.repeat);
  const shuffle = usePlayerStore((s) => s.shuffle);
  const { togglePlay, next, prev, cycleRepeat, toggleShuffle } = usePlayerStore.getState();
  const play = t(isPlaying ? 'Pause' : 'Play');
  return (
    <div className="vx-pb-transport">
      <IconButton size="sm" label={t(shuffle ? 'Shuffle on' : 'Shuffle off')} onClick={toggleShuffle} active={shuffle} aria-pressed={shuffle} className="vx-pb-toggle"><ShuffleIcon className="w-[18px] h-[18px]" /></IconButton>
      <IconButton size="sm" label={t('Previous')} onClick={prev} className="vx-pb-skip"><PrevIcon className="w-5 h-5" /></IconButton>
      <button type="button" onClick={togglePlay} aria-label={play} title={play} className="vx-pb-play">
        <IconMorph state={isPlaying ? 'pause' : 'play'}>{isPlaying ? <PauseIcon className="w-[18px] h-[18px]" /> : <PlayIcon className="w-[18px] h-[18px] ml-0.5" />}</IconMorph>
      </button>
      <IconButton size="sm" label={t('Next')} onClick={() => next(true)} className="vx-pb-skip"><NextIcon className="w-5 h-5" /></IconButton>
      <IconButton size="sm" label={t(`Repeat: ${repeat}`)} onClick={cycleRepeat} active={repeat !== 'off'} aria-pressed={repeat !== 'off'} className="vx-pb-toggle">
        <RepeatIcon className="w-[18px] h-[18px]" />
        {repeat === 'one' && <span className="vx-pb-one" aria-hidden>1</span>}
      </IconButton>
    </div>
  );
}

function Volume() {
  const t = useT();
  const volume = usePlayerStore((s) => s.volume);
  const muted = usePlayerStore((s) => s.muted);
  const { setVolume, toggleMute } = usePlayerStore.getState();
  const level = muted ? 0 : volume;
  return (
    <div className="vx-pb-volume">
      <IconButton size="sm" label={t(muted ? 'Unmute' : 'Mute')} onClick={toggleMute}><VolumeIcon className="w-[18px] h-[18px]" muted={level === 0} /></IconButton>
      <input
        type="range"
        aria-label={t('Volume')}
        aria-valuetext={`${Math.round(level * 100)}%`}
        min={0}
        max={1}
        step={0.05}
        value={level}
        onChange={(e) => setVolume(Number(e.target.value))}
        style={{ '--fill': `${level * 100}%` } as CSSProperties}
      />
    </div>
  );
}

/** A panel switch in the tools: on while its view is the one on show. */
function PanelSwitch({ view, label, children }: { view: 'playing' | 'queue'; label: string; children: ReactNode }) {
  const panel = useRightPanel();
  const railView = useUiStore((s) => s.railView);
  const on = panel.visible && railView === view;
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={on}
      className="vx-pb-link"
      onClick={() => {
        if (on) return panel.close();
        useUiStore.getState().setRailView(view);
        panel.open();
      }}
    >
      {children}
    </button>
  );
}

/**
 * The player bar of a computer window (1024px and up): the song on the left,
 * the transport and the timeline in the middle, the tools on the right. It
 * sits in the window's flow under the panels and stays while pages change.
 * Narrower windows have MiniPlayer. Now Playing grows out of the bar and its
 * cover (the shared layoutIds np-shell and np-art).
 */
export function PlayerBar() {
  const t = useT();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const song = useCurrentSong();
  const isBuffering = usePlayerStore((s) => s.isBuffering);
  const castAvailable = useCastStore((s) => s.available && !s.native);
  const sleep = useSleepStatus();
  const changed = useSongChange(song?.id);
  const [devicesOpen, setDevicesOpen] = useState(false);
  if (!song) return null;

  const open = () => void loadNowPlaying().catch(() => undefined).finally(() => navigate('/now-playing'));
  return (
    <section aria-label={t('Now playing')} className={cn('vx-pb', changed && 'np-changed')} data-tour="player" data-buffering={isBuffering || undefined}>
      <m.span layoutId="np-shell" transition={SPRING.smooth} className="vx-pb-glass" aria-hidden />
      <div className="vx-pb-track">
        <button type="button" onClick={open} aria-label={t('Open full screen player')} className="vx-pb-art">
          <m.span layoutId="np-art" transition={SPRING.smooth} className="vx-pb-cover" style={{ borderRadius: 6 }}>
            <img src={bestImage(song.images, 150)} onError={(e) => ((e.target as HTMLImageElement).src = FALLBACK_ART)} alt="" />
          </m.span>
          <span className="vx-pb-art-hint" aria-hidden><ExpandIcon className="w-4 h-4" /></span>
        </button>
        <div className="vx-pb-words">
          <Marquee text={song.title} className="vx-pb-title" />
          <ArtistLinks song={song} />
        </div>
        <FavButton song={song} />
      </div>

      <div className="vx-pb-center">
        <Transport />
        <div className="vx-pb-seek"><Seekbar /></div>
      </div>

      <div className="vx-pb-tools">
        {castAvailable && (
          <div className="vx-pb-cast">
            {/* @ts-expect-error custom element (the Cast SDK's) */}
            <cast-media-route-button style={{ width: '22px', height: '22px', '--connected-color': 'rgb(var(--ember-400))', '--disconnected-color': 'currentColor' }} />
          </div>
        )}
        {sleep && (
          <button type="button" onClick={sleep.cancel} aria-label={t('Cancel sleep timer')} title={t('Cancel sleep timer')} className="np-mini-sleep">
            <ClockIcon className="w-3.5 h-3.5" /> {sleep.label}
          </button>
        )}
        <PanelSwitch view="playing" label={t('Now playing view')}><PanelIcon className="w-[18px] h-[18px]" /></PanelSwitch>
        <Link to={`/lyrics/${song.id}`} aria-label={t('Lyrics')} title={t('Lyrics')} className="vx-pb-link" aria-current={pathname.startsWith('/lyrics/') ? 'page' : undefined}><MicIcon className="w-[18px] h-[18px]" /></Link>
        <PanelSwitch view="queue" label={t('Queue')}><QueueIcon className="w-[18px] h-[18px]" /></PanelSwitch>
        <IconButton size="sm" label={t('Connect to a device')} onClick={() => setDevicesOpen(true)}><DevicesIcon className="w-[18px] h-[18px]" /></IconButton>
        <Volume />
        <button type="button" aria-label={t('Full screen player')} title={t('Full screen player')} className="vx-pb-link" onClick={open}><ExpandIcon className="w-4 h-4" /></button>
      </div>
      {devicesOpen && <Suspense fallback={null}><DeviceSheet open onClose={() => setDevicesOpen(false)} /></Suspense>}
    </section>
  );
}
