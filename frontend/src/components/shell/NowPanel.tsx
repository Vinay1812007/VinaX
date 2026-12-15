import { useMemo, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { usePlayerStore, useCurrentSong } from '@/store/playerStore';
import { useReasonStore } from '@/store/reasonStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useUiStore } from '@/store/uiStore';
import { useLyricsOffsetStore } from '@/store/lyricsOffsetStore';
import { useRightPanel } from '@/hooks/useRightPanel';
import { useSyncedLyrics } from '@/features/lyrics/useSyncedLyrics';
import { activeLyricIndex } from '@/features/lyrics/activeLine';
import { UpNextRows } from '@/features/player/UpNextRows';
import { useT } from '@/i18n';
import { bestImage, FALLBACK_ART } from '@/utils/images';
import { songLine } from '@/utils/songLine';
import { artistPath } from '@/utils/slug';
import type { LrcLine } from '@/services/lyrics/lrclib';
import type { Song } from '@/types';
import { FavButton } from '../FavButton';
import { IconButton } from '../IconButton';
import { Marquee } from '../Marquee';
import { SparkleIcon, XIcon } from '../Icons';
import '@/styles/shell/now-panel.css';

/** What happens when the queue runs out, in the queue's own words. */
function useEndNote(): string {
  const autoplay = useSettingsStore((s) => s.autoplay);
  const repeat = usePlayerStore((s) => s.repeat);
  return autoplay && repeat === 'off' ? 'Autoplay plays similar songs when this one ends.' : 'You’re at the end of this queue. Add a song to keep listening.';
}

/**
 * The line just sung, the line being sung and the next one. A fixed height,
 * so nothing under the card moves as the lines change; the playback clock is
 * read here, in this leaf, and nowhere above it.
 */
function LiveLines({ song, lines }: { song: Song; lines: LrcLine[] }) {
  const time = usePlayerStore((s) => s.currentTime);
  const offset = useLyricsOffsetStore((s) => s.offsets[song.id] ?? 0);
  const [before, now, after] = useMemo(() => {
    const i = activeLyricIndex(lines, time, offset);
    return [i > 0 ? lines[i - 1]?.text : '', i >= 0 ? lines[i]?.text : '', lines[i + 1]?.text ?? ''];
  }, [lines, time, offset]);
  return (
    <>
      <span className="vx-now-line">{before || '\u00a0'}</span>
      <span className="vx-now-line is-now">{now || '♪'}</span>
      <span className="vx-now-line">{after || '\u00a0'}</span>
    </>
  );
}

function LyricsCard({ song }: { song: Song }) {
  const { data } = useSyncedLyrics(song);
  const plain = !data?.synced && data?.plain ? data.plain.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 3) : [];
  if (!data?.synced?.length && !plain.length) return null;
  return (
    <section aria-label="Lyrics">
      <Link to={`/lyrics/${song.id}`} className="vx-now-card is-lyrics">
        <span className="vx-now-label">Lyrics</span>
        {data?.synced?.length
          ? <LiveLines song={song} lines={data.synced} />
          : plain.map((l, i) => <span key={i} className={i === 0 ? 'vx-now-line is-now' : 'vx-now-line'}>{l}</span>)}
      </Link>
    </section>
  );
}

