import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import type { Song } from '@/types';
import { usePageTitle } from '@/hooks/usePageTitle';
import { useFocusTrap } from '@/hooks/useFocusTrap';
import { useHistoryStore } from '@/store/historyStore';
import { useLibraryStore } from '@/store/libraryStore';
import { usePlayerStore } from '@/store/playerStore';
import { toast } from '@/store/toastStore';
import { getRecentEvents, type StoredEvent } from '@/services/storage/idb';
import { LOG_LIMIT, mergePlays, mergedCoverage } from '@/features/stats/playLog';
import { readForgotten } from '@/features/stats/forgotten';
import { songIndex } from '@/features/stats/artwork';
import { resolveSongs } from '@/features/social/resolve';
import { computeRecap } from '@/features/recap/recap';
import { RECAP_MIN_PLAYS, recapYearFor, validRecapYear, yearBounds, yearIsOver } from '@/features/recap/season';
import { COVERS_MAX } from '@/features/recap/covers';
import { RecapStory } from '@/features/recap/RecapStory';
import { recapCardBlob } from '@/features/recap/shareCard';
import { shareOrSaveImage } from '@/utils/shareImage';
import { XIcon } from '@/components/Icons';
import '@/styles/pages/recap.css';

/** How many of the top songs "Play my top songs" plays. */
const PLAY_COUNT = 25;
/** Top songs whose missing cover or stream is looked up in the catalogue: as many as the columns of covers show. */
const LOOKUP_COUNT = COVERS_MAX;

/** This device's play log (IndexedDB), read once. */
function usePlayLog(): StoredEvent[] | null {
  const [events, setEvents] = useState<StoredEvent[] | null>(null);
  useEffect(() => {
    let live = true;
    void getRecentEvents(LOG_LIMIT).then((ev) => {
      if (live) setEvents(ev);
    });
    return () => {
      live = false;
    };
  }, []);
  return events;
}

const shortDate = (ts: number): string => new Date(ts).toLocaleDateString(undefined, { day: 'numeric', month: 'long' });

/**
 * VinaX Recap (/recap/<year>; /recap opens the year in season). Full screen,
 * over the app. Everything comes from this device: History (the newest 150
 * plays, synced between signed-in devices) merged with this device's longer
 * play log, each play counted once — the same record Your VinaX reads.
 */
export default function RecapPage() {
  const params = useParams();
  const year = params.year === undefined ? recapYearFor() : validRecapYear(params.year);
  if (year === null) return <Navigate to="/recap" replace />;
  return <Recap key={year} year={year} />;
}

