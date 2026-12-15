import { useEffect, useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import { DitherMusicPlayer, type DitherClock } from '@/components/ui/dither-music-player';
import { createSpectrum, type ReadBins } from '@/components/ui/dither/spectrum';
import { FavButton } from '@/components/FavButton';
import { useSongLength } from '@/hooks/useSongLength';
import { useT } from '@/i18n';
import { audioEngine } from '@/services/audio/engine';
import { useCastStore } from '@/services/cast';
import { usePlayerStore } from '@/store/playerStore';
import { useSettingsStore } from '@/store/settingsStore';
import type { Song } from '@/types';
import { bestImage } from '@/utils/images';
import { artistPath } from '@/utils/slug';

/** Half the analyser's FFT size (services/audio/effects.ts SPECTRUM_BINS, not imported: that chunk loads on demand). */
const BINS = 512;

/** The playhead this instant; a TV's comes from the store, the rest straight from the audio element. */
const position = (): number => {
  const held = usePlayerStore.getState().currentTime;
  return useCastStore.getState().deviceName ? held : audioEngine.position() ?? held;
};

/**
 * Now Playing as the dotted player (Player tools › Dotted player, or Settings):
 * the card of components/ui/dither-music-player.tsx on VinaX's own playback.
 *
 * The bars follow the real sound only while Sound effects are on, because only
 * then is there an analyser on the song. Putting one in just for the bars would
 * restart the song and break gapless play, so otherwise they are drawn.
 */
export default function DottedPlayer({ song }: { song: Song }) {
  const t = useT();
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const isBuffering = usePlayerStore((s) => s.isBuffering);
  const duration = usePlayerStore((s) => s.duration);
  const length = useSongLength();
  const { togglePlay, prev, next, seek } = usePlayerStore.getState();

  const soundEffects = useSettingsStore((s) => s.soundEffects);
  const read = useRef<ReadBins>(() => 0);
  useEffect(() => {
    if (!soundEffects) return;
    let live = true;
    void import('@/services/audio/effects').then((fx) => { if (live) read.current = fx.readSpectrum; }).catch(() => undefined);
    return () => {
      live = false;
      read.current = () => 0;
    };
  }, [soundEffects]);

  const clock = useMemo<DitherClock>(() => {
    const spectrum = createSpectrum(BINS, (out) => read.current(out));
    return {
      getCurrentTime: position,
      getBufferedRatio: () => audioEngine.bufferedRatio(),
      sampleSpectrum: (dt) => spectrum.sample(dt, usePlayerStore.getState().isPlaying, position()),
      getBass: spectrum.bass,
    };
  }, []);

  const lead = song.artists[0];
  return (
    <DitherMusicPlayer
      className="vx-np-dots"
      track={{ id: song.id, title: song.title, artist: song.subtitle, artwork: bestImage(song.images, 500) }}
      clock={clock}
      isPlaying={isPlaying}
      isBuffering={isPlaying && isBuffering}
      duration={duration}
      length={length}
      onTogglePlay={togglePlay}
      onPrevious={prev}
      onNext={() => next(true)}
      onSeek={seek}
      labels={{ player: t('Dotted player'), play: t('Play'), pause: t('Pause'), previous: t('Previous'), next: t('Next'), seek: t('Seek') }}
      artist={lead?.id ? <Link to={artistPath(lead)} className="hover:text-white hover:underline">{song.subtitle}</Link> : song.subtitle}
      action={<FavButton song={song} />}
    />
  );
}