/** Who made it: the credited people, each with their part. */
function CreditsCard({ song }: { song: Song }) {
  const people = useMemo(() => {
    const byName = new Map<string, { id: string; name: string; roles: string[] }>();
    const add = (id: string, name: string, role: string) => {
      const had = byName.get(name) ?? { id, name, roles: [] };
      if (role && !had.roles.includes(role)) had.roles.push(role);
      byName.set(name, had);
    };
    for (const a of song.artists) add(a.id, a.name, 'Artist');
    for (const c of song.credits ?? []) add(c.id, c.name, (c.role ?? '').replace(/_/g, ' ').replace(/^./, (x) => x.toUpperCase()));
    return [...byName.values()].slice(0, 4);
  }, [song]);
  if (!people.length) return null;
  return (
    <section aria-label="Credits" className="vx-now-card">
      <h3>Credits</h3>
      <ul className="vx-now-credits">
        {people.map((p) => (
          <li key={p.name}>
            {p.id ? <Link to={artistPath(p)}>{p.name}</Link> : <span className="is-name">{p.name}</span>}
            <span>{p.roles.join(', ')}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function PanelHead({ title, to, closeLabel, onClose }: { title: string; to?: string; closeLabel: string; onClose: () => void }) {
  return (
    <div className="vx-now-head">
      {to ? <h2><Link to={to}>{title}</Link></h2> : <h2>{title}</h2>}
      <IconButton size="sm" label={closeLabel} onClick={onClose}><XIcon className="w-5 h-5" /></IconButton>
    </div>
  );
}

function QueueView({ song }: { song: Song }) {
  const t = useT();
  const queue = usePlayerStore((s) => s.queue);
  const index = usePlayerStore((s) => s.index);
  const runs = usePlayerStore((s) => s.runs);
  const context = usePlayerStore((s) => s.context);
  const endNote = useEndNote();
  const { close } = useRightPanel();
  const line = songLine(song);
  // The sections of the Queue page: songs the listener added, the rest of the list, then Autoplay.
  const sections = useMemo(() => {
    const out: Array<{ run: string; start: number; songs: Song[] }> = [];
    queue.slice(index + 1, index + 51).forEach((s, i) => {
      const run = runs[index + 1 + i] ?? 'context';
      const last = out[out.length - 1];
      if (last?.run === run) last.songs.push(s);
      else out.push({ run, start: index + 1 + i, songs: [s] });
    });
    return out;
  }, [queue, runs, index]);
  const heading = (run: string): string => (run === 'queued' ? 'Next in queue' : run === 'autoplay' ? 'Autoplay' : context?.label ? `Next from: ${context.label}` : 'Up next');
  return (
    <aside aria-label={t('Queue')} className="vx-now-panel">
      <PanelHead title={t('Queue')} closeLabel="Close the queue" onClose={close} />
      <h3 className="vx-now-sub">Now playing</h3>
      <div className="vx-upnext is-rail">
        <div className="vx-upnext-row is-now">
          <img src={bestImage(song.images, 150)} onError={(e) => ((e.target as HTMLImageElement).src = FALLBACK_ART)} alt="" />
          <span className="vx-upnext-text">
            <span className="vx-upnext-title">{line.title}</span>
            <span className="vx-upnext-meta">{[line.album, line.artist].filter(Boolean).join(' – ')}</span>
          </span>
        </div>
      </div>
      {sections.length === 0 && <p className="vx-now-note">{endNote}</p>}
      {sections.map((s) => (
        <div key={`${s.run}-${s.start}`}>
          <h3 className="vx-now-sub">{heading(s.run)}</h3>
          <UpNextRows songs={s.songs} start={s.start} />
        </div>
      ))}
      <Link to="/queue" className="vx-now-more">Open the full queue</Link>
    </aside>
  );
}

function PlayingView({ song }: { song: Song }) {
  const t = useT();
  const navigate = useNavigate();
  const queue = usePlayerStore((s) => s.queue);
  const index = usePlayerStore((s) => s.index);
  const context = usePlayerStore((s) => s.context);
  const why = useReasonStore((s) => s.reasons[song.id]);
  const endNote = useEndNote();
  const { close } = useRightPanel();
  const upNext = queue.slice(index + 1, index + 4);
  const lead = song.artists[0];
  let artist: ReactNode = <p className="vx-now-artist">{song.subtitle}</p>;
  if (lead?.id) artist = <Link to={artistPath(lead)} className="vx-now-artist">{song.subtitle}</Link>;
  return (
    <aside aria-label={t('Now playing')} className="vx-now-panel">
      <PanelHead title={context?.label || t('Now playing')} to={context?.path} closeLabel="Hide the Now playing view" onClose={close} />
      <button type="button" onClick={() => navigate('/now-playing')} aria-label={t('Open full screen player')} className="vx-now-art">
        <img src={bestImage(song.images, 500)} onError={(e) => ((e.target as HTMLImageElement).src = FALLBACK_ART)} alt="" />
      </button>
      <div className="vx-now-song">
        <div className="min-w-0">
          <Marquee text={song.title} className="vx-now-title" />
          {artist}
        </div>
        <FavButton song={song} />
      </div>
      {why && <p className="vx-now-why"><SparkleIcon /><span>{why}</span></p>}
      <LyricsCard song={song} />
      <CreditsCard song={song} />
      <section aria-label="Next in queue" className="vx-now-card">
        <div className="vx-now-card-head">
          <h3>Next in queue</h3>
          <button type="button" className="vx-now-link" onClick={() => useUiStore.getState().setRailView('queue')}>Open queue</button>
        </div>
        {upNext.length ? <UpNextRows songs={upNext} start={index + 1} /> : <p className="vx-now-note">{endNote}</p>}
      </section>
    </aside>
  );
}

/**
 * The right of the frame on a computer (1024px and up): the playing song
 * (cover, artists, lyrics, credits, what is next) or the queue. The player
 * bar's two switches open it; its × hides it. AppLayout mounts it only while
 * useRightPanel says it shows, so a phone never fetches its lyrics or its
 * large cover.
 */
export function NowPanel() {
  const song = useCurrentSong();
  const view = useUiStore((s) => s.railView);
  if (!song) return null;
  return view === 'queue' ? <QueueView song={song} /> : <PlayingView song={song} />;
}