function Recap({ year }: { year: number }) {
  usePageTitle(`VinaX Recap ${year}`);
  const navigate = useNavigate();
  const location = useLocation();
  const entries = useHistoryStore((s) => s.entries);
  const favorites = useLibraryStore((s) => s.favorites);
  const playQueue = usePlayerStore((s) => s.playQueue);
  const events = usePlayLog();
  const rootRef = useRef<HTMLDivElement | null>(null);

  const merged = useMemo(
    () => (events ? mergePlays(entries, events, { known: songIndex(entries, favorites), forgotten: readForgotten() }) : null),
    [entries, events, favorites],
  );
  const recap = useMemo(() => (merged ? computeRecap(merged.entries, year, PLAY_COUNT) : null), [merged, year]);
  const soFar = !yearIsOver(year);
  const note = useMemo(() => {
    if (!merged || !recap?.firstPlayTs) return null;
    const cov = mergedCoverage(merged, yearBounds(year).from);
    return !cov.complete && cov.since !== null ? `Your plays on this device go back to ${shortDate(cov.since)}, so the recap counts from then.` : null;
  }, [merged, recap, year]);

  // Plays known only from the log carry no artwork or stream: look up the ones a screen shows or plays.
  const bare = useMemo(() => {
    if (!recap) return [];
    const shown = [
      ...recap.topSongs.slice(0, LOOKUP_COUNT).map((t) => t.song),
      recap.firstSong?.song,
      recap.monthSong,
      ...recap.topArtists.map((a) => a.song),
      ...recap.topAlbums.map((al) => al.song),
    ];
    const missing = shown.filter((s): s is Song => !!s && (!s.images?.length || !s.audio?.length));
    return [...new Set(missing.map((s) => s.id))].map((id) => ({ id }));
  }, [recap]);
  const lookup = useQuery({
    queryKey: ['recap-songs', bare.map((b) => b.id).join(',')],
    queryFn: ({ signal }) => resolveSongs(bare, bare.length, signal),
    enabled: bare.length > 0,
    staleTime: 60 * 60_000,
  });
  const full = useMemo(() => {
    if (!recap) return null;
    const found = new Map<string, Song>((lookup.data ?? []).map((s) => [s.id, s]));
    if (!found.size) return recap;
    const fix = (s: Song): Song => found.get(s.id) ?? s;
    const picture = (name: string): string | null => {
      for (const s of found.values()) {
        const hit = s.artists?.find((a) => a.image && a.name.trim().toLowerCase() === name.toLowerCase());
        if (hit?.image) return hit.image;
      }
      return null;
    };
    return {
      ...recap,
      topSongs: recap.topSongs.map((t) => ({ ...t, song: fix(t.song) })),
      topArtists: recap.topArtists.map((a) => ({ ...a, song: fix(a.song), image: a.image ?? picture(a.name) })),
      topAlbums: recap.topAlbums.map((al) => ({ ...al, song: fix(al.song) })),
      monthSong: recap.monthSong && fix(recap.monthSong),
      firstSong: recap.firstSong ? { ...recap.firstSong, song: fix(recap.firstSong.song) } : null,
    };
  }, [recap, lookup.data]);

  const close = useCallback(() => {
    if (location.key !== 'default') navigate(-1);
    else navigate('/', { replace: true });
  }, [location.key, navigate]);
  useFocusTrap(rootRef, true, close);
  // The trap focuses the first control at mount, before the recap has loaded: once it shows, focus its first control.
  const ready = !!full;
  useEffect(() => {
    if (!ready || rootRef.current?.contains(document.activeElement)) return;
    (rootRef.current?.querySelector<HTMLElement>('button:not([disabled]), a[href]') ?? rootRef.current)?.focus();
  }, [ready]);

  const play = useCallback(() => {
    const songs = (full?.topSongs ?? []).map((t) => t.song).filter((s) => s.audio?.length);
    if (!songs.length) {
      toast('Your top songs could not be loaded right now. Try again in a moment.');
      return;
    }
    playQueue(songs, 0, { from: { kind: 'page', label: `VinaX Recap ${year}`, path: `/recap/${year}` } });
    toast(`Playing your top ${songs.length} songs of ${year}`);
  }, [full, playQueue, year]);

  // The top songs as a playlist, one per year (a second Save adds what is new).
  const save = useCallback(() => {
    const songs = (full?.topSongs ?? []).map((t) => t.song);
    if (!songs.length) return;
    const name = `VinaX Recap ${year}`;
    const lib = useLibraryStore.getState();
    const id = lib.collections.find((c) => c.name === name)?.id || lib.createCollection(name);
    // A visitor gets the sign-in sheet from createCollection and no playlist.
    if (!id) return;
    useLibraryStore.getState().addManyToCollection(id, songs);
    toast(`Saved “${name}” to your library`, { action: { label: 'Open', onClick: () => navigate(`/collection/${id}`) } });
  }, [full, year, navigate]);

  const share = useCallback(async () => {
    if (!full) return;
    try {
      const blob = await recapCardBlob(full, { soFar });
      if (!blob) {
        toast('Could not make the picture on this device.');
        return;
      }
      await shareOrSaveImage(blob, `vinax-recap-${year}.png`, `My VinaX Recap ${year}`);
    } catch {
      toast('Could not share the picture. Try again.');
    }
  }, [full, soFar, year]);

  let body;
  if (!full) {
    body = (
      <div className="vxr-stage vxr-plain" data-palette="night" aria-busy="true">
        <h1 className="vxr-title">VinaX Recap {year}</h1>
        <p className="vxr-lede">Gathering your year…</p>
      </div>
    );
  } else if (full.plays < RECAP_MIN_PLAYS) {
    body = (
      <div className="vxr-stage vxr-plain" data-palette="night">
        <button type="button" className="vxr-icon vxr-plain-close" onClick={close} aria-label="Close the recap">
          <XIcon className="w-5 h-5" />
        </button>
        <h1 className="vxr-brand-name">VinaX Recap {year}</h1>
        <h2 className="vxr-title">Not enough listening yet</h2>
        <p className="vxr-lede">
          Your recap needs at least {RECAP_MIN_PLAYS} plays in {year}.{' '}
          {full.plays === 0 ? 'There are none on this device yet.' : `This device has ${full.plays} so far.`}
        </p>
        <p className="vxr-note">It is made from the listening on this device and never leaves it.</p>
        <div className="vxr-actions">
          <Link to="/" className="vxr-btn is-primary">Start listening</Link>
          <Link to="/stats" className="vxr-btn">See Your VinaX</Link>
        </div>
      </div>
    );
  } else {
    body = (
      <>
        <h1 className="sr-only">VinaX Recap</h1>
        <RecapStory recap={full} soFar={soFar} note={note} onClose={close} onPlay={play} onShare={share} onSave={save} />
      </>
    );
  }

  return (
    <div ref={rootRef} className="vxr" role="dialog" aria-modal="true" aria-label={`VinaX Recap ${year}`} tabIndex={-1}>
      {body}
    </div>
  );
}
