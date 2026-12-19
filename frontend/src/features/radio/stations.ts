import { useQuery } from '@tanstack/react-query';
import type { Song } from '@/types';
import {
  getRadioStations,
  nextStationSongs,
  searchArtists,
  startArtistRadio,
  startFeaturedStation,
  type FeedOpts,
  type RadioSession,
  type RadioStation,
} from '@/services/api';
import { usePlayerStore, type RadioFeed } from '@/store/playerStore';
import { isSongBlocked, useLibraryStore } from '@/store/libraryStore';
import { isValidSong } from '@/store/playerGuards';
import { useSettingsStore } from '@/store/settingsStore';
import { useHistoryStore } from '@/store/historyStore';

/**
 * 1.3 — catalogue stations (featured ones like "Retro Spin", and an artist's
 * radio). A station starts like Radio — playerStore.startRadio with its
 * whole opening batch as the list — and hands the player a `feed`: the
 * station's next songs. The player asks the feed
 * whenever its queue is about to run out (the same top-up as the on-device
 * plan's), and the plan carries on if the station stops answering.
 */

/** Songs asked for when a station opens, and per call after that. */
const START_LIMIT = 15;
const NEXT_LIMIT = 10;

type NextFn = (stationId: string, limit: number, opts?: FeedOpts) => Promise<Song[]>;

/** The station's continuation: what the opening batch left over, then the station's next songs. */
export function stationFeed(stationId: string | null, rest: Song[], next: NextFn = nextStationSongs): RadioFeed {
  const buffer = [...rest];
  return async (limit, signal) => {
    if (!buffer.length && stationId) buffer.push(...(await next(stationId, Math.max(limit, NEXT_LIMIT), { signal })));
    return buffer.splice(0, Math.max(1, limit));
  };
}

/** Fewer opening songs than this and the station plays them as they came. */
const OPENING_MIN = 5;

/** 1.28 — the opening songs join the list as they are, so the rules Autoplay has for its picks are kept here: no muted language, nothing heard in the last plays. */
function freshFirst(songs: Song[]): Song[] {
  const muted = useSettingsStore.getState().mutedLanguages;
  const recent = new Set(useHistoryStore.getState().entries.slice(0, 50).map((e) => e.song.id));
  const fresh = songs.filter((s) => !(s.language && muted.includes(s.language.toLowerCase())) && !recent.has(s.id));
  return fresh.length >= OPENING_MIN ? fresh : songs;
}

/**
 * Open a station and play it. Rejects when the catalogue cannot open one or
 * nothing on it can play, so the caller can fall back to what it did before.
 */
export async function playStation(open: () => Promise<RadioSession>, next: NextFn = nextStationSongs): Promise<Song[]> {
  const session = await open();
  const library = useLibraryStore.getState();
  const songs = session.songs.filter((s) => isValidSong(s) && !isSongBlocked(s, library));
  if (!songs.length) throw new Error('station_empty');
  usePlayerStore.getState().startRadio(songs[0], { seeds: freshFirst(songs.slice(1)), feed: stationFeed(session.stationId, [], next) });
  return songs;
}

/** Same name, ignoring case, spaces and dots ("A. Clement" = "A Clement"). */
const sameName = (a: string, b: string) => {
  const k = (s: string) => s.toLowerCase().replace(/[\s.]+/g, '');
  return k(a) === k(b);
};

/**
 * 1.35.9 — the artist behind an "Artist Radio" entry, found by name (the
 * list carries no id). The exact name wins over the search's first hit.
 */
export async function findStationArtist(name: string, opts?: FeedOpts): Promise<string> {
  const hits = await searchArtists(name, 5, { signal: opts?.signal, priority: 'interactive' });
  const artist = hits.find((a) => sameName(a.name, name)) ?? hits[0];
  if (!artist?.id) throw new Error('station_artist_not_found');
  return artist.id;
}

export function playFeaturedStation(station: Pick<RadioStation, 'name' | 'language' | 'kind'>, opts?: FeedOpts): Promise<Song[]> {
  if (station.kind === 'artist') {
    return playStation(async () => startArtistRadio(await findStationArtist(station.name, opts), START_LIMIT, opts));
  }
  return playStation(() => startFeaturedStation(station.name, station.language, START_LIMIT, opts));
}

export function playArtistStation(artistId: string, opts?: FeedOpts): Promise<Song[]> {
  return playStation(() => startArtistRadio(artistId, START_LIMIT, opts));
}

/**
 * Featured stations in the listener's pinned languages, or in one language
 * when `language` is given (the Radio page's language chips); an error
 * (hidden by the page) when the catalogue has none.
 */
export function useRadioStations(language?: string | null) {
  const pinned = useSettingsStore((s) => s.pinnedLanguages);
  const list = language ? [language] : pinned;
  const langs = list.join(',');
  return useQuery({
    queryKey: ['radio-stations', langs],
    queryFn: ({ signal }) => getRadioStations(list, { signal }),
    staleTime: 60 * 60_000,
    retry: false,
  });
}
