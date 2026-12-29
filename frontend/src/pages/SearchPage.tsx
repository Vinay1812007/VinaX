import { DestinationGrid } from '@/components/DestinationGrid';
import { MoodIcon } from '@/components/MoodIcon';
import { SearchWorkspace, SavedSearches } from '@/features/search/SearchWorkspace';
import { RecentSearches } from '@/features/search/RecentSearches';
import { ArtistTopResult, ResultsSkeleton, SongTopResult } from '@/features/search/TopResult';
import { Stagger, StaggerItem } from '@/motion/primitives';
import { BrowseTile, TileGlyph } from '@/features/discover/BrowseTile';
import { refineSongs } from '@/features/search/workspace';
import { useSearchWorkspaceStore, type SearchPreset } from '@/store/searchWorkspaceStore';
import { useLibraryStore } from '@/store/libraryStore';
import { useHistoryStore } from '@/store/historyStore';
import { isNativePlatform } from '@/services/native';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { albumPath, artistPath, playlistPath } from '@/utils/slug';
import { useNavigate, useNavigationType, useParams } from 'react-router-dom';
import { markFeature } from '@/services/analytics/featureUse';
import { usePageTitle } from '@/hooks/usePageTitle';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { SongRow } from '@/components/SongRow';
import { MediaCard } from '@/components/MediaCard';
import { Chip } from '@/components/Chip';
import { CardGridSkeleton, ListSkeleton } from '@/components/Skeletons';
import { EmptyState, ErrorState } from '@/components/States';
import { InfiniteSentinel } from '@/components/InfiniteSentinel';
import { MusicIcon, PlayIcon, QueueIcon, SearchIcon, XIcon } from '@/components/Icons';
import { normalizeQuery, rankSongs, useSearchAll } from '@/features/search/useSearch';
import {
  flattenAlbumPages,
  flattenArtistPages,
  flattenPlaylistPages,
  flattenSongPages,
  useInfiniteAlbums,
  useInfiniteArtists,
  useInfinitePlaylists,
  useInfiniteSongs,
} from '@/features/search/useInfiniteSongs';
import {
  createSttSession,
  probeSttSupport,
  sttSupported,
  type SttSession,
} from '@/features/voice/stt';
import { isSongSort, SONG_SORTS, useSearchStore } from '@/store/searchStore';
import { usePlayerStore } from '@/store/playerStore';
import { useSettingsStore } from '@/store/settingsStore';
import { toast } from '@/store/toastStore';
import { loadProfile } from '@/services/personalization/storage';
import { topArtists } from '@/services/personalization/profile';
import { recordSearchPlay } from '@/services/personalization/updater';
import { fetchWithTimeout } from '@/services/api/client';
import { getTopSearches } from '@/services/api/catalog';
import { getSong, searchTotal } from '@/services/api/saavn';
import { useAllPodcasts, usePodcastMatches } from '@/features/search/podcastSearch';
import { resultCountLine } from '@/features/search/resultCount';
import { pinFor, withPinnedFirst, type SearchPins } from '@/services/search/pins';
import type { Song } from '@/types';
import { playAlbum, playArtist, playPlaylist } from '@/features/player/playEntity';
import { bestImage, FALLBACK_ART } from '@/utils/images';
import { letterAvatar } from '@/utils/avatar';
import { cn } from '@/utils/cn';
import { languageLabel } from '@/constants/languages';
import { MOODS } from '@/constants/seeds';
import { useTrendingNow } from '@/features/home/useHomeShelves';
import { shouldSyncRouteToInput } from '@/features/search/routeSync';
import { looksLikeLyric, splitHighlight } from '@/features/search/lyricsSearch';
import { useLyricsSearch } from '@/features/search/useLyricsSearch';
import { filterSongsLocally, SONG_SORT_LABELS, sortSongs } from '@/features/search/sortSongs';
import { exampleQueries } from '@/features/search/searchTips';
import { completions, pinnedFirst, rerankSongs, suggestTitles } from '@/features/search/rerank';
import { candidatePool, COMMON_NAMES, didYouMean } from '@/features/search/didYouMean';
import { useQuickResults } from '@/features/search/useQuickResults';
import { putCachedQuick, topHit } from '@/features/search/quickResults';
import {
  indexOfKey,
  itemKey,
  optionId,
  SearchTypeahead,
  stepSelection,
  typeaheadItems,
  TYPEAHEAD_SONGS,
  type TypeaheadGroup,
  type TypeaheadItem,
} from '@/features/search/SearchTypeahead';
import { PageHeader } from '@/components/PageHeader';
import { SectionHeader } from '@/components/SectionHeader';
import { Button } from '@/components/Button';
import { Shelf } from '@/components/Shelf';
import { IconButton } from '@/components/IconButton';
import { useT } from '@/i18n';
import '@/styles/pages/browse.css';

// 8.2.0 — natural-language matches load only for queries that read like a description.

// The app on a phone has no same-origin API (as in useAppConfig).
const PIN_BASE = isNativePlatform() ? 'https://www.vinaxmusic.online' : '';
const TABS = ['All', 'Songs', 'Albums', 'Artists', 'Playlists', 'Podcasts'] as const;
type Tab = (typeof TABS)[number];

// Package D4 — the picked filter tab sticks for the whole browsing session, so
// leaving Search and coming back lands on the same view (session-scoped only;
// a fresh open always starts on All).
const TAB_KEY = 'vinax.search.tab.v1';

/** Chip widths held while the trending searches load. */
const TREND_BONES = [128, 156, 112, 148, 136, 164, 120, 152, 132, 144];

/** The results tab each typeahead group's "View all" opens. */
const PANEL_TABS: Record<TypeaheadGroup, Tab> = { song: 'Songs', artist: 'Artists', album: 'Albums', playlist: 'Playlists', podcast: 'Podcasts' };

function loadStickyTab(): Tab {
  try {
    const t = window.sessionStorage.getItem(TAB_KEY);
    return (TABS as readonly string[]).includes(t ?? '') ? (t as Tab) : 'All';
  } catch {
    return 'All';
  }
}

/** True once the sticky search header has reached the top bar: it then takes
 *  the bar's frosted surface and a hairline. Measured on scroll, one frame at
 *  a time; the top bar's height follows the safe-area inset, so it is read,
 *  not assumed. */
function useStuck(ref: RefObject<HTMLElement | null>): boolean {
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    const el = ref.current;
    const main = document.getElementById('main-content');
    if (!el || !main) return undefined;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const bar = document.querySelector('.vx-topbar');
      const limit = bar ? bar.getBoundingClientRect().bottom : main.getBoundingClientRect().top;
      setStuck(main.scrollTop > 0 && el.getBoundingClientRect().top <= limit + 1);
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(measure);
    };
    measure();
    main.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      main.removeEventListener('scroll', onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [ref]);
  return stuck;
}

/**
 * A song played from results the listener TYPED a query for is search intent,
 * on top of the ordinary play the row records. The row owns its own play
 * handler, so this layout-neutral wrapper listens for the same two gestures
 * that reach it (the row's buttons stop their own clicks from bubbling).
 */
function SearchPlay({ song, children }: { song: Song; children: React.ReactNode }) {
  return (
    <div
      className="contents"
      onClick={() => recordSearchPlay(song)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') recordSearchPlay(song);
      }}
    >
      {children}
    </div>
  );
}

