/**
 * VinaX SEO — the collection pages: the lists people search for by name
 * ("telugu songs 2017", "80s hindi songs", "tamil movie songs 2024", "songs
 * composed by Anirudh", "Prabhas movie songs", "telugu singers").
 *
 * They cost no catalogue request. Every built song, album and artist page
 * already states its language, year, singers, composer, lyricist and cast;
 * `factFromHtml` reads those back, `buildCollections` groups them, and each
 * group with enough pages becomes one page. So the set grows by itself with
 * the entity pages, and every link on it goes to a page that exists.
 *
 * A group below its minimum gets no page: a list of three songs is the thin
 * page Google files as a Soft 404.
 */
import { COLLECTION_INDEXES } from '@/constants/collections';
import { MOOD_HUBS, hubName } from '@/constants/hubs';
import { HUB_LANGUAGES, languageLabel } from '@/constants/languages';
import { slugify } from '@/utils/slug';
import { brandedTitles, IDS, ORIGIN } from './brand';
import { titleKey } from './growth';
import type { Head } from './html';
import { crumbsHtml, faqHtml, navHtml, TRENDING_MARK, withContent, withHead } from './html';
import { COMPILATION, esc, fitDesc, fitTitle, listText, plain, shortName, someOf } from './text';

export type Family = 'year' | 'decade' | 'films' | 'singers' | 'composer' | 'lyricist' | 'actor';
type PersonFamily = 'composer' | 'lyricist' | 'actor';

/** The fewest pages a collection needs, by family. */
export const COLLECTION_MIN: Record<Family, number> = { year: 12, decade: 15, films: 6, singers: 12, composer: 8, lyricist: 8, actor: 8 };
/** The most links one collection page carries. */
export const COLLECTION_MAX = 100;

/** What a built song, album or artist page says about itself. */
export interface PageFact {
  path: string;
  kind: 'song' | 'album' | 'artist';
  name: string;
  /** "Song", "Movie soundtrack", "Album", "Artist". */
  tag: string;
  /** The grey line after the tag ("Divya Kumar · Jai Lava Kusa · Telugu · 2017"). */
  note: string;
  /** A hub language id ("telugu"), when the page names one. */
  language?: string;
  year?: number;
  album?: string;
  /** The record it sits on, when that is not the film's own. */
  record?: string;
  /** "Singer", "Music director" … (artists). */
  role?: string;
  singers: string[];
  music: string[];
  lyrics: string[];
  starring: string[];
  /** Plays, when the page states them (songs rendered since 2026-12-28). */
  plays?: number;
}

export interface Collection {
  family: Family;
  path: string;
  /** The words a link to it uses ("Telugu songs of 2017"). */
  label: string;
  title: string;
  description: string;
  h1: string;
  paragraphs: string[];
  listHeading: string;
  items: PageFact[];
  /** Pages in the group; `items` holds the first COLLECTION_MAX. */
  total: number;
  faq: Array<[string, string]>;
  language?: string;
  year?: number;
  /** The person's name (composer, lyricist, actor). */
  person?: string;
}

const ID_OF_LABEL = new Map<string, string>(HUB_LANGUAGES.map((l) => [languageLabel(l), l]));

/** "A, B and C" → [A, B, C] (the page writes lists with listText). */
const splitNames = (s: string | undefined): string[] => (s ? s.split(/, | and /).map((x) => x.trim()).filter(Boolean) : []);

const personNames = (v: unknown): string[] => (Array.isArray(v) ? v.map((p) => (typeof (p as { name?: unknown })?.name === 'string' ? (p as { name: string }).name.trim() : '')).filter(Boolean) : []);

