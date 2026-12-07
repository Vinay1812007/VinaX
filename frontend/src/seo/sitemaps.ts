/**
 * VinaX SEO — the sitemaps, as static files the build writes:
 *
 *   sitemap.xml          the index
 *   sitemap-static.xml   the site's own pages and the language pages
 *   sitemap-hubs.xml     the 72 mood pages and the A–Z browse pages
 *   entity-pages.xml     the song, album, artist and playlist pages, each
 *                        with its cover art (Google's image extension)
 *
 * An entity page's lastmod is the day a build rendered it (true, so Google
 * can trust it); a page copied as it was keeps its old date and one copied
 * from the live site has none. Site pages carry none: "today" on every build
 * is a date Google learns to ignore. The index carries the build date.
 */
import { ORIGIN } from './brand';
import { MOOD_PATHS } from './hubs';
import { LANGUAGE_PAGES, STATIC_PAGES, pageUrl } from './pages';
import { xmlEsc } from './text';

export const INDEX_MAPS = ['sitemap-static.xml', 'sitemap-hubs.xml', 'entity-pages.xml'] as const;

const URLSET = '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">';

export function sitemapIndex(date = new Date()): string {
  const day = date.toISOString().slice(0, 10);
  return (
    '<?xml version="1.0" encoding="UTF-8"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
    INDEX_MAPS.map((m) => `<sitemap><loc>${ORIGIN}/${m}</loc><lastmod>${day}</lastmod></sitemap>`).join('') +
    '</sitemapindex>'
  );
}

export function staticSitemap(): string {
  const pages = [...STATIC_PAGES, ...LANGUAGE_PAGES].filter((p) => !p.noindex);
  return `${URLSET}${pages.map((p) => `<url><loc>${pageUrl(p.path)}</loc><changefreq>${p.changefreq}</changefreq><priority>${p.priority}</priority></url>`).join('')}</urlset>`;
}

/** The mood pages, then the A–Z pages the build wrote (paths as served: "/songs/", "/songs/a"). */
export function hubsSitemap(azPaths: readonly string[] = []): string {
  const rows: Array<[string, string]> = [...MOOD_PATHS.map((p) => [p, '0.7'] as [string, string]), ...azPaths.map((p) => [p, p.endsWith('/') ? '0.6' : '0.5'] as [string, string])];
  return `${URLSET}${rows.map(([p, pr]) => `<url><loc>${ORIGIN}${xmlEsc(p)}</loc><changefreq>weekly</changefreq><priority>${pr}</priority></url>`).join('')}</urlset>`;
}

/** The entity map: paths ("/song/x-1") and, when known, each page's render date (YYYY-MM-DD) and cover art. */
export function entitySitemap(paths: readonly string[], images: ReadonlyMap<string, string> = new Map(), lastmods: ReadonlyMap<string, string> = new Map()): string {
  return `${URLSET}${paths
    .map((p) => {
      const img = images.get(p);
      const day = lastmods.get(p);
      return `<url><loc>${ORIGIN}${xmlEsc(p)}</loc>${day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? `<lastmod>${day}</lastmod>` : ''}${img ? `<image:image><image:loc>${xmlEsc(img)}</image:loc></image:image>` : ''}</url>`;
    })
    .join('')}</urlset>`;
}

/** The <loc> paths of a sitemap on this site ("/song/x-1"), in order. */
export function sitemapPaths(xml: string): string[] {
  const out: string[] = [];
  for (const m of String(xml).matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)) {
    if (!m[1].startsWith(`${ORIGIN}/`)) continue;
    out.push(m[1].slice(ORIGIN.length));
  }
  return out;
}
