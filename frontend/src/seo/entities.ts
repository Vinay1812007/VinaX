/**
 * VinaX SEO — song, album, artist and playlist pages as a page model: the
 * words a search result shows (title, description), the heading, the
 * paragraph, "Track details", the questions people ask, the song lists and
 * the JSON-LD (MusicRecording, MusicAlbum, MusicGroup, MusicPlaylist, a
 * BreadcrumbList and a FAQPage). The build writes it into static HTML
 * (html.ts) and the app's pages set the same tags from it, so the tab, the
 * share card and the search result agree.
 *
 * The wording is the one Google lifts into its results for music ("Raavana
 * is a Telugu language song and is sung by Divya Kumar. Raavana, from the
 * album Jai Lava Kusa, was released in the year 2017."): the song, who sang
 * it, the film, the year, the length, the composer and the lyricist.
 */
import { MOOD_HUBS, hubName } from '@/constants/hubs';
import { HUB_LANGUAGES } from '@/constants/languages';
import { albumPath, artistPath, playlistPath, slugify, songPath } from '@/utils/slug';
import { brandedTitles, IDS, ORIGIN } from './brand';
import type { SeoAlbum, SeoArtist, SeoPerson, SeoPlaylist, SeoSong } from './catalog';
import { aAn, clock, COMPILATION, filmOf, fitDesc, fitTitle, FROM, isoDuration, langLabel, langTag, listText, longDate, shortName, someOf, SONGS_WORD, SOUNDTRACK } from './text';

export type EntityKind = 'song' | 'album' | 'artist' | 'playlist';

export interface SongRow {
  id: string;
  title: string;
  /** The singer(s) shown after the title. */
  artist: string;
  /** The film or album shown after the singer, when it is not the song itself. */
  from?: string;
  duration?: number;
}

export interface Crumb {
  name: string;
  item?: string;
}

export interface EntityPage {
  kind: EntityKind;
  /** The canonical path ("/song/raavana-dG7VkQKS"). */
  path: string;
  title: string;
  description: string;
  h1: string;
  /** The grey line under the heading ("Song · Divya Kumar · Jai Lava Kusa · Telugu · 2017"). */
  sub: string;
  paragraph: string;
  image?: string;
  /** "Track details" / "Album details" rows. */
  details: Array<[string, string]>;
  /** Questions and answers, shown as text and as FAQPage JSON-LD. */
  faq: Array<[string, string]>;
  /** Song lists, each under a heading. */
  lists: Array<{ heading: string; songs: SongRow[] }>;
  /** Related pages (an artist, albums). */
  links: Array<{ href: string; label: string }>;
  crumbs: Crumb[];
  /** The page's JSON-LD blocks: the entity, the breadcrumbs, then the FAQ. */
  jsonLd: Array<Record<string, unknown>>;
  og: { type: string; music: Array<[string, string]> };
  /** The entity's language, for the "More <Language> music" block. */
  language?: string;
}

const SINGER_ROLES = ['singer', 'playbacksinger', 'vocals'];
const MUSIC_ROLES = ['music', 'composer', 'music director'];
const LYRIC_ROLES = ['lyricist'];
const STAR_ROLES = ['starring', 'actor', 'actress'];

/** Names with one of the roles, once each, in credit order. */
export function names(credits: readonly SeoPerson[], roles: readonly string[]): string[] {
  return [...new Set(credits.filter((c) => c.role && roles.includes(c.role)).map((c) => c.name).filter(Boolean))];
}

/** Who sang it, and whether that is a singer credit (true) or only the lead artists (false: often the music director). */
export function songPeople(s: SeoSong): { names: string[]; sung: boolean } {
  const singers = names(s.credits, SINGER_ROLES);
  if (singers.length) return { names: singers, sung: true };
  return { names: [...new Set(s.artists.map((a) => a.name).filter(Boolean))], sung: false };
}

const breadcrumbLd = (crumbs: Crumb[]): Record<string, unknown> => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, ...(c.item ? { item: c.item } : {}) })),
});

const faqLd = (faq: Array<[string, string]>): Array<Record<string, unknown>> =>
  faq.length ? [{ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) }] : [];

/** The language page crumb, when the language has one. */
function hubCrumbs(language: string | undefined): Crumb[] {
  if (!language || !(HUB_LANGUAGES as readonly string[]).includes(language)) return [];
  return [{ name: `${langLabel(language)} Songs`, item: `${ORIGIN}/${language}-songs/` }];
}