/** Read a built entity page back; null when it is not a song, album or artist page. */
export function factFromHtml(path: string, html: string): PageFact | null {
  const kind = /^\/(song|album|artist)\//.exec(path)?.[1] as PageFact['kind'] | undefined;
  const at = html.indexOf('id="seo-content"');
  if (!kind || at < 0) return null;
  const body = html.slice(at);
  const head = /<h1[^>]*>([\s\S]*?)<\/h1>\s*<p>([\s\S]*?)<\/p>/.exec(body.slice(0, 4000));
  if (!head) return null;
  const text = (s: string) => plain(s.replace(/<[^>]+>/g, ''));
  const name = text(head[1]);
  const parts = text(head[2]).split(' · ');
  if (!name) return null;
  const details = new Map<string, string>();
  for (const m of body.matchAll(/<li><strong>([^<:]+):<\/strong> ([^<]*)<\/li>/g)) details.set(m[1], plain(m[2]));
  // Composer and lyricist come from the JSON-LD: a list there, so a name with "and" in it stays whole.
  let composer: string[] | null = null;
  let lyricist: string[] | null = null;
  let plays = 0;
  const ld = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)?.[1];
  if (kind === 'song' && ld) {
    try {
      const parsed: unknown = JSON.parse(ld);
      const recording = (Array.isArray(parsed) ? parsed[0] : parsed) as { recordingOf?: { composer?: unknown; lyricist?: unknown }; interactionStatistic?: { userInteractionCount?: unknown } } | null;
      composer = personNames(recording?.recordingOf?.composer);
      lyricist = personNames(recording?.recordingOf?.lyricist);
      plays = Number(recording?.interactionStatistic?.userInteractionCount) || 0;
    } catch {
      /* the details list below */
    }
  }
  const rest = parts.slice(1);
  const year = Number(rest.find((p) => /^(?:19|20)\d\d$/.test(p)) ?? NaN);
  const language = ID_OF_LABEL.get(details.get('Language') ?? details.get('Main language') ?? '');
  const film = details.get('Movie')?.replace(/ \(\d{4}\)$/, '');
  const record = details.get('Album');
  const album = film ?? record;
  return {
    path,
    kind,
    name,
    tag: parts[0] ?? '',
    note: rest.join(' · '),
    ...(language ? { language } : {}),
    ...(Number.isFinite(year) ? { year } : {}),
    ...(kind === 'song' && album ? { album } : {}),
    // A film and a record of another name: the song is from the one, and sits on the other.
    ...(kind === 'song' && film && record ? { record } : {}),
    ...(details.get('Known as') ? { role: details.get('Known as') } : {}),
    singers: splitNames(details.get('Singers') ?? details.get('Singer')),
    music: composer ?? splitNames(details.get('Music')),
    lyrics: lyricist ?? splitNames(details.get('Lyrics')),
    starring: splitNames(details.get('Starring')),
    ...(plays > 0 ? { plays } : {}),
  };
}

/** Credits that name nobody. */
const NOBODY = /^(?:traditional|unknown|various(?: artists?)?|n\/?a|na|none|not available|public domain|copyright(?: control)?|chorus|instrumental|others?)\b/i;
export const isPerson = (name: string): boolean => name.length >= 3 && name.length <= 60 && /\p{L}{2}/u.test(name) && !NOBODY.test(name.trim()) && slugify(name) !== 'x';

/** Names by how many of the pages carry them, most first. */
function tallyNames(items: readonly PageFact[], of: (f: PageFact) => readonly string[], max: number): string[] {
  const counts = new Map<string, number>();
  for (const f of items) for (const n of new Set(of(f))) if (isPerson(n)) counts.set(n, (counts.get(n) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, max).map(([n]) => n);
}

/** Best first, and one page per song: the catalogue holds several copies of a hit. */
function ranked(items: readonly PageFact[], rank: (path: string) => number): PageFact[] {
  const seen = new Set<string>();
  return [...items]
    .sort((a, b) => rank(b.path) - rank(a.path) || a.name.localeCompare(b.name) || a.path.localeCompare(b.path))
    .filter((f) => {
      const key = f.kind === 'song' ? `${titleKey(f.name) || f.name}|${titleKey(f.album ?? '') || (f.singers[0] ?? '')}` : f.path;
      return seen.has(key) ? false : (seen.add(key), true);
    });
}

/** The singers of a song without its lyricist: the catalogue often credits the writer as a singer too. */
const voicesOf = (f: PageFact): readonly string[] => {
  const only = f.singers.filter((n) => !f.lyrics.includes(n) || f.music.includes(n));
  return only.length ? only : f.singers;
};

/** The films and albums the songs are from, compilations ("Tamil on Repeat 2026", "Arijit Singh Hits") left out. */
const albumsOf = (items: readonly PageFact[]): string[] => [...new Set(items.map((f) => f.album).filter((a): a is string => !!a && !isCompilation(a)))];

/** "A, B, C and more": some of a longer list. */
const among = (list: readonly string[]): string => `${list.join(', ')} and more`;

const names = (items: readonly PageFact[], n: number): string[] => [...new Set(items.map((f) => shortName(f.name)))].slice(0, n);
const FREE = 'Every one plays free on VinaX Music, on the web and in the Android app, with no subscription.';

function group<T, K>(facts: readonly T[], key: (f: T) => K | undefined): Map<K, T[]> {
  const out = new Map<K, T[]>();
  for (const f of facts) {
    const k = key(f);
    if (k === undefined) continue;
    const list = out.get(k);
    if (list) list.push(f);
    else out.set(k, [f]);
  }
  return out;
}

/**
 * The cast by song, with the catalogue's slips taken out: when several songs
 * of one film are built, an actor credited on fewer than half of them is
 * dropped (one track of "Jai Lava Kusa" credits another film's stars).
 */
export function castOf(songs: readonly PageFact[]): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const list of group(songs, (f) => (f.album ? `${titleKey(f.album) || f.album}|${f.year ?? ''}` : f.path)).values()) {
    const n = new Map<string, number>();
    for (const f of list) for (const a of new Set(f.starring)) n.set(a, (n.get(a) ?? 0) + 1);
    for (const f of list) if (f.starring.length) out.set(f.path, f.starring.filter((a) => n.get(a)! * 2 >= list.length));
  }
  return out;
}

