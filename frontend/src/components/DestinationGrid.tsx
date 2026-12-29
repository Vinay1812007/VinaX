import { Link } from 'react-router-dom';
import { MoodIcon } from './MoodIcon';
import type { Song } from '@/types';
import { NAV_GROUPS } from '@/constants/nav';
import { usePageOn } from '@/features/flags';
import { MOODS } from '@/constants/seeds';
import { BrowseTile, CoverFan, DestTile, GlyphFan, TileGlyph } from '@/features/discover/BrowseTile';
import { SCRIPT_SAMPLES } from '@/features/discover/scripts';
import {
  ClockIcon,
  FilmIcon,
  HeartIcon,
  ListIcon,
  MicIcon,
  MusicIcon,
  SparkleIcon,
  UsersIcon,
  VideoIcon,
  WaveIcon,
  WaveformIcon,
} from './Icons';
import '@/styles/pages/browse.css';

/** The rest of the browse destinations: route, name, one line, tone, icon. */
const DESTINATIONS: Array<{ to: string; title: string; meta: string; tone: number; icon: typeof WaveIcon }> = [
  // The browse lists, one tap from Discover on a phone (the desktop sidebar has them too).
  { to: '/new-releases', title: 'New Releases', meta: 'Fresh albums and songs', tone: 9, icon: SparkleIcon },
  { to: '/daily', title: 'Daily Puzzle', meta: 'Guess today’s song', tone: 3, icon: MusicIcon },
  { to: '/top-playlists', title: 'Top Playlists', meta: 'Most played playlists', tone: 11, icon: ListIcon },
  { to: '/top-artists', title: 'Top Artists', meta: 'Who everyone plays', tone: 12, icon: UsersIcon },
  { to: '/radio', title: 'Radio', meta: 'Stations by language', tone: 1, icon: WaveIcon },
  { to: '/movies', title: 'Movies', meta: 'Film soundtracks', tone: 5, icon: FilmIcon },
  { to: '/videos', title: 'Videos', meta: 'Music videos', tone: 6, icon: VideoIcon },
  // 1.3 — podcasts sit with the other non-song listening.
  { to: '/podcasts', title: 'Podcasts', meta: 'Shows and conversations', tone: 10, icon: MicIcon },
  { to: '/made-for-you', title: 'Made for you', meta: 'Mixes from your listening', tone: 7, icon: HeartIcon },
  { to: '/weekly', title: 'Your week', meta: 'Your weekly mix', tone: 8, icon: ClockIcon },
];
const LIBRARY_ROUTES = ['/favorites', '/later', '/offline', '/history', '/stats', '/taste-profile'];

/**
 * Secondary routes remain discoverable inside their primary workspace.
 *
 * Discover (and Search's empty box): three lanes first — Charts with the
 * covers of what is popular right now when the page has them, Languages in
 * their own scripts, Moods by their faces — then the other destinations as
 * quieter rows. The library variant is the Library page's shortcut strip.
 */
export function DestinationGrid({ area, chartSongs }: { area: 'discover' | 'library'; chartSongs?: readonly Song[] }) {
  const pageOn = usePageOn();
  if (area === 'library') {
    const items = NAV_GROUPS.flatMap((g) => g.items);
    return (
      <nav className="vx-destinations" aria-label="Your collection shortcuts">
        {LIBRARY_ROUTES.map((to) => {
          const item = items.find((i) => i.to === to);
          if (!item) return null;
          const Icon = item.icon;
          return <Link key={to} to={to}><Icon className="w-5 h-5" /><span>{item.label}</span></Link>;
        })}
      </nav>
    );
  }
  const covers = chartSongs?.length ? <CoverFan songs={chartSongs} /> : null;
  return (
    <nav className="bx-dests-wrap" aria-label="Browse music">
      <div className="bx-dests">
        <BrowseTile
          to="/charts"
          shape="lane"
          tone="vx-tone-1"
          title="Charts"
          meta="Popular right now"
          visual={covers ?? <TileGlyph><WaveformIcon /></TileGlyph>}
        />
        <BrowseTile
          to="/languages"
          shape="lane"
          tone="vx-tone-2"
          title="Languages"
          meta="In your own script"
          visual={<GlyphFan items={SCRIPT_SAMPLES} />}
        />
        <BrowseTile
          to="/moods"
          shape="lane"
          tone="vx-tone-3"
          title="Moods"
          meta="For how you feel"
          visual={<GlyphFan icons={[MOODS[0], MOODS[2], MOODS[3]].map((mo) => ({ key: mo.id, node: <MoodIcon mood={mo.id} className="w-5 h-5" /> }))} />}
        />
        {DESTINATIONS.filter((d) => pageOn(d.to)).map(({ to, title, meta, tone, icon: Icon }) => (
          <DestTile key={to} to={to} title={title} meta={meta} tone={`vx-tone-${tone}`} icon={<Icon />} />
        ))}
      </div>
    </nav>
  );
}
