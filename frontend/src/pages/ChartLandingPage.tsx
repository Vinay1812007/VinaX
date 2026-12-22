import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { usePageMeta } from '@/hooks/usePageMeta';
import { useJsonLd } from '@/hooks/useSeo';
import { ORIGIN as SITE_ORIGIN } from '@/seo/brand';
import { songPath } from '@/utils/slug';
import { flattenSongPages, useInfiniteSongs } from '@/features/search/useInfiniteSongs';
import { InfiniteSentinel } from '@/components/InfiniteSentinel';
import { usePlayerStore } from '@/store/playerStore';
import { SongRow } from '@/components/SongRow';
import { ListSkeleton } from '@/components/Skeletons';
import { ErrorState } from '@/components/States';
import { HUB_LANGUAGES, languageLabel } from '@/constants/languages';
import { pageSeo } from '@/seo/pages';
import { SectionHeader } from '@/components/SectionHeader';
import { ChevronRightIcon, ShuffleIcon, WaveformIcon } from '@/components/Icons';
import { EntityAction, EntityHeader, EntityMeta, PlayFab, songsLabel } from '@/components/EntityHeader';
import { HubCover } from '@/features/discover/HubCover';
import { useMostSearchedFeedSongs, useTrendingFeedSongs } from '@/features/home/useCatalogFeeds';
import { useShelfSafety } from '@/features/home/useShelfSafety';
import '@/styles/pages/browse.css';
import { useSettingsStore } from '@/store/settingsStore';
import { getTopSearches } from '@/services/api/catalog';
import { MIN_CHART_SONGS, useVinaxChart } from '@/features/charts/vinaxChart';

export type ChartVariant = 'top' | 'trending' | 'most-searched';

const YEAR = new Date().getFullYear();

interface VariantConfig {
  path: string;
  h1: string;
  title: string;
  desc: string;
  seed: string;
  listName: string;
  showSearches?: boolean;
  /**
   * 1.3 — the feed tried before the search seed. "vinax" is the Worker's
   * "Most played on VinaX this week" chart, used only while at least
   * MIN_CHART_SONGS of its songs pass the listener's safety rules.
   */
  feed?: 'trending' | 'most-searched' | 'vinax';
}

const CONFIG: Record<ChartVariant, VariantConfig> = {
  top: {
    path: '/top-songs',
    h1: 'Top songs',
    // The static page's words (src/seo/pages.ts).
    title: pageSeo('/top-songs')!.title,
    desc: pageSeo('/top-songs')!.description,
    seed: `top hit songs india ${YEAR}`,
    listName: 'Top Songs on VinaX',
    feed: 'vinax',
  },
  trending: {
    path: '/trending',
    h1: 'Trending songs',
    title: pageSeo('/trending')!.title,
    desc: pageSeo('/trending')!.description,
    seed: `trending songs india this week ${YEAR}`,
    listName: 'Trending Songs on VinaX',
    feed: 'trending',
  },
  'most-searched': {
    path: '/most-searched',
    h1: 'Most searched songs',
    title: 'Most Searched Songs & Queries',
    desc: `The songs and searches people look for most on VinaX — across Telugu, Hindi, Tamil and more. Discover what everyone is hunting for. Free.`,
    seed: `most searched popular songs india ${YEAR}`,
    listName: 'Most Searched Songs on VinaX',
    showSearches: true,
    feed: 'most-searched',
  },
};

/** Widths of the chips held while the searches load (two lines on a phone). */
const SEARCH_BONES = [96, 132, 88, 120, 104, 140, 92, 116];

function SearchChips() {
  const langs = useSettingsStore((s) => s.pinnedLanguages);
  const q = useQuery({
    queryKey: ['most-searched-queries', langs.join(',')],
    queryFn: async (): Promise<string[]> => {
      // 1.3 — the catalogue's top searches. The Worker's /api/trending-searches
      // is always empty, so a failure just means no chips.
      try {
        const top = await getTopSearches(langs);
        return [...new Set(top.map((t) => t.name.trim()).filter(Boolean))];
      } catch {
        return [];
      }
    },
    staleTime: 10 * 60_000,
  });
  const queries = q.data ?? [];
  if (!queries.length && !q.isLoading) return null;
  return (
    <section className="vx-section">
      <SectionHeader title="Trending searches" />
      <div className="vx-chip-row">
        {q.isLoading && SEARCH_BONES.map((w, i) => <span key={i} className="skeleton h-9 rounded-full" style={{ width: w }} aria-hidden />)}
        {queries.map((query) => (
          <Link key={query} to={`/search/${encodeURIComponent(query)}`} className="vx-link-chip">
            {query}
          </Link>
        ))}
      </div>
    </section>
  );
}

