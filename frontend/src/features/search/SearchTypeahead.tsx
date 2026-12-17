/**
 * 10.1 — the typeahead panel under the search field. 1.35.6 — shaped like
 * JioSaavn's: the catalogue's top result first, as a card, then songs (tap
 * plays), albums, artists and playlists in the order the catalogue ranks them
 * for these words (a film's album leads for "pushpa 2", the singer for
 * "arijit"), podcasts, and last a few searches to run (recent, trending,
 * titles), with the typed part in bold. "View all" links open the full
 * results on a tab.
 *
 * One listbox for the whole panel, grouped, so ↑/↓ walk every row and the
 * field's aria-activedescendant always names a real option. Focus never
 * leaves the field: rows keep it with a pointerdown preventDefault and act on
 * a tap that did not scroll.
 */
import { useRef, type ReactNode } from 'react';
import type { Album, Artist, Playlist, SearchGroup, Song } from '@/types';
import type { TopHit } from './quickResults';
import type { PodcastSummary } from '@/services/api/catalog';
import { ListSkeleton } from '@/components/Skeletons';
import { ClockIcon, PlayIcon, SearchIcon } from '@/components/Icons';
import { bestImage, FALLBACK_ART } from '@/utils/images';
import { letterAvatar } from '@/utils/avatar';
import { cn } from '@/utils/cn';
import type { Completion } from './rerank';

export type TypeaheadItem =
  | { kind: 'top'; hit: TopHit }
  | { kind: 'query'; text: string; source: Completion['source'] }
  | { kind: 'song'; song: Song; index: number }
  | { kind: 'artist'; artist: Artist }
  | { kind: 'album'; album: Album }
  | { kind: 'playlist'; playlist: Playlist }
  | { kind: 'podcast'; podcast: PodcastSummary };

/** A quick-hit group the panel can open in full. */
export type TypeaheadGroup = 'song' | 'artist' | 'album' | 'playlist' | 'podcast';

const GROUP_LABEL: Record<TypeaheadGroup, string> = { song: 'Songs', artist: 'Artists', album: 'Albums', playlist: 'Playlists', podcast: 'Podcasts' };

/** Rows shown per quick-hit group. */
export const TYPEAHEAD_SONGS = 4;
export const TYPEAHEAD_ARTISTS = 3;
export const TYPEAHEAD_ALBUMS = 3;
export const TYPEAHEAD_PODCASTS = 2;
export const TYPEAHEAD_PLAYLISTS = 2;
/** Searches to run listed under the results (all of them while no results are in yet). */
export const TYPEAHEAD_QUERIES_WITH_HITS = 3;
/** JioSaavn's usual order when the catalogue sends none. */
const DEFAULT_ORDER: readonly SearchGroup[] = ['songs', 'albums', 'artists', 'playlists'];

/** The row a top result stands for in its own group. */
export function topAsItem(hit: TopHit): TypeaheadItem {
  switch (hit.kind) {
    case 'song':
      return { kind: 'song', song: hit.song, index: 0 };
    case 'album':
      return { kind: 'album', album: hit.album };
    case 'artist':
      return { kind: 'artist', artist: hit.artist };
    case 'playlist':
      return { kind: 'playlist', playlist: hit.playlist };
  }
}

/** The panel's rows, in the order shown and walked by the arrow keys: the top
 *  result, the groups in the catalogue's order (the top result not repeated),
 *  podcasts, then searches to run. */
export function typeaheadItems(
  queries: readonly Completion[],
  hits: {
    songs: readonly Song[];
    artists: readonly Artist[];
    albums: readonly Album[];
    playlists?: readonly Playlist[];
    podcasts?: readonly PodcastSummary[];
    top?: TopHit | null;
    order?: readonly SearchGroup[];
  },
): TypeaheadItem[] {
  const top = hits.top ?? null;
  const topKey = top ? itemKey(topAsItem(top)) : null;
  const take = (rows: TypeaheadItem[], n: number) => rows.filter((r) => itemKey(r) !== topKey).slice(0, n);
  const groups: Record<SearchGroup, TypeaheadItem[]> = {
    songs: take(hits.songs.map((song, index): TypeaheadItem => ({ kind: 'song', song, index })), TYPEAHEAD_SONGS),
    albums: take(hits.albums.map((album): TypeaheadItem => ({ kind: 'album', album })), TYPEAHEAD_ALBUMS),
    artists: take(hits.artists.map((artist): TypeaheadItem => ({ kind: 'artist', artist })), TYPEAHEAD_ARTISTS),
    playlists: take((hits.playlists ?? []).map((playlist): TypeaheadItem => ({ kind: 'playlist', playlist })), TYPEAHEAD_PLAYLISTS),
  };
  const order = hits.order?.length ? hits.order : DEFAULT_ORDER;
  const found = [
    ...(top ? [{ kind: 'top', hit: top } as TypeaheadItem] : []),
    ...order.flatMap((g) => groups[g]),
    ...(hits.podcasts ?? []).slice(0, TYPEAHEAD_PODCASTS).map((podcast): TypeaheadItem => ({ kind: 'podcast', podcast })),
  ];
  const searches = (found.length ? queries.slice(0, TYPEAHEAD_QUERIES_WITH_HITS) : queries).map(
    (c): TypeaheadItem => ({ kind: 'query', text: c.text, source: c.source }),
  );
  return [...found, ...searches];
}

