import {
  BookmarkIcon,
  ClockIcon,
  CompassIcon,
  DownloadIcon,
  FilmIcon,
  FlowIcon,
  HeartIcon,
  HomeIcon,
  LibraryIcon,
  ListIcon,
  MicIcon,
  MusicIcon,
  QueueIcon,
  SearchIcon,
  SettingsIcon,
  VideoIcon,
  SparkleIcon,
  UsersIcon,
  WaveIcon,
  WaveformIcon,
} from '@/components/Icons';

export interface NavItem {
  to: string;
  label: string;
  icon: typeof HomeIcon;
}
export interface NavGroup {
  label: string;
  items: NavItem[];
}

/** The browse lists (the command palette's Browse group; Discover shows them as lanes). */
export const BROWSE_NAV: NavItem[] = [
  { to: '/new-releases', label: 'New Releases', icon: SparkleIcon },
  { to: '/charts', label: 'Top Charts', icon: WaveIcon },
  { to: '/top-playlists', label: 'Top Playlists', icon: ListIcon },
  // 1.3 — the catalogue's shows.
  { to: '/podcasts', label: 'Podcasts', icon: MicIcon },
  { to: '/top-artists', label: 'Top Artists', icon: UsersIcon },
  { to: '/radio', label: 'Radio', icon: WaveformIcon },
  { to: '/daily', label: 'Daily Puzzle', icon: MusicIcon },
];

/** One source of truth for the sidebar routes — also feeds the ⌘K palette. */
export const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Listen',
    items: [
      { to: '/', label: 'Home', icon: HomeIcon },
      { to: '/search', label: 'Search', icon: SearchIcon },
      { to: '/discover', label: 'Discover', icon: CompassIcon },
      { to: '/flow', label: 'Flow', icon: FlowIcon },
      { to: '/made-for-you', label: 'Made For You', icon: SparkleIcon },
      { to: '/weekly', label: 'Your Week', icon: SparkleIcon },
    ],
  },
  { label: 'Browse', items: BROWSE_NAV },
  {
    label: 'Your Music',
    items: [
      { to: '/library', label: 'Library', icon: LibraryIcon },
      { to: '/favorites', label: 'Favorites', icon: HeartIcon },
      { to: '/later', label: 'Listen Later', icon: BookmarkIcon },
      { to: '/following', label: 'Following', icon: UsersIcon },
      { to: '/history', label: 'History', icon: ClockIcon },
      { to: '/queue', label: 'Queue', icon: QueueIcon },
      { to: '/stats', label: 'Your VinaX', icon: SparkleIcon },
      { to: '/offline', label: 'Downloads', icon: DownloadIcon },
      { to: '/together', label: 'Listen Together', icon: UsersIcon },
    ],
  },
  {
    label: 'Explore',
    items: [
      { to: '/videos', label: 'Videos', icon: VideoIcon },
      { to: '/movies', label: 'Movies', icon: FilmIcon },
      { to: '/languages', label: 'Languages', icon: MusicIcon },
      { to: '/moods', label: 'Moods', icon: WaveIcon },
      { to: '/taste-profile', label: 'Taste Profile', icon: SparkleIcon },
      { to: '/settings', label: 'Settings', icon: SettingsIcon },
    ],
  },
];

/**
 * The sidebar's destinations (components/shell/Sidebar.tsx). Your Library
 * heads its own panel under them, with Liked songs, Recently played and the
 * Playlists / Albums / Artists / Podcasts filters.
 */
export const SIDEBAR_NAV: NavItem[] = [
  { to: '/', label: 'Home', icon: HomeIcon },
  { to: '/search', label: 'Search', icon: SearchIcon },
  { to: '/discover', label: 'Discover', icon: CompassIcon },
  { to: '/radio', label: 'Radio', icon: WaveformIcon },
  { to: '/podcasts', label: 'Podcasts', icon: MicIcon },
  { to: '/flow', label: 'Flow', icon: FlowIcon },
];

/** The phone's tab bar (components/shell/BottomNav.tsx): four, so each fits from 320px. */
export const DOCK_NAV: NavItem[] = [
  { to: '/', label: 'Home', icon: HomeIcon },
  { to: '/search', label: 'Search', icon: SearchIcon },
  { to: '/flow', label: 'Flow', icon: FlowIcon },
  { to: '/library', label: 'Library', icon: LibraryIcon },
];

/** Does `pathname` belong to the destination `to`? Home is exact; the rest own their sub-paths. */
export function ownsPath(to: string, pathname: string): boolean {
  return to === '/' ? pathname === '/' : pathname === to || pathname.startsWith(`${to}/`);
}

/** The places the sidebar and the tab bar lead to: pages with no way "back". */
export function isDestination(pathname: string): boolean {
  return pathname === '/library' || [...SIDEBAR_NAV, ...DOCK_NAV].some(({ to }) => to === pathname);
}

/**
 * Pages the owner can switch off (App Settings › Features), by the switch
 * that owns them. Their links leave the menus and the page itself says so
 * (features/flags/FeatureGate).
 */
export const PAGE_FLAGS: Record<string, string> = {
  '/flow': 'flow',
  // Its cards play in Flow.
  '/videos': 'flow',
  '/daily': 'puzzle',
  '/karaoke': 'karaoke',
  '/disco': 'disco',
  '/together': 'listenTogether',
};
