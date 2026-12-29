import type { Song } from '@/types';
import { normalizeIdentityText, primaryArtistName } from '@/services/recommendation/identityCore';

/**
 * 1.44 — two ways songs can be too alike that the song's identity key
 * (services/recommendation/identityCore.ts) does not see.
 */

/** `(From "Ikkis")`, `[From 'Ko']`: the film a single was released for. */
const FROM_FILM = /\bfrom\s*["“”'‘’]+([^"“”]+?)["“”'‘’]+\s*[)\]]/i;
const squash = (v: string): string => normalizeIdentityText(v).replace(/[^\p{L}\p{N}\p{M}]+/gu, '');

/**
 * The film (or record) a song belongs to, '' when nothing says. The title's
 * film credit comes first: a single's album is often only its own title, and
 * a hit is on a dozen compilations.
 */
export function filmKey(song: Pick<Song, 'title' | 'album'>): string {
  const credit = FROM_FILM.exec(song.title ?? '')?.[1];
  return squash((credit ?? song.album?.name ?? '').replace(/[([].*$/, ''));
}

/** Lengths this close are one recording; a different take or a different song is rarely within them. */
export const SAME_LENGTH_SEC = 5;

/**
 * What is left of a romanised title once spelling is taken out of it. Indian
 * titles have no one spelling in English letters ("Ennamo Yeadho", "Ennamo
 * Yedho"): the vowels, h, y and doubled letters are where they differ, so the
 * other consonants and the lead artist are the key. '' when that says too
 * little, or when the title is in its own script (which has one spelling).
 */
export function respellKey(song: Pick<Song, 'title' | 'artists' | 'subtitle'>): string {
  const title = squash((song.title ?? '').replace(/\([^)]*\)|\[[^\]]*\]/g, ' '));
  if (!/^[a-z0-9]+$/.test(title)) return '';
  const bones = title.replace(/[aeiouyh]/g, '').replace(/(.)\1+/g, '$1');
  return bones.length < 3 ? '' : `${bones}|${squash(primaryArtistName(song.artists?.[0]?.name ?? song.subtitle ?? ''))}`;
}

/** Songs already spoken for, by respelling: is this one of them under another spelling? Both lengths must be known. */
export class Respellings {
  private readonly lengths = new Map<string, number[]>();

  add(song: Song): void {
    const key = song.duration ? respellKey(song) : '';
    if (key) this.lengths.set(key, [...(this.lengths.get(key) ?? []), song.duration!]);
  }

  has(song: Song): boolean {
    const key = song.duration ? respellKey(song) : '';
    return !!key && !!this.lengths.get(key)?.some((sec) => Math.abs(sec - song.duration!) <= SAME_LENGTH_SEC);
  }
}
