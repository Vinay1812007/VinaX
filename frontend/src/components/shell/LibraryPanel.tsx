import { useMemo, useState, type ReactNode } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { cn } from '@/utils/cn';
import { savedPath, useLibraryStore } from '@/store/libraryStore';
import { usePlayerStore } from '@/store/playerStore';
import { bestImage } from '@/utils/images';
import { coverUrl } from '@/features/library/cover';
import { useT } from '@/i18n';
import { BookmarkIcon, ClockIcon, DownloadIcon, HeartIcon, LibraryIcon, PlusIcon, SearchIcon, VolumeIcon, XIcon } from '../Icons';
import { IconButton } from '../IconButton';
import { useGuestNavClick } from './guestNav';
import { requireAccount } from '@/services/auth/gate';

type Kind = 'playlist' | 'album' | 'artist' | 'podcast';
const FILTERS: ReadonlyArray<[Kind, string]> = [['playlist', 'Playlists'], ['album', 'Albums'], ['artist', 'Artists'], ['podcast', 'Podcasts']];
const KIND_LABEL: Record<Kind, string> = { album: 'Album', playlist: 'Playlist', podcast: 'Podcast', artist: 'Artist' };
const count = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;

interface Row {
  key: string;
  kind: Kind;
  to: string;
  title: string;
  meta: string;
  art: ReactNode;
  at: number;
}

/** A row's artwork: the cover, or a tinted glyph tile for the built-in lists. */
function Art({ image, glyph, tone, round }: { image?: string | null; glyph?: ReactNode; tone?: string; round?: boolean }) {
  if (image) return <img src={image} alt="" loading="lazy" decoding="async" className={cn('vx-lib-art', round && 'rounded-full')} />;
  return <span className={cn('vx-lib-art vx-lib-glyph', tone)} aria-hidden>{glyph}</span>;
}

function LibraryRow({ to, title, meta, art, collapsed }: Pick<Row, 'to' | 'title' | 'meta' | 'art'> & { collapsed: boolean }) {
  // A boolean per row, so a new song re-renders only the rows whose answer flips.
  const playing = usePlayerStore((s) => s.context?.path === to);
  const guestClick = useGuestNavClick();
  return (
    <li>
      <NavLink
        to={to}
        end
        onClick={(e) => guestClick(e, to)}
        className={({ isActive }) => cn('vx-lib-row', isActive && 'is-active', playing && 'is-playing')}
        title={collapsed ? title : undefined}
        aria-label={collapsed ? `${title}, ${meta}` : undefined}
      >
        {art}
        {!collapsed && (
          <span className="vx-lib-text">
            <span className="vx-lib-title">{title}</span>
            <span className="vx-lib-meta">{meta}</span>
          </span>
        )}
        {!collapsed && playing && <span className="vx-lib-now" aria-hidden><VolumeIcon className="w-4 h-4" /></span>}
      </NavLink>
    </li>
  );
}

/** Filters, find-in-library and the sort, above the list. */
function LibraryTools({ filter, setFilter, find, setFind, alpha, setAlpha }: {
  filter: Kind | null; setFilter: (k: Kind | null) => void;
  find: string; setFind: (v: string) => void;
  alpha: boolean; setAlpha: (v: boolean) => void;
}) {
  const [finding, setFinding] = useState(false);
  return (
    <>
      <div className="vx-library-chips no-scrollbar" role="group" aria-label="Show only">
        {filter && (
          <button type="button" className="vx-lib-chip is-clear" aria-label="Show everything" onClick={() => setFilter(null)}>
            <XIcon className="w-4 h-4" />
          </button>
        )}
        {FILTERS.filter(([id]) => !filter || filter === id).map(([id, label]) => (
          <button key={id} type="button" className={cn('vx-lib-chip', filter === id && 'is-on')} aria-pressed={filter === id} onClick={() => setFilter(filter === id ? null : id)}>
            {label}
          </button>
        ))}
      </div>
      <div className="vx-library-find">
        {finding ? (
          <label className="vx-library-find-field">
            <SearchIcon className="w-4 h-4 shrink-0" aria-hidden />
            <input
              autoFocus
              value={find}
              onChange={(e) => setFind(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Escape') return;
                setFind('');
                setFinding(false);
              }}
              onBlur={() => !find && setFinding(false)}
              placeholder="Search in Your Library"
              aria-label="Search in Your Library"
              maxLength={60}
            />
          </label>
        ) : (
          <IconButton size="sm" label="Search in Your Library" onClick={() => setFinding(true)}>
            <SearchIcon className="w-4 h-4" />
          </IconButton>
        )}
        <button type="button" className="vx-library-sort" onClick={() => setAlpha(!alpha)} title={`Sort by ${alpha ? 'recents' : 'name'}`}>
          {alpha ? 'A to Z' : 'Recents'}
        </button>
      </div>
    </>
  );
}