/** Is this record a compilation by its name? */
const isCompilation = (album: string): boolean => COMPILATION.test(album) || /\bon repeat\b/i.test(album);

/**
 * The facts, without the year on songs that sit on a compilation: that is the
 * year of the record, not of the song ("Classic Memorables of ANR", 2017, holds
 * film songs of the 1960s). A record is one when its name says so, or when its
 * songs come from two films or more; a song from another film than its record's
 * name loses the year by itself.
 */
export function withoutReissueYears(facts: readonly PageFact[]): PageFact[] {
  const recordOf = (f: PageFact): string => `${f.record ?? f.album}|${f.year}`;
  const filmsOn = new Map<string, Set<string>>();
  for (const f of facts) if (f.record) filmsOn.set(recordOf(f), (filmsOn.get(recordOf(f)) ?? new Set()).add(f.album!));
  return facts.map((f) => {
    if (f.kind !== 'song' || !f.album || !f.year) return f;
    if (!f.record && !isCompilation(f.album) && (filmsOn.get(recordOf(f))?.size ?? 0) < 2) return f;
    const undated = { ...f };
    delete undated.year;
    return undated;
  });
}

/** "80s", "2010s". */
const decadeLabel = (start: number): string => (start < 2000 ? `${start % 100}s` : `${start}s`);

