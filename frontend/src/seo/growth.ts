/**
 * VinaX SEO — how the set of song, album, artist and playlist pages grows,
 * as pure rules the build (scripts/seo/build.mjs) applies and the tests
 * check:
 *
 *   - the pages every build renders: each language's most played songs,
 *     their albums and lead artists (`pickEntities`), the songs the mood
 *     pages list, and the pages the owner put first (priority list);
 *   - the pages the site already has are kept (a page store, seeded from the
 *     live sitemap), the oldest re-rendered;
 *   - new pages are the ones Google already knows and asks for (wanted
 *     list) and the ones built pages link to most, within the host's file
 *     limit and the owner's cap;
 *   - links to pages that were not built become plain text, so no crawler
 *     lands on a 404; links to built pages take the built page's path.
 */
import { extractSongId } from '@/utils/slug';
import type { SeoSong } from './catalog';
import type { EntityKind } from './entities';

export const ENTITY_KINDS: readonly EntityKind[] = ['song', 'album', 'artist', 'playlist'];

export type EntityRef = [kind: EntityKind, id: string];

/** The id in "<slug>-<id>": song ids are 8 characters and may contain "-" (extractSongId); other ids are the last piece. */
export function entityIdOf(kind: EntityKind, param: string): string {
  if (kind === 'song') return extractSongId(param) ?? param;
  return param.split('-').pop() || param;
}

/** "song:<id>" for an entity page path ("/song/some-title-<id>"), or null. */
export function entityKey(path: string): string | null {
  const m = /^\/(song|album|artist|playlist)\/([\w-]+)$/.exec(String(path));
  if (!m) return null;
  return `${m[1]}:${entityIdOf(m[1] as EntityKind, m[2])}`;
}

export const keyOf = (ref: EntityRef): string => `${ref[0]}:${ref[1]}`;
export const refOf = (key: string): EntityRef => {
  const i = key.indexOf(':');
  return [key.slice(0, i) as EntityKind, key.slice(i + 1)];
};

const ENTITY_LINK = /<a href="(\/(?:song|album|artist|playlist)\/[\w-]+)">([\s\S]*?)<\/a>/g;

