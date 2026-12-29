export interface ImageVariant {
  quality: string;
  url: string;
}

export interface AudioVariant {
  quality: string;
  url: string;
}

export interface ArtistRef {
  id: string;
  name: string;
  role?: string;
  image?: string | null;
}

export interface AlbumRef {
  id: string;
  name: string;
}

export interface Song {
  kind: 'song';
  id: string;
  title: string;
  subtitle: string;
  artists: ArtistRef[];
  album: AlbumRef | null;
  images: ImageVariant[];
  audio: AudioVariant[];
  duration: number | null;
  language: string | null;
  year: string | null;
  explicit: boolean;
  hasLyrics: boolean;
  playCount: number | null;
  /** Optional catalog metadata used by the local recommendation engine. */
  dialect?: string | null;
  subLanguage?: string | null;
  genre?: string | null;
  genres?: string[];
  vibe?: string | null;
  vibes?: string[];
  mood?: string | null;
  energy?: number | null;
  tempo?: number | null;
  /** 1.20.1 — everyone credited on the song, each with a role (singer, music, lyricist, starring…); Credits reads it. */
  credits?: ArtistRef[];
  /** 1.20.1 — the record label and the copyright line, for Credits. */
  label?: string | null;
  copyright?: string | null;
  /**
   * 1.4 — a NEW, ORIGINAL song the old music AI made (removed in 1.14; a saved
   * one can still play from the device). Its id
   * starts with "gen-", its subtitle says "AI generated", and its audio
   * lives on the Worker until `expiresAt` unless the listener saved it.
   */
  generated?: { jobId: string; createdAt: number; expiresAt: number; instrumental: boolean };
}

export interface Album {
  kind: 'album';
  id: string;
  title: string;
  subtitle: string;
  images: ImageVariant[];
  artists: ArtistRef[];
  songs: Song[];
  songCount: number | null;
  year: string | null;
  language: string | null;
}

export interface Playlist {
  kind: 'playlist';
  id: string;
  title: string;
  subtitle: string;
  images: ImageVariant[];
  songs: Song[];
  songCount: number | null;
  language: string | null;
}

export interface Artist {
  kind: 'artist';
  id: string;
  name: string;
  subtitle: string;
  images: ImageVariant[];
  bio: string | null;
  topSongs: Song[];
  albums: Album[];
  /** 8.2.0 — the catalogue's own "similar artists", when it sends them. */
  similarArtists?: ArtistRef[];
  /** Monthly listeners (the catalogue's fan count), when it sends one. */
  listeners?: number | null;
  /** Followers on the catalogue, when it sends them. */
  followers?: number | null;
  /** The catalogue's verified tick. */
  verified?: boolean;
}

export interface Lyrics {
  lyrics: string;
  copyright: string | null;
  /** 1.3 — time-stamped lines (seconds) when the catalogue matched them; null or absent otherwise. */
  synced?: Array<{ t: number; text: string }> | null;
}

export interface SearchResults {
  songs: Song[];
  albums: Album[];
  artists: Artist[];
  playlists: Playlist[];
  /** 13.7 — the catalogue's own best-match artist for the query, when it named one. */
  topArtistId?: string;
  /** The catalogue's top result (its `topQuery`): which group and which item. */
  top?: { group: SearchGroup; id: string };
  /** The catalogue's own order of the groups for this query (best first), as JioSaavn shows them. */
  order?: SearchGroup[];
}

export type SearchGroup = 'songs' | 'albums' | 'artists' | 'playlists';

export type MediaEntity = Song | Album | Playlist | Artist;

/**
 * Coarse place context. 9.1.0 adds the time zone, the approximate city and
 * when the value was resolved.
 *
 * It is never an address. `country` is a two-letter code, `regionLabel` is a
 * state or province NAME as the edge reports it, `city` is the edge's coarse
 * city guess (often the ISP's exchange, so it is shown as approximate and is
 * never used as a fact), and `timezone` is an IANA zone — from the edge when
 * it has one, otherwise from the browser, which is a device setting rather
 * than an inference about the network.
 */
export interface RegionInfo {
  country: string | null;
  regionLabel: string | null;
  source: 'edge' | 'browser' | 'manual' | 'unknown';
  /** IANA zone ("Asia/Kolkata"), when known. */
  timezone?: string | null;
  /** The edge's approximate city. Never shown without saying it is approximate. */
  city?: string | null;
  /** Finer than the city, India only ("Uppal, Rangareddy"); as approximate as it. */
  area?: string | null;
  /** When this value was resolved (epoch ms), for "refresh" and staleness. */
  resolvedAt?: number;
}

export interface HistoryEntry {
  song: Song;
  ts: number;
  completed: boolean;
  /**
   * Seconds of playback the player actually clocked for this play (pauses
   * and seeks excluded, replays included). Absent on plays recorded before
   * measurement existed — those are ESTIMATED from the track length, never
   * back-filled (features/stats/listening.ts).
   */
  listenedSec?: number;
  /**
   * v7.0.0 — true when the listener skipped this play inside its first
   * third. Absent on older plays and on plays that simply were not finished
   * (paused, app closed, jumped away later), which `completed: false` alone
   * cannot tell apart from a skip. Read through `isSkippedPlay`.
   */
  skipped?: boolean;
}

/** Formal film projection over soundtrack albums (ADR-001 / catalog audit §3).
 *  Movies are not a first-class upstream entity; this is the typed view. */
export interface Movie {
  kind: 'movie';
  /** Soundtrack album id — movie pages resolve through the album. */
  id: string;
  title: string;
  language: string | null;
  year: string | null;
  albumId: string;
  images: ImageVariant[];
}
