/**
 * VinaX SEO — one module for everything a search engine reads about VinaX.
 *
 *   brand.ts     who VinaX is: names, description, logo, the brand JSON-LD graph
 *   pages.ts     the site's own pages: titles, descriptions, headings, nav
 *   catalog.ts   the catalogue as the page builders see it, and how to read it
 *   entities.ts  song, album, artist and playlist page models and JSON-LD
 *   hubs.ts      the mood pages
 *   azindex.ts   the A–Z browse pages (/songs/a …)
 *   collections.ts  songs by year, decade, film year, singer, composer, lyricist, actor
 *   render.ts    one entity page from the catalogue (the build and the server)
 *   html.ts      the static HTML for a crawler, from the app shell
 *   sections.ts  the song lists the browse pages carry
 *   sitemaps.ts  the sitemaps
 *   llms.ts      /llms.txt
 *   growth.ts    how the set of entity pages grows night by night
 *   audit.ts     what a crawler reads from a page, and what is wrong with it
 *
 * The app's pages import the same builders, so the tab, the share card and
 * the search result always say the same thing; scripts/seo/build.mjs loads
 * this module to write the static pages. README.md (SEO and indexing).
 */
export * from './brand';
export * from './text';
export * from './pages';
export * from './catalog';
export * from './entities';
export * from './hubs';
export * from './azindex';
export * from './collections';
export * from './render';
export * from './html';
export * from './sections';
export * from './sitemaps';
export * from './llms';
export * from './growth';
export * from './audit';

export { slugify, songPath, albumPath, artistPath, playlistPath, extractSongId } from '@/utils/slug';