/** Every collection the built pages fill, most pages first inside each family. */
export function buildCollections(facts: readonly PageFact[], rank: (path: string) => number = () => 0): Collection[] {
  const out: Collection[] = [];
  const songs = facts.filter((f) => f.kind === 'song');
  const films = facts.filter((f) => f.kind === 'album' && f.tag === 'Movie soundtrack' && !COMPILATION.test(f.name));
  const singers = facts.filter((f) => f.kind === 'artist' && f.role === 'Singer');

  for (const language of HUB_LANGUAGES) {
    const L = languageLabel(language);
    const mine = songs.filter((f) => f.language === language && f.year);

    for (const [year, pool] of group(mine, (f) => f.year)) {
      const list = ranked(pool, rank);
      if (list.length < COLLECTION_MIN.year) continue;
      const voices = tallyNames(list, voicesOf, 4);
      const music = tallyNames(list, (f) => f.music, 3);
      const from = albumsOf(list);
      out.push({
        family: 'year', language, year,
        path: `/${language}-songs-${year}`,
        label: `${L} songs of ${year}`,
        title: fitTitle(brandedTitles([`${L} Songs ${year} - Best ${L} Hits of ${year}`, `${L} Songs ${year}`])),
        description: fitDesc([`Listen to ${list.length} ${L} songs of ${year} online: ${someOf(names(list, 4))}.`, 'Free on VinaX Music, with no subscription.'], 1),
        h1: `${L} Songs ${year}`,
        paragraphs: [
          `${list.length} ${L} songs released in ${year}, among them ${among(names(list, 5))}. ${FREE}`,
          [
            from.length >= 3 ? `They come from ${from.length} films and albums, among them ${listText(from.slice(0, 4))}.` : '',
            voices.length ? `The voices heard most are ${listText(voices)}.` : '',
            music.length ? `Most of the music is by ${listText(music)}.` : '',
          ].filter(Boolean).join(' '),
        ],
        listHeading: `Top ${L} songs of ${year}`,
        items: list.slice(0, COLLECTION_MAX), total: list.length,
        faq: [
          [`What are the best ${L} songs of ${year}?`, `Popular ${L} songs of ${year} on VinaX Music include ${listText(names(list, 6))}.`],
          ...(voices.length >= 2 ? [[`Who sang the ${L} hits of ${year}?`, `${listText(voices)} sang many of the ${L} songs of ${year}.`] as [string, string]] : []),
          ...(from.length >= 3 ? [[`Which ${year} ${L} films and albums have popular songs?`, `Popular ones include ${listText(from.slice(0, 6))}.`] as [string, string]] : []),
        ],
      });
    }

    for (const [start, pool] of group(mine, (f) => Math.floor(f.year! / 10) * 10)) {
      // The 1990s have a mood page of their own; the 2020s are the year pages.
      if (start < 1950 || start === 1990 || start >= 2020) continue;
      const list = ranked(pool, rank);
      if (list.length < COLLECTION_MIN.decade) continue;
      const D = decadeLabel(start);
      const voices = tallyNames(list, voicesOf, 4);
      const music = tallyNames(list, (f) => f.music, 3);
      out.push({
        family: 'decade', language, year: start,
        path: `/${language}-${D}-songs`,
        label: `${D} ${L} songs`,
        title: fitTitle(brandedTitles([`${D} ${L} Songs - Best ${L} Hits of the ${D}`, `${D} ${L} Songs`])),
        description: fitDesc([`Listen to ${list.length} ${L} songs of the ${D} online: ${someOf(names(list, 4))}.`, 'Free on VinaX Music, with no subscription.'], 1),
        h1: `${D} ${L} Songs`,
        paragraphs: [
          `${list.length} ${L} songs from ${start} to ${start + 9}, among them ${among(names(list, 5))}. ${FREE}`,
          [voices.length ? `The voices of the decade on this list are ${listText(voices)}.` : '', music.length ? `Most of the music is by ${listText(music)}.` : ''].filter(Boolean).join(' '),
        ],
        listHeading: `Top ${L} songs of the ${D}`,
        items: list.slice(0, COLLECTION_MAX), total: list.length,
        faq: [
          [`What are the best ${D} ${L} songs?`, `Popular ${L} songs of the ${D} on VinaX Music include ${listText(names(list, 6))}.`],
          ...(voices.length >= 2 ? [[`Who were the popular ${L} singers of the ${D}?`, `${listText(voices)} sang many of the ${L} songs of the ${D}.`] as [string, string]] : []),
        ],
      });
    }

    for (const [year, pool] of group(films.filter((f) => f.language === language && f.year), (f) => f.year)) {
      const list = ranked(pool, rank);
      if (list.length < COLLECTION_MIN.films) continue;
      // The film songs of the year that are built, for the text.
      const titles = new Set(list.map((f) => titleKey(f.name)));
      const hits = ranked(mine.filter((f) => f.year === year && f.album && titles.has(titleKey(f.album))), rank);
      out.push({
        family: 'films', language, year,
        path: `/${language}-movie-songs-${year}`,
        label: `${L} movie songs of ${year}`,
        title: fitTitle(brandedTitles([`${L} Movie Songs ${year} - ${L} Film Soundtracks`, `${L} Movie Songs ${year}`])),
        description: fitDesc([`Songs of ${list.length} ${L} movies of ${year}: ${someOf(names(list, 4))}.`, 'Listen free online on VinaX Music, with no subscription.'], 1),
        h1: `${L} Movie Songs ${year}`,
        paragraphs: [
          `The soundtracks of ${list.length} ${L} films of ${year}: ${among(names(list, 5))}. Open a film for its full track list, singers, music director and lyricist. ${FREE}`,
          hits.length >= 3 ? `Popular songs from these films include ${listText(names(hits, 5))}.` : '',
        ],
        listHeading: `${L} films of ${year}`,
        items: list.slice(0, COLLECTION_MAX), total: list.length,
        faq: [
          [`Which ${L} movies of ${year} have popular songs?`, `On VinaX Music they include ${listText(names(list, 6))}.`],
          ...(hits.length >= 3 ? [[`What are the hit ${L} film songs of ${year}?`, `Popular ones include ${listText(names(hits, 6))}.`] as [string, string]] : []),
        ],
      });
    }

    const voices = ranked(singers.filter((f) => f.language === language), rank);
    if (voices.length >= COLLECTION_MIN.singers)
      out.push({
        family: 'singers', language,
        path: `/${language}-singers`,
        label: `${L} singers`,
        title: fitTitle(brandedTitles([`${L} Singers - Popular ${L} Singers & Their Songs`, `${L} Singers and Their Songs`])),
        description: fitDesc([`${voices.length} popular ${L} singers and their songs: ${someOf(names(voices, 4))}.`, 'Listen free online on VinaX Music, with no subscription.'], 1),
        h1: `${L} Singers`,
        paragraphs: [
          `${voices.length} singers whose songs on VinaX Music are mostly in ${L}: ${among(names(voices, 6))}. Open a singer for their top songs, albums and similar artists. ${FREE}`,
        ],
        listHeading: `Popular ${L} singers`,
        items: voices.slice(0, COLLECTION_MAX), total: voices.length,
        faq: [[`Who are the most popular ${L} singers?`, `Popular ${L} singers on VinaX Music include ${listText(names(voices, 8))}.`]],
      });
  }

  const cast = castOf(songs);
  const people: Array<[PersonFamily, (f: PageFact) => readonly string[]]> = [
    ['composer', (f) => f.music],
    ['lyricist', (f) => f.lyrics],
    ['actor', (f) => cast.get(f.path) ?? []],
  ];
  for (const [family, of] of people) {
    // One page per slug: "A. R. Rahman" and "A.R. Rahman" are one person, under the spelling used most.
    const bySlug = new Map<string, { spellings: Map<string, number>; songs: PageFact[] }>();
    for (const f of songs) {
      const done = new Set<string>();
      for (const n of of(f)) {
        if (!isPerson(n)) continue;
        const slug = slugify(n);
        if (done.has(slug)) continue;
        done.add(slug);
        const row = bySlug.get(slug) ?? { spellings: new Map<string, number>(), songs: [] };
        bySlug.set(slug, row);
        row.spellings.set(n, (row.spellings.get(n) ?? 0) + 1);
        row.songs.push(f);
      }
    }
    const pages: Collection[] = [];
    for (const [slug, row] of bySlug) {
      const list = ranked(row.songs, rank);
      if (list.length < COLLECTION_MIN[family]) continue;
      const who = [...row.spellings.entries()].sort((a, b) => b[1] - a[1])[0][0];
      pages.push(personPage(family, who, `/${family}/${slug}`, list));
    }
    out.push(...pages.sort((a, b) => b.total - a.total || a.path.localeCompare(b.path)));
  }
  return out;
}

