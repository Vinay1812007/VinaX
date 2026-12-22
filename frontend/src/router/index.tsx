import { lazy, Suspense } from 'react';
// Detail pages: fetched ahead from a tile (hover, focus, touch) so they open without a blank frame and the cover can morph in.
import { preloadable, registerPreload } from './preload';
import { SiteGate } from '@/components/SiteGate';
import { AuthGate } from '@/components/AuthGate';
import { createBrowserRouter, Navigate, useParams } from 'react-router-dom';
import { AppLayout } from '@/layouts/AppLayout';
import { RouteError } from '@/components/ErrorBoundary';
import { HUB_LANGUAGES } from '@/constants/languages';
import { MOOD_HUBS } from '@/constants/hubs';
import { isNativePlatform } from '@/services/native';
import { useDownloadsStore } from '@/store/downloadsStore';
import { standaloneWeb } from '@/utils/platform';

/**
 * v5.5.2 — native offline boot: opening the Android app with no internet used
 * to land on Home, which can do nothing without a network. When the listener
 * has saved songs, land them straight on the Downloads screen instead — the
 * one place the app is fully useful offline. Runs before the router is
 * created so the first render already IS the Downloads page (no flash, no
 * history entry back to a dead Home).
 * 1.16 — the same for the web app opened from the Home Screen, which saves
 * songs too.
 */
function offlineBootRedirect(): void {
  try {
    if (!isNativePlatform() && !standaloneWeb()) return;
    if (navigator.onLine) return;
    if (window.location.pathname !== '/') return;
    const hasDownloads = Object.keys(useDownloadsStore.getState().items).length > 0;
    if (!hasDownloads) return;
    window.history.replaceState(null, '', '/offline');
  } catch {
    /* never let a boot nicety break boot */
  }
}
offlineBootRedirect();

/** v5.17.0 — Settings → Startup page: open Search / Library / where you left off. */
function startPageRedirect(): void {
  try {
    if (window.location.pathname !== '/' || window.location.search || window.location.hash) return;
    if (window.history.length > 1 && sessionStorage.getItem('vinax.booted')) return;
    sessionStorage.setItem('vinax.booted', '1');
    const st = (JSON.parse(localStorage.getItem('vinax.settings.v1') ?? '{}') as { state?: { startPage?: string } }).state;
    const pref = st?.startPage ?? 'home';
    const target = pref === 'search' ? '/search' : pref === 'library' ? '/library' : pref === 'last' ? (localStorage.getItem('vinax.last-route') || '/') : '/';
    if (target !== '/' && /^\/[a-z-]*$/.test(target)) window.history.replaceState(null, '', target);
  } catch {
    /* never let a boot nicety break boot */
  }
}
startPageRedirect();

