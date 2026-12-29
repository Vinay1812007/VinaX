import { useCallback, useMemo, useState } from 'react';
import { usePageTitle } from '@/hooks/usePageTitle';
import { useLibraryStore } from '@/store/libraryStore';
import { usePlayerStore } from '@/store/playerStore';
import { SongRow, TrackListHead } from '@/components/SongRow';
import { EntityAction, EntityHeader, EntityMeta, GlyphCover, PlayFab, songsLabel, totalDuration } from '@/components/EntityHeader';
import { VirtualChunks } from '@/components/VirtualChunks';
import { EmptyState } from '@/components/States';
import { Chip } from '@/components/Chip';
import { ShuffleIcon, HeartIcon, SearchIcon, XIcon } from '@/components/Icons';
import { Link } from 'react-router-dom';
import type { Song } from '@/types';
import { DownloadButton } from '@/components/DownloadButton';
import { useSessionState } from '@/hooks/useSessionState';
import { filterSongs, songCount } from '@/features/library/collectionEdit';
import { toast } from '@/store/toastStore';
import { cn } from '@/utils/cn';
import '@/styles/pages/library.css';

type SortMode = 'recent' | 'title' | 'artist';
const SORTS: Array<{ id: SortMode; label: string }> = [
  { id: 'recent', label: 'Recently added' },
  { id: 'title', label: 'Title' },
  { id: 'artist', label: 'Artist' },
];

/** .vx-track-row min-height — the off-screen size estimate for list chunks. */
const SONG_ROW_HEIGHT = 60;
const songKey = (song: Song): string => song.id;

function sortSongs(songs: Song[], mode: SortMode): Song[] {
  if (mode === 'recent') return songs;
  return [...songs].sort((a, b) =>
    mode === 'title' ? a.title.localeCompare(b.title) : a.subtitle.localeCompare(b.subtitle),
  );
}

/**
 * Liked songs. 9.0 "Encore": the Iris → Lagoon cover, play / shuffle /
 * download in the header, and a search over title, artist and album that
 * narrows the list (Play then plays what you see).
 */