/** A tab with nothing to show: said once, quietly, with what to try next. */
function NoMatches({ noun, hint }: { noun: string; hint: string }) {
  return (
    <div role="status">
      <EmptyState icon={<SearchIcon className="w-7 h-7" />} title={`No matching ${noun} yet`} message={hint} />
    </div>
  );
}

/** Loading / error / empty for the Albums, Artists and Playlists tabs — the
 *  same trio, from the same components, the Songs tab shows. */
function GridTabState({
  result,
  count,
  noun,
}: {
  result: { isLoading: boolean; isError: boolean; refetch: () => unknown };
  count: number;
  noun: string;
}) {
  if (result.isLoading) return <CardGridSkeleton cards={8} />;
  if (result.isError) return <ErrorState retry={() => void result.refetch()} />;
  if (count > 0) return null;
  return <NoMatches noun={noun} hint="Try another name or spelling — or look under a different tab." />;
}

export default function SearchPage() {
  const tx = useT();
  const { query: routeQuery } = useParams();
  const navigate = useNavigate();
  const [input, setInput] = useState(routeQuery ?? '');
  const [tab, setTabState] = useState<Tab>(loadStickyTab);
  const setTab = useCallback((t: Tab) => {
    setTabState(t);
    try {
      window.sessionStorage.setItem(TAB_KEY, t);
    } catch {
      /* private mode — the tab just won't stick */
    }
  }, []);
  const [listening, setListening] = useState(false);
  // Voice search: Web Speech in browsers, the system recognizer (native
  // plugin) inside the Android app. Speech is turned into text on the device
  // or by the browser's own speech service.
  const [voiceReady, setVoiceReady] = useState<boolean>(() => sttSupported());
  useEffect(() => {
    void probeSttSupport().then(setVoiceReady);
  }, []);
  const filters = useSearchWorkspaceStore((s) => s.filters);
  const compactResults = useSearchWorkspaceStore((s) => s.compact);
  const favorites = useLibraryStore((s) => s.favorites);
  const history = useHistoryStore((s) => s.entries);
  const favoriteIds = useMemo(() => new Set(favorites.map((s) => s.id)), [favorites]);
  const heardIds = useMemo(() => new Set(history.map((e) => e.song.id)), [history]);
  const restoredLanguage = useRef<string | null>(null);
  const [langFilter, setLangFilter] = useState<string | null>(null);
  const [albumLang, setAlbumLang] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  // v5.17.0 — "Search by lyrics" mode (local to the visit; never in the URL).
  const [lyricsMode, setLyricsMode] = useState(false);
  const [lyricHintDismissed, setLyricHintDismissed] = useState('');
  // v5.17.0 — local "filter these results" text on the Songs tab.
  const [resultFilter, setResultFilter] = useState('');
  const navigationType = useNavigationType();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const stickyRef = useRef<HTMLDivElement>(null);
  const stuck = useStuck(stickyRef);
  // Focus the box only on a FRESH arrival at /search with no query — never on
  // back-navigation, where a popping keyboard + focus scroll would fight the
  // restored position (delta audit P1-17).
  useEffect(() => {
    if (!routeQuery && navigationType !== 'POP') searchInputRef.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount-only by design
  }, []);
  // Live focus for effects: the route→input sync must read the CURRENT focus
  // synchronously (state is one render behind), so it never fights typing.
  const focusedRef = useRef(false);
  const debounced = useDebouncedValue(input, 350);
  // v5.19.0 — a COMMITTED query (Enter, chip, suggestion, voice, deep link)
  // skips the typing debounce: the request — and its skeleton — start on the
  // same frame as the commit. Live typing still settles through `debounced`.
  const [commitQ, setCommitQ] = useState<string | null>(() =>
    routeQuery ? normalizeQuery(routeQuery) : null,
  );
  const typedNow = normalizeQuery(input);
  const q = commitQ !== null && typedNow === commitQ ? commitQ : normalizeQuery(debounced);
  usePageTitle(q ? `“${q}”` : tx('Search'));

  const recent = useSearchStore((s) => s.recent);
  const pinned = useSearchStore((s) => s.pinned);
  const songSort = useSearchStore((s) => s.songSort);
  const addRecent = useSearchStore((s) => s.addRecent);
  const removeRecent = useSearchStore((s) => s.removeRecent);
  const clearRecent = useSearchStore((s) => s.clearRecent);
  const togglePin = useSearchStore((s) => s.togglePin);
  const setSongSort = useSearchStore((s) => s.setSongSort);
  const playQueue = usePlayerStore((s) => s.playQueue);
  const enqueueAll = usePlayerStore((s) => s.enqueueAll);
  const pinnedLangs = useSettingsStore((s) => s.pinnedLanguages);

  // A new search query clears any language filters chosen for the previous query, so a filtered tab never
  // silently shows nothing (delta audit P1-12). The local result filter
  // (v5.17.0) resets for the same reason.
  useEffect(() => {
    setLangFilter(restoredLanguage.current);
    restoredLanguage.current = null;
    setAlbumLang(null);
    setResultFilter('');
  }, [q]);

  // Top searches — chips under the bar.
  const trendingQ = useQuery<{ queries: string[] }>({
    queryKey: ['trending-searches', pinnedLangs.join(',')],
    staleTime: 10 * 60_000,
    queryFn: async ({ signal }) => {
      // 1.3 — what people search for in the catalogue now, in the listener's
      // languages. The Worker's /api/trending-searches is always empty (search
      // terms are never recorded), so there is no fallback: no chips instead.
      try {
        const top = await getTopSearches(pinnedLangs, { signal });
        return { queries: [...new Set(top.map((t) => t.name.trim()).filter(Boolean))] };
      } catch {
        if (signal?.aborted) throw new Error('cancelled');
        return { queries: [] };
      }
    },
  });

  const trendingNow = useTrendingNow();
  const recRef = useRef<SttSession | null>(null);

  // Make sure the speech-recognition mic is released if we leave the page mid
  // listen — an open mic forces Bluetooth into the low-quality call profile.
  useEffect(() => () => recRef.current?.abort(), []);

  // The last route value we deliberately mirrored into the box — so a route
  // change WE caused (a commit below) never echoes back onto the input.
  const lastRouteApplied = useRef<string | null>(routeQuery ?? null);

  // MANUAL commit: Enter, or tapping a suggestion/chip, performs
  // the search (updates the URL for deep-linking + records a recent). We do NOT
  // auto-navigate on partial typing, so the route can never feed back and
  // overwrite the box mid-keystroke — the root cause of the "input won't accept
  // more typing / snaps back" bug. Live results below still update on debounce.
  const commitSearch = useCallback(
    (raw: string) => {
      const cq = normalizeQuery(raw);
      if (cq.length < 1) return;
      lastRouteApplied.current = cq; // our own commit — don't mirror it back in
      setCommitQ(cq);
      if (cq !== routeQuery) navigate(`/search/${encodeURIComponent(cq)}`, { replace: true });
      if (cq.length >= 2) addRecent(cq);
    },
    [navigate, routeQuery, addRecent],
  );

  // Tapping a suggestion fills the box AND runs the search (explicit commit).
  const applySuggestion = useCallback(
    (value: string) => {
      setInput(value);
      commitSearch(value);
    },
    [commitSearch],
  );

  // Recents also record a query you simply rest on (no Enter needed) — but only
  // after a real pause, never on every keystroke.
  useEffect(() => {
    if (q.trim().length < 3) return undefined;
    const t = window.setTimeout(() => addRecent(q.trim()), 2500);
    return () => window.clearTimeout(t);
  }, [q, addRecent]);

  // QA 2026-12-21 — the address follows a query the listener rests on, so a
  // copied link or a reload keeps the results (it used to change only on
  // Enter). Same path as a commit: lastRouteApplied marks it as ours, so the
  // route never writes back into the box while they type.
  useEffect(() => {
    const cq = q.trim();
    if (cq.length < 2 || lyricsMode || normalizeQuery(routeQuery ?? '') === cq) return undefined;
    const t = window.setTimeout(() => {
      lastRouteApplied.current = cq;
      navigate(`/search/${encodeURIComponent(cq)}`, { replace: true });
    }, 1500);
    return () => window.clearTimeout(t);
  }, [q, routeQuery, navigate, lyricsMode]);

  // Sync the box from the URL ONLY on a real external route change (deep link,
  // back/forward, a tapped chip) and ONLY while the box is not focused. While
  // the listener is typing the input is theirs alone — the route never writes
  // back into it. This is the definitive fix for the input hijack/snap-back.
  useEffect(() => {
    if (shouldSyncRouteToInput(routeQuery, lastRouteApplied.current, focusedRef.current)) {
      lastRouteApplied.current = routeQuery ?? null;
      setInput(routeQuery ?? '');
      setCommitQ(routeQuery ? normalizeQuery(routeQuery) : null);
    }
  }, [routeQuery]);

  const all = useSearchAll(q, !lyricsMode);
  // 13.7 — also on the All tab: the grouped search answers only three songs,
  // so its song list borrows the Songs list's first page (one parallel call).
  const infiniteSongs = useInfiniteSongs(q, (tab === 'Songs' || tab === 'All') && !lyricsMode, { search: true });
  const albums = useInfiniteAlbums(q, tab === 'Albums' && !lyricsMode); // paged — was capped at 20 (P2-29)
  const artists = useInfiniteArtists(q, tab === 'Artists' && !lyricsMode); // paged — was capped at 20 (P2-30)
  const playlists = useInfinitePlaylists(q, tab === 'Playlists' && !lyricsMode);
  // The catalogue has no podcast search: its short show list is matched here.
  const podcastList = usePodcastMatches(q, (tab === 'All' || tab === 'Podcasts') && !lyricsMode);
  const podcastShows = useAllPodcasts(tab === 'Podcasts' && !lyricsMode && q.length > 1);

  const active = q.length > 1;
  // v5.17.0 — lyric-line search: the lyrics service finds the candidates and
  // the catalogue resolves each one to a playable song.
  const lyricsQ = useLyricsSearch(q, lyricsMode && active);
  const lyricMatches = lyricsQ.data;
  const lyricSongs = useMemo(() => (lyricMatches ?? []).map((m) => m.song), [lyricMatches]);
  const suggestLyrics = active && !lyricsMode && looksLikeLyric(q) && lyricHintDismissed !== q;
  // One memoized ranking pass per settled result set (was recomputed twice
  // per render — P2-19), in search mode: junk filter off, relevance on.
  const groupedSongs = all.data?.songs;
  const allPlaceholder = all.isPlaceholderData;
  const firstSongPage = infiniteSongs.data?.pages[0];
  const allSongs = useMemo(
    () => (groupedSongs ? flattenSongPages([groupedSongs, firstSongPage ?? []], { sameRecording: true }) : undefined),
    [groupedSongs, firstSongPage],
  );
  // Schema 11 — a song the owner pinned for these exact words (console →
  // Search Insights) leads the results. Its own read of the client bundle,
  // which the edge and the browser cache for a minute, so the app shell is
  // unchanged; the song itself is fetched by id only when a pin matches.
  const searchPins = useQuery({
    queryKey: ['search-pins'],
    enabled: active && !lyricsMode,
    staleTime: 5 * 60_000,
    retry: 0,
    queryFn: async (): Promise<SearchPins> => {
      const r = await fetchWithTimeout(`${PIN_BASE}/api/appconfig?key=client`, 8000);
      if (!r.ok) return {};
      const j = (await r.json()) as { searchPins?: unknown };
      return j.searchPins && typeof j.searchPins === 'object' ? (j.searchPins as SearchPins) : {};
    },
  }).data;
  const pin = useMemo(() => (active && !lyricsMode ? pinFor(searchPins, q) : null), [active, lyricsMode, searchPins, q]);
  const pinnedSong = useQuery({
    queryKey: ['search-pin-song', pin?.id ?? ''],
    enabled: !!pin,
    staleTime: 10 * 60_000,
    retry: 1,
    queryFn: () => getSong(pin!.id),
  }).data;
  const pinSong = pin ? (pinnedSong ?? null) : null;
  // v5.19.0 — then the literal-match tiers (exact title → starts-with → all
  // words) with a nudge for pinned languages, on top of the taste pass.
  const rankedAllSongs = useMemo(
    () =>
      allSongs
        ? withPinnedFirst(rerankSongs(rankSongs(allSongs, { query: q, searchMode: true }), q, pinnedLangs), pinSong)
        : [],
    [allSongs, q, pinnedLangs, pinSong],
  );
  // v5.19.0 — a settled full search seeds the quick-results cache, so
  // re-typing (or returning to) this query previews instantly, no request.
  useEffect(() => {
    if (allSongs && !allPlaceholder && q.length >= 2)
      putCachedQuick(q, {
        songs: rankedAllSongs,
        artists: all.data?.artists,
        albums: all.data?.albums,
        playlists: all.data?.playlists,
        top: all.data ? topHit(all.data) : null,
        order: all.data?.order,
      });
  }, [allSongs, allPlaceholder, q, rankedAllSongs, all.data]);

  // Search analytics: one event per settled query, with its result count.
  const lastTracked = useRef('');
  useEffect(() => {
    if (q.length < 2 || !all.data || allPlaceholder || lastTracked.current === q) return;
    lastTracked.current = q;
    const count = all.data.songs.length;
    void import('@/services/analytics/telemetry').then((mm) => mm.trackSearch(q, count)).catch(() => undefined);
    markFeature('search');
  }, [q, all.data, allPlaceholder]);
  const topResult = rankedAllSongs[0];
  // When the words are an artist's exact name, that artist is the clearest top
  // result; the songs list then starts from the first song instead of the second.
  const topArtist = useMemo(
    () => {
      // A pinned song is the top result for its words.
      if (allPlaceholder || !all.data || pinSong) return undefined;
      // 13.7 — the catalogue's own best match wins over a namesake whose name
      // happens to equal the words ("arijit" → Arijit Singh, not "Arijit").
      const best = all.data.topArtistId ? all.data.artists.find((a) => a.id === all.data!.topArtistId) : undefined;
      return best ?? all.data.artists.find((a) => normalizeQuery(a.name) === q);
    },
    [all.data, allPlaceholder, q, pinSong],
  );
  const leadFrom = topArtist ? 0 : 1;
  const leadSongs = rankedAllSongs.slice(leadFrom, leadFrom + 5);
  // 10.1 — pinned languages lead the album and playlist rows too.
  const allAlbumsRow = useMemo(() => pinnedFirst(all.data?.albums ?? [], pinnedLangs), [all.data?.albums, pinnedLangs]);
  const allPlaylistsRow = useMemo(
    () => pinnedFirst(all.data?.playlists ?? [], pinnedLangs),
    [all.data?.playlists, pinnedLangs],
  );
  const songPages = infiniteSongs.data?.pages;
  const allSongList = useMemo(
    () => (songPages ? withPinnedFirst(flattenSongPages(songPages, { sameRecording: true }), pinSong) : []),
    [songPages, pinSong],
  );
  const availableLangs = useMemo(
    () => [...new Set(allSongList.map((s) => s.language).filter((l): l is string => !!l && l !== 'unknown'))],
    [allSongList],
  );
  // 13.7 — memoised: a fresh filtered array every render re-ran the sort and
  // refinements below and re-rendered every row.
  const songList = useMemo(
    () => (langFilter ? allSongList.filter((s) => s.language === langFilter) : allSongList),
    [allSongList, langFilter],
  );
  // v5.17.0 — the Songs tab shows the language-filtered list, in the chosen
  // sort order, narrowed by the local "filter these results" text.
  const displaySongs = useMemo(
    () =>
      refineSongs(
        filterSongsLocally(sortSongs(songList, songSort), resultFilter),
        filters,
        favoriteIds,
        heardIds,
      ),
    [songList, songSort, resultFilter, filters, favoriteIds, heardIds],
  );
  const allAlbums = flattenAlbumPages(albums.data?.pages);
  const albumLangs = [
    ...new Set(allAlbums.map((a) => a.language).filter((l): l is string => !!l && l !== 'unknown')),
  ];
  const albumList = albumLang ? allAlbums.filter((a) => a.language === albumLang) : allAlbums;
  const artistList = flattenArtistPages(artists.data?.pages);
  const playlistList = flattenPlaylistPages(playlists.data?.pages);
  // The count line reads the catalogue's total once the tab's first page is in
  // (the All tab shows the songs count, as the catalogue's own site does).
  const resultCount = resultCountLine(
    tab === 'Podcasts'
      ? podcastList.length || null
      : tab === 'Albums'
        ? albums.data
          ? searchTotal('albums', q)
          : null
        : tab === 'Artists'
          ? artists.data
            ? searchTotal('artists', q)
            : null
          : tab === 'Playlists'
            ? playlists.data
              ? searchTotal('playlists', q)
              : null
            : songPages
              ? searchTotal('songs', q)
              : null,
  );
  const trimmed = input.trim();
  // v5.17.0 — pinned recents first (in pin order), then the rest as recorded.
  const recentOrdered = useMemo(
    () => [
      ...pinned.filter((p) => recent.includes(p)),
      ...recent.filter((r) => !pinned.includes(r)),
    ],
    [recent, pinned],
  );
  // Only from SETTLED results for the text in the box: placeholder data and
  // the debounce gap both mean `rankedAllSongs` belongs to another query.
  const titleSuggest = useMemo(
    () =>
      suggestTitles(rankedAllSongs, trimmed, {
        resultsQuery: q,
        typedQuery: typedNow,
        placeholder: allPlaceholder,
      }),
    [rankedAllSongs, trimmed, q, typedNow, allPlaceholder],
  );

  // 10.1 — the typeahead. Quick hits (songs, artists, albums) 150 ms after
  // the normalised text settles, the previous request aborted, URL untouched;
  // the same combined search the All tab makes, so the two share one call.
  // Off while the box is blurred; lyrics mode keeps completions only.
  const quick = useQuickResults(focused && !lyricsMode ? typedNow : '');
  const quickHits = quick.hits;
  const quickSongs = useMemo(
    () =>
      rerankSongs(
        rankSongs(quickHits.songs, { query: quick.key, searchMode: true }),
        quick.key,
        pinnedLangs,
      ),
    [quickHits.songs, quick.key, pinnedLangs],
  );
  const quickAlbums = useMemo(() => pinnedFirst(quickHits.albums, pinnedLangs), [quickHits.albums, pinnedLangs]);
  const quickPodcasts = usePodcastMatches(typedNow, focused && !lyricsMode && typedNow.length >= 2);
  const trendingList = trendingQ.data?.queries;
  // Completions: recents, trending terms, then titles already returned —
  // minus the songs shown as hits right below them.
  const queryCompletions = useMemo(() => {
    const shown = new Set(
      quick.stale ? [] : quickSongs.slice(0, TYPEAHEAD_SONGS).map((s) => s.title.trim().toLowerCase()),
    );
    const titles = [...(quick.stale ? [] : quickSongs.map((s) => s.title)), ...titleSuggest].filter(
      (t) => !shown.has(t.trim().toLowerCase()),
    );
    return completions(trimmed, { recent: recentOrdered, trending: trendingList ?? [], titles });
  }, [trimmed, recentOrdered, trendingList, quickSongs, quick.stale, titleSuggest]);
  const taItems = useMemo(
    () =>
      typeaheadItems(
        queryCompletions,
        lyricsMode || typedNow.length < 2
          ? { songs: [], artists: [], albums: [] }
          : {
              songs: quickSongs,
              artists: quickHits.artists,
              albums: quickAlbums,
              playlists: quickHits.playlists,
              podcasts: quickPodcasts,
              top: quickHits.top,
              order: quickHits.order,
            },
      ),
    [queryCompletions, lyricsMode, typedNow, quickSongs, quickHits, quickAlbums, quickPodcasts],
  );
  // Escape, Enter and a pick close the panel for the text they acted on;
  // the next keystroke opens it again.
  const [closedFor, setClosedFor] = useState<string | null>(null);
  const showPanel =
    focused &&
    closedFor !== typedNow &&
    trimmed.length >= 1 &&
    (taItems.length > 0 || (quick.loading && !lyricsMode));
  // Keyboard-first (P2-30): ↑/↓ walk every row, Enter picks the highlighted
  // one (or commits the typed text), Esc closes.
  // 11.0.1 — the highlight is held by the row's identity (itemKey), so rows that
  // arrive or move while the listener is on the arrow keys can never put a
  // different row under Enter. A highlighted row that leaves the list simply
  // loses the highlight.
  const [taKey, setTaKey] = useState<string | null>(null);
  const taSel = indexOfKey(taItems, taKey);
  const setTaSel = useCallback((i: number) => setTaKey(i >= 0 && i < taItems.length ? itemKey(taItems[i]) : null), [taItems]);
  useEffect(() => setTaKey(null), [typedNow, focused]);
  const activeOption = showPanel && taSel >= 0 && taSel < taItems.length ? optionId('search-suggest', taSel) : undefined;
  useEffect(() => {
    if (activeOption) document.getElementById(activeOption)?.scrollIntoView({ block: 'nearest' });
  }, [activeOption]);

  // 10.1 — what a typeahead row does: a completion searches, a song plays
  // (the hits queue up behind it), an artist or album opens its page. Every
  // pick also remembers the words as a recent search.
  const pickItem = (item: TypeaheadItem) => {
    setTaSel(-1);
    if (item.kind === 'query') {
      setClosedFor(normalizeQuery(item.text));
      applySuggestion(item.text);
      return;
    }
    setClosedFor(normalizeQuery(input));
    if (normalizeQuery(input).length >= 2) addRecent(normalizeQuery(input));
    if (item.kind === 'top') {
      const hit = item.hit;
      if (hit.kind === 'song') {
        // The top song first, the other quick songs queued behind it.
        const queue = [hit.song, ...quickSongs.filter((s) => s.id !== hit.song.id)].slice(0, TYPEAHEAD_SONGS + 1);
        playQueue(queue, 0, { asSeed: true });
        recordSearchPlay(hit.song);
      } else if (hit.kind === 'album') navigate(albumPath(hit.album));
      else if (hit.kind === 'artist') navigate(artistPath(hit.artist));
      else navigate(playlistPath(hit.playlist));
      return;
    }
    if (item.kind === 'song') {
      // index is the song's place among the quick songs (the top result may sit out of the list).
      const queue = quickSongs.slice(0, TYPEAHEAD_SONGS + 1);
      playQueue(queue, item.index, { asSeed: true });
      recordSearchPlay(item.song);
    } else if (item.kind === 'playlist') {
      navigate(playlistPath(item.playlist));
    } else if (item.kind === 'artist') {
      navigate(artistPath(item.artist));
    } else if (item.kind === 'podcast') {
      navigate(`/podcast/${encodeURIComponent(item.podcast.id)}`);
    } else {
      navigate(albumPath(item.album));
    }
  };

  // "View all" under the typeahead: search the typed words, on that group's tab.
  const viewAllFromPanel = (group: TypeaheadGroup) => {
    const text = input.trim();
    if (!text) return;
    setTaSel(-1);
    setClosedFor(normalizeQuery(text));
    setTab(PANEL_TABS[group]);
    applySuggestion(text);
    setFocused(false);
    searchInputRef.current?.blur();
  };

  // v5.19.0 — "Did you mean …?" once a committed query settles with no songs:
  // nearest of trending queries + recents + a small built-in name list.
  const trendingQueries = trendingQ.data?.queries;
  const noSongsSettled = !!all.data && !allPlaceholder && rankedAllSongs.length === 0;
  const dym = useMemo(() => {
    if (!noSongsSettled || q.length < 2) return null;
    return didYouMean(q, candidatePool(q, [trendingQueries ?? [], recent, COMMON_NAMES]));
  }, [noSongsSettled, q, trendingQueries, recent]);
  const dymBar = dym ? (
    <p role="status" className="search-dym">
      {tx('Did you mean')}{' '}
      <button type="button" onClick={() => applySuggestion(dym)}>
        {dym}
      </button>
      ?
    </p>
  ) : null;

  const startVoice = () => {
    if (!voiceReady) return;
    if (recRef.current) {
      // Toggle off: stop listening and hand the mic back immediately.
      recRef.current.abort();
      recRef.current = null;
      setListening(false);
      return;
    }
    const session = createSttSession(
      // The device language, on purpose: recognition in a pinned Indic language
      // returns native-script text, and the catalogue matches romanized titles
      // far better than native script.
      { lang: navigator.language },
      {
        onInterim: (t) => {
          if (t) setInput(t);
        },
        onEnd: (finalText, fatal) => {
          if (recRef.current !== session) return;
          recRef.current = null;
          setListening(false);
          // A session that ends with nothing to search says so — the mic
          // button used to just go quiet.
          if (fatal === 'denied') {
            toast('Microphone access is blocked — allow it in settings to search by voice');
            return;
          }
          if (fatal === 'error') {
            toast('Voice search is not available right now — try again, or type your search');
            return;
          }
          if (!finalText.trim()) {
            toast('Didn’t catch that — tap the mic and try again');
            return;
          }
          // Commit, don't just fill the box — voice queries now reach the
          // URL and recents like typed ones (audit P2-20).
          applySuggestion(finalText);
        },
      },
    );
    if (!session) return;
    recRef.current = session;
    setListening(true);
  };

  const openPreset = (preset: SearchPreset) => {
    useSearchWorkspaceStore.getState().setFilters(preset.filters);
    setSongSort(preset.sort);
    restoredLanguage.current = normalizeQuery(preset.query) !== q ? preset.language : null;
    setLangFilter(preset.language);
    setTab('Songs');
    setLyricsMode(false);
    applySuggestion(preset.query);
  };

  const lyricsChip = (
    <Chip active={lyricsMode} onClick={() => setLyricsMode((v) => !v)}>
      <span aria-hidden className="mr-1">
        ♪
      </span>
      {tx('Search by lyrics')}
    </Chip>
  );

  // "See all" switches the filter tab — the chips above stay the one way in.
  const seeAll = (t: Tab) => (
    <button
      type="button"
      className="vx-section-link"
      onClick={() => {
        setTab(t);
        document.getElementById('main-content')?.scrollTo({ top: 0 });
      }}
      aria-label={tx(`See all ${t.toLowerCase()}`)}
    >
      {tx('See all')}
    </button>
  );

  const playAll = (list: Song[]) => (
    <button type="button" className="bx-pill" onClick={() => playQueue(list, 0)}>
      <PlayIcon /> {tx('Play all')}
    </button>
  );

  // The four "moments": each one searches for a feeling, in the listener's
  // first language where it has one.
  const moments = [
    { title: 'After hours', detail: 'Slow down. Tune in.', query: 'late night chill melodies', art: 'night', glyph: 'chill', tone: 8 },
    { title: 'The golden years', detail: 'Forever on repeat.', query: `${pinnedLangs[0] || 'Telugu'} 90s hits`, art: 'gold', glyph: 'retro', tone: 11 },
    { title: 'Full volume', detail: 'Find your second wind.', query: 'workout energetic hits', art: 'energy', glyph: 'workout', tone: 7 },
    { title: 'Heart on sleeve', detail: 'For all the feelings.', query: `${pinnedLangs[0] || 'Telugu'} love melodies`, art: 'love', glyph: 'romance', tone: 3 },
  ];

  // Package D4 — cold-box suggestions straight from the on-device taste
  // profile: one tap searches an artist you actually play.
  const myArtists = !active
    ? topArtists(loadProfile(), 8)
        .map((a) => a.affinity.name)
        .filter(Boolean)
    : [];
  const trendingTerms = trendingQ.data?.queries ?? [];
  // Its block is held while it loads: arriving late it pushed the rest of the page down.
  const trendingHeld = trendingQ.isLoading || trendingTerms.length > 0;
  const noResults =
    !!all.data &&
    rankedAllSongs.length === 0 &&
    all.data.albums.length === 0 &&
    all.data.artists.length === 0 &&
    all.data.playlists.length === 0;

  return (
    <div className={cn('search-experience vx-browse mx-auto', active && 'is-searching')}>
      <PageHeader title="Search" />
      <div ref={stickyRef} className={cn('search-sticky', stuck && 'is-stuck')}>
        <div className={cn('bx-field search-field', listening && 'is-listening', !!input && voiceReady && 'has-clear')}>
          <SearchIcon />
          <input
            ref={searchInputRef}
            value={input}
            maxLength={120}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (showPanel && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
                e.preventDefault();
                setTaSel(stepSelection(taSel, e.key === 'ArrowDown' ? 1 : -1, taItems.length));
              } else if (e.key === 'Escape' && showPanel) {
                e.preventDefault();
                setClosedFor(typedNow);
                setTaSel(-1);
              } else if (e.key === 'Enter') {
                e.preventDefault();
                const picked = activeOption ? taItems[taSel] : null;
                if (picked) pickItem(picked);
                else {
                  setClosedFor(typedNow);
                  commitSearch(input);
                }
              }
            }}
            aria-label={tx('Search music')}
            role="combobox"
            aria-expanded={showPanel}
            aria-controls="search-suggest"
            aria-autocomplete="list"
            aria-haspopup="listbox"
            aria-activedescendant={activeOption}
            onFocus={() => {
              focusedRef.current = true;
              setFocused(true);
            }}
            onBlur={() => {
              focusedRef.current = false;
              window.setTimeout(() => setFocused(false), 120);
            }}
            data-tour="search-input"
            enterKeyHint="search"
            autoComplete="off"
            spellCheck={false}
            placeholder={tx(
              listening
                ? 'Listening…'
                : lyricsMode
                  ? 'Type a line you remember…'
                  : 'Songs, albums, artists, playlists…',
            )}
          />
          <div className="bx-field-actions">
            {input && (
              <IconButton
                label={tx('Clear')}
                onClick={() => {
                  setInput('');
                  setCommitQ(null);
                  lastRouteApplied.current = null;
                  navigate('/search', { replace: true });
                }}
                className="search-field-btn"
              >
                <XIcon />
              </IconButton>
            )}
            {voiceReady && (
              <IconButton
                label={tx(listening ? 'Listening…' : 'Voice search')}
                aria-pressed={listening}
                onClick={startVoice}
                className={cn('search-field-btn', listening && 'is-live')}
              >
                <svg
                  viewBox="0 0 24 24"
                  fill={listening ? 'currentColor' : 'none'}
                  stroke="currentColor"
                  strokeWidth={2}
                  strokeLinecap="round"
                  className="relative"
                  aria-hidden
                >
                  <rect x="9" y="2" width="6" height="12" rx="3" />
                  <path d="M5 10a7 7 0 0014 0M12 17v5" />
                </svg>
              </IconButton>
            )}
          </div>
          {showPanel && (
            <SearchTypeahead
              listId="search-suggest"
              items={taItems}
              term={trimmed}
              selected={taSel}
              loading={quick.loading}
              stale={quick.stale}
              onPick={pickItem}
              onHover={setTaSel}
              onViewAll={viewAllFromPanel}
            />
          )}
        </div>
        {(active || lyricsMode || !trimmed) && (
          <div className="search-filters" role="group" aria-label={tx('Search filters')}>
            {!lyricsMode &&
              TABS.map((t) => (
                <Chip
                  key={t}
                  active={tab === t}
                  onClick={() => {
                    setTab(t);
                    setFocused(false);
                    searchInputRef.current?.blur();
                  }}
                >
                  {tx(t)}
                </Chip>
              ))}
            {!lyricsMode && <span aria-hidden className="bx-rail-sep" />}
            {lyricsChip}
          </div>
        )}
        {suggestLyrics && (
          <div role="status" className="search-hint">
            <span>{tx('That reads like a lyric line.')}</span>
            <button type="button" onClick={() => setLyricsMode(true)} className="bx-text-btn">
              {tx('Search by lyrics')}
            </button>
            <IconButton size="sm" label={tx('Dismiss')} onClick={() => setLyricHintDismissed(q)}>
              <XIcon className="w-3.5 h-3.5" />
            </IconButton>
          </div>
        )}
      </div>

      {!active && (
        <div className="search-discovery">
          {(recent.length > 0 || trendingHeld) && (
            <div className="search-pair">
              <div className="search-pair-grid">
                {recent.length > 0 && (
                  <RecentSearches
                    ordered={recentOrdered}
                    pinned={pinned}
                    onOpen={applySuggestion}
                    onTogglePin={(r, viaLongPress) => {
                      const isPinned = pinned.includes(r);
                      togglePin(r);
                      if (viaLongPress) toast(isPinned ? 'Unpinned' : 'Pinned to the front');
                    }}
                    onRemove={removeRecent}
                    onClear={() => {
                      clearRecent();
                      if (pinned.length) toast('Cleared — pinned searches kept');
                    }}
                  />
                )}
                {trendingHeld && (
                  <section className="search-block search-trending-queries" aria-label={tx('Trending searches')}>
                    <SectionHeader title="Trending searches" explanation="What listeners look for now" />
                    <ul className="search-trend-chips">
                      {trendingQ.isLoading && TREND_BONES.map((w, i) => <li key={i} className="skeleton h-10 rounded-full" style={{ width: w }} aria-hidden />)}
                      {trendingTerms.slice(0, 10).map((term, i) => (
                        <li key={term}>
                          <button
                            type="button"
                            className={cn('search-trend-chip', i < 3 && 'is-top')}
                            onClick={() => applySuggestion(term)}
                          >
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                              <path d="M3 17l6-6 4 4 8-8" />
                              <path d="M15 7h6v6" />
                            </svg>
                            <span>{term}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </div>
            </div>
          )}

          <div className="search-block empty:hidden">
            <SavedSearches onOpen={openPreset} />
          </div>

          {(!trimmed || myArtists.length >= 2) && (
            <div className="search-pair">
              <div className="search-pair-grid">
                {!trimmed && (
                  <section className="search-block" aria-label={tx('Search tips')}>
                    <SectionHeader title="Try searching" explanation="A lyric line, an artist and a film, or a mood in your language" />
                    <div className="vx-chip-row">
                      {exampleQueries(pinnedLangs).map((ex) => (
                        <Chip key={ex} onClick={() => applySuggestion(ex)}>
                          {ex}
                        </Chip>
                      ))}
                    </div>
                  </section>
                )}
                {myArtists.length >= 2 && (
                  <section className="search-block" aria-label={tx('From your artists')}>
                    <SectionHeader title="From your artists" explanation="The artists you play most" />
                    <div className="vx-chip-row">
                      {myArtists.map((name) => (
                        <Chip key={name} onClick={() => applySuggestion(name)}>
                          {name}
                        </Chip>
                      ))}
                    </div>
                  </section>
                )}
              </div>
            </div>
          )}

          <section className="search-block search-browse" aria-label={tx('Browse a vibe')}>
            <SectionHeader title="Moods and moments" seeAllTo="/moods" />
            <div className="search-vibe-grid">
              {moments.map((v) => (
                <BrowseTile
                  key={v.art}
                  className={`search-vibe search-vibe-${v.art}`}
                  tone={`vx-tone-${v.tone}`}
                  title={tx(v.title)}
                  meta={tx(v.detail)}
                  onClick={() => applySuggestion(v.query)}
                  visual={<TileGlyph><MoodIcon mood={v.glyph} /></TileGlyph>}
                />
              ))}
            </div>
            <div className="vx-chip-rail search-moods" role="group" aria-label={tx('In the mood for')}>
              {MOODS.map((m) => (
                <Chip key={m.id} onClick={() => setInput(m.query)}>
                  <MoodIcon mood={m.id} className="w-4 h-4 mr-1.5 -ml-0.5 shrink-0" />
                  {tx(m.label)}
                </Chip>
              ))}
            </div>
          </section>

          <section className="search-block" aria-label={tx('Browse all')}>
            <SectionHeader title="Browse all" seeAllTo="/discover" />
            <DestinationGrid area="discover" chartSongs={trendingNow.data} />
          </section>

          <section className="search-block" aria-label={tx('Trending now')}>
            <SectionHeader title="Trending now" action={(trendingNow.data?.length ?? 0) > 0 && playAll(trendingNow.data ?? [])} />
            {trendingNow.isLoading && <ListSkeleton rows={6} />}
            <div className="vx-track-list max-w-[960px]">
              {(trendingNow.data ?? []).slice(0, 6).map((song, i) => (
                <SongRow key={song.id} song={song} songs={trendingNow.data ?? []} index={i} asSeed />
              ))}
            </div>
          </section>
        </div>
      )}

      {active && lyricsMode && (
        <div className="search-results">
          {lyricsQ.isLoading && <ListSkeleton />}
          {lyricsQ.isError && <ErrorState retry={() => lyricsQ.refetch()} />}
          {!lyricsQ.isLoading && !lyricsQ.isError && !lyricMatches && (
            <p className="vx-meta-line">{tx('Type a line you remember — a few words in a row work best.')}</p>
          )}
          {lyricMatches && lyricMatches.length === 0 && (
            <EmptyState
              icon={<MusicIcon className="w-8 h-8" />}
              title="No song has those words — try a longer line."
              message="The lyrics service matches whole phrases best — a full line beats a couple of words."
              action={<Button onClick={() => setLyricsMode(false)}>{tx('Search titles instead')}</Button>}
            />
          )}
          {lyricMatches && lyricMatches.length > 0 && (
            <section className="search-block">
              <SectionHeader
                title="Songs with those words"
                explanation={
                  lyricMatches.every((m) => m.source === 'catalogue')
                    ? tx('The lyrics service had no match — these titles begin with those words.')
                    : undefined
                }
                action={playAll(lyricSongs)}
              />
              <div className="vx-track-list">
                {lyricMatches.map((m, i) => (
                  <div key={m.song.id}>
                    <SongRow song={m.song} songs={lyricSongs} index={i} asSeed />
                    {m.source === 'catalogue' && (
                      <p className="search-lyric-note">
                        <span className="search-lyric-badge">{tx('Matched by title')}</span>
                      </p>
                    )}
                    {m.source === 'lyrics' && m.hit.snippet && (
                      <p className="search-lyric-note">
                        {splitHighlight(m.hit.snippet, q).map((run, j) =>
                          run.hit ? <mark key={j}>{run.text}</mark> : <span key={j}>{run.text}</span>,
                        )}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {active && !lyricsMode && (
        <div className="search-results">
          {/* QA 2026-12-21 — the line keeps its place before the count is in: it used to
              appear a second in and push every result down (phone CLS 0.17). */}
          <p className="search-count" role="status">
            {resultCount || '\u00a0'}
          </p>
          {tab === 'All' && (
            <>
              {all.isLoading && <ResultsSkeleton />}
              {all.isError && <ErrorState retry={() => all.refetch()} />}
              {dymBar}
              {allPlaceholder && (
                <div aria-hidden className="skeleton h-1 w-full rounded-full mb-4" />
              )}
              {all.data && (
                <div
                  aria-busy={allPlaceholder}
                  className={cn('transition-opacity', allPlaceholder && 'opacity-40')}
                >
                  {(topArtist || topResult || rankedAllSongs.length > 1) && (
                    <div className="search-lead-wrap">
                      <div className="search-results-lead">
                        {(topArtist || topResult) && (
                          <section aria-label={tx('Top result')}>
                            <SectionHeader title="Top result" />
                            {topArtist ? (
                              <ArtistTopResult artist={topArtist} onPlay={() => void playArtist(topArtist.id, topArtist.name)} />
                            ) : (
                              topResult && (
                                <SongTopResult
                                  song={topResult}
                                  onPlay={() => {
                                    // V2 — a search hit is a seed: the song starts and Up Next builds from it.
                                    playQueue(rankedAllSongs, 0, { asSeed: true });
                                    recordSearchPlay(topResult);
                                  }}
                                />
                              )
                            )}
                          </section>
                        )}
                        {leadSongs.length > 0 && (
                          <section aria-label={tx('Songs')} className="min-w-0">
                            <SectionHeader title="Songs" action={seeAll('Songs')} />
                            {/* 1.23 Aurora — the first rows rise in one after another (slide only, once). */}
                            <Stagger className="search-top-songs">
                              {leadSongs.map((song, i) => (
                                <StaggerItem key={song.id} index={i} slideOnly>
                                  <SearchPlay song={song}>
                                    <SongRow song={song} songs={rankedAllSongs} index={leadFrom + i} asSeed />
                                  </SearchPlay>
                                </StaggerItem>
                              ))}
                            </Stagger>
                          </section>
                        )}
                      </div>
                    </div>
                  )}
                  {all.data.artists.length > 0 && (
                    <Shelf title="Artists" action={seeAll('Artists')}>
                      {all.data.artists.map((a) => (
                        <MediaCard
                          key={a.id}
                          to={artistPath(a)}
                          image={
                            bestImage(a.images) === FALLBACK_ART
                              ? letterAvatar(a.name)
                              : bestImage(a.images)
                          }
                          images={a.images}
                          title={a.name}
                          subtitle={tx('Artist')}
                          round
                          onPlay={() => void playArtist(a.id, a.name)}
                        />
                      ))}
                    </Shelf>
                  )}
                  {allAlbumsRow.length > 0 && (
                    <Shelf title="Albums" action={seeAll('Albums')}>
                      {allAlbumsRow.map((a) => (
                        <MediaCard
                          key={a.id}
                          to={albumPath(a)}
                          image={bestImage(a.images)}
                          images={a.images}
                          title={a.title}
                          subtitle={a.subtitle}
                          onPlay={() => void playAlbum(a.id, a.title)}
                        />
                      ))}
                    </Shelf>
                  )}
                  {allPlaylistsRow.length > 0 && (
                    <Shelf title="Playlists" action={seeAll('Playlists')}>
                      {allPlaylistsRow.map((p) => (
                        <MediaCard
                          key={p.id}
                          to={playlistPath(p)}
                          image={bestImage(p.images)}
                          images={p.images}
                          title={p.title}
                          subtitle={p.subtitle}
                          onPlay={() => void playPlaylist(p.id, p.title)}
                        />
                      ))}
                    </Shelf>
                  )}
                  {podcastList.length > 0 && (
                    <Shelf title="Podcasts" action={seeAll('Podcasts')}>
                      {podcastList.slice(0, 12).map((p) => (
                        <MediaCard
                          key={p.id}
                          to={`/podcast/${encodeURIComponent(p.id)}`}
                          image={bestImage(p.images)}
                          images={p.images}
                          title={p.name}
                          subtitle={p.season ? tx('Podcast · Season {n}', { n: p.season }) : tx('Podcast')}
                        />
                      ))}
                    </Shelf>
                  )}
                  {noResults && (
                    <>
                      <EmptyState
                        icon={<SearchIcon className="w-8 h-8" />}
                        title="No results"
                        message={tx('Nothing matched “{q}”. Try a shorter or transliterated spelling.', { q })}
                      />
                      <div className="search-empty-help" role="group" aria-label={tx('Other ways to search')}>
                        {lyricsChip}
                        {trendingTerms
                          .filter((t) => normalizeQuery(t) !== q)
                          .slice(0, 3)
                          .map((t) => (
                            <Chip key={t} onClick={() => applySuggestion(t)}>
                              {t}
                            </Chip>
                          ))}
                      </div>
                    </>
                  )}
                </div>
              )}
            </>
          )}

          {tab === 'Songs' && (
            <div
              className={compactResults ? 'search-song-results is-compact' : 'search-song-results'}
            >
              <SearchWorkspace
                query={q}
                songs={displaySongs}
                total={allSongList.length}
                language={langFilter}
              />
              {availableLangs.length > 1 && (
                <div className="vx-chip-rail" role="group" aria-label={tx('Language')}>
                  <Chip active={!langFilter} onClick={() => setLangFilter(null)}>
                    {tx('All languages')}
                  </Chip>
                  {availableLangs.map((l) => (
                    <Chip key={l} active={langFilter === l} onClick={() => setLangFilter(l)}>
                      {languageLabel(l)}
                    </Chip>
                  ))}
                </div>
              )}
              {allSongList.length > 0 && (
                <div className="search-songs-tools">
                  <label>
                    <span className="max-md:sr-only">{tx('Sort')}</span>
                    <select
                      value={songSort}
                      onChange={(e) => {
                        if (isSongSort(e.target.value)) setSongSort(e.target.value);
                      }}
                      aria-label={tx('Sort results')}
                      className="bx-select"
                    >
                      {SONG_SORTS.map((s) => (
                        <option key={s} value={s}>
                          {tx(SONG_SORT_LABELS[s])}
                        </option>
                      ))}
                    </select>
                  </label>
                  <span className="flex-1" />
                  {displaySongs.length > 0 && (
                    <>
                      <button type="button" onClick={() => playQueue(displaySongs, 0)} className="bx-pill">
                        <PlayIcon /> {tx('Play all')}
                      </button>
                      <button type="button" onClick={() => enqueueAll(displaySongs)} className="bx-pill">
                        <QueueIcon /> {tx('Queue all')}
                      </button>
                    </>
                  )}
                </div>
              )}
              {allSongList.length > 0 && (
                <div className="bx-field search-local-filter">
                  <SearchIcon />
                  <input
                    value={resultFilter}
                    maxLength={80}
                    onChange={(e) => setResultFilter(e.target.value)}
                    aria-label={tx('Filter these results')}
                    placeholder={tx('Filter these results')}
                  />
                  {resultFilter && (
                    <div className="bx-field-actions">
                      <IconButton size="sm" label={tx('Clear filter')} onClick={() => setResultFilter('')}>
                        <XIcon className="w-3.5 h-3.5" />
                      </IconButton>
                    </div>
                  )}
                </div>
              )}
              {infiniteSongs.isLoading && <ListSkeleton />}
              {infiniteSongs.isError && <ErrorState retry={() => infiniteSongs.refetch()} />}
              {infiniteSongs.data &&
                !infiniteSongs.isFetching &&
                allSongList.length === 0 &&
                dymBar}
              {resultFilter.trim() && displaySongs.length === 0 && songList.length > 0 && (
                <p className="vx-meta-line px-2 mb-3">
                  {tx('Nothing loaded so far matches “{q}” — scroll to load more, or clear the filter.', { q: resultFilter.trim() })}
                </p>
              )}
              {!infiniteSongs.isLoading && !infiniteSongs.isError && displaySongs.length === 0 && (
                <NoMatches
                  noun="songs"
                  hint={
                    allSongList.length
                      ? 'Try clearing a refinement, switching languages, or loading more songs.'
                      : 'Try another title, artist, or spelling.'
                  }
                />
              )}
              <div className="vx-track-list">
                {displaySongs.map((song, i) => (
                  <SearchPlay key={song.id} song={song}>
                    <SongRow song={song} songs={displaySongs} index={i} asSeed />
                  </SearchPlay>
                ))}
              </div>
              <InfiniteSentinel
                onVisible={() =>
                  infiniteSongs.hasNextPage &&
                  !infiniteSongs.isFetchingNextPage &&
                  infiniteSongs.fetchNextPage()
                }
                disabled={!infiniteSongs.hasNextPage}
                loading={infiniteSongs.isFetchingNextPage}
              />
              {infiniteSongs.hasNextPage && (
                <button
                  type="button"
                  className="search-load-more"
                  disabled={infiniteSongs.isFetchingNextPage}
                  onClick={() => void infiniteSongs.fetchNextPage()}
                >
                  {tx('Load more songs')}
                </button>
              )}
            </div>
          )}
          {tab === 'Albums' && (
            <>
              {albumLangs.length > 1 && (
                <div className="vx-chip-rail" role="group" aria-label={tx('Language')}>
                  <Chip active={!albumLang} onClick={() => setAlbumLang(null)}>
                    {tx('All languages')}
                  </Chip>
                  {albumLangs.map((l) => (
                    <Chip key={l} active={albumLang === l} onClick={() => setAlbumLang(l)}>
                      {languageLabel(l)}
                    </Chip>
                  ))}
                </div>
              )}
              <GridTabState result={albums} count={albumList.length} noun="albums" />
              <div className="vx-card-grid">
                {albumList.map((a) => (
                  <MediaCard
                    key={a.id}
                    to={albumPath(a)}
                    image={bestImage(a.images)}
                    images={a.images}
                    title={a.title}
                    subtitle={a.subtitle}
                    fluid
                    onPlay={() => void playAlbum(a.id, a.title)}
                  />
                ))}
              </div>
              <InfiniteSentinel
                onVisible={() => void albums.fetchNextPage()}
                disabled={!albums.hasNextPage || albums.isFetchingNextPage}
                loading={albums.isFetchingNextPage}
              />
            </>
          )}
          {tab === 'Artists' && (
            <>
              <GridTabState result={artists} count={artistList.length} noun="artists" />
              <div className="vx-card-grid">
                {artistList.map((a) => (
                  <MediaCard
                    key={a.id}
                    to={artistPath(a)}
                    image={
                      bestImage(a.images) === FALLBACK_ART
                        ? letterAvatar(a.name)
                        : bestImage(a.images)
                    }
                    images={a.images}
                    title={a.name}
                    subtitle={tx('Artist')}
                    round
                    fluid
                    onPlay={() => void playArtist(a.id, a.name)}
                  />
                ))}
              </div>
              <InfiniteSentinel
                onVisible={() => void artists.fetchNextPage()}
                disabled={!artists.hasNextPage || artists.isFetchingNextPage}
                loading={artists.isFetchingNextPage}
              />
            </>
          )}
          {tab === 'Playlists' && (
            <>
              <GridTabState result={playlists} count={playlistList.length} noun="playlists" />
              <div className="vx-card-grid">
                {playlistList.map((p) => (
                  <MediaCard
                    key={p.id}
                    to={playlistPath(p)}
                    image={bestImage(p.images)}
                    images={p.images}
                    title={p.title}
                    subtitle={p.subtitle}
                    fluid
                    onPlay={() => void playPlaylist(p.id, p.title)}
                  />
                ))}
              </div>
              <InfiniteSentinel
                onVisible={() => void playlists.fetchNextPage()}
                disabled={!playlists.hasNextPage || playlists.isFetchingNextPage}
                loading={playlists.isFetchingNextPage}
              />
            </>
          )}
          {tab === 'Podcasts' && (
            <>
              {podcastShows.isLoading && <CardGridSkeleton />}
              {podcastList.length === 0 && !podcastShows.isLoading && (
                <NoMatches noun="podcasts" hint="Podcasts are matched by show name. Try a shorter name, or browse every show." />
              )}
              <div className="vx-card-grid">
                {podcastList.map((p) => (
                  <MediaCard
                    key={p.id}
                    to={`/podcast/${encodeURIComponent(p.id)}`}
                    image={bestImage(p.images)}
                    images={p.images}
                    title={p.name}
                    subtitle={p.season ? tx('Podcast · Season {n}', { n: p.season }) : tx('Podcast')}
                    fluid
                  />
                ))}
              </div>
              {podcastList.length === 0 && !podcastShows.isLoading && (
                <p className="mt-3">
                  <a className="vx-section-link" href="/podcasts" onClick={(e) => { e.preventDefault(); navigate('/podcasts'); }}>
                    {tx('Browse all podcasts')}
                  </a>
                </p>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}


