import { useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import { albumPath, artistPath, extractId } from '@/utils/slug';
import { useCanonicalRedirect, useJsonLd } from '@/hooks/useSeo';
import { usePageMeta } from '@/hooks/usePageMeta';
import { albumPage, fromAppAlbum } from '@/seo';
import { useAlbum } from '@/features/albums/useAlbum';
import { useSimilarAlbumsOf } from '@/features/artists/useSimilar';
import { playAlbum } from '@/features/player/playEntity';
import { Shelf } from '@/components/Shelf';
import { MediaCard } from '@/components/MediaCard';
import { usePlayerStore } from '@/store/playerStore';
import { SongRow, TrackListHead } from '@/components/SongRow';
import { EntityAction, EntityHeader, EntityMenu, EntityMeta, PlayFab, songsLabel, totalDuration } from '@/components/EntityHeader';
import { HeaderSkeleton, ListSkeleton } from '@/components/Skeletons';
import { EmptyState, ErrorState } from '@/components/States';
import { ShareIcon, ShuffleIcon } from '@/components/Icons';
import { bestImage, FALLBACK_ART } from '@/utils/images';
import { SaveButton } from '@/components/SaveButton';
import { DownloadButton } from '@/components/DownloadButton';
import { useKeptAlbum } from '@/features/downloads/useKept';
import { shareLink } from '@/utils/share';
import { languageLabel } from '@/constants/languages';
import { ListRecommendations } from '@/features/recommendations/ListRecommendations';

export default function AlbumPage() {
  const { id: rawId } = useParams();
  const id = extractId(rawId);
  const { data: fetched, isLoading, isError, refetch } = useAlbum(id);
  // 1.38 — a downloaded album opens from the device when the catalogue cannot be reached.
  const kept = useKeptAlbum(fetched ? undefined : id);
  const album = fetched ?? kept;
  const toKeep = useMemo(() => (album ? { key: `album:${album.id}`, title: album.title, path: albumPath(album), images: album.images, songs: album.songs, page: album } : null), [album]);
  const playQueue = usePlayerStore((s) => s.playQueue);
  const enqueueAll = usePlayerStore((s) => s.enqueueAll);
  const similar = useSimilarAlbumsOf(id);
  const canonicalPath = album ? albumPath(album) : undefined;
  useCanonicalRedirect(canonicalPath);
  // The same words and JSON-LD as the page's static copy (src/seo).
  const seo = album ? albumPage(fromAppAlbum(album)) : null;
  usePageMeta({
    title: seo?.title,
    description: seo?.description,
    image: album ? bestImage(album.images, 500) : undefined,
    type: 'music.album',
    canonicalPath,
  });
  useJsonLd(seo && seo.jsonLd);

  if (isLoading && !album) return <div className="max-w-screen-xl mx-auto"><HeaderSkeleton /><ListSkeleton /></div>;
  if (!album || (isError && !kept && !fetched)) return <ErrorState retry={() => refetch()} />;

  const art = bestImage(album.images, 500);
  const artist = album.artists[0];
  // 1.3 — "More like this": the catalogue's similar albums; nothing when it has none.
  const moreLikeThis = (similar.data ?? []).filter((a) => a.id !== album.id);
  const shufflePlay = () => {
    if (!album.songs.length) return;
    const p = usePlayerStore.getState();
    p.playQueue(album.songs, 0, { shuffle: true });
  };

  return (
    <div className="vx-entity">
      <EntityHeader
        kind="Album"
        title={album.title}
        titleText={album.title}
        artUrl={art}
        art={<img src={art} onError={(e) => ((e.target as HTMLImageElement).src = FALLBACK_ART)} alt="" data-deter-context />}
        meta={
          <EntityMeta
            items={[
              artist?.id ? <Link to={artistPath(artist)}>{album.subtitle || artist.name}</Link> : album.subtitle,
              album.year,
              album.language && languageLabel(album.language),
              (album.songCount ?? album.songs.length) ? songsLabel(album.songCount ?? album.songs.length) : null,
              totalDuration(album.songs),
            ]}
          />
        }
        actions={
          <>
            {album.songs.length > 0 && <PlayFab size="lg" label="Play all" onClick={() => playQueue(album.songs, 0, { all: true })} />}
            {album.songs.length > 0 && (
              <EntityAction label="Shuffle play" onClick={shufflePlay}><ShuffleIcon /></EntityAction>
            )}
            {toKeep && <DownloadButton list={toKeep} live={!!fetched} />}
            <SaveButton variant="icon" entity={{ id: album.id, kind: 'album', title: album.title, subtitle: album.subtitle, image: bestImage(album.images, 300) }} />
            <EntityAction label="Share" onClick={() => void shareLink(albumPath(album), album.title)}><ShareIcon /></EntityAction>
            <EntityMenu
              items={[album.songs.length > 0 && { label: 'Add to queue', onSelect: () => enqueueAll(album.songs) }]}
            />
          </>
        }
      />
      {album.songs.length === 0 ? (
        <EmptyState title="Track list unavailable" message="We couldn’t load this album’s tracks right now. Please try again in a moment." />
      ) : (
        <div className="vx-tracklist no-album">
          <TrackListHead />
          {album.songs.map((song, i) => <SongRow key={song.id} song={song} songs={album.songs} index={i} showArt={false} />)}
        </div>
      )}
      <ListRecommendations listId={`album-${album.id}`} songs={album.songs} />
      {moreLikeThis.length > 0 && (
        <div className="vx-esection">
          <Shelf title="More like this">
            {moreLikeThis.map((a) => (
              <MediaCard key={a.id} to={albumPath(a)} image={bestImage(a.images)} images={a.images} title={a.title} subtitle={[a.year, a.subtitle].filter(Boolean).join(' · ')} onPlay={() => void playAlbum(a.id, a.title)} />
            ))}
          </Shelf>
        </div>
      )}
    </div>
  );
}
