/**
 * VinaX SEO — the site's own pages: Home, the browse pages, the language
 * pages, the mood pages and the information pages. One table gives each its
 * address, title, description, heading and the paragraph a crawler reads
 * before the app's own list fills in. The build writes these into the static
 * HTML and the app sets the same words when the page opens, so the tab, the
 * share card and the search result all agree.
 *
 * Wording follows how people search ("new telugu songs 2026", "top charts
 * hindi"). Titles
 * get " | VinaX Music" (" | VinaX" when there is no room; brand.ts
 * brandTitle) and stay within 70 characters;
 * descriptions stay within 50–160.
 */
import { MOOD_HUBS, hubName } from '@/constants/hubs';
import { HUB_LANGUAGES, languageLabel } from '@/constants/languages';
import { BRAND, IDS, ORIGIN, brandTitle } from './brand';
import { fitDesc, fitTitle, TITLE_MAX } from './text';

/** Room for a site page's title before " | VinaX Music" is added. */
const TITLE_ROOM = TITLE_MAX - ` | ${BRAND.name}`.length;

/** The year in India: the nightly build runs at 20:30 UTC, when a UTC clock still says last year on 1 January. */
export const yearInIndia = (now = Date.now()): number => new Date(now + 330 * 60_000).getUTCFullYear();
export const SEO_YEAR = yearInIndia();

export type PageKind = 'home' | 'collection' | 'about' | 'app' | 'info' | 'help';

export interface PageSeo {
  /** The route without a trailing slash ("/charts"); "/" for Home. */
  path: string;
  /** The <title> before the brand is added. */
  title: string;
  description: string;
  h1: string;
  /** A first paragraph (the description when missing). */
  intro?: string;
  /** A second paragraph, so a page whose list the app fills in still reads as a page. */
  more?: string;
  kind: PageKind;
  /** A page with no crawlable catalogue of its own (personal mixes, the live radio and video players): noindex,follow, not in the sitemap. */
  noindex?: boolean;
  /** Sitemap hints. */
  changefreq: 'daily' | 'weekly' | 'monthly' | 'yearly';
  priority: string;
}

const L3 = 'Hindi, Telugu & Tamil';