const PERSON_WORDS: Record<PersonFamily, { h1: (n: string) => string; label: (n: string) => string; titles: (n: string) => string[]; lead: (n: string, count: number, langs: string) => string; best: (n: string) => string }> = {
  composer: {
    h1: (n) => `Songs Composed by ${n}`,
    label: (n) => `Songs composed by ${n}`,
    titles: (n) => [`Songs Composed by ${n} - Music Director Hits`, `Songs Composed by ${n}`, `${n} Compositions`],
    lead: (n, count, langs) => `${count} songs with music by ${n}${langs}.`,
    best: (n) => `What are the best songs composed by ${n}?`,
  },
  lyricist: {
    h1: (n) => `Songs Written by ${n}`,
    label: (n) => `Songs written by ${n}`,
    titles: (n) => [`Songs Written by ${n} - Lyricist Hits`, `Songs Written by ${n}`, `${n} Lyricist`],
    lead: (n, count, langs) => `${count} songs with lyrics by ${n}${langs}.`,
    best: (n) => `What are the best songs written by ${n}?`,
  },
  actor: {
    h1: (n) => `${n} Movie Songs`,
    label: (n) => `${n} movie songs`,
    titles: (n) => [`${n} Movie Songs - Hit Songs from ${n} Films`, `${n} Movie Songs - Hit Film Songs`, `${n} Movie Songs`],
    lead: (n, count, langs) => `${count} songs from films with ${n}${langs}.`,
    best: (n) => `What are the best ${n} movie songs?`,
  },
};

function personPage(family: PersonFamily, who: string, path: string, list: readonly PageFact[]): Collection {
  const W = PERSON_WORDS[family];
  const byLang = [...group(list, (f) => f.language).entries()].sort((a, b) => b[1].length - a[1].length);
  const langs = byLang.map(([l]) => languageLabel(l));
  const years = list.map((f) => f.year).filter((y): y is number => !!y);
  const first = Math.min(...years);
  const last = Math.max(...years);
  const from = albumsOf(list);
  const voices = tallyNames(list, voicesOf, 5).filter((n) => slugify(n) !== slugify(who));
  const other = tallyNames(list, family === 'composer' ? (f) => f.lyrics : (f) => f.music, 3).filter((n) => slugify(n) !== slugify(who));
  const inLangs = langs.length ? `, ${langs.length === 1 ? `in ${langs[0]}` : `mostly in ${langs[0]}, also in ${listText(langs.slice(1, 4))}`}` : '';
  const span = years.length > 1 && first !== last ? ` They span ${first} to ${last}.` : '';
  return {
    family, path, person: who,
    ...(byLang[0] ? { language: byLang[0][0] } : {}),
    label: W.label(who),
    title: fitTitle(brandedTitles(W.titles(who))),
    description: fitDesc([`${W.lead(who, list.length, '')} ${`Listen to ${someOf(names(list, 3))}.`}`, 'Free on VinaX Music, with no subscription.'], 1),
    h1: W.h1(who),
    paragraphs: [
      `${W.lead(who, list.length, inLangs)}${span} Popular ones include ${listText(names(list, 5))}. ${FREE}`,
      [
        from.length >= 3 ? `They come from ${from.length} films and albums, among them ${listText(from.slice(0, 5))}.` : '',
        voices.length ? `${voices.length > 1 ? 'Singers' : 'The singer'} heard most on them: ${listText(voices)}.` : '',
        other.length ? (family === 'composer' ? `Many of the lyrics are by ${listText(other)}.` : `Much of the music is by ${listText(other)}.`) : '',
      ].filter(Boolean).join(' '),
    ],
    listHeading: family === 'actor' ? `Top songs from ${who} films` : `Top songs ${family === 'composer' ? 'composed' : 'written'} by ${who}`,
    items: list.slice(0, COLLECTION_MAX),
    total: list.length,
    faq: [
      [W.best(who), `Popular ones on VinaX Music include ${listText(names(list, 6))}.`],
      ...(from.length >= 3 ? [[family === 'actor' ? `Which ${who} films have popular songs?` : `Which films and albums has ${who} worked on?`, `On VinaX Music they include ${listText(from.slice(0, 6))}.`] as [string, string]] : []),
      ...(voices.length >= 2 ? [[family === 'actor' ? `Who sings in ${who} films?` : `Who sings ${who}'s songs?`, `${listText(voices)} sing many of them.`] as [string, string]] : []),
    ],
  };
}

/** The path as served: index pages keep their slash, the rest are flat files. */
export const collectionIndexPath = (name: (typeof COLLECTION_INDEXES)[number]): string => `/${name}/`;

const linkTo = (c: Collection, words = c.label): string => `<a href="${c.path}">${esc(words)}</a>`;