const personLd = (p: SeoPerson, kind: 'MusicGroup' | 'Person' = 'MusicGroup'): Record<string, unknown> =>
  p.id ? { '@type': kind, '@id': `${ORIGIN}${artistPath({ id: p.id, name: p.name })}#artist`, name: p.name, url: `${ORIGIN}${artistPath({ id: p.id, name: p.name })}` } : { '@type': kind, name: p.name };

const listenAction = (url: string): Record<string, unknown> => ({
  '@type': 'ListenAction',
  target: [{ '@type': 'EntryPoint', urlTemplate: url, actionPlatform: ['https://schema.org/DesktopWebPlatform', 'https://schema.org/MobileWebPlatform', 'https://schema.org/AndroidPlatform'] }],
  expectsAcceptanceOf: { '@type': 'Offer', price: 0, priceCurrency: 'INR', eligibleRegion: { '@type': 'Country', name: 'IN' } },
});

/** A song as a list row: title, its singers, and the film or album when that is not the song itself. */
export function songRow(s: SeoSong): SongRow {
  const who = songPeople(s).names;
  const album = (s.album?.name ?? '').replace(FROM, '').trim();
  const title = s.title.toLowerCase();
  const from = album && !filmOf(s.title) && title !== album.toLowerCase() && !title.includes(album.toLowerCase()) ? album : undefined;
  return { id: s.id, title: shortName(s.title), artist: listText(who.slice(0, 2)), ...(from ? { from } : {}), ...(s.duration ? { duration: s.duration } : {}) };
}

/** The film or album a song is from, for its title: never a compilation and never the song itself. */
function songContext(name: string, album: string | undefined): string | undefined {
  if (filmOf(name)) return undefined;
  const lower = name.toLowerCase();
  const plainAlbum = album ? album.replace(FROM, '').replace(SOUNDTRACK, '').trim() : undefined;
  const ctx = filmOf(album) ?? (plainAlbum && !COMPILATION.test(plainAlbum) ? plainAlbum : undefined);
  return ctx && /[\p{L}\p{N}]{2}/u.test(ctx) && ctx.toLowerCase() !== lower && !lower.includes(ctx.toLowerCase()) ? ctx : undefined;
}

/**
 * "Raavana - Song by Divya Kumar | Jai Lava Kusa | VinaX Music": the song,
 * who sang it, its film (or its language), then the brand.
 * Inside 70 characters the full brand gives way to
 * "VinaX" first, then the second singer, then the language, then the singer;
 * a film stays longer than the singer.
 */
export function songTitle(name: string, album: string | undefined, singers: readonly string[], language: string | undefined): string {
  const people = singers.filter(Boolean);
  const bys = [...new Set([listText(people.slice(0, 2)), people[0] ?? '', ''])];
  const L = langLabel(language);
  for (const n of [...new Set([name, shortName(name)])]) {
    const film = n === name ? songContext(name, album) : (filmOf(name) ?? songContext(name, album));
    const tails = [...new Set([film ?? (L ? `${L} Song` : ''), ''])];
    const make = (by: string, tail: string) => `${n}${by ? ` - Song by ${by}` : ''}${tail ? ` | ${tail}` : ''}`;
    const stems = film ? tails.flatMap((tail) => bys.map((by) => make(by, tail))) : bys.flatMap((by) => tails.map((tail) => make(by, tail)));
    const fit = brandedTitles(stems).find((t) => t.length <= 70);
    if (fit) return fit;
  }
  return fitTitle(brandedTitles([shortName(name)]));
}

/** "Listen to Raavana online. Raavana is a Telugu language song and is sung by Divya Kumar. …" */
export function songDesc(s: SeoSong): string {
  const L = langLabel(s.language);
  const { names: who, sung } = songPeople(s);
  const people = someOf(who);
  const al = s.album?.name ? s.album.name.replace(SOUNDTRACK, '').trim() || s.album.name : undefined;
  const own = !al || al.toLowerCase() === s.title.toLowerCase();
  return fitDesc([
    `Listen to ${s.title} online.`,
    `${s.title} is ${aAn(`${L ? `${L} language ` : ''}song`)}${people ? (sung ? ` and is sung by ${people}` : ` by ${people}`) : ''}.`,
    !own ? (s.year ? `${s.title}, from the album ${al}, was released in the year ${s.year}.` : `${s.title} is from the album ${al}.`) : s.year ? `It was released in the year ${s.year}.` : '',
    s.duration ? `The duration of the song is ${clock(s.duration)}.` : '',
    `Stream ${L ? `${L} ` : ''}songs free on VinaX Music.`,
  ]);
}

export interface SongExtras {
  /** The rest of the album, for "More from <album>". */
  albumSongs?: SeoSong[];
  /** The lead artist's other songs, for "More by <artist>". */
  artistSongs?: SeoSong[];
}

