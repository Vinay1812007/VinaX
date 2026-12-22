import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { usePageMeta } from '@/hooks/usePageMeta';
import { useJsonLd } from '@/hooks/useSeo';
import { ORIGIN as SITE_ORIGIN } from '@/seo/brand';
import { albumPath, artistPath, songPath } from '@/utils/slug';
import { searchAlbums, searchArtists } from '@/services/api';
import { MediaCard } from '@/components/MediaCard';
import { bestImage } from '@/utils/images';
import { playAlbum, playArtist } from '@/features/player/playEntity';
import { useNewForLanguage, useTrendingForLanguage } from '@/features/home/useHomeShelves';
import { flattenSongPages, useInfiniteSongs } from '@/features/search/useInfiniteSongs';
import { InfiniteSentinel } from '@/components/InfiniteSentinel';
import { usePlayerStore } from '@/store/playerStore';
import { SongRow } from '@/components/SongRow';
import { ListSkeleton } from '@/components/Skeletons';
import { ErrorState, InlineError } from '@/components/States';
import { HUB_LANGUAGES, languageLabel } from '@/constants/languages';
import { languagePageSeo } from '@/seo/pages';
import type { Song } from '@/types/music';
import { SectionHeader } from '@/components/SectionHeader';
import { Shelf } from '@/components/Shelf';
import { ChevronRightIcon, PlayIcon, ShuffleIcon } from '@/components/Icons';
import { EntityAction, EntityHeader, EntityMeta, PlayFab } from '@/components/EntityHeader';
import { HubCover } from '@/features/discover/HubCover';
import { HubMoodTiles } from '@/features/discover/HubMoodTiles';
import { LanguageGuide } from '@/features/discover/LanguageGuide';
import { NATIVE_NAMES } from '@/features/discover/scripts';
import { languageTone } from '@/features/discover/tones';
import '@/styles/pages/browse.css';


function HubSection({ heading, explanation, songs, loading, error, retry }: { heading: string; explanation?: string; songs: Song[] | undefined; loading: boolean; error: boolean; retry: () => void }) {
  const playQueue = usePlayerStore((s) => s.playQueue);
  return (
    <section className="vx-section">
      <SectionHeader
        title={heading}
        explanation={explanation}
        action={(loading || (songs?.length ?? 0) > 0) && (
          <button
            type="button"
            disabled={!songs?.length}
            onClick={() => {
              if (songs) playQueue(songs, 0);
            }}
            className="bx-pill"
          >
            <PlayIcon /> Play all
          </button>
        )}
      />
      {loading && <ListSkeleton rows={10} />}
      {/* One section failing is a quiet inline retry; the page-level error
          state is reserved for when nothing on the hub could load. */}
      {error && !songs?.length && <InlineError retry={retry} />}
      <div className="vx-track-list">
        {(songs ?? []).slice(0, 10).map((song, i) => (
          <SongRow key={song.id} song={song} songs={songs ?? []} index={i} />
        ))}
      </div>
    </section>
  );
}

