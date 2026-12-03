/**
 * VinaX SEO — the catalogue as the page builders see it.
 *
 * Songs, albums, artists and playlists arrive in two shapes: the normalised
 * mirror shape (`artists.primary`, `artists.all[].role`) and the raw one
 * (`more_info.artistMap`). The app has its own types (types/music.ts). All
 * of them become the small SEO shapes here, so entities.ts has one input.
 *
 * `CatalogClient` reads the catalogue for the build, from a ladder of
 * sources, never this site's own /api (that is the Worker, with a daily
 * request budget).
 */
import type { Album, Artist, Playlist, Song } from '@/types/music';
import { bestImage } from '@/utils/images';
import { langLabel, plain } from './text';

/* eslint-disable @typescript-eslint/no-explicit-any */

export interface SeoPerson {
  id?: string;
  name: string;
  /** singer, music, lyricist, starring, primary_artists … (lower case). */
  role?: string;
}

export interface SeoSong {
  id: string;
  title: string;
  album?: { id?: string; name: string };
  /** The lead artists (the credit line). */
  artists: SeoPerson[];
  /** Everyone credited, with roles. */
  credits: SeoPerson[];
  language?: string;
  year?: string;
  /** YYYY-MM-DD when the catalogue gives a date. */
  releaseDate?: string;
  duration?: number;
  label?: string;
  copyright?: string;
  image?: string;
  playCount?: number;
  genre?: string;
}

export interface SeoAlbum {
  id: string;
  title: string;
  year?: string;
  language?: string;
  image?: string;
  artists: SeoPerson[];
  songs: SeoSong[];
  label?: string;
  copyright?: string;
  releaseDate?: string;
}

export interface SeoArtist {
  id: string;
  name: string;
  image?: string;
  /** singer, composer, lyricist, actor, artist. */
  role: string;
  language?: string;
  otherLanguages: string[];
  topSongs: SeoSong[];
  albums: Array<{ id: string; name: string; year?: string }>;
  singles: Array<{ id: string; name: string; year?: string }>;
  similar: Array<{ id: string; name: string }>;
  bio?: string;
  followers?: number;
}

export interface SeoPlaylist {
  id: string;
  title: string;
  image?: string;
  description?: string;
  language?: string;
  songs: SeoSong[];
}

const str = (...vals: unknown[]): string => {
  for (const v of vals) if (typeof v === 'string' && v.trim()) return plain(v);
  for (const v of vals) if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  return '';
};
const num = (v: unknown): number | undefined => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : undefined;
};
const yearOf = (v: unknown): string | undefined => {
  const m = /^(\d{4})/.exec(String(v ?? ''));
  return m ? m[1] : undefined;
};
const isoDate = (v: unknown): string | undefined => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? '')) ? String(v) : undefined);
const langOf = (v: unknown): string | undefined => {
  const l = String(v ?? '').trim().toLowerCase();
  return l && l !== 'unknown' && langLabel(l) ? l : undefined;
};

/** The biggest image of a catalogue image list (or a bare URL). */
export function bestCatalogImage(image: any): string | undefined {
  if (Array.isArray(image) && image.length) {
    const last: any = image[image.length - 1];
    const url = typeof last === 'string' ? last : last?.url || last?.link;
    return typeof url === 'string' && url ? url : undefined;
  }
  return typeof image === 'string' && image ? image : undefined;
}

function people(list: unknown): SeoPerson[] {
  if (!Array.isArray(list)) return [];
  const out: SeoPerson[] = [];
  for (const a of list) {
    const name = str(a?.name, a?.title);
    if (!name) continue;
    out.push({ ...(a?.id ? { id: String(a.id) } : {}), name, ...(typeof a?.role === 'string' && a.role ? { role: a.role.toLowerCase() } : {}) });
  }
  return out;
}

/** The lead artists across both catalogue shapes. */
function primaryOf(d: any): SeoPerson[] {
  const list = people(d?.artists?.primary ?? d?.more_info?.artistMap?.primary_artists);
  if (list.length) return list;
  const s = str(d?.primaryArtists, d?.primary_artists, d?.singers);
  return s ? s.split(/,\s*/).filter(Boolean).map((name) => ({ name })) : [];
}