/** Which collections belong together, looked up while pages are written. */
export class CollectionIndex {
  readonly byPath: ReadonlyMap<string, Collection>;
  private readonly families: ReadonlyMap<string, Collection[]>;

  constructor(readonly all: readonly Collection[]) {
    this.byPath = new Map(all.map((c) => [c.path, c]));
    this.families = group(all, (c) => (c.person ? c.family : `${c.family}|${c.language}`));
  }

  of(family: Family, language?: string): readonly Collection[] {
    return this.families.get(language ? `${family}|${language}` : family) ?? [];
  }

  private person(family: PersonFamily, name: string | undefined): Collection | undefined {
    return name ? this.byPath.get(`/${family}/${slugify(name)}`) : undefined;
  }

  /** The collections an entity page belongs to, most telling first. */
  forFact(f: PageFact, cast: readonly string[] = f.starring): Collection[] {
    const out: Array<Collection | undefined> = [];
    if (f.kind === 'song') {
      out.push(...f.music.slice(0, 2).map((n) => this.person('composer', n)), ...cast.slice(0, 3).map((n) => this.person('actor', n)), ...f.lyrics.slice(0, 2).map((n) => this.person('lyricist', n)));
      out.push(this.byPath.get(`/${f.language}-songs-${f.year}`));
    } else if (f.kind === 'artist') {
      out.push(this.person('composer', f.name), this.person('lyricist', f.name), this.person('actor', f.name), this.byPath.get(`/${f.language}-singers`));
    }
    if (f.kind === 'album' || (f.kind === 'song' && f.starring.length)) out.push(this.byPath.get(`/${f.language}-movie-songs-${f.year}`));
    if (f.kind === 'album') out.push(this.byPath.get(`/${f.language}-songs-${f.year}`));
    if (f.year && f.year < 2020) out.push(this.byPath.get(`/${f.language}-${decadeLabel(Math.floor(f.year / 10) * 10)}-songs`));
    return [...new Set(out.filter((c): c is Collection => !!c))];
  }
}

/** Where an entity page links to its collections (replaced on every build, like "Trending now"). */
export const RELATED_MARK = '<section id="seo-related">';

/** Put (or replace) the collection links on an entity page, before "Trending now" or the nav. */
export function withRelated(html: string, collections: readonly Collection[]): string {
  const clean = html.replace(/<section id="seo-related">[\s\S]*?<\/section>/, '');
  if (!collections.length) return clean;
  const trending = clean.indexOf(TRENDING_MARK);
  const at = trending >= 0 ? trending : clean.indexOf('<nav aria-label="VinaX">');
  if (at < 0) return clean;
  return `${clean.slice(0, at)}${RELATED_MARK}<h2>More like this</h2><p>${collections.map((c) => linkTo(c)).join(' · ')}</p></section>${clean.slice(at)}`;
}

const byYear = (a: Collection, b: Collection): number => (b.year ?? 0) - (a.year ?? 0);

/** The blocks of links to a language's collections. */
function languageBlocks(language: string, index: CollectionIndex, skip?: string): string {
  const L = languageLabel(language);
  const row = (heading: string, list: readonly Collection[], words: (c: Collection) => string) => {
    const links = list.filter((c) => c.path !== skip);
    return links.length ? `<h2>${esc(heading)}</h2><p>${links.map((c) => linkTo(c, words(c))).join(' · ')}</p>` : '';
  };
  const nineties = MOOD_HUBS.find((m) => m.slug === '90s');
  const decades = [...index.of('decade', language)].sort(byYear);
  return (
    row(`${L} songs by year`, [...index.of('year', language)].sort(byYear), (c) => `${L} songs ${c.year}`) +
    (decades.length ? `<h2>${esc(L)} songs by decade</h2><p>${[...decades.filter((c) => c.path !== skip).map((c) => linkTo(c)), ...(nineties ? [`<a href="/${language}-90s-songs">${esc(hubName(L, nineties, true))}</a>`] : [])].join(' · ')}</p>` : '') +
    row(`${L} movie songs by year`, [...index.of('films', language)].sort(byYear), (c) => `${L} movie songs ${c.year}`) +
    row(`${L} singers`, index.of('singers', language), () => `Popular ${L} singers`)
  );
}

const crumbLd = (crumbs: ReadonlyArray<{ name: string; item?: string }>): Record<string, unknown> => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, ...(c.item ? { item: c.item } : {}) })),
});

const PERSON_INDEX: Record<PersonFamily, { name: 'composers' | 'lyricists' | 'actors'; crumb: string }> = {
  composer: { name: 'composers', crumb: 'Composers' },
  lyricist: { name: 'lyricists', crumb: 'Lyricists' },
  actor: { name: 'actors', crumb: 'Actors' },
};