/**
 * Your Library in the sidebar: the listener's own lists first (Liked songs,
 * Listen later, Recently played, Downloads), then their playlists and all
 * they saved, newest first or A to Z, filtered by kind or by name. The row
 * whose list is playing is green with a speaker. Collapsed, only the covers.
 */
export function LibraryPanel({ collapsed }: { collapsed: boolean }) {
  const t = useT();
  const navigate = useNavigate();
  const guestClick = useGuestNavClick();
  const favorites = useLibraryStore((s) => s.favorites.length);
  const later = useLibraryStore((s) => s.later.length);
  const collections = useLibraryStore((s) => s.collections);
  const saved = useLibraryStore((s) => s.saved);
  const [filter, setFilter] = useState<Kind | null>(null);
  const [find, setFind] = useState('');
  const [alpha, setAlpha] = useState(false);
  const needle = collapsed ? '' : find.trim().toLowerCase();
  const only = collapsed ? null : filter;

  const createPlaylist = (): void => {
    // A signed-out visitor is asked to sign in first; the playlist is made once they have.
    if (!requireAccount('save', createPlaylist)) return;
    const id = useLibraryStore.getState().createCollection(`My playlist #${collections.length + 1}`);
    navigate(`/collection/${id}`);
  };

  const rows = useMemo<Row[]>(() => {
    const own = collections.map((c, i): Row => ({
      key: c.id,
      kind: 'playlist',
      to: `/collection/${c.id}`,
      title: c.name,
      meta: `Playlist · ${count(c.songs.length, 'song')}`,
      art: <Art image={c.cover ? coverUrl(c.cover, c.name) : c.songs[0] ? bestImage(c.songs[0].images, 150) : null} glyph={c.emoji || c.name.slice(0, 1).toUpperCase()} />,
      // Pinned playlists first, then the listener's own order.
      at: c.pinned ? Number.MAX_SAFE_INTEGER - i : Number.MAX_SAFE_INTEGER / 2 - i,
    }));
    const theirs = saved.map((e): Row => ({
      key: `${e.kind}:${e.id}`,
      kind: e.kind,
      to: savedPath(e),
      title: e.title,
      meta: e.kind === 'artist' || !e.subtitle || e.subtitle === KIND_LABEL[e.kind] ? KIND_LABEL[e.kind] : `${KIND_LABEL[e.kind]} · ${e.subtitle}`,
      art: <Art image={e.image} round={e.kind === 'artist'} glyph={e.title.slice(0, 1).toUpperCase()} />,
      at: e.savedAt,
    }));
    return [...own, ...theirs]
      .filter((r) => (!only || r.kind === only) && (!needle || r.title.toLowerCase().includes(needle)))
      .sort((a, b) => (alpha ? a.title.localeCompare(b.title) : b.at - a.at));
  }, [collections, saved, only, needle, alpha]);

  const builtIns = [
    { to: '/favorites', title: 'Liked songs', meta: `Playlist · ${count(favorites, 'song')}`, art: <Art glyph={<HeartIcon className="w-5 h-5" filled />} tone="is-liked" /> },
    { to: '/later', title: 'Listen later', meta: `Playlist · ${count(later, 'song')}`, art: <Art glyph={<BookmarkIcon className="w-5 h-5" />} tone="is-later" /> },
    { to: '/history', title: 'Recently played', meta: 'History', art: <Art glyph={<ClockIcon className="w-5 h-5" />} tone="is-history" /> },
    { to: '/offline', title: 'Downloads', meta: 'On this device', art: <Art glyph={<DownloadIcon className="w-5 h-5" />} tone="is-downloads" /> },
  ].filter((b) => (!only || only === 'playlist') && (!needle || b.title.toLowerCase().includes(needle)));

  return (
    <section className="vx-library" aria-label="Your library">
      <div className="vx-library-head">
        <NavLink to="/library" end onClick={(e) => guestClick(e, '/library')} className={({ isActive }) => cn('vx-library-title', isActive && 'is-active')} aria-label={collapsed ? t('Library') : undefined} title={collapsed ? 'Your Library' : undefined}>
          <LibraryIcon className="w-6 h-6 shrink-0" />
          {!collapsed && <span>Your Library</span>}
        </NavLink>
        <IconButton size="sm" label="Start a playlist" onClick={createPlaylist} className="vx-library-create">
          <PlusIcon className="w-5 h-5" />
        </IconButton>
      </div>
      {!collapsed && <LibraryTools filter={filter} setFilter={setFilter} find={find} setFind={setFind} alpha={alpha} setAlpha={setAlpha} />}
      <ul className="vx-library-list">
        {builtIns.map((b) => <LibraryRow key={b.to} collapsed={collapsed} {...b} />)}
        {rows.map((r) => <LibraryRow key={r.key} collapsed={collapsed} to={r.to} title={r.title} meta={r.meta} art={r.art} />)}
        {!collapsed && rows.length === 0 && builtIns.length === 0 && (
          <li className="vx-lib-none">Nothing here matches{needle ? ` “${find.trim()}”` : ''}.</li>
        )}
      </ul>
    </section>
  );
}
