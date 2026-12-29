import type { RadioStation } from '@/services/api';
import type { Song } from '@/types';
import { bestImage } from '@/utils/images';

/**
 * What a car (or a watch) finds in VinaX: folders it asks for by id, and the
 * things in them. A car shows four folders at the top, so the library holds
 * Liked songs, Downloads and every playlist.
 *
 *   vinax_root ─ cat_nowplaying   the queue
 *              ─ cat_recent       recently played
 *              ─ cat_library      cat_favorites · cat_downloads · list_<id>
 *              ─ cat_radio        radio_<n>, a station
 *
 * A song's id names the folder it was picked from (`in|<folder>|<song>`), so
 * the car plays that list from there on, as the app does.
 */
export interface BrowseItem {
  id: string;
  title: string;
  subtitle: string;
  iconUrl?: string;
  playable: boolean;
}

/** The list travels to the car in one message, which has a size limit. */
const MAX_ITEMS = 100;

const folder = (id: string, title: string, subtitle: string, songs?: readonly Song[]): BrowseItem => ({
  id, title, subtitle, playable: false, ...(songs?.length ? { iconUrl: bestImage(songs[0].images, 300) } : {}),
});
const count = (n: number): string => (n === 1 ? '1 song' : `${n} songs`);

/** The songs of a folder, in its order; null when it does not hold songs. */
async function songsIn(id: string): Promise<Song[] | null> {
  if (id === 'cat_nowplaying') {
    const { queue, index } = (await import('@/store/playerStore')).usePlayerStore.getState();
    return queue.slice(index);
  }
  if (id === 'cat_recent') {
    const { entries } = (await import('@/store/historyStore')).useHistoryStore.getState();
    const seen = new Set<string>();
    return entries.map((e) => e.song).filter((s) => !seen.has(s.id) && !!seen.add(s.id));
  }
  if (id === 'cat_downloads') {
    const { items } = (await import('@/store/downloadsStore')).useDownloadsStore.getState();
    return Object.values(items).sort((a, b) => b.addedAt - a.addedAt).map((i) => i.song);
  }
  const library = (await import('@/store/libraryStore')).useLibraryStore.getState();
  if (id === 'cat_favorites') return library.favorites;
  if (id.startsWith('list_')) return library.collections.find((c) => `list_${c.id}` === id)?.songs ?? [];
  return null;
}

/** The stations as last listed: the car sends back a place in this list. */
let stations: RadioStation[] = [];
async function readStations(): Promise<RadioStation[]> {
  const [{ getRadioStations }, { useSettingsStore }] = await Promise.all([import('@/services/api'), import('@/store/settingsStore')]);
  stations = (await getRadioStations(useSettingsStore.getState().pinnedLanguages)).slice(0, 40);
  return stations;
}

export async function browse(parentId: string): Promise<BrowseItem[]> {
  if (parentId === 'vinax_root') {
    return [
      folder('cat_nowplaying', 'Queue', 'What is playing and next'),
      folder('cat_recent', 'Recent', 'Recently played'),
      folder('cat_library', 'Library', 'Liked songs, downloads, playlists'),
      folder('cat_radio', 'Radio', 'Stations in your languages'),
    ];
  }
  if (parentId === 'cat_library') {
    const { collections, favorites } = (await import('@/store/libraryStore')).useLibraryStore.getState();
    const saved = (await songsIn('cat_downloads')) ?? [];
    const lists = [...collections].sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || b.createdAt - a.createdAt);
    return [
      folder('cat_favorites', 'Liked songs', count(favorites.length), favorites),
      folder('cat_downloads', 'Downloads', saved.length ? `${count(saved.length)}, play without a connection` : 'Nothing downloaded yet', saved),
      ...lists.map((c) => folder(`list_${c.id}`, c.name, count(c.songs.length), c.songs)),
    ].slice(0, MAX_ITEMS);
  }
  if (parentId === 'cat_radio') {
    return (await readStations()).map((s, i) => ({ id: `radio_${i}`, title: s.name, subtitle: 'Station', iconUrl: bestImage(s.images, 300), playable: true }));
  }
  const songs = (await songsIn(parentId)) ?? [];
  return songs.slice(0, MAX_ITEMS).map((s) => ({ id: `in|${parentId}|${s.id}`, title: s.title, subtitle: s.subtitle, iconUrl: bestImage(s.images, 300), playable: true }));
}

/** Play what was picked in the car. `song_<id>` is what a car may still hold from an earlier version. */
export async function playPicked(mediaId: string): Promise<void> {
  const { usePlayerStore } = await import('@/store/playerStore');
  const player = usePlayerStore.getState();
  if (mediaId.startsWith('radio_')) {
    const at = Number(mediaId.slice(6));
    const station = (stations.length ? stations : await readStations())[at];
    if (station) await (await import('@/features/radio/stations')).playFeaturedStation(station);
    return;
  }
  const [, from, id] = /^in\|([^|]+)\|(.+)$/.exec(mediaId) ?? [null, '', mediaId.replace(/^song_/, '')];
  if (from === 'cat_nowplaying') {
    const at = player.queue.findIndex((s, i) => i >= player.index && s.id === id);
    if (at === player.index) return void (player.isPlaying || player.togglePlay());
    if (at > 0) return player.playAt(at);
  }
  const songs = from ? await songsIn(from) : null;
  const at = songs?.findIndex((s) => s.id === id) ?? -1;
  if (songs && at >= 0) return player.playQueue(songs, at, { from: null });
  player.playSong(await (await import('@/services/api')).getSong(id));
}