export default function FavoritesPage() {
  usePageTitle('Liked songs');
  const favorites = useLibraryStore((s) => s.favorites);
  const playQueue = usePlayerStore((s) => s.playQueue);
  const [sort, setSort] = useSessionState<SortMode>('vinax.favorites.sort.v1', 'recent');
  const [query, setQuery] = useState('');
  const sorted = useMemo(() => sortSongs(filterSongs(favorites, query), sort), [favorites, sort, query]);
  const toKeep = useMemo(() => ({ key: 'liked', title: 'Liked songs', path: '/favorites', images: [], songs: favorites }), [favorites]);
  const filtering = query.trim() !== '';
  // Stable per `sorted`, so list chunks (and the memoised rows) skip re-rendering on unrelated page state.
  const [picked, setPicked] = useState<ReadonlySet<string> | null>(null);
  const selecting = picked !== null;
  const toggle = useCallback((id: string) => setPicked((was) => {
    const next = new Set(was);
    if (!next.delete(id)) next.add(id);
    return next;
  }), []);
  const renderRow = useCallback((song: Song, i: number) => {
    const row = <SongRow song={song} songs={sorted} index={i} />;
    if (!picked) return row;
    return (
      <div className={cn('vx-row-with vx-crow', picked.has(song.id) && 'is-picked')}>
        <span className="vx-crow-check">
          <input type="checkbox" checked={picked.has(song.id)} onChange={() => toggle(song.id)} aria-label={`Select ${song.title}`} className="w-5 h-5 accent-[rgb(var(--ember-500))]" />
        </span>
        <div className="vx-row-main">{row}</div>
      </div>
    );
  }, [sorted, picked, toggle]);
  // In the order the page shows them; a song unliked elsewhere meanwhile is simply not here.
  const chosen = picked ? sorted.filter((s) => picked.has(s.id)) : [];
  const queueChosen = () => {
    usePlayerStore.getState().enqueueAll(chosen);
    setPicked(null);
  };
  const downloadChosen = () => {
    const songs = chosen;
    setPicked(null);
    void import('@/services/downloads/queue').then((m) => {
      const n = m.queueSongs(songs);
      toast(n ? `Downloading ${songCount(n)}` : 'Already downloaded');
    }).catch(() => toast('Couldn’t start the download. Try again.'));
  };
  const removeChosen = () => {
    const removed = useLibraryStore.getState().removeFavorites(chosen.map((s) => s.id));
    setPicked(null);
    if (!removed.length) return;
    toast(`Removed ${songCount(removed.length)} from Liked songs`, {
      action: { label: 'Undo', onClick: () => useLibraryStore.getState().reinsertFavorites(removed) },
      duration: 7000,
    });
  };

  const shufflePlay = () => {
    if (!sorted.length) return;
    playQueue(sorted, 0, { shuffle: true });
  };

  return (
    <div className="vx-entity">
      <EntityHeader
        kind="Playlist"
        title="Liked songs"
        tone="var(--ember-500)"
        art={<GlyphCover tone="liked" icon={<HeartIcon filled />} />}
        meta={<EntityMeta items={[songsLabel(favorites.length), totalDuration(favorites), 'Stored on this device']} />}
        actions={favorites.length > 0 ? (
          <>
            <PlayFab size="lg" label={filtering ? `Play these ${sorted.length}` : 'Play all'} onClick={() => sorted.length && playQueue(sorted, 0, { all: true })} disabled={!sorted.length} />
            <EntityAction label="Shuffle" onClick={shufflePlay} disabled={!sorted.length}><ShuffleIcon /></EntityAction>
            <DownloadButton list={toKeep} />
          </>
        ) : undefined}
      />

      {favorites.length > 0 && (
        <div className="vx-etools">
          <label htmlFor="liked-search" className="sr-only">Search in liked songs</label>
          <span className="vx-lfield">
            <SearchIcon />
            <input
              id="liked-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search in liked songs"
              autoComplete="off"
            />
            {query && (
              <button type="button" onClick={() => setQuery('')} aria-label="Clear search" className="vx-lfield-clear">
                <XIcon className="w-4 h-4" />
              </button>
            )}
          </span>
          <span className="vx-etools-group" role="group" aria-label="Sort liked songs">
            {SORTS.map((m) => (
              <Chip key={m.id} active={sort === m.id} onClick={() => setSort(m.id)}>{m.label}</Chip>
            ))}
            <button type="button" onClick={() => setPicked(selecting ? null : new Set())} aria-pressed={selecting} className="vx-quiet-btn">
              {selecting ? 'Done' : 'Select'}
            </button>
          </span>
          {filtering && (
            <span className="vx-etools-note" role="status">
              {sorted.length ? `${songCount(sorted.length)} match` : 'No songs match'} “{query.trim()}”
            </span>
          )}
        </div>
      )}

      {selecting && favorites.length > 0 && (
        <div role="region" aria-label="Selected songs" className="vx-strip vx-select-bar">
          <span className="vx-select-count" aria-live="polite">{chosen.length} selected</span>
          <button type="button" onClick={() => setPicked(new Set(sorted.map((s) => s.id)))} className="vx-quiet-btn">Select all shown</button>
          <button type="button" onClick={queueChosen} disabled={!chosen.length} className="vx-quiet-btn">Add to queue</button>
          <button type="button" onClick={downloadChosen} disabled={!chosen.length} className="vx-quiet-btn">Download</button>
          <button type="button" onClick={removeChosen} disabled={!chosen.length} className="vx-quiet-btn is-danger">Remove</button>
        </div>
      )}

      {favorites.length === 0 ? (
        <EmptyState
          icon={<HeartIcon className="w-8 h-8" />}
          title="No liked songs yet"
          message="Tap the heart on any song. Favorites power your “Similar to Favorites” recommendations."
          action={<Link to="/discover" className="px-5 py-2.5 rounded-full btn-primary">Discover music</Link>}
        />
      ) : sorted.length === 0 ? (
        <EmptyState
          icon={<SearchIcon className="w-8 h-8" />}
          title="No matches"
          message={`None of your liked songs matches “${query.trim()}”.`}
          action={<button type="button" onClick={() => setQuery('')} className="px-5 min-h-[44px] rounded-full btn-primary">Clear search</button>}
        />
      ) : (
        <div className="vx-tracklist">
          <TrackListHead lead={selecting ? 38 : 0} />
          <VirtualChunks items={sorted} keyOf={songKey} renderItem={renderRow} rowHeight={SONG_ROW_HEIGHT} />
        </div>
      )}
    </div>
  );
}