export function songPage(s: SeoSong, extras: SongExtras = {}): EntityPage {
  const path = songPath(s);
  const url = `${ORIGIN}${path}`;
  const L = langLabel(s.language);
  const { names: voices, sung } = songPeople(s);
  const music = names(s.credits, MUSIC_ROLES);
  const lyrics = names(s.credits, LYRIC_ROLES);
  const starring = names(s.credits, STAR_ROLES);
  const album = s.album?.name;
  const released = longDate(s.releaseDate);
  const short = s.title.replace(FROM, '').trim() || s.title;
  const film = filmOf(s.title) ?? filmOf(album) ?? (album && (starring.length > 0 || SOUNDTRACK.test(album)) ? album.replace(FROM, '').replace(SOUNDTRACK, '').trim() : undefined);
  const ownAlbum = !album || album.toLowerCase() === s.title.toLowerCase();
  const when = released ? `on ${released}` : s.year ? `in the year ${s.year}` : '';
  const paragraph = [
    `${s.title} is ${aAn(`${L ? `${L} language ` : ''}song`)}${voices.length ? (sung ? ` and is sung by ${listText(voices)}` : ` by ${listText(voices)}`) : ''}.`,
    !ownAlbum ? `${s.title}, from the album ${album}${when ? `, was released ${when}` : ''}${s.label ? ` under the ${s.label} label` : ''}.` : when ? `It was released ${when}${s.label ? ` under the ${s.label} label` : ''}.` : '',
    s.duration ? `The duration of the song is ${clock(s.duration)}.` : '',
    music.length && lyrics.length ? `The music is composed by ${listText(music)} and the lyrics are written by ${listText(lyrics)}.` : music.length ? `The music is composed by ${listText(music)}.` : lyrics.length ? `The lyrics are written by ${listText(lyrics)}.` : '',
    starring.length ? `On screen the song features ${listText(starring)}.` : '',
    `Listen to ${s.title} online and stream more ${L ? `${L} ` : ''}songs free on VinaX Music.`,
  ].filter(Boolean).join(' ');
  // On a record of another name than the film (a compilation) the year is the record's, not the film's.
  const onOther = !!film && !!album && !ownAlbum && !album.toLowerCase().includes(film.toLowerCase());
  const filmYear = onOther ? undefined : s.year;
  const details: Array<[string, string]> = [
    ['Song', short],
    ...(film ? [['Movie', `${film}${filmYear ? ` (${filmYear})` : ''}`] as [string, string]] : []),
    ...(album && !ownAlbum && (!film || onOther) ? [['Album', album] as [string, string]] : []),
    ...(voices.length ? [[sung ? (voices.length > 1 ? 'Singers' : 'Singer') : 'Artist', listText(voices)] as [string, string]] : []),
    ...(music.length ? [['Music', listText(music)] as [string, string]] : []),
    ...(lyrics.length ? [['Lyrics', listText(lyrics)] as [string, string]] : []),
    ...(starring.length ? [['Starring', listText(starring)] as [string, string]] : []),
    ...(L ? [['Language', L] as [string, string]] : []),
    ...(released ? [['Release date', released] as [string, string]] : s.year ? [['Year', s.year] as [string, string]] : []),
    ...(s.duration ? [['Duration', clock(s.duration)] as [string, string]] : []),
    ...(s.label ? [['Label', s.label] as [string, string]] : []),
    ...(s.copyright ? [['Copyright', s.copyright] as [string, string]] : []),
  ];
  const faq: Array<[string, string]> = [
    ...(voices.length && sung ? [[`Who sang ${short}?`, `${short} is sung by ${listText(voices)}.`] as [string, string]] : []),
    ...(film
      ? [[`Which movie is ${short} from?`, `${short} is from the ${[filmYear, L].filter(Boolean).join(' ')}${filmYear || L ? ' ' : ''}movie ${film}.`] as [string, string]]
      : !ownAlbum ? [[`Which album is ${short} from?`, `${short} is from the album ${album}${s.year ? `, released in ${s.year}` : ''}.`] as [string, string]] : []),
    ...(music.length ? [[`Who composed the music for ${short}?`, `The music of ${short} is composed by ${listText(music)}.`] as [string, string]] : []),
    ...(lyrics.length ? [[`Who wrote the lyrics of ${short}?`, `The lyrics of ${short} are written by ${listText(lyrics)}.`] as [string, string]] : []),
    ...(s.duration ? [[`How long is ${short}?`, `The duration of ${short} is ${clock(s.duration)}.`] as [string, string]] : []),
    [`Where can I listen to ${short} for free?`, `You can listen to ${short} free on VinaX Music, on the web and in the Android app, with no subscription.`],
  ];
  const lead = s.artists[0];
  const albumSongs = (extras.albumSongs ?? []).filter((t) => t.id !== s.id);
  const artistSongs = (extras.artistSongs ?? []).filter((t) => t.id !== s.id && !albumSongs.some((a) => a.id === t.id));
  const lists = [
    ...(albumSongs.length ? [{ heading: `More from ${album ?? 'this album'}`, songs: albumSongs.slice(0, 15).map(songRow) }] : []),
    ...(artistSongs.length && lead ? [{ heading: `More by ${lead.name}`, songs: artistSongs.slice(0, 10).map(songRow) }] : []),
  ];
  const links = [
    ...(lead?.id ? [{ href: artistPath({ id: lead.id, name: lead.name }), label: lead.name }] : []),
    ...(s.album?.id ? [{ href: albumPath({ id: s.album.id, name: s.album.name }), label: s.album.name }] : []),
  ];
  const crumbs: Crumb[] = [
    { name: 'Home', item: `${ORIGIN}/` },
    ...hubCrumbs(s.language),
    // A single's album has the song's own name: one crumb, not two.
    ...(s.album?.id && !ownAlbum ? [{ name: s.album.name, item: `${ORIGIN}${albumPath({ id: s.album.id, name: s.album.name })}` }] : []),
    { name: s.title },
  ];
  const recording: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'MusicRecording',
    '@id': `${url}#recording`,
    name: s.title,
    url,
    image: s.image,
    duration: isoDuration(s.duration),
    datePublished: s.releaseDate ?? s.year,
    inLanguage: langTag(s.language),
    genre: s.genre,
    byArtist: s.artists.length ? s.artists.slice(0, 3).map((a) => personLd(a)) : undefined,
    inAlbum: s.album ? { '@type': 'MusicAlbum', name: s.album.name, ...(s.album.id ? { '@id': `${ORIGIN}${albumPath({ id: s.album.id, name: s.album.name })}#album`, url: `${ORIGIN}${albumPath({ id: s.album.id, name: s.album.name })}` } : {}) } : undefined,
    recordingOf: music.length || lyrics.length
      ? { '@type': 'MusicComposition', name: short, composer: music.length ? music.map((n) => ({ '@type': 'Person', name: n })) : undefined, lyricist: lyrics.length ? lyrics.map((n) => ({ '@type': 'Person', name: n })) : undefined }
      : undefined,
    ...(s.label ? { recordLabel: { '@type': 'Organization', name: s.label } } : {}),
    // The catalogue's play count: the collection pages order their songs by it.
    ...(s.playCount ? { interactionStatistic: { '@type': 'InteractionCounter', interactionType: 'https://schema.org/ListenAction', userInteractionCount: s.playCount } } : {}),
    potentialAction: listenAction(url),
    isPartOf: { '@id': IDS.site },
  };
  return {
    kind: 'song',
    path,
    title: songTitle(s.title, album, voices, s.language),
    description: songDesc(s),
    h1: s.title,
    sub: ['Song', listText(voices.slice(0, 2)), album, L, s.year].filter(Boolean).join(' · '),
    paragraph,
    image: s.image,
    details,
    faq,
    lists,
    links,
    crumbs,
    jsonLd: [recording, breadcrumbLd(crumbs), ...faqLd(faq)],
    og: {
      type: 'music.song',
      music: [
        ...(s.duration ? [['music:duration', String(Math.floor(s.duration))] as [string, string]] : []),
        ...(voices[0] ? [['music:musician', listText(voices.slice(0, 2))] as [string, string]] : []),
        ...(album ? [['music:album', album] as [string, string]] : []),
        ...(s.year ? [['music:release_date', s.year] as [string, string]] : []),
      ],
    },
    language: s.language,
  };
}