/** ↑/↓ with wrap-around; -1 (nothing highlighted) steps to either end. */
export function stepSelection(current: number, delta: 1 | -1, length: number): number {
  if (length <= 0) return -1;
  if (current < 0) return delta > 0 ? 0 : length - 1;
  return (current + delta + length) % length;
}

export const optionId = (listId: string, i: number) => `${listId}-opt-${i}`;

/**
 * 11.0.1 — a row's identity, independent of where it sits. The highlight is
 * kept by identity, not by position: suggestions keep arriving while the
 * listener uses the arrow keys (a slow phone, a slow network), and a list
 * that reshapes under a positional highlight made Enter act on whatever row
 * now sat there — a song the listener picked started a text search instead.
 */
export function itemKey(item: TypeaheadItem): string {
  switch (item.kind) {
    case 'top':
      return `t:${itemKey(topAsItem(item.hit))}`;
    case 'query':
      return `q:${item.text.trim().toLowerCase()}`;
    case 'song':
      return `s:${item.song.id}`;
    case 'artist':
      return `ar:${item.artist.id}`;
    case 'album':
      return `al:${item.album.id}`;
    case 'playlist':
      return `pl:${item.playlist.id}`;
    case 'podcast':
      return `pc:${item.podcast.id}`;
  }
}

/** Where a highlighted row is now: its index in the current list, or -1 when it has gone. */
export function indexOfKey(items: readonly TypeaheadItem[], key: string | null): number {
  return key === null ? -1 : items.findIndex((it) => itemKey(it) === key);
}

type GraphemeSegmenter = new (locale?: string, options?: { granularity: 'grapheme' }) => {
  segment(input: string): Iterable<{ index: number; segment: string }>;
};

/** Widen [start, end) to whole character clusters, so a highlight never
 *  splits a conjunct or a vowel sign from its consonant (Indic scripts shape
 *  across those code points; a split shows broken glyphs). Without
 *  Intl.Segmenter the range is returned as it came. */
function clusterBounds(text: string, start: number, end: number): [number, number] {
  const Seg = (Intl as unknown as { Segmenter?: GraphemeSegmenter }).Segmenter;
  if (!Seg) return [start, end];
  let from = start;
  let to = end;
  for (const g of new Seg(undefined, { granularity: 'grapheme' }).segment(text)) {
    const gEnd = g.index + g.segment.length;
    if (g.index < start && gEnd > start) from = g.index;
    if (g.index < end && gEnd > end) to = gEnd;
    if (g.index >= end) break;
  }
  return [from, to];
}

/** Bold the matched substring so suggestions read as completions (P2-30). */
export function Highlight({ text, term }: { text: string; term: string }) {
  const i = term ? text.toLowerCase().indexOf(term.toLowerCase()) : -1;
  if (i < 0) return <>{text}</>;
  const [from, to] = clusterBounds(text, i, i + term.length);
  return (
    <>
      {text.slice(0, from)}
      <span className="search-hl">{text.slice(from, to)}</span>
      {text.slice(to)}
    </>
  );
}

