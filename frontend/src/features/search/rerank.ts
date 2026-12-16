/**
 * v5.19.0 — literal-match boosts layered on top of the taste ranking pass.
 * Pure and cheap: one folded title (and one credits line) per song, plain
 * `includes`/`startsWith` on them. Order within a tier is the incoming order
 * (stable), so the taste/relevance pass still decides everything the query
 * text doesn't — except among exact-title hits, where the original cut and
 * the more-played one lead.
 */
import type { Song } from '@/types';
import { versionKind, type VersionKind } from '@/services/recommendation/songIdentity';
import { compact, queryVariants, wordMatches } from './fuzzy';

function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    // Comparison only: joiners change rendering, not which word was typed.
    .replace(/[\u200c\u200d]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

/** Punctuation-free form for comparing: apostrophes vanish ("don't" reads as
 *  "dont"), everything else that is not a letter, digit or mark becomes a
 *  space ("artist - title" reads as "artist title"). Marks stay — Indic vowel
 *  signs are marks. Falls back to the input when nothing else is left. */
function plain(folded: string): string {
  const out = folded
    .replace(/['\u2018\u2019\u02bc]/g, '')
    .replace(/[^\p{L}\p{N}\p{M}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return out || folded;
}

/** Title text before any "(From …)" / "[…]" suffix, lower-cased. */
function coreTitle(lower: string): string {
  const paren = lower.indexOf(' (');
  const bracket = lower.indexOf(' [');
  let cut = lower.length;
  if (paren > 0) cut = Math.min(cut, paren);
  if (bracket > 0) cut = Math.min(cut, bracket);
  return cut < lower.length ? lower.slice(0, cut).trim() : lower;
}

/** 3 = exact title, 2 = title starts with the query, 1 = title holds every
 *  query word, 0 = no literal match. Punctuation never decides a tier.
 *  Exported for tests. */
export function matchTier(title: string, query: string, words: readonly string[]): number {
  if (!query) return 0;
  const folded = fold(title);
  const lower = plain(folded);
  const core = plain(coreTitle(folded));
  query = plain(fold(query));
  words = words.flatMap((w) => plain(fold(w)).split(' ')).filter(Boolean);
  if (lower === query || core === query) return 3;
  if (lower.startsWith(query)) return 2;
  if (words.length && words.every((w) => lower.includes(w))) return 1;
  return 0;
}

const CREDIT_FULL = 25;
const CREDIT_PARTIAL = 5;

/**
 * "title artist" / "artist - title" queries: the title alone matches nothing,
 * but title + credits do. CREDIT_FULL when every core-title word was typed and
 * the rest of the query is all in the credits (singer, film, album);
 * CREDIT_PARTIAL when every query word lands somewhere in title ∪ credits with
 * at least one in the title. Exported for tests.
 */
export function creditScore(song: Song, words: readonly string[]): number {
  if (words.length < 2) return 0;
  const folded = fold(song.title);
  const title = plain(folded);
  const titleWords = plain(coreTitle(folded)).split(' ').filter(Boolean);
  const credits = plain(
    fold([song.subtitle ?? '', ...song.artists.map((a) => a.name), song.album?.name ?? ''].join(' ')),
  );
  const typed = new Set(words);
  const rest = words.filter((w) => !titleWords.includes(w));
  if (
    titleWords.length > 0 &&
    rest.length > 0 &&
    titleWords.every((w) => typed.has(w)) &&
    rest.every((w) => credits.includes(w))
  )
    return CREDIT_FULL;
  const inTitle = words.filter((w) => title.includes(w));
  if (inTitle.length > 0 && words.every((w) => title.includes(w) || credits.includes(w)))
    return CREDIT_PARTIAL;
  return 0;
}

const VERSION_ORDER: Record<VersionKind, number> = { original: 0, remaster: 1, alternate: 2 };

/** The same title once spaces are ignored ("star boy" / "Starboy"). */
const COMPACT_TITLE = 28;
/** Title and singer both found, allowing for a slip ("starboy wek" / Starboy, The Weeknd). */
const FUZZY_FULL = 22;
/** The title alone, with a slip in it ("samajavargamana"). */
const FUZZY_TITLE = 18;
/** A title that borrows a singer who does not sing on it. */
const BORROWED_NAME = 3;
/** A pinned language is worth about twenty times the plays between two songs of the same name. */
const PIN_PLAYS = 1.3;

const artistWords = (song: Song): string => plain(fold([...song.artists.map((a) => a.name), song.artists.length ? '' : (song.subtitle ?? '')].join(' ')));

/** Slip-tolerant match of the typed words against title and credits; 0 when a word finds no home. */
function fuzzyScore(song: Song, query: string, words: readonly string[]): number {
  const core = plain(coreTitle(fold(song.title)));
  if (compact(core) === compact(query)) return COMPACT_TITLE;
  const coreWords = core.split(' ').filter(Boolean);
  if (!coreWords.length || !words.length) return 0;
  const titleTyped = coreWords.every((t) => words.some((w) => wordMatches(w, t)));
  if (!titleTyped) return 0;
  const rest = words.filter((w) => !coreWords.some((t) => wordMatches(w, t)));
  if (!rest.length) return compact(query).length >= 5 ? FUZZY_TITLE : 0;
  const credits = `${artistWords(song)} ${plain(fold(song.album?.name ?? ''))}`.split(' ').filter(Boolean);
  return rest.every((w) => credits.some((c) => wordMatches(w, c))) ? FUZZY_FULL : 0;
}

interface Scored { song: Song; base: number; exact: boolean; version: number; pin: number; i: number }

/** Every song with how well it answers the typed words, best first within nothing yet. */
function score(songs: readonly Song[], query: string, pinnedLanguages: readonly string[]): Scored[] {
  const q = plain(fold(query));
  const words = q ? q.split(' ').filter((w) => w.length >= 2) : [];
  const pinned = new Set(pinnedLanguages);
  // Singers the query names beside a title they do sing: "Starboy" by The Weeknd, for "starboy the weeknd".
  const named = new Set<string>();
  if (words.length > 1) {
    for (const song of songs) {
      const title = plain(coreTitle(fold(song.title))).split(' ');
      for (const a of song.artists) {
        const name = plain(fold(a.name));
        const nameWords = name.split(' ').filter((w) => w.length >= 2);
        if (nameWords.length && nameWords.every((w) => words.includes(w)) && title.every((w) => w.length < 2 || words.includes(w))) named.add(name);
      }
    }
  }
  return songs.map((song, i) => {
    const tier = matchTier(song.title, q, words);
    // Credits only speak when the title alone matched nothing.
    let base = tier > 0 ? tier * 10 : creditScore(song, words);
    if (base < FUZZY_FULL) base = Math.max(base, fuzzyScore(song, q, words));
    // "Starboy The Weeknd" by somebody else is a cover wearing the name: the real one leads.
    if (named.size) {
      const title = ` ${plain(fold(song.title))} `;
      const credits = ` ${artistWords(song)} `;
      for (const name of named) if (title.includes(` ${name} `) && !credits.includes(` ${name} `)) base = Math.min(base, BORROWED_NAME);
    }
    const exact = base >= FUZZY_TITLE && base !== 20;
    return { song, base, exact, version: exact ? VERSION_ORDER[versionKind(song.title)] : 0, pin: song.language && pinned.has(song.language) ? 1 : 0, i };
  });
}

/**
 * Exact title first, then a title + credits match, then title-starts-with,
 * then the same with a slip of the finger, then titles holding all the query
 * words; a small nudge for songs in the listener's pinned languages (never
 * enough to jump a tier); everything else keeps its incoming order. Among
 * exact hits the original leads a remaster leads an alternate cut (karaoke,
 * remix, slowed…), then the more-played one. A title that carries the name of
 * a singer who is not on it (a cover) goes under the song it covers.
 */
export function rerankSongs(songs: Song[], query: string, pinnedLanguages: readonly string[]): Song[] {
  if (songs.length < 2) return songs;
  if (!plain(fold(query)) && !pinnedLanguages.length) return songs;
  const scored = score(songs, query, pinnedLanguages);
  scored.sort((a, b) => b.base - a.base || a.version - b.version || b.pin - a.pin || a.i - b.i);
  // Plays settle what is left of an exact-hit tie, a pinned language counting
  // as a head start rather than a win. Only songs with a known count trade
  // places (among the slots they already hold), so a missing count never
  // reads as "unpopular" and the order stays well-defined.
  for (let start = 0; start < scored.length; ) {
    const head = scored[start];
    let end = start + 1;
    while (end < scored.length && scored[end].base === head.base && scored[end].version === head.version) end += 1;
    if (head.exact && end - start > 1) {
      const slots: number[] = [];
      for (let k = start; k < end; k += 1) if (scored[k].song.playCount !== null) slots.push(k);
      const weight = (x: Scored): number => Math.log10((x.song.playCount ?? 0) + 1) + x.pin * PIN_PLAYS;
      const counted = slots.map((k) => scored[k]).sort((a, b) => weight(b) - weight(a) || a.i - b.i);
      slots.forEach((k, n) => {
        scored[k] = counted[n];
      });
    }
    start = end;
  }
  return scored.map((x) => x.song);
}

/** Plays from which a song that simply bears the typed name is taken as the one meant. */
const WELL_KNOWN = 1_000_000;

/**
 * The other queries worth asking when the catalogue's first answer does not
 * plainly hold the song meant; [] when it does. Exported for tests.
 */
export function secondLook(songs: readonly Song[], query: string): string[] {
  const q = plain(fold(query));
  const variants = queryVariants(q);
  if (!variants.length) return [];
  const scored = score(songs, query, []);
  const sure = scored.some((x) => x.base === CREDIT_FULL || x.base === FUZZY_FULL || (x.base >= COMPACT_TITLE && (x.song.playCount ?? 0) >= WELL_KNOWN));
  return sure ? [] : variants;
}

/** Of a second look's songs, those that answer the words actually typed. */
export function strongMatches(songs: readonly Song[], query: string): Song[] {
  return score(songs, query, []).filter((x) => x.exact && x.base >= FUZZY_FULL).map((x) => x.song);
}

/**
 * Title completions for the suggestion list — from SETTLED results for the
 * text in the box only. While the next query is loading the hook still holds
 * the previous query's songs (placeholder data), and while the listener is
 * mid-word the results belong to the debounced query, not the typed one;
 * either way the titles would be another query's, so nothing is offered.
 */
export function suggestTitles(
  songs: readonly Song[],
  typed: string,
  state: { resultsQuery: string; typedQuery: string; placeholder: boolean },
  limit = 7,
): string[] {
  if (state.placeholder || state.resultsQuery !== state.typedQuery) return [];
  const typedKey = typed.trim().toLowerCase();
  const seen = new Set<string>();
  const out: string[] = [];
  for (const s of songs) {
    const t = s.title.trim();
    const key = t.toLowerCase();
    if (t && key !== typedKey && !seen.has(key)) {
      seen.add(key);
      out.push(t);
    }
    if (out.length >= limit) break;
  }
  return out;
}

/**
 * 10.1 — the same language preference for albums and playlists: those in
 * the listener's pinned languages lead, in pin order, everything else keeps
 * its incoming order (stable). Songs get it inside `rerankSongs`, where a
 * literal title match still outranks language.
 */
export function pinnedFirst<T extends { language?: string | null }>(
  items: readonly T[],
  pinnedLanguages: readonly string[],
): T[] {
  if (!pinnedLanguages.length || items.length < 2) return [...items];
  const rank = (x: T) => {
    const i = x.language ? pinnedLanguages.indexOf(x.language) : -1;
    return i < 0 ? pinnedLanguages.length : i;
  };
  return items
    .map((item, i) => ({ item, i, r: rank(item) }))
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map((x) => x.item);
}

/** One completion row in the typeahead, and where it came from. */
export interface Completion {
  text: string;
  source: 'recent' | 'trending' | 'title';
}

/**
 * 10.1 — query completions for the typeahead: recent searches first, then
 * trending terms, then titles the catalogue already returned. Only entries
 * that contain what was typed (case-, accent- and spacing-insensitive),
 * never the typed text itself, each text once, at most `limit`.
 */
export function completions(
  typed: string,
  sources: { recent: readonly string[]; trending: readonly string[]; titles: readonly string[] },
  limit = 6,
): Completion[] {
  const t = fold(typed);
  if (!t) return [];
  const seen = new Set<string>([t]);
  const out: Completion[] = [];
  const take = (list: readonly string[], source: Completion['source'], cap: number) => {
    let n = 0;
    for (const raw of list) {
      if (out.length >= limit || n >= cap) return;
      const text = raw.trim();
      const key = fold(text);
      if (!text || seen.has(key) || !key.includes(t)) continue;
      seen.add(key);
      out.push({ text, source });
      n += 1;
    }
  };
  take(sources.recent, 'recent', 3);
  take(sources.trending, 'trending', 3);
  take(sources.titles, 'title', limit);
  return out;
}
