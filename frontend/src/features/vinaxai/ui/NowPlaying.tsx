/**
 * VinaX AI — music keeps playing while you chat: a card in the sidebar, a
 * thumbnail in the rail and a pill above the composer on phones, each with
 * play and pause. Opening it goes to the player.
 */
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { PauseIcon, PlayIcon, WaveIcon } from '@/components/Icons';
import { useCurrentSong, usePlayerStore } from '@/store/playerStore';
import { bestImage } from '@/utils/images';
import { useT } from '@/i18n';

function useNowPlaying() {
  const song = useCurrentSong();
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const togglePlay = usePlayerStore((s) => s.togglePlay);
  const artist = song ? song.artists?.slice(0, 2).map((a) => a.name).filter(Boolean).join(', ') || song.subtitle || '' : '';
  return { song, isPlaying, togglePlay, artist };
}

export function NowPlaying({ shape, onPick }: { shape: 'card' | 'thumb' | 'pill'; onPick?: () => void }): ReactNode {
  const t = useT();
  const { song, isPlaying, togglePlay, artist } = useNowPlaying();
  if (!song) return null;
  const art = <img className="ax-np-art" src={bestImage(song.images, 96)} alt="" width={36} height={36} loading="lazy" />;
  const toggle = (
    <button type="button" className="ax-icon-btn ax-np-toggle" onClick={togglePlay} aria-label={isPlaying ? t('Pause') : t('Play')}>
      {isPlaying ? <PauseIcon className="ax-ico-sm" /> : <PlayIcon className="ax-ico-sm" />}
    </button>
  );
  const label = t('Now playing: {title}. Open the player', { title: song.title });
  if (shape === 'thumb') {
    return <Link to="/now-playing" className="ax-np-thumb" aria-label={label}>{art}</Link>;
  }
  if (shape === 'pill') {
    return (
      <div className="ax-np-pill">
        <Link to="/now-playing" className="ax-np-pill-open" aria-label={label}>
          {art}
          <span className="ax-np-pill-text"><b>{song.title}</b>{artist ? ` · ${artist}` : ''}</span>
          {isPlaying && <WaveIcon className="ax-ico-sm ax-np-eq" />}
        </Link>
        {toggle}
      </div>
    );
  }
  return (
    <div className="ax-np">
      <Link to="/now-playing" onClick={onPick} className="ax-np-open" aria-label={label}>
        {art}
        <span className="ax-np-text">
          <span className="ax-np-title">{song.title}</span>
          {artist && <span className="ax-np-artist">{artist}</span>}
        </span>
      </Link>
      {toggle}
    </div>
  );
}