/** A whole collection page from the shell. `artistOf` finds the person's own artist page, when it is built. */
export function collectionHtml(shell: string, c: Collection, index: CollectionIndex, artistOf: (name: string) => string | undefined = () => undefined): string {
  const url = `${ORIGIN}${c.path}`;
  const person = c.person ? (c.family as PersonFamily) : null;
  const L = c.language ? languageLabel(c.language) : '';
  const crumbs = [
    { name: 'Home', item: `${ORIGIN}/` },
    ...(person ? [{ name: PERSON_INDEX[person].crumb, item: `${ORIGIN}/${PERSON_INDEX[person].name}/` }] : [{ name: `${L} Songs`, item: `${ORIGIN}/${c.language}-songs/` }]),
    { name: c.h1 },
  ];
  const page: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    '@id': `${url}#page`,
    name: c.h1,
    description: c.description,
    url,
    isPartOf: { '@id': IDS.site },
    ...(c.person ? { about: { '@type': 'Person', name: c.person } } : {}),
    mainEntity: { '@type': 'ItemList', numberOfItems: c.items.length, itemListElement: c.items.map((f, i) => ({ '@type': 'ListItem', position: i + 1, name: f.name, url: `${ORIGIN}${f.path}` })) },
  };
  const faqLd = { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: c.faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) };
  const head: Head = { title: c.title, description: c.description, url, ogType: 'website', jsonLd: [page, crumbLd(crumbs), faqLd] };
  let related: string;
  if (person) {
    const own = artistOf(c.person!);
    const sameName = (['composer', 'lyricist', 'actor'] as const).filter((f) => f !== person).map((f) => index.byPath.get(c.path.replace(`/${person}/`, `/${f}/`))).filter((x): x is Collection => !!x);
    const peers = index.of(person).filter((x) => x.path !== c.path && x.language === c.language).slice(0, 24);
    const self = [...(own ? [`<a href="${esc(own)}">${esc(c.person!)}: top songs, albums and similar artists</a>`] : []), ...sameName.map((x) => linkTo(x))];
    related =
      (self.length ? `<h2>More of ${esc(c.person!)}</h2><p>${self.join(' · ')}</p>` : '') +
      (peers.length ? `<h2>More ${esc(L)} ${PERSON_INDEX[person].name}</h2><p>${peers.map((x) => linkTo(x, x.person)).join(' · ')} · <a href="/${PERSON_INDEX[person].name}/">All ${PERSON_INDEX[person].name}</a></p>` : '');
  } else related = languageBlocks(c.language!, index, c.path);
  const rows = c.items.map((f) => `<li><a href="${esc(f.path)}">${esc(f.name)}</a>${f.note ? ` — ${esc(f.note)}` : ''}</li>`).join('');
  const content =
    `<main id="seo-content"><h1>${esc(c.h1)}</h1>${crumbsHtml(crumbs)}` +
    c.paragraphs.filter(Boolean).map((p) => `<p>${esc(p)}</p>`).join('') +
    `<h2>${esc(c.listHeading)}</h2><ol>${rows}</ol>` +
    faqHtml('Questions people ask', c.faq) +
    related +
    navHtml() +
    '</main>';
  return withContent(withHead(shell, head), content);
}

const INDEX_WORDS: Record<(typeof COLLECTION_INDEXES)[number], { h1: string; title: string; description: string; intro: string }> = {
  collections: {
    h1: 'Song Collections',
    title: 'Song Collections - Songs by Year, Film, Composer & Actor',
    description: 'Browse songs by year, decade, film, singer, composer, lyricist and actor in Telugu, Hindi, Tamil and 9 more languages. Free on VinaX Music.',
    intro: 'Find songs the way you remember them: the year they came out, the film they are from, who sang, composed or wrote them, or who danced to them on screen. Every song opens with its singers, film, music director and length.',
  },
  composers: {
    h1: 'Composers and Music Directors',
    title: 'Composers & Music Directors - Songs by Composer',
    description: 'Songs listed by composer and music director: Telugu, Hindi, Tamil, Malayalam, Kannada and more. Listen free online on VinaX Music.',
    intro: 'Every composer and music director with a song collection on VinaX Music, by language, the ones with the most songs first. Open one for their most popular songs, the films they scored and the singers they work with most.',
  },
  lyricists: {
    h1: 'Lyricists',
    title: 'Lyricists - Songs by Lyricist and Songwriter',
    description: 'Songs listed by the lyricist who wrote them: Telugu, Hindi, Tamil, Malayalam, Kannada and more. Listen free online on VinaX Music.',
    intro: 'Every lyricist with a song collection on VinaX Music, by language, the ones with the most songs first. Open one for the most popular songs they wrote, the films they wrote for and the composers they work with most.',
  },
  actors: {
    h1: 'Movie Songs by Actor',
    title: 'Movie Songs by Actor and Actress',
    description: 'Film songs listed by the actor or actress on screen: Telugu, Hindi, Tamil, Malayalam, Kannada and more. Listen free online on VinaX Music.',
    intro: 'Film songs by the actor or actress on screen, by language, the ones with the most songs first. Open one for the most popular songs from their films, the films themselves and the singers behind them.',
  },
};