/** Everyone credited with a role (singer, music, lyricist, starring …). */
const creditsOf = (d: any): SeoPerson[] => people(d?.artists?.all ?? d?.more_info?.artistMap?.artists).filter((p) => p.role);

/** One song from either catalogue shape; null without an id and a name. */
export function fromCatalogSong(d: any): SeoSong | null {
  if (!d || typeof d !== 'object') return null;
  const id = str(d.id, d.songId);
  const title = str(d.name, d.title, d.song);
  if (!id || !title) return null;
  const mi = d.more_info ?? {};
  const album = d.album ?? mi.album;
  const albumName = typeof album === 'string' ? plain(album) : str(album?.name, album?.title);
  const albumId = typeof album === 'object' && album?.id ? String(album.id) : mi.album_id ? String(mi.album_id) : undefined;
  const releaseDate = isoDate(d.releaseDate ?? mi.release_date);
  return {
    id,
    title,
    ...(albumName ? { album: { ...(albumId ? { id: albumId } : {}), name: albumName } } : {}),
    artists: primaryOf(d),
    credits: creditsOf(d),
    language: langOf(d.language ?? mi.language),
    year: yearOf(d.year) ?? yearOf(releaseDate),
    ...(releaseDate ? { releaseDate } : {}),
    duration: num(d.duration ?? mi.duration),
    label: str(d.label, mi.label) || undefined,
    copyright: str(d.copyright, d.copyright_text, mi.copyright_text) || undefined,
    image: bestCatalogImage(d.image ?? d.images),
    playCount: num(d.playCount ?? d.play_count),
    genre: str(d.genre, mi.genre) || undefined,
  };
}

export function fromCatalogAlbum(d: any): SeoAlbum | null {
  if (!d || typeof d !== 'object') return null;
  const id = str(d.id, d.albumid);
  const title = str(d.name, d.title);
  if (!id || !title) return null;
  const raw: any[] = Array.isArray(d.songs) ? d.songs : Array.isArray(d.list) ? d.list : Array.isArray(d.more_info?.songs) ? d.more_info.songs : [];
  const songs = raw.map(fromCatalogSong).filter((s): s is SeoSong => !!s);
  const first = songs[0];
  return {
    id,
    title,
    year: yearOf(d.year) ?? first?.year,
    language: langOf(d.language) ?? first?.language,
    image: bestCatalogImage(d.image ?? d.images),
    artists: primaryOf(d),
    songs,
    label: first?.label,
    copyright: first?.copyright,
    releaseDate: first?.releaseDate,
  };
}

const ROLE: Record<string, string> = {
  singer: 'singer', music: 'composer', 'music director': 'composer', composer: 'composer', lyricist: 'lyricist', actor: 'actor', actress: 'actor',
};

/** The first paragraph of a biography (an array of { text } on the mirror, a JSON string on the raw shape), capped. */
function bioOf(raw: unknown): string {
  try {
    const b = typeof raw === 'string' && raw.trim().startsWith('[') ? JSON.parse(raw) : raw;
    const text = Array.isArray(b) ? plain(b.find((x: any) => x?.text)?.text) : typeof b === 'string' ? plain(b) : '';
    return text.length > 700 ? `${text.slice(0, text.lastIndexOf(' ', 700))}…` : text;
  } catch {
    return typeof raw === 'string' ? plain(raw).slice(0, 700) : '';
  }
}

