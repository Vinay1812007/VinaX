import { Link } from 'react-router-dom';
import { usePageMeta } from '@/hooks/usePageMeta';
import { moodPageSeo } from '@/seo/pages';
import { useJsonLd } from '@/hooks/useSeo';
import { ORIGIN as SITE_ORIGIN } from '@/seo/brand';
import { songPath } from '@/utils/slug';
import { flattenSongPages, useInfiniteSongs } from '@/features/search/useInfiniteSongs';
import { InfiniteSentinel } from '@/components/InfiniteSentinel';
import { usePlayerStore } from '@/store/playerStore';
import { SongRow } from '@/components/SongRow';
import { ListSkeleton } from '@/components/Skeletons';
import { EmptyState, ErrorState } from '@/components/States';
import { HUB_LANGUAGES, languageLabel } from '@/constants/languages';
import { hubName, type MoodHub } from '@/constants/hubs';
import { SectionHeader } from '@/components/SectionHeader';
import { ChevronRightIcon, MusicIcon, ShuffleIcon } from '@/components/Icons';
import { EntityAction, EntityHeader, EntityMeta, PlayFab, songsLabel } from '@/components/EntityHeader';
import { HubCover } from '@/features/discover/HubCover';
import { HUB_TONE, HubMoodTiles } from '@/features/discover/HubMoodTiles';
import '@/styles/pages/browse.css';

/**
 * Mood × language landing page (/telugu-romantic-songs …): a real, playable
 * page for the exact queries people type into a search engine, sourced
 * live from the catalogue; the build writes the crawler's copy (seo/hubs.ts).
 */
export default function MoodHubPage({ language, mood }: { language: string; mood: MoodHub }) {
  const label = languageLabel(language);
  const q = useInfiniteSongs(`${label} ${mood.query}`);
  const songs = flattenSongPages(q.data?.pages);
  const playQueue = usePlayerStore((s) => s.playQueue);
  const path = `/${language}-${mood.slug}-songs`;
  const [tone, Icon] = HUB_TONE[mood.slug] ?? [1, MusicIcon];
  const plain = hubName(label, mood, true);
  const title = plain.charAt(0).toUpperCase() + plain.slice(1);

  // The static page's words (src/seo/pages.ts).
  const seo = moodPageSeo(language, mood.slug);
  usePageMeta({ title: seo?.title ?? title, description: seo?.description, canonicalPath: path });
  useJsonLd(
    songs.length > 0 && {
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      name: hubName(label, mood),
      numberOfItems: Math.min(songs.length, 25),
      itemListElement: songs.slice(0, 25).map((s, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        url: `${SITE_ORIGIN}${songPath(s)}`,
      })),
    },
  );

  return (
    <div className="vx-browse vx-browse-page max-w-screen-2xl mx-auto">
      <Link to={`/${language}-songs`} className="bx-crumb">
        <ChevronRightIcon /> {label} songs
      </Link>
      <div className={`vx-tone-${tone}`}>
        <EntityHeader
          kind="Mood"
          title={title}
          titleText={title}
          tone="var(--tone)"
          art={<HubCover songs={songs} icon={<Icon />} />}
          description={<span className="bx-cap">{mood.blurb}.</span>}
          meta={<EntityMeta items={[label, songs.length > 0 && songsLabel(songs.length)]} />}
          actions={
            // On show while the songs load, so the list below does not drop when they land.
            (q.isLoading || songs.length > 0) && (
              <>
                <PlayFab label="Play all" disabled={!songs.length} onClick={() => playQueue(songs, 0, { all: true })} />
                <EntityAction label="Shuffle" disabled={!songs.length} onClick={() => playQueue(songs, 0, { shuffle: true })}>
                  <ShuffleIcon />
                </EntityAction>
              </>
            )
          }
        />
      </div>

      <section className="vx-section">
        {q.isLoading && <ListSkeleton />}
        <div className="vx-track-list">
          {songs.map((song, i) => (
            <SongRow key={song.id} song={song} songs={songs} index={i} />
          ))}
        </div>
        {/* The old copy said "Pull to refresh" on a page with no pull-to-refresh,
            and did not tell a failure from an empty result. */}
        {q.isError && songs.length === 0 && <ErrorState retry={() => void q.refetch()} />}
        {!q.isLoading && !q.isError && songs.length === 0 && (
          <EmptyState
            title="Nothing here right now"
            message={`No ${plain} surfaced from the catalog just now.`}
            action={
              <button type="button" onClick={() => void q.refetch()} className="btn-secondary min-h-touch">
                Try again
              </button>
            }
          />
        )}
        <InfiniteSentinel
          onVisible={() => q.hasNextPage && !q.isFetchingNextPage && q.fetchNextPage()}
          disabled={!q.hasNextPage}
          loading={q.isFetchingNextPage}
        />
      </section>

      <section className="vx-section" aria-label={`More ${label} moods`}>
        <SectionHeader title={`More ${label} moods`} />
        <HubMoodTiles language={language} exclude={mood.slug} />
      </section>

      <section className="vx-section" aria-label={`${mood.label} songs in other languages`}>
        <SectionHeader title="In other languages" explanation={`${mood.label} songs in every hub language`} />
        <div className="vx-chip-row">
          {HUB_LANGUAGES.filter((l) => l !== language).slice(0, 8).map((l) => (
            <Link key={l} to={`/${l}-${mood.slug}-songs`} className="vx-link-chip">
              {hubName(languageLabel(l), mood, true)}
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