// Route-based code splitting: every page is its own chunk.
const HomePage = lazy(() => import('@/pages/HomePage'));
const DiscoverPage = lazy(() => import('@/pages/DiscoverPage'));
const ChartsPage = lazy(() => import('@/pages/ChartsPage'));
const ChartLandingPage = lazy(() => import('@/pages/ChartLandingPage'));
const BrowseCategoryPage = lazy(() => import('@/pages/BrowseCategoryPage'));
const AzBrowsePage = lazy(() => import('@/pages/AzBrowsePage'));
const PodcastsPage = lazy(() => import('@/pages/PodcastsPage'));
const PodcastPage = lazy(() => import('@/pages/PodcastPage'));
const DailyPuzzlePage = lazy(() => import('@/pages/DailyPuzzlePage'));
const DownloadPage = lazy(() => import('@/pages/DownloadPage'));
const DriveModePage = lazy(() => import('@/pages/DriveModePage'));
const DiscoPage = lazy(() => import('@/pages/DiscoPage'));
const MadeForYouPage = lazy(() => import('@/pages/MadeForYouPage'));
const WeeklyMixPage = lazy(() => import('@/pages/WeeklyMixPage'));
const SearchPage = lazy(() => import('@/pages/SearchPage'));
const SongPage = registerPreload('/song/', preloadable(() => import('@/pages/SongPage')));
const AlbumPage = registerPreload('/album/', preloadable(() => import('@/pages/AlbumPage')));
const PlaylistPage = registerPreload('/playlist/', preloadable(() => import('@/pages/PlaylistPage')));
const ArtistPage = registerPreload('/artist/', preloadable(() => import('@/pages/ArtistPage')));
const ArtistSongsPage = lazy(() => import('@/pages/ArtistSongsPage'));
const LyricsPage = lazy(() => import('@/pages/LyricsPage'));
const LibraryPage = lazy(() => import('@/pages/LibraryPage'));
const FavoritesPage = lazy(() => import('@/pages/FavoritesPage'));
const ListenLaterPage = lazy(() => import('@/pages/ListenLaterPage'));
const FollowingPage = lazy(() => import('@/pages/FollowingPage'));
const HistoryPage = lazy(() => import('@/pages/HistoryPage'));
const QueuePage = lazy(() => import('@/pages/QueuePage'));
const LanguagesPage = lazy(() => import('@/pages/LanguagesPage'));
const LanguageHubPage = lazy(() => import('@/pages/LanguageHubPage'));
const MoodHubPage = lazy(() => import('@/pages/MoodHubPage'));
const MoviesPage = lazy(() => import('@/pages/MoviesPage'));
const MoodsPage = lazy(() => import('@/pages/MoodsPage'));
const TasteProfilePage = lazy(() => import('@/pages/TasteProfilePage'));
const SettingsPage = lazy(() => import('@/pages/SettingsPage'));
const CacheInfoPage = lazy(() => import('@/pages/CacheInfoPage'));
const AboutPage = lazy(() => import('@/pages/AboutPage'));
const HelpPage = lazy(() => import('@/pages/HelpPage'));
const StatsPage = lazy(() => import('@/pages/StatsPage'));
// VinaX Recap: the year in music (features/recap).
const RecapPage = lazy(() => import('@/pages/RecapPage'));
const ProfilePage = lazy(() => import('@/pages/ProfilePage'));
const SharedPlaylistPage = lazy(() => import('@/pages/SharedPlaylistPage'));
const OfflinePage = lazy(() => import('@/pages/OfflinePage'));
const ListenTogetherPage = lazy(() => import('@/pages/ListenTogetherPage'));
const CollectionPage = registerPreload('/collection/', preloadable(() => import('@/pages/CollectionPage')));
const SmartCollectionPage = lazy(() => import('@/pages/SmartCollectionPage'));
const KaraokePage = lazy(() => import('@/pages/KaraokePage'));
const PrivacyPage = lazy(() => import('@/pages/PrivacyPage'));
const TermsPage = lazy(() => import('@/pages/TermsPage'));
const ContactPage = lazy(() => import('@/pages/ContactPage'));
const DmcaPage = lazy(() => import('@/pages/DmcaPage'));
const NotFoundPage = lazy(() => import('@/pages/NotFoundPage'));
// Round 8 — Share to VinaX: the share target of the installed web app and the Android app.
const SharePage = lazy(() => import('@/pages/SharePage'));
// v5.7.9 — music videos: browse. 1.17.2 — Flow is the one video player.
const VideosPage = lazy(() => import('@/pages/VideosPage'));

/**
 * 1.17.2 — the separate /video/<id> player folded into Flow. Old shared
 * links, the Android app's links and installed apps open Flow on that video
 * (the address is features/flow/reels flowVideoPath, written out here so the
 * router keeps Flow's code out of the first load).
 */
function VideoToFlow() {
  const { id = '' } = useParams();
  return <Navigate to={id ? `/flow?v=${encodeURIComponent(id)}` : '/flow'} replace />;
}
// 8.2.0 — Radio: endless music from a song, an artist, a mood or a station.
const RadioPage = lazy(() => import('@/pages/RadioPage'));
// Browse pages: New Releases, Top Artists, Top Playlists.
const NewReleasesPage = lazy(() => import('@/pages/NewReleasesPage'));
const TopArtistsPage = lazy(() => import('@/pages/TopArtistsPage'));
const TopPlaylistsPage = lazy(() => import('@/pages/TopPlaylistsPage'));
// 10.1 — Flow: a full-screen, swipeable feed of song previews.
const FlowPage = lazy(() => import('@/pages/FlowPage'));
// VinaX AI — the chat assistant (src/features/vinaxai, README.md (VinaX AI)).
const VinaXAIPage = lazy(() => import('@/pages/VinaXAIPage'));
// A shared VinaX AI chat: read-only, opens signed out.
const VinaXAISharePage = lazy(() => import('@/pages/VinaXAISharePage'));
// Every artifact the listener's VinaX AI chats made.
// Design system v2 style guide: unlinked, noindex, never precached.
const DesignPage = lazy(() => import('@/pages/DesignPage'));
// Sign in, create an account, set a new password: own pages (one chunk), outside the app shell.
const AuthPage = lazy(() => import('@/pages/auth'));

