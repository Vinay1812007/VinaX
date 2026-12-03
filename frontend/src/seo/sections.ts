/**
 * VinaX SEO — the song lists the site's own pages carry for crawlers (Top
 * Charts, Top Songs, Trending, New Releases and the language pages): built
 * songs only, worded like a chart ("Title — Singer · Film"), each list also
 * an ItemList.
 */
import { HUB_LANGUAGES, languageLabel } from '@/constants/languages';
import { ORIGIN } from './brand';
import type { SongInfo } from './growth';
import { esc, jsonForScript } from './text';

export interface ListRow extends SongInfo {
  /** The built page's path. */
  path: string;
}

/** The film or album a list row names after its singer: never the song itself. */
export function rowFrom(r: Pick<ListRow, 'album' | 'title'>): string {
  const album = String(r.album ?? '').replace(/\s*\(From\s+["“][^)]*\)/i, '').trim();
  const title = String(r.title ?? '').toLowerCase();
  if (!album || /\(From\s/i.test(r.title ?? '') || title === album.toLowerCase() || title.includes(album.toLowerCase())) return '';
  return album;
}

function songOl(rows: readonly ListRow[]): string {
  return `<ol>${rows
    .map((r) => {
      const from = rowFrom(r);
      return `<li><a href="${r.path}">${esc(r.title)}</a>${r.artist ? ` — ${esc(r.artist)}` : ''}${from ? ` · ${esc(from)}` : ''}</li>`;
    })
    .join('')}</ol>`;
}

function itemListLd(name: string, rows: readonly ListRow[]): string {
  return `<script type="application/ld+json">${jsonForScript({
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name,
    numberOfItems: rows.length,
    itemListElement: rows.map((r, i) => ({ '@type': 'ListItem', position: i + 1, name: r.title, url: `${ORIGIN}${r.path}` })),
  })}</script>`;
}

/** The sections by route ("/charts" → html). */
export function songSections(rows: readonly ListRow[], year = new Date().getFullYear()): Record<string, string> {
  const byPlays = [...rows].sort((a, b) => b.plays - a.plays);
  const langs = HUB_LANGUAGES.filter((l) => byPlays.some((r) => r.lang === l));
  const out: Record<string, string> = {};
  if (!byPlays.length) return out;
  const ofLang = (list: readonly ListRow[], l: string) => list.filter((r) => r.lang === l);
  const fresh = byPlays.filter((r) => r.year >= year - 1);
  const thisYear = byPlays.filter((r) => r.year >= year);
  const news = thisYear.length >= 10 ? thisYear : fresh;
  const newsWhen = news === thisYear ? `of ${year}` : `of ${year - 1} and ${year}`;
  const byLang = (list: readonly ListRow[], heading: (L: string) => string, n: number) =>
    langs
      .map((l) => [l, ofLang(list, l).slice(0, n)] as const)
      .filter(([, list]) => list.length >= 3)
      .map(([l, list]) => `<h2>${esc(heading(languageLabel(l)))}</h2>${songOl(list)}`)
      .join('');

  out['/charts'] =
    langs.map((l) => `<h2>Top 10 ${esc(languageLabel(l))} songs</h2>${songOl(ofLang(byPlays, l).slice(0, 10))}<p><a href="/${l}-songs/">More ${esc(languageLabel(l))} songs</a></p>`).join('') +
    itemListLd('Top Charts on VinaX', langs.flatMap((l) => ofLang(byPlays, l).slice(0, 10)));
  const top = byPlays.slice(0, 50);
  out['/top-songs'] = `<h2>The 50 most played songs right now</h2>${songOl(top)}${itemListLd('Top Songs on VinaX', top)}`;
  if (fresh.length) {
    const list = fresh.slice(0, 40);
    out['/trending'] = `<h2>Trending songs right now</h2>${songOl(list)}${byLang(fresh, (L) => `Trending ${L} songs`, 8)}${itemListLd('Trending Songs on VinaX', list)}`;
  }
  if (news.length) {
    const list = news.slice(0, 40);
    out['/new-releases'] = `<h2>New songs ${newsWhen}</h2>${songOl(list)}${byLang(news, (L) => `New ${L} songs`, 8)}${itemListLd(`New Songs ${newsWhen} on VinaX`, list)}`;
  }
  for (const l of langs) {
    const L = languageLabel(l);
    const list = ofLang(byPlays, l).slice(0, 30);
    const newL = ofLang(news, l).slice(0, 15);
    out[`/${l}-songs`] = `<h2>Top ${esc(L)} songs right now</h2>${songOl(list)}` + (newL.length >= 3 ? `<h2>New ${esc(L)} songs ${newsWhen}</h2>${songOl(newL)}` : '') + itemListLd(`${L} Songs on VinaX`, list);
  }
  return out;
}

/** Put a section into a static page, just before its browse bar. */
export function injectSection(html: string, section: string): string {
  const at = String(html).indexOf('<nav aria-label="Browse VinaX">');
  if (!section || at < 0) return html;
  return html.slice(0, at) + section + html.slice(at);
}