/** "Gangs Of Godavari Songs - Telugu Movie Songs 2024 | VinaX Music"; a compilation is an album; a single keeps its "(From …)". */
export function albumTitle(name: string, year: string | undefined, language: string | undefined, film: boolean): string {
  const L = langLabel(language);
  const clean = name.replace(SOUNDTRACK, '').trim() || name;
  if (filmOf(name)) return fitTitle(brandedTitles([`${clean}${L ? ` | ${L} Song` : ''}`, shortName(clean)]));
  const isFilm = film || SOUNDTRACK.test(name);
  const head = SONGS_WORD.test(clean) ? clean : `${clean} Songs`;
  const kind = isFilm ? `${L ? `${L} ` : ''}Movie Songs` : `${L ? `${L} ` : ''}Album`;
  return fitTitle(brandedTitles([`${head} - ${kind}${year ? ` ${year}` : ''}`, `${head} - ${kind}`, head]));
}

/** "Listen to Jai Lava Kusa songs online. Jai Lava Kusa is a Telugu movie soundtrack released in 2017. There are a total of 5 songs …" */
export function albumDesc(name: string, year: string | undefined, language: string | undefined, film: boolean, songs: readonly string[], music: readonly string[]): string {
  const clean = name.replace(SOUNDTRACK, '').trim() || name;
  const single = filmOf(name);
  const isFilm = (film || SOUNDTRACK.test(name)) && !single;
  const L = langLabel(language);
  const n = songs.length;
  if (n <= 1 || single) {
    const song = shortName(clean);
    return fitDesc([`Listen to ${song} online.`, `${song} is ${aAn(`${L ? `${L} language ` : ''}song`)}${single ? ` from ${single}` : ''}.`, music.length ? `Music by ${listText(music.slice(0, 2))}.` : '', 'Stream free on VinaX Music.']);
  }
  const kind = isFilm ? 'movie soundtrack' : 'album';
  return fitDesc([
    `Listen to ${clean} songs online.`,
    `${clean} is ${aAn(`${L ? `${L} ` : ''}${kind}`)}${year ? ` released in ${year}` : ''}.`,
    [`There are a total of ${n} songs in ${clean}: ${someOf(songs.map(shortName))}.`, `There are a total of ${n} songs in ${clean}.`],
    music.length ? `The songs were composed by ${listText(music.slice(0, 2))}.` : '',
    'Stream free on VinaX Music.',
  ]);
}