export default function LanguageHubPage({ language }: { language: string }) {
  const label = languageLabel(language);
  const trending = useTrendingForLanguage(language);
  const fresh = useNewForLanguage(language);
  // Package D9 — hub depth: the language's big artists and album hits.
  const artists = useQuery({
    queryKey: ['hub-artists', language],
    queryFn: () => searchArtists(`${label} singers`, 12),
    staleTime: 60 * 60_000,
  });
  const albums = useQuery({
    queryKey: ['hub-albums', language],
    queryFn: () => searchAlbums(`${label} hit albums`, 12),
    staleTime: 60 * 60_000,
  });
  const more = useInfiniteSongs(`${label} songs`);
  const shelfIds = new Set([...(trending.data ?? []), ...(fresh.data ?? [])].map((s) => s.id));
  const moreSongs = flattenSongPages(more.data?.pages).filter((s) => !shelfIds.has(s.id));
  // Both headline shelves failed with nothing cached: say so, once, with a retry
  // (this page used to render its header over a silent blank).
  const shelvesFailed = trending.isError && fresh.isError && !trending.data?.length && !fresh.data?.length;
  const native = NATIVE_NAMES[language];
  const title = `${label} songs`;
  const headline = [...(trending.data ?? []), ...(fresh.data ?? []).filter((s) => !(trending.data ?? []).some((t) => t.id === s.id))];
  const playQueue = usePlayerStore((s) => s.playQueue);

  // The static page's words (src/seo/pages.ts).
  const seo = languagePageSeo(language);
  usePageMeta({ title: seo.title, description: seo.description, canonicalPath: `/${language}-songs/` });
  useJsonLd(
    (trending.data?.length ?? 0) > 0 && {
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      name: `Trending ${label} Songs`,
      itemListOrder: 'https://schema.org/ItemListOrderDescending',
      numberOfItems: Math.min(trending.data?.length ?? 0, 20),
      itemListElement: (trending.data ?? []).slice(0, 20).map((s, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        url: `${SITE_ORIGIN}${songPath(s)}`,
      })),
    },
  );

  return (
    <div className="vx-browse vx-browse-page max-w-screen-2xl mx-auto">
      <Link to="/languages" className="bx-crumb">
        <ChevronRightIcon /> Languages
      </Link>
      <div className={languageTone(language)}>
        <EntityHeader
          kind="Language"
          title={title}
          titleText={title}
          tone="var(--tone)"
          art={<HubCover language={language} />}
          meta={
            <EntityMeta
              items={[
                native && language !== 'english' ? (
                  <span lang={native.lang} dir={native.dir}>
                    {native.text}
                  </span>
                ) : null,
                'Trending, new releases and every mood',
              ]}
            />
          }
          actions={
            // On show while the songs load, so the sections below do not drop when they land.
            (trending.isLoading || fresh.isLoading || headline.length > 0) && (
              <>
                <PlayFab label={`Play ${label} songs`} disabled={!headline.length} onClick={() => playQueue(headline, 0, { all: true })} />
                <EntityAction label={`Shuffle ${label} songs`} disabled={!headline.length} onClick={() => playQueue(headline, 0, { shuffle: true })}>
                  <ShuffleIcon />
                </EntityAction>
              </>
            )
          }
        />
      </div>

      {shelvesFailed ? (
        <ErrorState
          retry={() => {
            void trending.refetch();
            void fresh.refetch();
            if (more.isError) void more.refetch();
          }}
        />
      ) : (
        <>
          <HubSection heading="Trending now" explanation={`Popular ${label} songs in the catalogue`} songs={trending.data} loading={trending.isLoading} error={trending.isError} retry={() => void trending.refetch()} />
          <HubSection heading="New releases" explanation={`The latest ${label} songs`} songs={fresh.data} loading={fresh.isLoading} error={fresh.isError} retry={() => void fresh.refetch()} />
        </>
      )}

      {(artists.data?.length ?? 0) >= 4 && (
        <Shelf title={`Top ${label} artists`}>
          {(artists.data ?? []).map((a) => (
            <MediaCard
              key={a.id}
              to={artistPath(a)}
              image={bestImage(a.images)}
              images={a.images}
              title={a.name}
              subtitle="Artist"
              round
              onPlay={() => void playArtist(a.id, a.name)}
            />
          ))}
        </Shelf>
      )}

      {(albums.data?.length ?? 0) >= 4 && (
        <Shelf title={`${label} albums`}>
          {(albums.data ?? []).map((al) => (
            <MediaCard
              key={al.id}
              to={albumPath(al)}
              image={bestImage(al.images)}
              images={al.images}
              title={al.title}
              subtitle={al.subtitle || 'Album'}
              onPlay={() => void playAlbum(al.id, al.title)}
            />
          ))}
        </Shelf>
      )}

      <section className="vx-section" aria-label={`${label} songs by mood`}>
        <SectionHeader title="Browse by mood" explanation={`${label} songs for every feeling`} />
        <HubMoodTiles language={language} />
      </section>

      <LanguageGuide language={language} label={label} />

      <section className="vx-section">
        <SectionHeader title={`More ${label} songs`} />
        <div className="vx-track-list">
          {moreSongs.map((song, i) => (
            <SongRow key={song.id} song={song} songs={moreSongs} index={i} />
          ))}
        </div>
        <InfiniteSentinel
          onVisible={() => more.hasNextPage && !more.isFetchingNextPage && more.fetchNextPage()}
          disabled={!more.hasNextPage}
          loading={more.isFetchingNextPage}
        />
      </section>

      <section className="vx-section" aria-label="More languages">
        <SectionHeader title="More languages" />
        <div className="vx-chip-row">
          {HUB_LANGUAGES.filter((l) => l !== language).map((l) => (
            <Link key={l} to={`/${l}-songs`} className="vx-link-chip">
              {languageLabel(l)} songs
            </Link>
          ))}
          <Link to="/moods" className="vx-link-chip">Music by mood</Link>
          <Link to="/movies" className="vx-link-chip">Movie soundtracks</Link>
          <Link to="/charts" className="vx-link-chip">Top charts</Link>
        </div>
      </section>
    </div>
  );
}