function Option({
  id,
  selected,
  dim,
  onPick,
  onHover,
  className,
  children,
}: {
  id: string;
  selected: boolean;
  dim?: boolean;
  onPick: () => void;
  onHover: () => void;
  className?: string;
  children: ReactNode;
}) {
  const pointer = useRef<{ x: number; y: number } | null>(null);
  return (
    <div
      id={id}
      role="option"
      aria-selected={selected}
      aria-disabled={dim || undefined}
      className={cn('search-option', className, dim && 'is-stale')}
      onPointerDown={(e) => {
        e.preventDefault(); // keep the field focused so the panel stays open
        pointer.current = { x: e.clientX, y: e.clientY };
      }}
      onPointerUp={(e) => {
        const p = pointer.current;
        pointer.current = null;
        if (!dim && p && Math.abs(e.clientX - p.x) < 12 && Math.abs(e.clientY - p.y) < 12) onPick();
      }}
      onPointerMove={(e) => {
        if (e.pointerType === 'mouse') onHover();
      }}
      onClick={(e) => {
        // Assistive tech "clicks" without pointer events.
        if (e.detail === 0 && !dim) onPick();
      }}
    >
      {children}
    </div>
  );
}

const onArtError = (e: React.SyntheticEvent<HTMLImageElement>) => {
  e.currentTarget.src = FALLBACK_ART;
};