export const router = createBrowserRouter([
  // The old spelling of the chat address. Case-sensitive on purpose: the
  // router ignores case by default, which would catch /vinaxai itself.
  { path: '/VinaXAI', caseSensitive: true, element: <Navigate to="/vinaxai" replace /> },
  { path: '/VinaXAI/*', caseSensitive: true, element: <Navigate to="/vinaxai" replace /> },
  ...(['login', 'signup', 'forgot'] as const).map((page) => ({
    path: page === 'forgot' ? '/forgot-password' : `/${page}`,
    element: (
      <SiteGate>
        <Suspense fallback={<main className="min-h-dvh bg-ink-950" aria-busy="true" />}>
          <AuthPage page={page} />
        </Suspense>
      </SiteGate>
    ),
    errorElement: <RouteError />,
  })),
  {
    path: '/',
    element: (
      <SiteGate>
      <AuthGate>
        <AppLayout />
            </AuthGate>
      </SiteGate>
    ),
    errorElement: <RouteError />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'home', element: <Navigate to="/" replace /> },
      { path: 'discover', element: <DiscoverPage /> },
      { path: 'charts', element: <ChartsPage /> },
      { path: 'top-songs', element: <ChartLandingPage variant="top" /> },
      { path: 'trending', element: <ChartLandingPage variant="trending" /> },
      { path: 'most-searched', element: <ChartLandingPage variant="most-searched" /> },
      { path: 'new-releases', element: <NewReleasesPage /> },
      { path: 'daily', element: <DailyPuzzlePage /> },
      { path: 'top-artists', element: <TopArtistsPage /> },
      { path: 'top-playlists', element: <TopPlaylistsPage /> },
      { path: 'made-for-you', element: <MadeForYouPage /> },
      // Retired AI pages; frontend/public/_redirects 301s them too.
      { path: 'ai-playlist/*', element: <Navigate to="/" replace /> },
      { path: 'ai/shared/*', element: <Navigate to="/" replace /> },
      { path: 'vinaxai', caseSensitive: true, element: <VinaXAIPage /> },
      { path: 'vinaxai/c/:id', caseSensitive: true, element: <VinaXAIPage /> },
      { path: 'vinaxai/chats', caseSensitive: true, element: <VinaXAIPage /> },
      { path: 'vinaxai/settings', caseSensitive: true, element: <VinaXAIPage /> },
      { path: 'vinaxai/settings/:section', caseSensitive: true, element: <VinaXAIPage /> },
      { path: 'vinaxai/artifacts', caseSensitive: true, element: <VinaXAIPage /> },
      { path: 'vinaxai/tasks', caseSensitive: true, element: <VinaXAIPage /> },
      { path: 'vinaxai/projects', caseSensitive: true, element: <VinaXAIPage /> },
      { path: 'vinaxai/project/:projectId', caseSensitive: true, element: <VinaXAIPage /> },
      { path: 'vinaxai/share/:shareId', caseSensitive: true, element: <VinaXAISharePage /> },
      { path: 'weekly', element: <WeeklyMixPage /> },
      // Mixes was the same mixes as Made for you; old links and saved last routes land there.
      { path: 'mixes', element: <Navigate to="/made-for-you" replace /> },
      { path: 'search', element: <SearchPage /> },
      { path: 'search/:query', element: <SearchPage /> },
      { path: 'song/:id', element: <SongPage /> },
      { path: 'album/:id', element: <AlbumPage /> },
      { path: 'playlist/:id', element: <PlaylistPage /> },
      { path: 'artist/:id', element: <ArtistPage /> },
      { path: 'artist/:id/songs', element: <ArtistSongsPage /> },
      { path: 'lyrics/:id', element: <LyricsPage /> },
      { path: 'library', element: <LibraryPage /> },
      { path: 'favorites', element: <FavoritesPage /> },
      { path: 'later', element: <ListenLaterPage /> },
      { path: 'following', element: <FollowingPage /> },
      { path: 'history', element: <HistoryPage /> },
      { path: 'queue', element: <QueuePage /> },
      { path: 'radio', element: <RadioPage /> },
      { path: 'flow', element: <FlowPage /> },
      // 2026-12-15 — Now Playing is an overlay (layouts/AppLayout.tsx), over the page it was opened from;
      // the route keeps its address, Back and deep links, and renders nothing itself.
      { path: 'now-playing', element: null },
      { path: 'languages', element: <LanguagesPage /> },
      // The Festivals page is retired; old links land on Discover.
      { path: 'festivals', element: <Navigate to="/discover" replace /> },
      ...HUB_LANGUAGES.map((l) => ({ path: `${l}-songs`, element: <LanguageHubPage language={l} /> })),
      // Mood x language landing pages (SEO category layer) — 72 routes.
      ...HUB_LANGUAGES.flatMap((l) =>
        MOOD_HUBS.map((m) => ({ path: `${l}-${m.slug}-songs`, element: <MoodHubPage language={l} mood={m} /> })),
      ),
      // Explore folded into Discover and Regions into Languages; old links,
      // shared URLs and installed apps land there (frontend/public/_redirects 301s them too).
      { path: 'explore', element: <Navigate to="/discover" replace /> },
      { path: 'movies', element: <MoviesPage /> },
      { path: 'moods', element: <MoodsPage /> },
      { path: 'browse/:id', element: <BrowseCategoryPage /> },
      // 2026-12-07 — A–Z browse pages the build writes (src/seo/azindex.ts).
      ...['songs', 'albums', 'artists'].flatMap((k) => [{ path: k, element: <AzBrowsePage /> }, { path: `${k}/:letter`, element: <AzBrowsePage /> }]),
      { path: 'podcasts', element: <PodcastsPage /> },
      { path: 'podcast/:id', element: <PodcastPage /> },
      { path: 'regions', element: <Navigate to="/languages" replace /> },
      { path: 'taste-profile', element: <TasteProfilePage /> },
      { path: 'videos', element: <VideosPage /> },
      { path: 'video/:id', element: <VideoToFlow /> },
      { path: 'settings', element: <SettingsPage /> },
      // Move to a new device is gone: signing in with the same account brings
      // everything across. Old links and QR codes land on Your data.
      { path: 'handoff', element: <Navigate to="/settings#your-data" replace /> },
      { path: 'cache-info', element: <CacheInfoPage /> },
      { path: 'about', element: <AboutPage /> },
      { path: 'privacy', element: <PrivacyPage /> },
      { path: 'terms', element: <TermsPage /> },
      { path: 'contact', element: <ContactPage /> },
      { path: 'dmca', element: <DmcaPage /> },
      { path: 'help', element: <HelpPage /> },
      { path: 'stats', element: <StatsPage /> },
      // VinaX Recap: a year of listening as a full-screen story; /recap opens the year in season.
      { path: 'recap', element: <RecapPage /> },
      { path: 'recap/story', element: <Navigate to="/recap" replace /> },
      { path: 'recap/:year', element: <RecapPage /> },
      { path: 'u/:handle', element: <ProfilePage /> },
      { path: 'p/:id', element: <SharedPlaylistPage /> },
      { path: 'offline', element: <OfflinePage /> },
      { path: 'together', element: <ListenTogetherPage /> },
      { path: 'share', element: <SharePage /> },
      { path: 'collection/:id', element: <CollectionPage /> },
      { path: 'smart/:id', element: <SmartCollectionPage /> },
      { path: 'karaoke', element: <KaraokePage /> },
      { path: 'quiz', element: <Navigate to="/discover" replace /> },
      { path: 'download', element: <DownloadPage /> },
      { path: 'drive', element: <DriveModePage /> },
      { path: 'disco', element: <DiscoPage /> },
      { path: 'design', element: <DesignPage /> },
      // `notFound` lets AuthGate show this page signed out instead of the sign-in wall (QA 2026-12-21).
      { path: '*', element: <NotFoundPage />, handle: { notFound: true } },
    ],
  },
]);