export const STATIC_PAGES: readonly PageSeo[] = [
  {
    path: '/',
    title: `${BRAND.fullName} - Listen to Telugu, Hindi & Tamil Songs Free`,
    description: `Listen to new and old Telugu, Hindi, Tamil and Punjabi songs online free on ${BRAND.fullName}: top charts, albums, artists, playlists, lyrics and radio.`,
    h1: `${BRAND.fullName}: free music streaming for India`,
    kind: 'home', changefreq: 'daily', priority: '1.0',
  },
  {
    path: '/discover',
    title: 'Discover Music by Language, Mood & Movie',
    description: 'Discover music on VinaX Music: charts, new releases, moods, languages, films, radio and podcasts, with ready-made mixes for every moment. Free, no subscription.',
    h1: 'Discover new music',
    more: 'Pick a language or a mood, see what is new this week, and open playlists and film soundtracks. Everything plays free once you sign in.',
    kind: 'collection', changefreq: 'daily', priority: '0.8',
  },
  {
    path: '/charts',
    title: `Top Charts - Top 10 Songs in Hindi, Telugu, Tamil & More`,
    description: `Top Charts on VinaX Music: the top 10 songs in Hindi, Telugu, Tamil, Punjabi, Kannada, Malayalam and more, updated daily. Listen to the most played songs free.`,
    h1: 'Top Charts',
    more: 'Each chart lists the ten most played songs in its language right now and opens on VinaX, where every song page names the singers, the film and the music director.',
    kind: 'collection', changefreq: 'daily', priority: '0.9',
  },
  {
    path: '/top-songs',
    title: `Top Songs ${SEO_YEAR} - Most Played ${L3} Songs`,
    description: `The top songs of ${SEO_YEAR}: the most played Hindi, Telugu, Tamil, Punjabi and other songs on VinaX Music right now. Listen to the top hits online free.`,
    h1: `Top Songs ${SEO_YEAR}`,
    more: 'The list follows what people play most on VinaX this week, across every language, and each song opens with its singers, film and lyrics.',
    kind: 'collection', changefreq: 'daily', priority: '0.9',
  },
  {
    path: '/trending',
    title: `Trending Songs ${SEO_YEAR} - ${L3} Hits`,
    description: 'Trending songs right now: the Hindi, Telugu, Tamil, Punjabi and other hits everyone is playing this week. Listen to trending songs online free on VinaX Music.',
    h1: 'Trending Songs',
    more: 'The list follows what people play most, so it changes through the week. Each song opens with its singers, film, music director and lyrics.',
    kind: 'collection', changefreq: 'daily', priority: '0.9',
  },
  {
    path: '/new-releases',
    title: `New Songs ${SEO_YEAR} - Latest ${L3} Songs`,
    description: `Listen to new songs of ${SEO_YEAR} online: the latest Hindi, Telugu, Tamil, Punjabi and other film songs and albums as they release. Stream free on VinaX Music.`,
    h1: `New Songs ${SEO_YEAR}`,
    more: 'New albums and new songs are listed separately, so you can go straight to what came out most recently. Every song page names its film, singers and music director.',
    kind: 'collection', changefreq: 'daily', priority: '0.8',
  },
  {
    path: '/most-searched',
    title: 'Most Searched Songs - What India Is Looking For',
    description: 'The songs and searches people look for most on VinaX Music, across Telugu, Hindi, Tamil and more. Find what everyone is hunting for and stream it free.',
    h1: 'Most Searched Songs',
    more: 'The list is built from VinaX searches and refreshes through the day. Tap a song to play it, or open its page for the singers and the film.',
    kind: 'collection', changefreq: 'daily', priority: '0.8',
  },
  {
    path: '/moods',
    title: 'Songs by Mood - Romantic, Sad, Party, Devotional',
    description: 'Music for every moment: romantic, sad, party, devotional, melody and workout songs in Telugu, Hindi, Tamil and 9 more languages. Stream free on VinaX Music.',
    h1: 'Music for every mood',
    more: 'Pick a mood and VinaX lines up songs for it. Romantic, sad, party, devotional, melody and workout songs each have their own page in 12 languages.',
    kind: 'collection', changefreq: 'weekly', priority: '0.7',
  },
  {
    path: '/movies',
    title: 'Movie Songs - Telugu, Hindi & Tamil Film Soundtracks',
    description: 'Film soundtracks and hit movie songs from Telugu, Hindi, Tamil and other Indian films, from this week’s releases to the classics. Stream free on VinaX Music.',
    h1: 'Movie soundtracks',
    more: 'Every soundtrack opens with its songs ready to play, and each song page names the singers, the music director and the lyricist.',
    kind: 'collection', changefreq: 'daily', priority: '0.8',
  },
  {
    path: '/languages',
    title: 'Music by Language - Hindi, Telugu, Tamil & 9 More',
    description: 'Browse music by language on VinaX Music: Hindi, Telugu, Tamil, English, Punjabi, Kannada, Malayalam, Bengali, Marathi, Bhojpuri, Gujarati and Urdu songs, free.',
    h1: 'Browse by language',
    more: 'Every language has its own page with trending songs, new releases, top artists and a short guide to the music. Pin the languages you want more of.',
    kind: 'collection', changefreq: 'weekly', priority: '0.6',
  },
  {
    path: '/made-for-you',
    title: 'Made For You - Personal Mixes',
    description: 'Personal mixes built from your listening on VinaX Music, worked out on your own device and synced only with your account. Free, with no subscription.',
    h1: 'Made for you',
    more: 'Your mixes build up as you listen. They are made from what you play, on your own device, and follow you to every device you sign in on.',
    noindex: true,
    kind: 'collection', changefreq: 'daily', priority: '0.6',
  },
  {
    path: '/top-playlists',
    title: 'Top Playlists - Love Songs, Party, Devotional, 90s Hits',
    description: 'The most played playlists on VinaX Music by language and mood: love songs, party, devotional, 90s hits and more. Every playlist opens ready to play, free.',
    h1: 'Top Playlists',
    more: 'Each playlist opens with its full song list, ready to play or save to your library.',
    kind: 'collection', changefreq: 'daily', priority: '0.7',
  },
  {
    path: '/top-artists',
    title: 'Top Artists - Most Played Singers & Composers',
    description: 'The artists people play most on VinaX Music right now, across Indian languages, with their top songs and albums. Stream every artist free.',
    h1: 'Top Artists',
    more: 'Open an artist’s page for their top songs, albums and similar artists.',
    kind: 'collection', changefreq: 'daily', priority: '0.7',
  },
  {
    path: '/podcasts',
    title: 'Podcasts in Hindi, Telugu, Tamil & English',
    description: 'Shows and conversations in Hindi, Telugu, Tamil, English and more: listen to podcasts free on VinaX Music, every episode a tap away.',
    h1: 'Podcasts',
    more: 'Conversations, stories and shows, every episode a tap away. You can also search for a show by name.',
    noindex: true,
    kind: 'collection', changefreq: 'weekly', priority: '0.6',
  },
  {
    path: '/radio',
    title: 'Radio - Endless Music by Language and Mood',
    description: 'Endless radio from a song, an artist or a mood: Telugu, Hindi, Tamil, Punjabi and more. Start a station and the music keeps going. Free on VinaX Music.',
    h1: 'Radio',
    more: 'Start a station and the music keeps going until you stop it, led by the language of the song you began with.',
    noindex: true,
    kind: 'collection', changefreq: 'weekly', priority: '0.7',
  },
  {
    path: '/videos',
    title: 'Music Videos - Indian Film & Independent Videos',
    description: 'Watch music videos from Indian films and independent artists in your languages, free on VinaX Music, with no subscription.',
    h1: 'Music Videos',
    more: 'Music videos in your languages. Tap one to watch it in Flow, free and with no subscription.',
    noindex: true,
    kind: 'collection', changefreq: 'weekly', priority: '0.6',
  },
  {
    path: '/daily',
    title: 'Guess the Song - Daily Telugu, Hindi & Tamil Puzzle',
    description: 'Guess today’s song from its first seconds. A free daily music puzzle in Telugu, Hindi, Tamil, Kannada and Malayalam: six tries, the same song for everyone.',
    h1: 'Daily Puzzle: guess the song',
    more: 'You hear two seconds first, and a little more after every miss. A new song comes at midnight India time. No sign-in needed.',
    kind: 'info', changefreq: 'daily', priority: '0.7',
  },
  {
    path: '/about',
    title: `About ${BRAND.fullName} - Free Music App for India`,
    description: `${BRAND.fullName} (Vinax) is a free music streaming app for India, on the web and Android: 12 languages, charts, lyrics and radio, with no subscription.`,
    h1: `About ${BRAND.fullName}`,
    kind: 'about', changefreq: 'monthly', priority: '0.6',
  },
  {
    path: '/download',
    title: `${BRAND.fullName} App for Android - Free Download`,
    description: `Download the ${BRAND.fullName} app for Android: free music streaming in 12 Indian languages with background playback and offline downloads. No subscription.`,
    h1: `Get ${BRAND.fullName} for Android`,
    more: 'The Android app adds background playback and offline downloads, and signs in with the same account as the website (Google, or email and password).',
    kind: 'app', changefreq: 'weekly', priority: '0.9',
  },
  {
    path: '/together',
    title: 'Listen Together - Play Songs in Sync with Friends',
    description: 'Listen to the same song at the same second with friends on VinaX Music: open a private or public room, share a code, chat, send photos and party. Free.',
    h1: 'Listen Together',
    more: 'Start a room and share its code, link or QR. Every phone plays the same second of the same song, everyone can add songs to one queue, and the room has a chat, reactions and party effects. A private room opens only with its code; a public room is listed for anyone to join. It works in the browser and in the Android app.',
    kind: 'app', changefreq: 'monthly', priority: '0.7',
  },
  {
    path: '/help',
    title: 'Help & FAQ - How to Use VinaX Music',
    description: 'How to use VinaX Music: guides for playing, searching, lyrics, radio, Listen Together and the Android app, answers to common questions, and how to reach us.',
    h1: 'Help & Feedback',
    kind: 'help', changefreq: 'monthly', priority: '0.4',
  },
  {
    path: '/privacy',
    title: 'Privacy Policy',
    description: 'What VinaX Music stores with your account, what stays on your device, what is shared, and how to export or delete everything. Plain words, no legal maze.',
    h1: 'Privacy',
    kind: 'info', changefreq: 'yearly', priority: '0.3',
  },
  {
    path: '/terms',
    title: 'Terms of Use',
    description: 'The VinaX Music terms of use in plain language: music comes from third-party catalogues, no DRM circumvention, and what you agree to when you sign in.',
    h1: 'Terms of Use',
    kind: 'info', changefreq: 'yearly', priority: '0.3',
  },
  {
    path: '/contact',
    title: 'Contact VinaX Music - Support & Takedowns',
    description: 'Contact VinaX Music for support, bug reports and feedback, or send a rights or takedown request. One email address for everything, answered by a person.',
    h1: 'Contact & Takedowns',
    kind: 'info', changefreq: 'monthly', priority: '0.3',
  },
  {
    path: '/dmca',
    title: 'Copyright & Takedowns',
    description: 'How VinaX Music credits artists and labels, where its music comes from, and how rights holders can have content removed quickly.',
    h1: 'Copyright and takedowns',
    kind: 'info', changefreq: 'yearly', priority: '0.3',
  },
];