export function SearchTypeahead({
  listId,
  items,
  term,
  selected,
  loading,
  stale,
  onPick,
  onHover,
  onViewAll,
}: {
  listId: string;
  items: TypeaheadItem[];
  term: string;
  selected: number;
  loading: boolean;
  stale: boolean;
  onPick: (item: TypeaheadItem) => void;
  onHover: (index: number) => void;
  /** Opens the full results on a group's tab; no "View all" links without it. */
  onViewAll?: (group: TypeaheadGroup) => void;
}) {
  const groups: { label: string | null; key: string; rows: { item: TypeaheadItem; i: number }[] }[] = [];
  items.forEach((item, i) => {
    const key = item.kind;
    const last = groups[groups.length - 1];
    if (last?.key === key) last.rows.push({ item, i });
    else
      groups.push({
        key,
        label: key === 'query' ? (groups.length ? 'Searches' : null) : key === 'top' ? 'Top result' : GROUP_LABEL[key],
        rows: [{ item, i }],
      });
  });
  const hasHits = items.some((x) => x.kind !== 'query');
  const hitGroups = groups.map((g) => g.key).filter((k): k is TypeaheadGroup => k !== 'query' && k !== 'top');

  const row = ({ item, i }: { item: TypeaheadItem; i: number }) => {
    const common = {
      key: `${item.kind}-${i}`,
      id: optionId(listId, i),
      selected: selected === i,
      onPick: () => onPick(item),
      onHover: () => onHover(i),
    };
    if (item.kind === 'top') {
      const t = topCard(item.hit);
      return (
        <Option {...common} dim={stale} className="is-hit is-top">
          <img
            className={cn(item.hit.kind === 'artist' && 'is-round')}
            src={t.art}
            onError={onArtError}
            alt=""
            width={64}
            height={64}
            decoding="async"
          />
          <span className="search-quick-text">
            <span className="search-quick-title">
              <Highlight text={t.title} term={term} />
            </span>
            <span className="search-quick-sub">{t.sub}</span>
          </span>
          {item.hit.kind === 'song' && (
            <span className="search-option-play" aria-hidden>
              <PlayIcon />
            </span>
          )}
        </Option>
      );
    }
    if (item.kind === 'playlist') {
      const p = item.playlist;
      return (
        <Option {...common} dim={stale} className="is-hit">
          <img src={bestImage(p.images, 150)} onError={onArtError} alt="" width={44} height={44} decoding="async" />
          <span className="search-quick-text">
            <span className="search-quick-title">
              <Highlight text={p.title} term={term} />
            </span>
            <span className="search-quick-sub">Playlist{p.subtitle ? ` · ${p.subtitle}` : ''}</span>
          </span>
        </Option>
      );
    }
    if (item.kind === 'query') {
      const Icon = item.source === 'recent' ? ClockIcon : SearchIcon;
      return (
        <Option {...common} className="is-query">
          <span className={cn('search-option-glyph', item.source === 'trending' && 'is-trend')} aria-hidden>
            {item.source === 'trending' ? <TrendGlyph /> : <Icon />}
          </span>
          <span className="search-option-text">
            <Highlight text={item.text} term={term} />
          </span>
          {item.source !== 'title' && (
            <span className="search-option-tag">{item.source === 'recent' ? 'Recent' : 'Trending'}</span>
          )}
        </Option>
      );
    }
    if (item.kind === 'song') {
      const s = item.song;
      return (
        <Option {...common} dim={stale} className="is-hit">
          <img src={bestImage(s.images, 150)} onError={onArtError} alt="" width={44} height={44} decoding="async" />
          <span className="search-quick-text">
            <span className="search-quick-title">
              <Highlight text={s.title} term={term} />
            </span>
            <span className="search-quick-sub">Song · {s.subtitle}</span>
          </span>
          <span className="search-option-play" aria-hidden>
            <PlayIcon />
          </span>
        </Option>
      );
    }
    if (item.kind === 'artist') {
      const a = item.artist;
      const art = bestImage(a.images, 150);
      return (
        <Option {...common} dim={stale} className="is-hit">
          <img
            className="is-round"
            src={art === FALLBACK_ART ? letterAvatar(a.name) : art}
            onError={onArtError}
            alt=""
            width={44}
            height={44}
            decoding="async"
          />
          <span className="search-quick-text">
            <span className="search-quick-title">
              <Highlight text={a.name} term={term} />
            </span>
            <span className="search-quick-sub">Artist</span>
          </span>
        </Option>
      );
    }
    if (item.kind === 'podcast') {
      const pc = item.podcast;
      return (
        <Option {...common} dim={stale} className="is-hit">
          <img src={bestImage(pc.images, 150)} onError={onArtError} alt="" width={44} height={44} decoding="async" />
          <span className="search-quick-text">
            <span className="search-quick-title">
              <Highlight text={pc.name} term={term} />
            </span>
            <span className="search-quick-sub">Podcast{pc.season ? ` · Season ${pc.season}` : ''}</span>
          </span>
        </Option>
      );
    }
    const al = item.album;
    return (
      <Option {...common} dim={stale} className="is-hit">
        <img src={bestImage(al.images, 150)} onError={onArtError} alt="" width={44} height={44} decoding="async" />
        <span className="search-quick-text">
          <span className="search-quick-title">
            <Highlight text={al.title} term={term} />
          </span>
          <span className="search-quick-sub">Album{al.subtitle ? ` · ${al.subtitle}` : ''}</span>
        </span>
      </Option>
    );
  };

  return (
    <div className="search-panel" data-vx-overlay>
      <div id={listId} role="listbox" aria-label="Search suggestions" aria-busy={loading}>
        {groups.map((g) =>
          g.label ? (
            <div key={g.key} role="group" aria-labelledby={`${listId}-${g.key}`} className="search-panel-group">
              <p id={`${listId}-${g.key}`} className="search-panel-label" role="presentation">
                {g.label}
              </p>
              {g.rows.map(row)}
            </div>
          ) : (
            <div key={g.key} role="group" aria-label="Suggestions" className="search-panel-group">
              {g.rows.map(row)}
            </div>
          ),
        )}
      </div>
      {onViewAll && hitGroups.length > 0 && (
        <div className="search-panel-foot" role="group" aria-label="View all results">
          <span className="search-panel-label">View all</span>
          {hitGroups.map((g) => (
            <button
              key={g}
              type="button"
              className="search-panel-all"
              aria-label={`View all ${GROUP_LABEL[g].toLowerCase()}`}
              // Keep the field focused until the tap lands, like the rows.
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => onViewAll(g)}
            >
              {GROUP_LABEL[g]}
            </button>
          ))}
        </div>
      )}
      {loading && !hasHits && (
        <div className="search-panel-loading" aria-hidden>
          <ListSkeleton rows={3} />
        </div>
      )}
    </div>
  );
}

/** What the top result card shows for each kind of item. */
function topCard(hit: TopHit): { title: string; sub: string; art: string } {
  switch (hit.kind) {
    case 'song':
      return { title: hit.song.title, sub: `Song · ${hit.song.subtitle}`, art: bestImage(hit.song.images, 150) };
    case 'album':
      return { title: hit.album.title, sub: `Album${hit.album.subtitle ? ` · ${hit.album.subtitle}` : ''}`, art: bestImage(hit.album.images, 150) };
    case 'playlist':
      return { title: hit.playlist.title, sub: `Playlist${hit.playlist.subtitle ? ` · ${hit.playlist.subtitle}` : ''}`, art: bestImage(hit.playlist.images, 150) };
    case 'artist': {
      const art = bestImage(hit.artist.images, 150);
      return { title: hit.artist.name, sub: 'Artist', art: art === FALLBACK_ART ? letterAvatar(hit.artist.name) : art };
    }
  }
}

/** A small rising line: "people search this now". */
function TrendGlyph() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 17l6-6 4 4 8-8" />
      <path d="M15 7h6v6" />
    </svg>
  );
}