export default function ChartLandingPage({ variant }: { variant: ChartVariant }) {
  const cfg = CONFIG[variant];
  // 1.3 — the catalogue's own list first (trending feed, "Most Searched" chart),
  // or VinaX's own chart for /top-songs; the search seed when it misses.
  const trendingQ = useTrendingFeedSongs(cfg.feed === 'trending');
  const mostSearchedQ = useMostSearchedFeedSongs(cfg.feed === 'most-searched');
  const vinaxQ = useVinaxChart(cfg.feed === 'vinax');
  const feedQ = cfg.feed === 'trending' ? trendingQ : cfg.feed === 'most-searched' ? mostSearchedQ : cfg.feed === 'vinax' ? vinaxQ : null;
  const allowed = useShelfSafety();
  const feedSongs = feedQ && !feedQ.isError ? (feedQ.data ?? []).filter(allowed) : [];
  const fromFeed = feedSongs.length >= (cfg.feed === 'vinax' ? MIN_CHART_SONGS : 1);
  const fromVinax = fromFeed && cfg.feed === 'vinax';
  const waitingForFeed = !!feedQ?.isLoading;
  const songsQ = useInfiniteSongs(cfg.seed, !fromFeed && !waitingForFeed);
  const songs = fromFeed ? feedSongs : flattenSongPages(songsQ.data?.pages);
  const loading = waitingForFeed || (!fromFeed && songsQ.isLoading);
  const playQueue = usePlayerStore((s) => s.playQueue);

  usePageMeta({ title: cfg.title, description: cfg.desc, canonicalPath: `${cfg.path}/` });
  useJsonLd(
    songs.length > 0 && {
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      name: cfg.listName,
      itemListOrder: 'https://schema.org/ItemListOrderDescending',
      numberOfItems: Math.min(songs.length, 40),
      itemListElement: songs.slice(0, 40).map((s, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        url: `${SITE_ORIGIN}${songPath(s)}`,
        item: {
          '@type': 'MusicRecording',
          '@id': `${SITE_ORIGIN}${songPath(s)}#recording`,
          name: s.title,
          url: `${SITE_ORIGIN}${songPath(s)}`,
        },
      })),
    },
  );

  return (
    <div className="vx-browse vx-browse-page max-w-screen-2xl mx-auto">
      <Link to="/charts" className="bx-crumb">
        <ChevronRightIcon /> Charts
      </Link>
      <div className="vx-tone-1">
        <EntityHeader
          kind="Chart"
          title={cfg.h1}
          titleText={cfg.h1}
          tone="var(--tone)"
          art={<HubCover songs={songs} icon={<WaveformIcon />} />}
          meta={<EntityMeta items={[fromVinax ? 'Most played on VinaX this week' : 'From the catalogue', songs.length > 0 && songsLabel(songs.length)]} />}
          actions={
            // On show while the songs load, so the list below does not drop when they land.
            (loading || songs.length > 0) && (
              <>
                <PlayFab label="Play all" disabled={loading} onClick={() => playQueue(songs, 0, { all: true })} />
                <EntityAction label="Shuffle" disabled={loading} onClick={() => playQueue(songs, 0, { shuffle: true })}>
                  <ShuffleIcon />
                </EntityAction>
              </>
            )
          }
        />
      </div>

      {cfg.showSearches && <SearchChips />}

      <section className="vx-section">
        {loading ? (
          <ListSkeleton />
        ) : !fromFeed && songsQ.isError ? (
          <ErrorState retry={() => void songsQ.refetch()} />
        ) : (
          <>
            <div className="vx-track-list">
              {songs.map((song, i) => (
                <SongRow key={song.id} song={song} songs={songs} index={i} />
              ))}
            </div>
            {!fromFeed && (
              <InfiniteSentinel
                onVisible={() => songsQ.hasNextPage && !songsQ.isFetchingNextPage && songsQ.fetchNextPage()}
                disabled={!songsQ.hasNextPage}
                loading={songsQ.isFetchingNextPage}
              />
            )}
          </>
        )}
      </section>

      <section className="vx-section" aria-label="Top songs by language">
        <SectionHeader title="Top songs by language" explanation="Every language hub, and the other lists" />
        <div className="vx-chip-row">
          {HUB_LANGUAGES.map((l) => (
            <Link key={l} to={`/${l}-songs`} className="vx-link-chip">
              {languageLabel(l)} songs
            </Link>
          ))}
          <Link to="/top-songs" className="vx-link-chip">Top songs</Link>
          <Link to="/trending" className="vx-link-chip">Trending</Link>
          <Link to="/most-searched" className="vx-link-chip">Most searched</Link>
          <Link to="/discover" className="vx-link-chip">Discover</Link>
          <Link to="/movies" className="vx-link-chip">Movie soundtracks</Link>
        </div>
      </section>
    </div>
  );
}