/** The language page: "/telugu-songs". */
export function languagePageSeo(language: string, year = SEO_YEAR): PageSeo {
  const L = languageLabel(language);
  return {
    path: `/${language}-songs`,
    title: fitTitle([`${L} Songs ${year} - New & Top ${L} Hits Online`, `${L} Songs ${year} - New & Top Hits`], TITLE_ROOM),
    description: fitDesc([
      `Listen to ${L} songs online: new ${L} songs of ${year}, the top ${L} hits and evergreen favourites.`,
      `Stream ${L} music free on VinaX Music, with no subscription.`,
    ]),
    h1: `${L} Songs`,
    more: `Trending ${L} songs, new releases, top artists, albums and a short guide to ${L} music. By mood: ${MOOD_HUBS.map((m) => hubName(L, m, true)).join(', ')}.`,
    kind: 'collection', changefreq: 'daily', priority: '0.8',
  };
}

/** The mood page: "/telugu-romantic-songs". */
export function moodPageSeo(language: string, moodSlug: string, year = SEO_YEAR): PageSeo | null {
  const mood = MOOD_HUBS.find((m) => m.slug === moodSlug);
  if (!mood || !(HUB_LANGUAGES as readonly string[]).includes(language)) return null;
  const L = languageLabel(language);
  const M = mood.label;
  return {
    path: `/${language}-${mood.slug}-songs`,
    title: mood.era ? fitTitle([`${hubName(L, mood)} - Best ${M} ${L} Hits Online`, `${hubName(L, mood)} - Best ${M} Hits`], TITLE_ROOM) : fitTitle([`${L} ${M} Songs ${year} - Best ${L} ${M} Hits`, `${L} ${M} Songs ${year} - Best ${M} Hits`, `${L} ${M} Songs ${year}`], TITLE_ROOM),
    description: fitDesc([`Listen to the best ${hubName(L, mood, true)}${mood.era ? '' : ` of ${year}`} online: ${mood.blurb}.`, 'Stream them free on VinaX Music, with no subscription.'], 1),
    h1: hubName(L, mood),
    more: `Tap any song to play it and VinaX keeps the music going with the songs that follow from it, in ${L} first. The ${L} songs page adds trending songs, new releases and top artists.`,
    kind: 'collection', changefreq: 'weekly', priority: '0.7',
  };
}