/** Who did what across an album's songs, most often first. */
function tally(songs: readonly SeoSong[], roles: readonly string[]): string[] {
  const counts = new Map<string, number>();
  for (const s of songs) for (const n of names(s.credits, roles)) counts.set(n, (counts.get(n) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([n]) => n);
}

export function albumPage(a: SeoAlbum): EntityPage {
  const path = albumPath({ id: a.id, name: a.title });
  const url = `${ORIGIN}${path}`;
  const L = langLabel(a.language);
  const lead = a.artists.map((x) => x.name).filter(Boolean);
  const singers = tally(a.songs, SINGER_ROLES);
  const music = tally(a.songs, MUSIC_ROLES);
  const lyrics = tally(a.songs, LYRIC_ROLES);
  const film = a.songs.some((s) => names(s.credits, STAR_ROLES).length > 0) || SOUNDTRACK.test(a.title) || (!!a.title && !COMPILATION.test(a.title) && a.songs.length > 1 && music.length > 0 && a.songs.every((s) => (s.album?.name ?? '').toLowerCase() === a.title.toLowerCase()));
  const short = a.title.replace(SOUNDTRACK, '').trim() || a.title;
  const total = a.songs.reduce((n, s) => n + (s.duration ?? 0), 0);
  const released = longDate(a.releaseDate);
  const paragraph =
    `${a.title} is a${a.year ? ` ${a.year}` : ''}${L ? ` ${L}` : ''} ${film ? 'movie soundtrack' : 'album'}` +
    `${music.length ? ` with music by ${listText(music.slice(0, 3))}` : lead.length ? ` by ${listText(lead.slice(0, 3))}` : ''}.` +
    (a.songs.length ? ` Its ${a.songs.length} song${a.songs.length === 1 ? '' : 's'}${total ? ` run${a.songs.length === 1 ? 's' : ''} about ${Math.max(1, Math.round(total / 60))} minutes in all` : ''}${released ? `, released on ${released}` : ''}${a.label ? ` by ${a.label}` : ''}.` : '') +
    (singers.length ? ` The voices on it include ${listText(singers.slice(0, 5))}${lyrics.length ? `, with lyrics by ${listText(lyrics.slice(0, 3))}` : ''}.` : '') +
    ` Listen to ${short} songs online free on VinaX Music.`;
  const details: Array<[string, string]> = [
    [film ? 'Movie' : 'Album', `${short}${a.year ? ` (${a.year})` : ''}`],
    ...(L ? [['Language', L] as [string, string]] : []),
    ...(a.songs.length ? [['Songs', String(a.songs.length)] as [string, string]] : []),
    ...(total ? [['Total duration', clock(total)] as [string, string]] : []),
    ...(released ? [['Release date', released] as [string, string]] : []),
    ...(music.length ? [['Music', listText(music)] as [string, string]] : []),
    ...(singers.length ? [['Singers', listText(singers.slice(0, 8))] as [string, string]] : []),
    ...(lyrics.length ? [['Lyrics', listText(lyrics)] as [string, string]] : []),
    ...(a.label ? [['Label', a.label] as [string, string]] : []),
    ...(a.copyright ? [['Copyright', a.copyright] as [string, string]] : []),
  ];
  const songNames = a.songs.map((s) => shortName(s.title));
  const faq: Array<[string, string]> = [
    ...(a.songs.length > 1 ? [[`How many songs are there in ${short}?`, `${short} has ${a.songs.length} songs: ${listText(songNames.slice(0, 8))}${songNames.length > 8 ? ' and more' : ''}.`] as [string, string]] : []),
    ...(music.length ? [[`Who composed the music for ${short}?`, `The music of ${short} is composed by ${listText(music)}.`] as [string, string]] : []),
    ...(singers.length ? [[`Who sang the songs in ${short}?`, `The songs in ${short} are sung by ${listText(singers.slice(0, 6))}${singers.length > 6 ? ' and others' : ''}.`] as [string, string]] : []),
    ...(lyrics.length ? [[`Who wrote the lyrics of ${short}?`, `The lyrics of ${short} are written by ${listText(lyrics.slice(0, 4))}.`] as [string, string]] : []),
    ...(released || a.year ? [[`When was ${short} released?`, `${short} was released ${released ? `on ${released}` : `in ${a.year}`}${a.label ? ` by ${a.label}` : ''}.`] as [string, string]] : []),
    [`Where can I listen to ${short} songs for free?`, `You can listen to all ${short} songs free on VinaX Music, on the web and in the Android app, with no subscription.`],
  ];
  const crumbs: Crumb[] = [{ name: 'Home', item: `${ORIGIN}/` }, ...hubCrumbs(a.language), { name: a.title }];
  const leadRef = a.artists.find((x) => x.id);
  const albumLd: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'MusicAlbum',
    '@id': `${url}#album`,
    name: a.title,
    url,
    image: a.image,
    datePublished: a.releaseDate ?? a.year,
    inLanguage: langTag(a.language),
    numTracks: a.songs.length || undefined,
    albumProductionType: film ? 'https://schema.org/SoundtrackAlbum' : 'https://schema.org/StudioAlbum',
    albumReleaseType: 'https://schema.org/AlbumRelease',
    byArtist: a.artists.length ? a.artists.slice(0, 2).map((p) => personLd(p)) : undefined,
    ...(a.label ? { recordLabel: { '@type': 'Organization', name: a.label } } : {}),
    track: a.songs.length
      ? {
          '@type': 'ItemList',
          numberOfItems: Math.min(a.songs.length, 40),
          itemListElement: a.songs.slice(0, 40).map((t, i) => ({
            '@type': 'ListItem',
            position: i + 1,
            item: { '@type': 'MusicRecording', '@id': `${ORIGIN}${songPath(t)}#recording`, name: t.title, url: `${ORIGIN}${songPath(t)}`, duration: isoDuration(t.duration) },
          })),
        }
      : undefined,
    potentialAction: listenAction(url),
    isPartOf: { '@id': IDS.site },
  };
  return {
    kind: 'album',
    path,
    title: albumTitle(a.title, a.year, a.language, film),
    description: albumDesc(a.title, a.year, a.language, film, a.songs.map((s) => s.title), music),
    h1: a.title,
    sub: [film ? 'Movie soundtrack' : 'Album', lead.length ? listText(lead.slice(0, 2)) : music[0], L, a.year].filter(Boolean).join(' · '),
    paragraph,
    image: a.image,
    details,
    faq,
    lists: a.songs.length ? [{ heading: 'Track list', songs: a.songs.slice(0, 40).map(songRow) }] : [],
    links: leadRef ? [{ href: artistPath({ id: leadRef.id!, name: leadRef.name }), label: leadRef.name }] : [],
    crumbs,
    jsonLd: [albumLd, breadcrumbLd(crumbs), ...faqLd(faq)],
    og: { type: 'music.album', music: [...(leadRef ? [['music:musician', leadRef.name] as [string, string]] : []), ...(a.year ? [['music:release_date', a.year] as [string, string]] : [])] },
    language: a.language,
  };
}

