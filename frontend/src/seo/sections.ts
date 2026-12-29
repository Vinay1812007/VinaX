/**
 * VinaX SEO — the song lists the site's own pages carry for crawlers (Top
 * Charts, Top Songs, Trending, New Releases and the language pages): built
 * songs only, worded like a chart ("Title — Singer · Film"), each list also
 * an ItemList.
 */
import { HUB_LANGUAGES, languageLabel } from '@/constants/languages';
import { ORIGIN } from './brand';
import { SEO_YEAR } from './pages';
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
export function songSections(rows: readonly ListRow[], year = SEO_YEAR): Record<string, string> {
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

/** Put a section into a static page, just before its browse bar (or before `anchor` when the page has it). */
export function injectSection(html: string, section: string, anchor?: string): string {
  const atAnchor = anchor ? String(html).indexOf(anchor) : -1;
  const at = atAnchor >= 0 ? atAnchor : String(html).indexOf('<nav aria-label="Browse VinaX">');
  if (!section || at < 0) return html;
  return html.slice(0, at) + section + html.slice(at);
}

/** A built page as the browse lists see it (azindex.ts AzEntry). */
export interface BrowseEntry {
  path: string;
  name: string;
  note?: string;
  tag?: string;
}

const entryOl = (rows: readonly BrowseEntry[]): string =>
  `<ol>${rows.map((r) => `<li><a href="${esc(r.path)}">${esc(r.name)}</a>${r.note ? ` — ${esc(r.note)}` : ''}</li>`).join('')}</ol>`;

function entryListLd(name: string, rows: readonly BrowseEntry[]): string {
  return `<script type="application/ld+json">${jsonForScript({
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name,
    numberOfItems: rows.length,
    itemListElement: rows.map((r, i) => ({ '@type': 'ListItem', position: i + 1, name: r.name, url: `${ORIGIN}${r.path}` })),
  })}</script>`;
}

const AZ_LINKS = '<h2>Browse A to Z</h2><p><a href="/songs/">Songs A–Z</a> · <a href="/albums/">Albums and movies A–Z</a> · <a href="/artists/">Artists A–Z</a></p>';

/**
 * The lists the other browse pages and Home carry, from the pages this build
 * has: the most linked songs, albums, films, artists and playlists (how many
 * built pages link to a page stands in for how popular it is), and the
 * charts' songs for Home. Every link is to a built page.
 */
export function browseSections(entries: readonly BrowseEntry[], rank: (path: string) => number, rows: readonly ListRow[], year = SEO_YEAR): Record<string, string> {
  // Songs on the day's charts rank by plays, ahead of the rest; then by inbound links.
  const plays = new Map(rows.map((r) => [r.path, r.plays] as const));
  const top = (kind: string, n: number, keep: (e: BrowseEntry) => boolean = () => true): BrowseEntry[] =>
    diverse(
      entries
        .filter((e) => e.path.startsWith(`/${kind}/`) && keep(e))
        .map((e, i) => [e, plays.get(e.path) ?? -1, rank(e.path), i] as const)
        .sort((a, b) => b[1] - a[1] || b[2] - a[2] || a[3] - b[3])
        .map(([e]) => e),
      n,
    );
  const songs = top('song', 40);
  const albums = top('album', 60, (e) => e.tag !== 'Movie soundtrack');
  const films = top('album', 60, (e) => e.tag === 'Movie soundtrack');
  const artists = top('artist', 60);
  const playlists = top('playlist', 40);
  const byPlays = [...rows].sort((a, b) => b.plays - a.plays);
  const fresh = byPlays.filter((r) => r.year >= year - 1);
  const out: Record<string, string> = {};
  const block = (heading: string, list: readonly BrowseEntry[], min = 3) => (list.length >= min ? `<h2>${esc(heading)}</h2>${entryOl(list)}${entryListLd(heading, list)}` : '');

  out['/most-searched'] = block('Songs people look for most', songs) + AZ_LINKS;
  out['/top-artists'] = block('Top artists on VinaX Music', artists) + AZ_LINKS;
  out['/top-playlists'] = block('Top playlists on VinaX Music', playlists) + block('Popular albums', albums.slice(0, 30)) + AZ_LINKS;
  out['/movies'] = block('Popular movie soundtracks', films) + block('Popular albums', albums.slice(0, 20)) + AZ_LINKS;
  out['/discover'] = block('Popular movie soundtracks', films.slice(0, 20)) + block('Popular artists', artists.slice(0, 20)) + block('Popular albums', albums.slice(0, 20)) + AZ_LINKS;
  const trending = (fresh.length >= 10 ? fresh : byPlays).slice(0, 30);
  const shown = new Set(trending.map((r) => r.path));
  const newest = byPlays.filter((r) => r.year >= year && !shown.has(r.path)).slice(0, 20);
  out['/'] =
    (trending.length ? `<h2>Trending now</h2>${songOl(trending)}${itemListLd('Trending now on VinaX Music', trending)}` : '') +
    (newest.length >= 5 ? `<h2>New releases of ${year}</h2>${songOl(newest)}` : '') +
    block('Top movie soundtracks', films.slice(0, 20)) +
    block('Top albums', albums.slice(0, 20)) +
    block('Top artists', artists.slice(0, 24)) +
    block('Top playlists', playlists.slice(0, 12)) +
    `<h2>Top charts by language</h2><p>${HUB_LANGUAGES.map((l) => `<a href="/${l}-songs/">${esc(languageLabel(l))} songs</a>`).join(' · ')} · <a href="/charts/">All top charts</a> · <a href="/new-releases/">New releases</a> · <a href="/trending/">Trending songs</a></p>` +
    AZ_LINKS;
  for (const k of Object.keys(out)) if (!/<a href="\/(song|album|artist|playlist)\//.test(out[k])) delete out[k];
  return out;
}

/**
 * The first `n` entries, at most two from one album or film and three by one
 * singer (read from the grey line "Singer · Album · Language · Year"), so one
 * big album whose tracks all link to each other cannot fill a list.
 */
export function diverse(list: readonly BrowseEntry[], n: number): BrowseEntry[] {
  const out: BrowseEntry[] = [];
  const seen = new Map<string, number>();
  const room = (key: string, max: number) => !key || (seen.get(key) ?? 0) < max;
  const take = (key: string) => key && seen.set(key, (seen.get(key) ?? 0) + 1);
  for (const e of list) {
    if (out.length >= n) break;
    const parts = (e.note ?? '').split(' · ');
    const song = e.path.startsWith('/song/');
    // No grey line (or no name in it): nothing to group by.
    const by = song && parts[0] ? `by:${parts[0]}` : '';
    const from = song && parts.length > 3 && parts[1] ? `from:${parts[1]}` : e.path.startsWith('/album/') && parts[0] && parts.length > 2 ? `by:${parts[0]}` : '';
    if (!room(from, 2) || !room(by, 3)) continue;
    take(from);
    take(by);
    out.push(e);
  }
  return out;
}

/** Links on a page to song, album, artist and playlist pages (what keeps a browse page from reading as empty). */
export const entityLinkCount = (html: string): number => (String(html).match(/<a href="\/(?:song|album|artist|playlist)\/[\w-]+"/g) ?? []).length;