/** Every language page. */
export const LANGUAGE_PAGES: readonly PageSeo[] = HUB_LANGUAGES.map((l) => languagePageSeo(l));

/** Every mood page: 12 languages × the kinds in constants/hubs.ts. */
export const MOOD_PAGES: readonly PageSeo[] = HUB_LANGUAGES.flatMap((l) => MOOD_HUBS.map((m) => moodPageSeo(l, m.slug)!));

/** The page record for a route, static, language or mood; null for anything else. */
export function pageSeo(path: string): PageSeo | null {
  const p = path.replace(/\/+$/, '') || '/';
  return STATIC_PAGES.find((r) => r.path === p) ?? LANGUAGE_PAGES.find((r) => r.path === p) ?? MOOD_PAGES.find((r) => r.path === p) ?? null;
}

/** /telugu-romantic-songs → { language, mood } when it names a real mood page. */
export function matchMoodPage(path: string): { language: string; mood: string } | null {
  const m = /^\/([a-z]+)-([a-z0-9]+)-songs\/?$/.exec(path);
  if (!m) return null;
  if (!(HUB_LANGUAGES as readonly string[]).includes(m[1]) || !MOOD_HUBS.some((x) => x.slug === m[2])) return null;
  return { language: m[1], mood: m[2] };
}