/** "Anirudh Ravichander Songs - Top Tamil Hits | VinaX Music". */
export function artistTitle(name: string, language: string | undefined): string {
  const L = langLabel(language);
  return fitTitle(brandedTitles([`${name} Songs - Top ${L ? `${L} ` : ''}Hits`, `${name} Songs`, name]));
}

export function artistDesc(name: string, role: string, language: string | undefined, songs: readonly string[], albums: readonly string[]): string {
  const L = langLabel(language);
  const list = songs.length ? `: ${songs.slice(0, 3).map(shortName).join(', ')} and more` : '';
  const who = `${name} is ${aAn(`${L ? `${L} ` : ''}${role}`)}`;
  const known = albums.length ? ` known for ${listText(albums.slice(0, 2))}` : '';
  return fitDesc([`Listen to ${name} songs online${list}.`, `${who}${known}.`, 'Stream free on VinaX Music.']);
}

export function artistPage(ar: SeoArtist): EntityPage {
  const path = artistPath({ id: ar.id, name: ar.name });
  const url = `${ORIGIN}${path}`;
  const L = langLabel(ar.language);
  const roleText = ar.role === 'composer' ? 'music director' : ar.role;
  const others = ar.otherLanguages.map(langLabel).filter(Boolean);
  const top = ar.topSongs.slice(0, 10);
  const films = [...new Set(top.map((s) => s.album?.name).filter((n): n is string => !!n && !COMPILATION.test(n)))];
  const paragraph =
    `${ar.name} is ${aAn(roleText)}${L ? ` whose songs on VinaX Music are mostly in ${L}${others.length ? `, with others in ${listText(others.slice(0, 5))}` : ''}` : ''}.` +
    (top.length ? ` Popular ${ar.name} songs include ${someOf(top.map((s) => shortName(s.title)), 4)}.` : '') +
    (films.length ? ` Films and albums include ${someOf(films, 3)}.` : '') +
    (ar.bio ? ` ${ar.bio}` : '') +
    ` Listen to ${ar.name} songs online free on VinaX Music, with no subscription.`;
  const details: Array<[string, string]> = [
    ['Artist', ar.name],
    ['Known as', roleText.charAt(0).toUpperCase() + roleText.slice(1)],
    ...(L ? [['Main language', L] as [string, string]] : []),
    ...(others.length ? [['Also sings in', listText(others.slice(0, 5))] as [string, string]] : []),
    ...(top.length ? [['Top songs', someOf(top.map((s) => shortName(s.title)), 5)] as [string, string]] : []),
    ...(ar.albums.length ? [['Albums', someOf(ar.albums.map((a) => a.name), 5)] as [string, string]] : []),
  ];
  const faq: Array<[string, string]> = [
    ...(top.length ? [[`What are the most popular ${ar.name} songs?`, `Popular ${ar.name} songs on VinaX include ${listText(top.slice(0, 5).map((s) => shortName(s.title)))}.`] as [string, string]] : []),
    ...(L ? [[`Which language does ${ar.name} sing in?`, `${ar.name}'s songs are mostly in ${L}${others.length ? `, with others in ${listText(others.slice(0, 4))}` : ''}.`] as [string, string]] : []),
    ...(ar.albums.length ? [[`Which albums is ${ar.name} known for?`, `${ar.name} is known for ${listText(ar.albums.slice(0, 4).map((a) => a.name))}.`] as [string, string]] : []),
    [`Where can I listen to ${ar.name} songs for free?`, `You can listen to ${ar.name} songs free on VinaX Music, on the web and in the Android app, with no subscription.`],
  ];
  const albumLinks = [...ar.albums, ...ar.singles].slice(0, 16).map((al) => ({ href: albumPath({ id: al.id, name: al.name }), label: `${al.name}${al.year ? ` (${al.year})` : ''}` }));
  const similarLinks = ar.similar.map((x) => ({ href: artistPath({ id: x.id, name: x.name }), label: x.name }));
  const crumbs: Crumb[] = [{ name: 'Home', item: `${ORIGIN}/` }, ...hubCrumbs(ar.language), { name: ar.name }];
  const groupLd: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': ['MusicGroup', 'Person'],
    '@id': `${url}#artist`,
    name: ar.name,
    url,
    image: ar.image,
    description: `${ar.name}, ${roleText}${L ? ` (${L})` : ''}.`,
    jobTitle: roleText,
    ...(ar.followers ? { interactionStatistic: { '@type': 'InteractionCounter', interactionType: 'https://schema.org/FollowAction', userInteractionCount: ar.followers } } : {}),
    track: top.length ? top.map((s) => ({ '@type': 'MusicRecording', '@id': `${ORIGIN}${songPath(s)}#recording`, name: s.title, url: `${ORIGIN}${songPath(s)}`, duration: isoDuration(s.duration) })) : undefined,
    album: ar.albums.length ? ar.albums.slice(0, 12).map((al) => ({ '@type': 'MusicAlbum', '@id': `${ORIGIN}${albumPath({ id: al.id, name: al.name })}#album`, name: al.name, url: `${ORIGIN}${albumPath({ id: al.id, name: al.name })}`, datePublished: al.year })) : undefined,
    potentialAction: listenAction(url),
    isPartOf: { '@id': IDS.site },
  };
  return {
    kind: 'artist',
    path,
    title: artistTitle(ar.name, ar.language),
    description: artistDesc(ar.name, roleText, ar.language, top.map((s) => s.title), ar.albums.map((a) => a.name)),
    h1: ar.name,
    sub: ['Artist', roleText.charAt(0).toUpperCase() + roleText.slice(1), L].filter(Boolean).join(' · '),
    paragraph,
    image: ar.image,
    details,
    faq,
    lists: top.length ? [{ heading: `Top ${ar.name} songs`, songs: top.map(songRow) }] : [],
    links: [...albumLinks, ...similarLinks],
    crumbs,
    jsonLd: [groupLd, breadcrumbLd(crumbs), ...faqLd(faq)],
    og: { type: 'profile', music: [] },
    language: ar.language,
  };
}

