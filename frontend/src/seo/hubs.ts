/**
 * VinaX SEO — the mood pages (/telugu-romantic-songs …): 12 languages × 6
 * moods, each a real page with the songs the catalogue returns for its
 * query, a CollectionPage with an ItemList, and links to its sister moods.
 */
import { MOOD_HUBS } from '@/constants/hubs';
import { HUB_LANGUAGES, languageLabel } from '@/constants/languages';
import { songPath } from '@/utils/slug';
import { IDS, ORIGIN } from './brand';
import type { SeoSong } from './catalog';
import { songRow, type SongRow } from './entities';
import type { Head } from './html';
import { songListHtml, withContent, withHead } from './html';
import { moodPageSeo, pageTitle, type PageSeo } from './pages';
import { esc } from './text';

export interface MoodPage {
  seo: PageSeo;
  language: string;
  mood: string;
  /** The catalogue query the page's songs come from. */
  query: string;
  songs: SongRow[];
  jsonLd: Array<Record<string, unknown>>;
}

/** Every mood page's path. */
export const MOOD_PATHS: readonly string[] = HUB_LANGUAGES.flatMap((l) => MOOD_HUBS.map((m) => `/${l}-${m.slug}-songs`));

/** The catalogue search that fills a mood page. */
export const moodQuery = (language: string, moodSlug: string): string => `${language} ${MOOD_HUBS.find((m) => m.slug === moodSlug)?.query ?? moodSlug}`;

export function moodPage(language: string, moodSlug: string, songs: readonly SeoSong[], year?: number): MoodPage | null {
  const seo = moodPageSeo(language, moodSlug, year);
  const mood = MOOD_HUBS.find((m) => m.slug === moodSlug);
  if (!seo || !mood) return null;
  const L = languageLabel(language);
  const url = `${ORIGIN}${seo.path}`;
  const rows = songs.slice(0, 30).map(songRow);
  const page: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    '@id': `${url}#page`,
    name: `${L} ${mood.label} Songs`,
    description: seo.description,
    url,
    isPartOf: { '@id': IDS.site },
    ...(songs.length
      ? {
          mainEntity: {
            '@type': 'ItemList',
            numberOfItems: Math.min(songs.length, 25),
            itemListElement: songs.slice(0, 25).map((s, i) => ({ '@type': 'ListItem', position: i + 1, name: s.title, url: `${ORIGIN}${songPath(s)}` })),
          },
        }
      : {}),
  };
  const crumbs = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${ORIGIN}/` },
      { '@type': 'ListItem', position: 2, name: `${L} Songs`, item: `${ORIGIN}/${language}-songs/` },
      { '@type': 'ListItem', position: 3, name: `${L} ${mood.label} Songs` },
    ],
  };
  return { seo, language, mood: moodSlug, query: moodQuery(language, moodSlug), songs: rows, jsonLd: [page, crumbs] };
}

/** The whole mood page from the shell. `hrefOf` says which songs have a page of their own. */
export function moodHtml(shell: string, p: MoodPage, hrefOf: (row: SongRow) => string | null): string {
  const L = languageLabel(p.language);
  const mood = MOOD_HUBS.find((m) => m.slug === p.mood)!;
  const head: Head = { title: pageTitle(p.seo), description: p.seo.description, url: `${ORIGIN}${p.seo.path}`, ogType: 'website', jsonLd: p.jsonLd };
  const siblings = MOOD_HUBS.filter((m) => m.slug !== p.mood).map((m) => `<a href="/${p.language}-${m.slug}-songs">${esc(L)} ${esc(m.label)} Songs</a>`).join(' · ');
  const content =
    `<main id="seo-content"><h1>${esc(p.seo.h1)}</h1>` +
    `<p>${esc(L)} ${esc(mood.label.toLowerCase())} songs — ${esc(mood.blurb)}. Stream them free on VinaX Music with no subscription, with synced lyrics and offline downloads in the Android app.</p>` +
    `<p>${esc(p.seo.more ?? '')}</p>` +
    (p.songs.length ? `<h2>Top ${esc(L)} ${esc(mood.label.toLowerCase())} songs</h2>${songListHtml(p.songs, hrefOf, 30)}` : '') +
    `<p>${siblings}</p>` +
    `<nav aria-label="VinaX"><a href="/${p.language}-songs/">${esc(L)} Songs</a> <a href="/">Home</a> <a href="/charts/">Top Charts</a> <a href="/moods/">Moods</a> <a href="/discover/">Discover</a></nav></main>`;
  return withContent(withHead(shell, head), content);
}