/** Entity pages a rendered page links to, as "type:id" keys, with how often. */
export function linkedEntities(html: string, counts = new Map<string, number>()): Map<string, number> {
  for (const m of String(html).matchAll(ENTITY_LINK)) {
    const k = entityKey(m[1]);
    if (k) counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return counts;
}

/**
 * A link to a page that was not built becomes plain text; a link to a built
 * page whose slug differs points at the built path. `built` maps "type:id"
 * to the built page's path.
 */
export function pruneEntityLinks(html: string, built: ReadonlyMap<string, string>): string {
  return String(html).replace(ENTITY_LINK, (_m, href: string, text: string) => {
    const path = built.get(entityKey(href) ?? '');
    return path ? `<a href="${path}">${text}</a>` : text;
  });
}

/** The song ids a rendered page links to, in its order. */
export function songIdsIn(html: string): string[] {
  const out: string[] = [];
  for (const m of String(html).matchAll(/href="\/song\/([\w-]+)"/g)) {
    const id = entityIdOf('song', m[1]);
    if (!out.includes(id)) out.push(id);
  }
  return out;
}

/** The Home feed's shelves, most visible first (QA 2026-12-21). */
const HOME_SHELVES = ['trending', 'charts', 'newReleases', 'featuredPlaylists', 'popularArtists', 'cityTrending'];

/**
 * QA 2026-12-21 — the songs, albums, playlists and artists the live Home
 * links to (the catalogue's `/home` feed), in shelf order. The nightly build
 * renders these first: Home's "Trending now" songs and top playlists used to
 * answer 404 on a direct load because no chart search had picked them.
 */
export function homeFeedRefs(feed: unknown): EntityRef[] {
  const out: EntityRef[] = [];
  const seen = new Set<string>();
  const add = (v: unknown, depth = 0): void => {
    if (depth > 3 || !v || typeof v !== 'object') return;
    if (Array.isArray(v)) {
      for (const x of v) add(x, depth + 1);
      return;
    }
    const o = v as Record<string, unknown>;
    if (typeof o.id === 'string' && typeof o.type === 'string' && /^(song|album|artist|playlist)$/.test(o.type) && /^[\w-]+$/.test(o.id)) {
      const ref: EntityRef = [o.type as EntityKind, o.id];
      if (!seen.has(keyOf(ref))) {
        seen.add(keyOf(ref));
        out.push(ref);
      }
      return;
    }
    for (const k of ['songs', 'albums', 'playlists', 'items']) add(o[k], depth + 1);
  };
  const root = feed && typeof feed === 'object' ? (feed as { data?: unknown }).data ?? feed : null;
  if (root && typeof root === 'object') for (const k of HOME_SHELVES) add((root as Record<string, unknown>)[k]);
  return out;
}

/** "song:<id>" lines → refs; comments, blanks and junk are skipped. */
export function parseRefList(text: string): EntityRef[] {
  const out: EntityRef[] = [];
  for (const line of String(text).split('\n')) {
    const m = /^\s*(song|album|artist|playlist):([\w-]+)\s*$/.exec(line);
    if (m) out.push([m[1] as EntityKind, m[2]]);
  }
  return out;
}

/** The wanted pages that are neither built nor already tried, in the list's order, while `room` lasts. */
export function wantedPages(wanted: readonly EntityRef[], built: ReadonlyMap<string, unknown>, tried: ReadonlySet<string>, room: number): EntityRef[] {
  const out: EntityRef[] = [];
  const seen = new Set<string>();
  for (const ref of wanted) {
    if (out.length >= room) break;
    const key = keyOf(ref);
    if (seen.has(key) || built.has(key) || tried.has(key)) continue;
    seen.add(key);
    out.push(ref);
  }
  return out;
}

/** The new pages to build: the ones built pages link to most, neither built nor tried, at most `max` and while `room` lasts. */
export function nextPages(links: ReadonlyMap<string, number>, built: ReadonlyMap<string, unknown>, tried: ReadonlySet<string>, room: number, max: number): EntityRef[] {
  const take = Math.max(0, Math.min(max, room));
  return [...links.entries()]
    .filter(([k]) => !built.has(k) && !tried.has(k))
    .sort((a, b) => b[1] - a[1])
    .slice(0, take)
    .map(([k]) => refOf(k));
}

/** How many entity pages a build may hold: the configured total, never past the host's file limit. */
export function pageRoom(otherFiles: number, maxTotal: number, fileLimit: number, margin: number): number {
  return Math.max(0, Math.min(maxTotal, fileLimit - margin - otherFiles));
}

/** The fewest pages a build may write: the floor, and most of what is live (`keep`, a share). */
export function minimumPages(liveCount: number | null, floor: number, keep = 0.8): number {
  return floor > 0 ? Math.max(floor, Math.floor((Number(liveCount) || 0) * keep)) : 0;
}

/** True when a static-host build wrote too few pages to replace the live site. */
export const tooFewPages = (written: number, enabled: boolean, min: number): boolean => enabled && min > 0 && written < min;

/** The title key two catalogue copies of one song share (versions, re-uploads, singers in another order). */
export const titleKey = (title: string): string => title.toLowerCase().replace(/&[a-z]+;/g, ' ').replace(/\(.*?\)|\[.*?\]/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();

export interface SongInfo {
  lang: string;
  title: string;
  artist: string;
  album: string;
  year: number;
  plays: number;
}

/**
 * The songs each language's charts show: the most played, one page per
 * song (same title and a shared singer = the same song), at least
 * `minPlays` plays, `perLang` of them. Returns the chosen songs and fills
 * `info` for the list pages.
 */
export function chooseChartSongs(byLang: ReadonlyMap<string, readonly SeoSong[]>, perLang: number, info = new Map<string, SongInfo>(), minPlays = 10_000): SeoSong[] {
  const chosen: SeoSong[] = [];
  const seen = new Set<string>();
  for (const [lang, songs] of byLang) {
    const pool = new Map<string, SeoSong>();
    for (const s of songs) {
      if (!/^[\w-]+$/.test(s.id) || pool.has(s.id) || seen.has(s.id)) continue;
      if (s.language !== lang) continue;
      if (/^\s*\d+\s*$/.test(s.title)) continue;
      if ((s.playCount ?? 0) < minPlays) continue;
      pool.set(s.id, s);
    }
    const byTitle = new Map<string, Array<Set<string>>>();
    let kept = 0;
    for (const s of [...pool.values()].sort((a, b) => (b.playCount ?? 0) - (a.playCount ?? 0))) {
      const key = titleKey(s.title);
      const singers = s.artists.map((a) => a.id ?? '').filter(Boolean);
      const known = byTitle.get(key) ?? [];
      if (known.some((set) => singers.some((x) => set.has(x)) || (set.size === 0 && singers.length === 0))) continue;
      known.push(new Set(singers));
      byTitle.set(key, known);
      seen.add(s.id);
      chosen.push(s);
      info.set(s.id, { lang, title: s.title, artist: s.artists.slice(0, 2).map((a) => a.name).join(', '), album: s.album?.name ?? '', year: Number(s.year) || 0, plays: s.playCount ?? 0 });
      if (++kept >= perLang) break;
    }
  }
  return chosen;
}

/** The albums and lead artists of the chosen songs, as refs, within caps. */
export function relatedRefs(songs: readonly SeoSong[], maxAlbums: number, maxArtists: number): EntityRef[] {
  const albums = new Set<string>();
  const artists = new Set<string>();
  for (const s of songs) {
    if (s.album?.id && /^\w+$/.test(s.album.id)) albums.add(s.album.id);
    for (const a of s.artists.slice(0, 2)) if (a.id && /^\w+$/.test(a.id)) artists.add(a.id);
  }
  return [...[...albums].slice(0, maxAlbums).map((id): EntityRef => ['album', id]), ...[...artists].slice(0, maxArtists).map((id): EntityRef => ['artist', id])];
}
