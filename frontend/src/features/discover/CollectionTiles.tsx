import { DestTile } from './BrowseTile';
import { SectionHeader } from '@/components/SectionHeader';
import { CalendarIcon, FilmIcon, MusicIcon, PenIcon } from '@/components/Icons';
import '@/styles/pages/browse.css';

/**
 * 1.41 — the way into the collection pages (constants/collections.ts): lists
 * by year, decade and film year, and by composer, lyricist and actor. Only
 * the four index pages are linked: the build always writes those, while a
 * year or a person has a page only with enough songs.
 */
export const COLLECTION_TILES = [
  { to: '/collections/', title: 'Years and films', meta: 'By year and decade', tone: 9, icon: CalendarIcon },
  { to: '/composers/', title: 'Composers', meta: 'Who made the music', tone: 3, icon: MusicIcon },
  { to: '/lyricists/', title: 'Lyricists', meta: 'Who wrote the words', tone: 11, icon: PenIcon },
  { to: '/actors/', title: 'Actors', meta: 'Songs from their films', tone: 5, icon: FilmIcon },
] as const;

export function CollectionTiles() {
  return (
    <section className="vx-section" aria-label="Browse by year, film, composer and actor">
      <SectionHeader title="Browse by year, film, composer and actor" />
      <div className="bx-dests-wrap !mb-0">
        <div className="bx-dests is-four">
          {COLLECTION_TILES.map(({ to, title, meta, tone, icon: Icon }) => (
            <DestTile key={to} to={to} title={title} meta={meta} tone={`vx-tone-${tone}`} icon={<Icon />} />
          ))}
        </div>
      </div>
    </section>
  );
}