export function fromCatalogArtist(d: any): SeoArtist | null {
  if (!d || typeof d !== 'object') return null;
  const id = str(d.id, d.artistId);
  const name = str(d.name, d.title);
  if (!id || !name) return null;
  const main = langOf(d.dominantLanguage ?? d.dominant_language);
  const others = (Array.isArray(d.availableLanguages) ? (d.availableLanguages as unknown[]) : []).map(langOf).filter((l): l is string => !!l && l !== main);
  const albums = (list: unknown, max: number) =>
    (Array.isArray(list) ? list : [])
      .map((al: any) => ({ id: str(al?.id), name: str(al?.name, al?.title), year: yearOf(al?.year) }))
      .filter((al) => al.id && al.name)
      .slice(0, max);
  const top = albums(d.topAlbums ?? d.albums, 12);
  const bio = bioOf(d.bio);
  return {
    id,
    name,
    image: bestCatalogImage(d.image ?? d.images),
    role: ROLE[String(d.dominantType ?? d.dominant_type ?? '').toLowerCase()] ?? 'artist',
    language: main,
    otherLanguages: [...new Set<string>(others)].slice(0, 5),
    topSongs: (Array.isArray(d.topSongs ?? d.top_songs) ? (d.topSongs ?? d.top_songs) : []).map(fromCatalogSong).filter((s: SeoSong | null): s is SeoSong => !!s),
    albums: top,
    singles: albums(d.singles, 12).filter((s) => !top.some((a) => a.id === s.id)),
    similar: (Array.isArray(d.similarArtists ?? d.similar_artists) ? (d.similarArtists ?? d.similar_artists) : [])
      .map((a: any) => ({ id: str(a?.id), name: str(a?.name) }))
      .filter((a: { id: string; name: string }) => a.id && a.name)
      .slice(0, 8),
    ...(bio ? { bio } : {}),
    followers: num(d.followerCount ?? d.follower_count ?? d.fanCount ?? d.fan_count),
  };
}

export function fromCatalogPlaylist(d: any): SeoPlaylist | null {
  if (!d || typeof d !== 'object') return null;
  const id = str(d.id, d.listid);
  const title = str(d.name, d.title, d.listname);
  if (!id || !title) return null;
  const raw: any[] = Array.isArray(d.songs) ? d.songs : Array.isArray(d.list) ? d.list : [];
  return {
    id,
    title,
    image: bestCatalogImage(d.image ?? d.images),
    description: str(d.description, d.subtitle) || undefined,
    language: langOf(d.language),
    songs: raw.map(fromCatalogSong).filter((s): s is SeoSong => !!s),
  };
}

/* ---- the app's own types → the SEO shapes (the pages set their own tags from these) ---- */

const appImage = (images: Song['images']): string | undefined => {
  const u = bestImage(images, 500);
  return u.startsWith('http') ? u : undefined;
};

export function fromAppSong(s: Song): SeoSong {
  return {
    id: s.id,
    title: s.title,
    ...(s.album?.name ? { album: { ...(s.album.id ? { id: s.album.id } : {}), name: s.album.name } } : {}),
    artists: s.artists.map((a) => ({ ...(a.id ? { id: a.id } : {}), name: a.name })),
    credits: (s.credits ?? []).filter((c) => c.role).map((c) => ({ ...(c.id ? { id: c.id } : {}), name: c.name, role: c.role!.toLowerCase() })),
    language: s.language && s.language !== 'unknown' ? s.language : undefined,
    year: s.year ?? undefined,
    duration: s.duration ?? undefined,
    label: s.label ?? undefined,
    copyright: s.copyright ?? undefined,
    image: appImage(s.images),
    playCount: s.playCount ?? undefined,
    genre: s.genre ?? undefined,
  };
}

export function fromAppAlbum(a: Album): SeoAlbum {
  const songs = a.songs.map(fromAppSong);
  return {
    id: a.id,
    title: a.title,
    year: a.year ?? songs[0]?.year,
    language: a.language && a.language !== 'unknown' ? a.language : songs[0]?.language,
    image: appImage(a.images),
    artists: a.artists.map((x) => ({ ...(x.id ? { id: x.id } : {}), name: x.name })),
    songs,
    label: songs[0]?.label,
    copyright: songs[0]?.copyright,
  };
}

