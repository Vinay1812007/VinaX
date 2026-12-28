/**
 * The collection pages' addresses (src/seo/collections.ts writes the pages):
 *
 *   /collections, /composers, /lyricists, /actors      the lists of them
 *   /composer/<name>, /lyricist/<name>, /actor/<name>  one person's songs
 *   /telugu-songs-2017                                 a language's songs of a year
 *   /telugu-80s-songs                                  a language's songs of a decade
 *   /telugu-movie-songs-2017                           a language's films of a year
 *   /telugu-singers                                    a language's singers
 *
 * Kept apart from the SEO engine: the router and the sign-in gate read it, and
 * both are in the first load.
 */
import { HUB_LANGUAGES } from './languages';

export const COLLECTION_INDEXES = ['collections', 'composers', 'lyricists', 'actors'] as const;
export const PERSON_FAMILIES = ['composer', 'lyricist', 'actor'] as const;

const LANG = HUB_LANGUAGES.join('|');
const RE = new RegExp(
  `^/(?:${COLLECTION_INDEXES.join('|')}|(?:${PERSON_FAMILIES.join('|')})/[a-z0-9-]+|(?:${LANG})-(?:songs-(?:19|20)\\d\\d|movie-songs-(?:19|20)\\d\\d|singers|(?:[5-8]0|20[0-9]0)s-songs))/?$`,
);

/** True for the address of a collection page (whether the build made that one or not). */
export const isCollectionPath = (path: string): boolean => RE.test(path);