/** /telugu-songs → "telugu"; anything else → null. */
export function matchLanguagePage(path: string): string | null {
  const m = /^\/([a-z]+)-songs\/?$/.exec(path);
  return m && (HUB_LANGUAGES as readonly string[]).includes(m[1]) ? m[1] : null;
}

/** The public URL of a site page: the trailing-slash form the host serves with a 200. */
export const pageUrl = (path: string): string => (path === '/' ? `${ORIGIN}/` : `${ORIGIN}${path}/`);

/** Hub pages are flat files (/telugu-romantic-songs), the same as entity pages. */
export const moodPageUrl = (path: string): string => `${ORIGIN}${path}`;

/** The <title> of a site page, with the brand. */
export const pageTitle = (p: PageSeo): string => brandTitle(p.title);

/** JSON-LD for a site page: a CollectionPage, the AboutPage, or nothing (the brand graph is on Home). */
export function pageJsonLd(p: PageSeo): Record<string, unknown> | null {
  const url = p.kind === 'collection' && matchMoodPage(p.path) ? moodPageUrl(p.path) : pageUrl(p.path);
  switch (p.kind) {
    case 'collection':
      return { '@context': 'https://schema.org', '@type': 'CollectionPage', '@id': `${url}#page`, name: p.h1, description: p.description, url, isPartOf: { '@id': IDS.site } };
    case 'about':
      return { '@context': 'https://schema.org', '@type': 'AboutPage', '@id': `${url}#page`, name: p.h1, description: p.description, url, mainEntity: { '@id': IDS.org }, isPartOf: { '@id': IDS.site } };
    case 'app':
      return { '@context': 'https://schema.org', '@type': 'WebPage', '@id': `${url}#page`, name: p.h1, description: p.description, url, mainEntity: { '@id': IDS.app }, isPartOf: { '@id': IDS.site } };
    case 'help':
      return { '@context': 'https://schema.org', '@type': 'WebPage', '@id': `${url}#page`, name: p.h1, description: p.description, url, isPartOf: { '@id': IDS.site } };
    default:
      return { '@context': 'https://schema.org', '@type': 'WebPage', '@id': `${url}#page`, name: p.h1, description: p.description, url, isPartOf: { '@id': IDS.site }, publisher: { '@id': IDS.org } };
  }
}

/** The browse bar every static page carries, so a crawler reaches the whole public site from any page. */
export const NAV_LINKS: ReadonlyArray<readonly [path: string, label: string]> = [
  ['/', 'Home'], ['/discover', 'Discover'], ['/charts', 'Top Charts'], ['/top-songs', 'Top Songs'], ['/trending', 'Trending'],
  ['/new-releases', 'New Releases'], ['/most-searched', 'Most Searched'], ['/moods', 'Moods'], ['/movies', 'Movies'], ['/languages', 'Languages'],
  ['/telugu-songs', 'Telugu Songs'], ['/hindi-songs', 'Hindi Songs'], ['/tamil-songs', 'Tamil Songs'],
  ['/top-playlists', 'Top Playlists'], ['/top-artists', 'Top Artists'], ['/podcasts', 'Podcasts'], ['/daily', 'Daily Puzzle'], ['/together', 'Listen Together'], ['/radio', 'Radio'], ['/videos', 'Videos'],
  ['/songs', 'Songs A–Z'], ['/albums', 'Albums A–Z'], ['/artists', 'Artists A–Z'], ['/collections', 'Collections'],
  ['/download', 'Get the app'], ['/about', 'About'], ['/help', 'Help'], ['/privacy', 'Privacy'], ['/terms', 'Terms'], ['/contact', 'Contact'],
];