/** An index page: /collections/, /composers/, /lyricists/ or /actors/. */
export function collectionIndexHtml(shell: string, name: (typeof COLLECTION_INDEXES)[number], index: CollectionIndex): string {
  const W = INDEX_WORDS[name];
  const url = `${ORIGIN}${collectionIndexPath(name)}`;
  const family = (Object.keys(PERSON_INDEX) as PersonFamily[]).find((f) => PERSON_INDEX[f].name === name);
  const lists = HUB_LANGUAGES.map((l) => {
    const L = languageLabel(l);
    if (!family) {
      const blocks = languageBlocks(l, index);
      return blocks ? `<h2><a href="/${l}-songs/">${esc(L)} songs</a></h2>${blocks.replace(/<(\/?)h2>/g, '<$1h3>')}` : '';
    }
    const list = index.of(family).filter((c) => c.language === l);
    return list.length ? `<h2>${esc(L)} ${name}</h2><p>${list.map((c) => linkTo(c, c.person)).join(' · ')}</p>` : '';
  }).join('');
  const people = family
    ? ''
    : (Object.keys(PERSON_INDEX) as PersonFamily[])
        .map((f) => [f, index.of(f)] as const)
        .filter(([, list]) => list.length)
        .map(([f, list]) => `<h2><a href="/${PERSON_INDEX[f].name}/">${esc(INDEX_WORDS[PERSON_INDEX[f].name].h1)}</a></h2><p>${list.slice(0, 40).map((c) => linkTo(c, c.person)).join(' · ')} · <a href="/${PERSON_INDEX[f].name}/">all ${list.length} ${PERSON_INDEX[f].name}</a></p>`)
        .join('');
  const crumbs = [{ name: 'Home', item: `${ORIGIN}/` }, ...(family ? [{ name: 'Song Collections', item: `${ORIGIN}/collections/` }] : []), { name: W.h1 }];
  const ld = [{ '@context': 'https://schema.org', '@type': 'CollectionPage', '@id': `${url}#page`, name: W.h1, description: W.description, url, isPartOf: { '@id': IDS.site } }, crumbLd(crumbs)];
  const head: Head = { title: fitTitle(brandedTitles([W.title])), description: W.description, url, ogType: 'website', jsonLd: ld };
  return withContent(withHead(shell, head), `<main id="seo-content"><h1>${esc(W.h1)}</h1>${crumbsHtml(crumbs)}<p>${esc(W.intro)}</p>${people}${lists}${navHtml()}</main>`);
}

/** The index pages that have something to list. */
export function collectionIndexes(index: CollectionIndex): Array<(typeof COLLECTION_INDEXES)[number]> {
  if (!index.all.length) return [];
  return COLLECTION_INDEXES.filter((n) => n === 'collections' || (Object.keys(PERSON_INDEX) as PersonFamily[]).some((f) => PERSON_INDEX[f].name === n && index.of(f).length));
}

/** Links to the collections for the site's own pages: the language pages, Movies, Top Artists, Moods and Discover. */
export function collectionSections(index: CollectionIndex): Record<string, string> {
  const out: Record<string, string> = {};
  if (!index.all.length) return out;
  for (const l of HUB_LANGUAGES) {
    const people = (['composer', 'lyricist', 'actor'] as const)
      .map((f) => [f, index.of(f).filter((c) => c.language === l).slice(0, 20)] as const)
      .filter(([, list]) => list.length)
      .map(([f, list]) => `<h2>${esc(languageLabel(l))} ${PERSON_INDEX[f].name}</h2><p>${list.map((c) => linkTo(c, c.person)).join(' · ')}</p>`)
      .join('');
    const html = languageBlocks(l, index) + people;
    if (html) out[`/${l}-songs`] = html;
  }
  const films = index.all.filter((c) => c.family === 'films').sort((a, b) => byYear(a, b) || b.total - a.total);
  const actors = index.of('actor').slice(0, 40);
  if (films.length) out['/movies'] = `<h2>Movie songs by language and year</h2><p>${films.slice(0, 60).map((c) => linkTo(c)).join(' · ')}</p>`;
  if (actors.length) out['/movies'] = `${out['/movies'] ?? ''}<h2>Movie songs by actor</h2><p>${actors.map((c) => linkTo(c, c.person)).join(' · ')} · <a href="/actors/">All actors</a></p>`;
  const singers = index.all.filter((c) => c.family === 'singers');
  if (singers.length) out['/top-artists'] = `<h2>Singers by language</h2><p>${singers.map((c) => linkTo(c)).join(' · ')}</p>`;
  const more = '<h2>Song collections</h2><p><a href="/collections/">Songs by year, decade and film</a>' + collectionIndexes(index).filter((n) => n !== 'collections').map((n) => ` · <a href="/${n}/">${esc(INDEX_WORDS[n].h1)}</a>`).join('') + '</p>';
  for (const route of ['/', '/discover', '/moods', '/languages', '/top-artists']) out[route] = (out[route] ?? '') + more;
  return out;
}
