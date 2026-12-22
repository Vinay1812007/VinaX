import type { Song } from '@/types';
import { recordingKey } from '@/services/recommendation/identityCore';
import { primaryArtist } from '@/services/recommendation/songKey';
import { getSong, searchSongs } from './saavn';

/**
 * 1.37.3 — some catalogue entries point at audio files that are gone: every
 * quality answers 404 (App Errors: "unsupported source (aac.saavncdn.com)",
 * about 4 songs in 1,000 on 2026-12-22). The same recording nearly always sits
 * in the catalogue under other ids too (the film album, the single, a
 * compilation), so its audio is played or saved instead. The song keeps its
 * own id, title and artwork.
 */

/** Copies of one recording differ by a second or two of silence at most; another cut differs by more. */
const MAX_LENGTH_GAP_S = 2;
const MAX_TWINS = 3;

/** The same recording under another id: title, version and lead artist, language and length all agree. */
export function isTwin(song: Song, other: Song): boolean {
  if (other.id === song.id || !other.audio?.some((a) => a?.url)) return false;
  const artist = primaryArtist(song);
  if (!artist || !song.duration || !other.duration) return false; // too little to be sure
  if (Math.abs(song.duration - other.duration) > MAX_LENGTH_GAP_S) return false;
  if (song.language && other.language && song.language !== other.language) return false; // a dub
  if (other.explicit && !song.explicit) return false; // kid mode vouched for the clean one
  return recordingKey(song.title, artist) === recordingKey(other.title, primaryArtist(other));
}

const found = new Map<string, Song[]>();

/** Up to three twins of a song whose own audio is gone, best match first. Never throws; [] when there is none. */
export async function findTwins(song: Song, signal?: AbortSignal): Promise<Song[]> {
  // A podcast episode has one publisher file, and a generated song one copy: neither has a twin.
  if (song.generated || song.id.startsWith('gen-') || song.audio?.some((a) => a.quality === 'original')) return [];
  const known = found.get(song.id);
  if (known) return known;
  try {
    // A song from a saved list may carry no length: ask the catalogue for it.
    const full = song.duration && primaryArtist(song) ? song : await getSong(song.id, { signal });
    const title = full.title.replace(/\s*[([].*$/, '').trim() || full.title;
    const hits = await searchSongs(`${title} ${primaryArtist(full)}`, 20, { signal, priority: 'interactive' });
    const twins = hits.filter((h) => isTwin(full, h)).slice(0, MAX_TWINS);
    if (twins.length) found.set(song.id, twins);
    return twins;
  } catch {
    return [];
  }
}
