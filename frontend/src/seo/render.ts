/**
 * VinaX SEO — one entity page from the catalogue. The website build
 * (scripts/seo/build.mjs) and the server, for a page nobody built yet
 * (backend/server/livePages.ts), both make their pages here, so the two
 * read the same.
 */
import type { CatalogClient, SeoAlbum, SeoArtist, SeoPlaylist, SeoSong } from './catalog';
import { albumPage, artistPage, playlistPage, songPage, type EntityKind, type EntityPage } from './entities';

export interface RenderedEntity {
  page: EntityPage;
  /** Enough on the page to put it in front of a searcher; otherwise it is served noindex. */
  index: boolean;
}

/** Plays under which a song is left out of the index: covers, karaoke and loops nobody searches for. */
export const MIN_INDEX_PLAYS = 1_000;

export const worthSong = (s: SeoSong): boolean => s.artists.length > 0 && !!s.duration && !!(s.album || s.year) && (s.playCount ?? MIN_INDEX_PLAYS) >= MIN_INDEX_PLAYS;
export const worthAlbum = (a: SeoAlbum): boolean => a.songs.length >= 2 || (a.songs.length === 1 && worthSong(a.songs[0]));
export const worthArtist = (a: SeoArtist): boolean => a.topSongs.length >= 3;
export const worthPlaylist = (p: SeoPlaylist): boolean => p.songs.length >= 5;

const within = <T>(p: Promise<T>, ms: number): Promise<T | null> =>
  new Promise((done) => {
    const t = setTimeout(() => done(null), ms);
    p.then((v) => done(v), () => done(null)).finally(() => clearTimeout(t));
  });

/** The page of one song, album, artist or playlist; null when the catalogue does not have it. */
export async function renderEntity(catalog: CatalogClient, kind: EntityKind, id: string, extrasMs = 2_500): Promise<RenderedEntity | null> {
  if (kind === 'song') {
    const s = await catalog.song(id);
    if (!s) return null;
    const [album, artist] = await Promise.all([s.album?.id ? within(catalog.album(s.album.id), extrasMs) : null, s.artists[0]?.id ? within(catalog.artist(s.artists[0].id), extrasMs) : null]);
    return { page: songPage(s, { albumSongs: album?.songs ?? [], artistSongs: artist?.topSongs ?? [] }), index: worthSong(s) };
  }
  if (kind === 'album') {
    const a = await catalog.album(id);
    return a && { page: albumPage(a), index: worthAlbum(a) };
  }
  if (kind === 'artist') {
    const a = await catalog.artist(id);
    return a && { page: artistPage(a), index: worthArtist(a) };
  }
  const p = await catalog.playlist(id);
  return p && { page: playlistPage(p), index: worthPlaylist(p) };
}