export function fromAppArtist(ar: Artist): SeoArtist {
  const songs = ar.topSongs.map(fromAppSong);
  const counts = new Map<string, number>();
  for (const s of songs) if (s.language) counts.set(s.language, (counts.get(s.language) ?? 0) + 1);
  const language = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  return {
    id: ar.id,
    name: ar.name,
    image: appImage(ar.images),
    role: ROLE[ar.subtitle.toLowerCase()] ?? 'artist',
    language,
    otherLanguages: [...counts.keys()].filter((l) => l !== language).slice(0, 5),
    topSongs: songs,
    albums: ar.albums.slice(0, 12).map((al) => ({ id: al.id, name: al.title, year: al.year ?? undefined })),
    singles: [],
    similar: (ar.similarArtists ?? []).filter((x) => x.id).slice(0, 8).map((x) => ({ id: x.id, name: x.name })),
    ...(ar.bio ? { bio: ar.bio.slice(0, 700) } : {}),
    followers: ar.followers ?? ar.listeners ?? undefined,
  };
}

export function fromAppPlaylist(p: Playlist): SeoPlaylist {
  return {
    id: p.id,
    title: p.title,
    image: appImage(p.images),
    description: p.subtitle || undefined,
    language: p.language && p.language !== 'unknown' ? p.language : undefined,
    songs: p.songs.map(fromAppSong),
  };
}

/* ---- reading the catalogue (the build) ---- */

export interface CatalogOptions {
  /** Milliseconds per source before the next one is tried. */
  timeoutMs?: number;
  fetcher?: typeof fetch;
}

/**
 * The catalogue sources, in order. VinaX's own catalogue API first (the
 * public mirrors answered 429 and 402 one day and a build shipped with no
 * pages); never this site's /api.
 */
export const CATALOG_SOURCES = ['https://musicapi.vinaxmusic.online/api', 'https://saavn.sumit.co/api', 'https://nepotuneapi.vercel.app/api'];

export class CatalogClient {
  private readonly bases: readonly string[];
  private readonly timeoutMs: number;
  private readonly fetcher: typeof fetch;

  constructor(bases: readonly string[] = CATALOG_SOURCES, o: CatalogOptions = {}) {
    this.bases = bases.length ? bases : CATALOG_SOURCES;
    this.timeoutMs = o.timeoutMs ?? 8_000;
    this.fetcher = o.fetcher ?? fetch;
  }

  /** The first source that answers `{ data }`; null when none does. */
  async json(suffix: string): Promise<any> {
    for (const base of this.bases) {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), this.timeoutMs);
      try {
        const r = await this.fetcher(`${base}/${suffix}`, { signal: ctrl.signal, headers: { accept: 'application/json' } });
        if (r.ok) {
          const j = await r.json();
          if (j?.data) return j;
        }
      } catch {
        /* dead or slow source: the next one */
      } finally {
        clearTimeout(t);
      }
    }
    return null;
  }

  async song(id: string): Promise<SeoSong | null> {
    const j = await this.json(`songs/${encodeURIComponent(id)}`);
    const d = Array.isArray(j?.data) ? j.data[0] : j?.data;
    return fromCatalogSong(d);
  }

  async album(id: string): Promise<SeoAlbum | null> {
    const j = await this.json(`albums?id=${encodeURIComponent(id)}`);
    return fromCatalogAlbum(Array.isArray(j?.data) ? null : j?.data);
  }

  async artist(id: string): Promise<SeoArtist | null> {
    const j = await this.json(`artists/${encodeURIComponent(id)}`);
    return fromCatalogArtist(j?.data ?? j);
  }

  async playlist(id: string): Promise<SeoPlaylist | null> {
    const j = await this.json(`playlists?id=${encodeURIComponent(id)}`);
    return fromCatalogPlaylist(Array.isArray(j?.data) ? null : j?.data);
  }

  async searchSongs(query: string, limit = 30): Promise<SeoSong[]> {
    const j = await this.json(`search/songs?query=${encodeURIComponent(query)}&limit=${limit}`);
    const list: any[] = j?.data?.results ?? [];
    return list.map(fromCatalogSong).filter((s): s is SeoSong => !!s);
  }
}