export function playlistPage(p: SeoPlaylist): EntityPage {
  const path = playlistPath({ id: p.id, title: p.title });
  const url = `${ORIGIN}${path}`;
  const L = langLabel(p.language);
  const n = p.songs.length;
  const singers = tally(p.songs, SINGER_ROLES).slice(0, 5);
  const paragraph =
    `${p.title} is a${L ? ` ${L}` : ''} playlist of ${n || 'many'} songs on VinaX.` +
    (p.description ? ` ${p.description}` : '') +
    (singers.length ? ` It features ${listText(singers)}.` : '') +
    ` Listen to ${p.title} online free on VinaX Music, with no subscription.`;
  const faq: Array<[string, string]> = [
    ...(n > 1 ? [[`How many songs are in ${p.title}?`, `${p.title} has ${n} songs${p.songs.length ? `, including ${someOf(p.songs.slice(0, 5).map((s) => shortName(s.title)), 5)}` : ''}.`] as [string, string]] : []),
    [`Where can I listen to ${p.title} for free?`, `You can listen to ${p.title} free on VinaX Music, on the web and in the Android app, with no subscription.`],
  ];
  const crumbs: Crumb[] = [{ name: 'Home', item: `${ORIGIN}/` }, { name: 'Top Playlists', item: `${ORIGIN}/top-playlists/` }, { name: p.title }];
  const ld: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'MusicPlaylist',
    '@id': `${url}#playlist`,
    name: p.title,
    url,
    image: p.image,
    description: p.description,
    inLanguage: langTag(p.language),
    numTracks: n || undefined,
    track: n ? p.songs.slice(0, 40).map((s) => ({ '@type': 'MusicRecording', '@id': `${ORIGIN}${songPath(s)}#recording`, name: s.title, url: `${ORIGIN}${songPath(s)}` })) : undefined,
    potentialAction: listenAction(url),
    isPartOf: { '@id': IDS.site },
  };
  return {
    kind: 'playlist',
    path,
    title: fitTitle(brandedTitles([`${p.title} - Playlist${L ? ` of ${L} Songs` : ''}`, `${p.title} - Playlist`, p.title])),
    description: fitDesc([`Listen to ${p.title} online.`, `${p.title} is a${L ? ` ${L}` : ''} playlist of ${n || 'many'} songs${singers.length ? ` featuring ${someOf(singers, 3)}` : ''}.`, 'Stream it free on VinaX Music, with no subscription.']),
    h1: p.title,
    sub: ['Playlist', n ? `${n} songs` : '', L].filter(Boolean).join(' · '),
    paragraph,
    image: p.image,
    details: [['Playlist', p.title], ...(L ? [['Language', L] as [string, string]] : []), ...(n ? [['Songs', String(n)] as [string, string]] : [])],
    faq,
    lists: n ? [{ heading: 'Songs', songs: p.songs.slice(0, 40).map(songRow) }] : [],
    links: [],
    crumbs,
    jsonLd: [ld, breadcrumbLd(crumbs), ...faqLd(faq)],
    og: { type: 'music.playlist', music: [] },
    language: p.language,
  };
}

/** "/song/<slug>-<id>" from a kind and a raw id (the slug comes from the name). */
export const entityPathFor = (kind: EntityKind, id: string, name: string): string => `/${kind}/${slugify(name)}-${id}`;

/** The "More <Language> music" links at the foot of an entity page. */
export function moreLanguageLinks(language: string | undefined): { label: string; hub: string; moods: Array<{ href: string; label: string }> } | null {
  if (!language || !(HUB_LANGUAGES as readonly string[]).includes(language)) return null;
  const L = langLabel(language);
  return { label: L, hub: `/${language}-songs/`, moods: MOOD_HUBS.map((m) => ({ href: `/${language}-${m.slug}-songs`, label: hubName(L, m, true) })) };
}
