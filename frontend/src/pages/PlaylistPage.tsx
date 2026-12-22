import { useMemo } from 'react';
import { useParams } from 'react-router-dom';
import { extractId, playlistPath } from '@/utils/slug';
import { useCanonicalRedirect, useJsonLd } from '@/hooks/useSeo';
import { fromAppPlaylist, playlistPage } from '@/seo';
import { usePageMeta } from '@/hooks/usePageMeta';
import { usePlaylist } from '@/features/playlists/usePlaylist';
import { usePlayerStore } from '@/store/playerStore';
import { SongRow, TrackListHead } from '@/components/SongRow';
import { EntityAction, EntityHeader, EntityMenu, EntityMeta, PlayFab, songsLabel, totalDuration } from '@/components/EntityHeader';
import { languageLabel } from '@/constants/languages';
import { ListRecommendations } from '@/features/recommendations/ListRecommendations';
import { HeaderSkeleton, ListSkeleton } from '@/components/Skeletons';
import { EmptyState, ErrorState } from '@/components/States';
import { ShareIcon, ShuffleIcon } from '@/components/Icons';
import { bestImage, FALLBACK_ART } from '@/utils/images';
import { SaveButton } from '@/components/SaveButton';
import { DownloadButton } from '@/components/DownloadButton';
import { useKeptPlaylist } from '@/features/downloads/useKept';
import { shareLink } from '@/utils/share';

export default function PlaylistPage() {
  const { id: rawId } = useParams();
  const id = extractId(rawId);
  const { data: fetched, isLoading, isError, refetch } = usePlaylist(id);
  // 1.38 — a downloaded playlist opens from the device when the catalogue cannot be reached.
  const kept = useKeptPlaylist(fetched ? undefined : id);
  const playlist = fetched ?? kept;
  const toKeep = useMemo(() => (playlist ? { key: `playlist:${playlist.id}`, title: playlist.title, path: playlistPath(playlist), images: playlist.images, songs: playlist.songs, page: playlist } : null), [playlist]);
  const playQueue = usePlayerStore((s) => s.playQueue);
  const enqueueAll = usePlayerStore((s) => s.enqueueAll);
  const canonicalPath = playlist ? playlistPath(playlist) : undefined;
  useCanonicalRedirect(canonicalPath);
  const seo = playlist ? playlistPage(fromAppPlaylist(playlist)) : null;
  usePageMeta({
    title: seo?.title,
    description: seo?.description,
    image: playlist ? bestImage(playlist.images, 500) : undefined,
    type: 'music.playlist',
    canonicalPath,
  });
  useJsonLd(seo && seo.jsonLd);

  if (isLoading && !playlist) return <div className="max-w-screen-xl mx-auto"><HeaderSkeleton /><ListSkeleton /></div>;
  if (!playlist || (isError && !kept && !fetched)) return <ErrorState retry={() => refetch()} />;

  const art = bestImage(playlist.images, 500);
  const count = playlist.songCount ?? playlist.songs.length;
  const shufflePlay = () => {
    if (!playlist.songs.length) return;
    const p = usePlayerStore.getState();
    p.playQueue(playlist.songs, 0, { shuffle: true });
  };

  return (
    <div className="vx-entity">
      <EntityHeader
        kind="Playlist"
        title={playlist.title}
        titleText={playlist.title}
        artUrl={art}
        art={<img src={art} onError={(e) => ((e.target as HTMLImageElement).src = FALLBACK_ART)} alt="" data-deter-context />}
        description={playlist.subtitle && !/^\d+\s+songs?$/i.test(playlist.subtitle.trim()) ? playlist.subtitle : undefined}
        meta={
          <EntityMeta
            items={[
              playlist.language && languageLabel(playlist.language),
              count ? songsLabel(count) : null,
              totalDuration(playlist.songs),
            ]}
          />
        }
        actions={
          <>
            {playlist.songs.length > 0 && <PlayFab size="lg" label="Play all" onClick={() => playQueue(playlist.songs, 0, { all: true })} />}
            {playlist.songs.length > 0 && (
              <EntityAction label="Shuffle play" onClick={shufflePlay}><ShuffleIcon /></EntityAction>
            )}
            {toKeep && <DownloadButton list={toKeep} live={!!fetched} />}
            <SaveButton variant="icon" entity={{ id: playlist.id, kind: 'playlist', title: playlist.title, subtitle: playlist.subtitle, image: bestImage(playlist.images, 300) }} />
            <EntityAction label="Share" onClick={() => void shareLink(playlistPath(playlist), playlist.title)}><ShareIcon /></EntityAction>
            <EntityMenu
              items={[playlist.songs.length > 0 && { label: 'Add to queue', onSelect: () => enqueueAll(playlist.songs) }]}
            />
          </>
        }
      />
      {playlist.songs.length === 0 ? (
        <EmptyState title="No songs returned" message="We couldn’t load songs for this playlist right now." />
      ) : (
        <div className="vx-tracklist">
          <TrackListHead />
          {playlist.songs.map((song, i) => <SongRow key={`${song.id}-${i}`} song={song} songs={playlist.songs} index={i} />)}
        </div>
      )}
      <ListRecommendations listId={`playlist-${playlist.id}`} songs={playlist.songs} />
    </div>
  );
}
