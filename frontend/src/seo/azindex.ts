/**
 * VinaX SEO — A–Z browse pages, like Spotify's and Gaana's "songs starting
 * with A": /songs/, /albums/, /artists/ and one page per letter
 * (/songs/a … /songs/z, /songs/0-9), split into /songs/a-2, /songs/a-3 … when
 * a letter has more than AZ_PAGE_SIZE pages. Every built song, album and
 * artist page is linked from exactly one of them, so a crawler reaches each
 * page within three clicks of Home instead of only through the sitemap.
 */
import { brandedTitles, brandTitle, IDS, ORIGIN } from './brand';
import type { Head } from './html';
import { navHtml, withContent, withHead } from './html';
import { esc, fitDesc, fitTitle, plain } from './text';

export type AzKind = 'songs' | 'albums' | 'artists';

export const AZ_KINDS: readonly AzKind[] = ['songs', 'albums', 'artists'];

/** The letters, in order; "0-9" holds digits and every name that does not start with a Latin letter. */
export const AZ_LETTERS: readonly string[] = [...'abcdefghijklmnopqrstuvwxyz'.split(''), '0-9'];

/** Links on one letter page before it splits into numbered pages. */
export const AZ_PAGE_SIZE = 500;

/** Files the A–Z set may take, held back from the entity pages' room. */
export const AZ_FILE_RESERVE = 160;

export interface AzEntry {
  /** The built page's path ("/song/raavana-dG7VkQKS"). */
  path: string;
  name: string;
  /** "Divya Kumar · Jai Lava Kusa · Telugu · 2017". */
  note?: string;
  /** What the page says it is: "Song", "Movie soundtrack", "Album", "Artist", "Playlist". */
  tag?: string;
}

const KIND_OF: Record<string, AzKind> = { song: 'songs', album: 'albums', artist: 'artists' };
const LABEL: Record<AzKind, { one: string; many: string; Many: string }> = {
  songs: { one: 'song', many: 'songs', Many: 'Songs' },
  albums: { one: 'album', many: 'albums and movies', Many: 'Albums' },
  artists: { one: 'artist', many: 'artists and singers', Many: 'Artists' },
};

/** The A–Z kind an entity path belongs to ("/song/x-1" → "songs"); playlists have none. */
export const azKindOf = (path: string): AzKind | null => KIND_OF[/^\/([a-z]+)\//.exec(path)?.[1] ?? ''] ?? null;

/** The letter a name files under. */
export function azLetter(name: string): string {
  const c = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/^[^\p{L}\p{N}]+/u, '')
    .charAt(0)
    .toLowerCase();
  return c >= 'a' && c <= 'z' ? c : '0-9';
}

/** The path of a letter page: "/songs/a", then "/songs/a-2" … */
export const azPath = (kind: AzKind, letter: string, page = 1): string => (page <= 1 ? `/${kind}/${letter}` : `/${kind}/${letter}-${page}`);

/** The index page's path, trailing-slash form ("/songs/"). */
export const azIndexPath = (kind: AzKind): string => `/${kind}/`;

/** Entries sorted and grouped: kind → letter → pages of entries. */
export function azGroups(entries: readonly AzEntry[]): Map<AzKind, Map<string, AzEntry[][]>> {
  const out = new Map<AzKind, Map<string, AzEntry[][]>>();
  const seen = new Set<string>();
  const byLetter = new Map<AzKind, Map<string, AzEntry[]>>();
  for (const e of entries) {
    const kind = azKindOf(e.path);
    if (!kind || !e.name || seen.has(e.path)) continue;
    seen.add(e.path);
    const m = byLetter.get(kind) ?? new Map<string, AzEntry[]>();
    byLetter.set(kind, m);
    const l = azLetter(e.name);
    m.set(l, [...(m.get(l) ?? []), e]);
  }
  for (const kind of AZ_KINDS) {
    const letters = new Map<string, AzEntry[][]>();
    for (const l of AZ_LETTERS) {
      const list = [...(byLetter.get(kind)?.get(l) ?? [])].sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }) || a.path.localeCompare(b.path));
      if (!list.length) continue;
      const pages: AzEntry[][] = [];
      for (let i = 0; i < list.length; i += AZ_PAGE_SIZE) pages.push(list.slice(i, i + AZ_PAGE_SIZE));
      letters.set(l, pages);
    }
    out.set(kind, letters);
  }
  return out;
}

/** Every A–Z path the groups produce: the three index pages and each letter page. */
export function azPaths(groups: Map<AzKind, Map<string, AzEntry[][]>>): string[] {
  const out: string[] = [];
  for (const [kind, letters] of groups) {
    if (!letters.size) continue;
    out.push(azIndexPath(kind));
    for (const [l, pages] of letters) pages.forEach((_, i) => out.push(azPath(kind, l, i + 1)));
  }
  return out;
}

/** The public URL of an A–Z page (index pages keep their slash). */
export const azUrl = (path: string): string => `${ORIGIN}${path}`;

const letterLabel = (l: string): string => (l === '0-9' ? '0–9' : l.toUpperCase());

/** The A–Z bar: every letter that has a page, linked. */
function lettersBar(kind: AzKind, letters: ReadonlyMap<string, unknown>, current?: string): string {
  return `<p class="vx-az-letters">${AZ_LETTERS.filter((l) => letters.has(l))
    .map((l) => (l === current ? `<strong>${letterLabel(l)}</strong>` : `<a href="${azPath(kind, l)}">${letterLabel(l)}</a>`))
    .join(' · ')}</p>`;
}

const kindsBar = (): string => `<p class="vx-az-kinds">Browse A–Z: ${AZ_KINDS.map((k) => `<a href="${azIndexPath(k)}">${LABEL[k].Many}</a>`).join(' · ')}</p>`;

function crumbsLd(items: Array<[string, string?]>): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, ...(item ? { item } : {}) })),
  };
}

export interface AzPageSeo {
  path: string;
  title: string;
  description: string;
  h1: string;
}

/** The words of an index page ("/songs/"). */
export function azIndexSeo(kind: AzKind, total: number): AzPageSeo {
  const L = LABEL[kind];
  return {
    path: azIndexPath(kind),
    title: brandTitle(`${L.Many} A to Z - Browse Telugu, Hindi & Tamil ${L.Many}`),
    description: fitDesc([`Browse ${total ? `${total.toLocaleString('en-IN')} ` : ''}${L.many} on VinaX Music from A to Z: Telugu, Hindi, Tamil, Punjabi and more.`, 'Every one opens free, with no subscription.']),
    h1: `${L.Many} A to Z`,
  };
}

/** The words of a letter page ("/songs/a", "/songs/a-2"). */
export function azLetterSeo(kind: AzKind, letter: string, page: number, pages: number, sample: readonly AzEntry[]): AzPageSeo {
  const L = LABEL[kind];
  const X = letterLabel(letter);
  const part = pages > 1 ? ` (Page ${page} of ${pages})` : '';
  const head = `${L.Many} Starting with ${X}`;
  const names = sample.slice(0, 3).map((e) => plain(e.name));
  return {
    path: azPath(kind, letter, page),
    title: fitTitle(brandedTitles([`${head} - Telugu, Hindi & Tamil ${L.Many}${part}`, `${head}${part}`])),
    description: fitDesc(
      [
        `${L.Many} starting with ${X} on VinaX Music${part.toLowerCase()}: ${names.length ? `${names.join(', ')} and more` : 'Telugu, Hindi, Tamil and more'}.`,
        `Listen to every ${L.one} free online, with no subscription.`,
      ],
      1,
    ),
    h1: `${head}${part}`,
  };
}

/** A whole index page from the shell. */
export function azIndexHtml(shell: string, kind: AzKind, letters: ReadonlyMap<string, AzEntry[][]>): string {
  const total = [...letters.values()].reduce((n, pages) => n + pages.reduce((m, p) => m + p.length, 0), 0);
  const seo = azIndexSeo(kind, total);
  const url = azUrl(seo.path);
  const L = LABEL[kind];
  const lists = AZ_LETTERS.filter((l) => letters.has(l))
    .map((l) => {
      const first = letters.get(l)![0].slice(0, 8);
      const n = letters.get(l)!.reduce((m, p) => m + p.length, 0);
      return `<h2><a href="${azPath(kind, l)}">${L.Many} starting with ${letterLabel(l)}</a></h2><p>${first.map((e) => `<a href="${esc(e.path)}">${esc(e.name)}</a>`).join(' · ')}${n > first.length ? ` · <a href="${azPath(kind, l)}">all ${n} ${L.many}</a>` : ''}</p>`;
    })
    .join('');
  const ld = [
    { '@context': 'https://schema.org', '@type': 'CollectionPage', '@id': `${url}#page`, name: seo.h1, description: seo.description, url, isPartOf: { '@id': IDS.site } },
    crumbsLd([['Home', `${ORIGIN}/`], [seo.h1]]),
  ];
  const head: Head = { title: seo.title, description: seo.description, url, ogType: 'website', jsonLd: ld };
  const content =
    `<main id="seo-content"><h1>${esc(seo.h1)}</h1>` +
    `<p>${esc(seo.description)} Pick a letter to see every ${L.one} that starts with it; each opens with its singers, film, music director and lyrics.</p>` +
    lettersBar(kind, letters) +
    lists +
    kindsBar() +
    navHtml() +
    '</main>';
  return withContent(withHead(shell, head), content);
}

/** A whole letter page from the shell. */
export function azLetterHtml(shell: string, kind: AzKind, letter: string, page: number, pages: readonly AzEntry[][], letters: ReadonlyMap<string, unknown>): string {
  const list = pages[page - 1] ?? [];
  const seo = azLetterSeo(kind, letter, page, pages.length, list);
  const url = azUrl(seo.path);
  const L = LABEL[kind];
  const pager =
    pages.length > 1
      ? `<p>Pages: ${pages.map((_, i) => (i + 1 === page ? `<strong>${i + 1}</strong>` : `<a href="${azPath(kind, letter, i + 1)}">${i + 1}</a>`)).join(' · ')}</p>`
      : '';
  const ld = [
    {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      '@id': `${url}#page`,
      name: seo.h1,
      description: seo.description,
      url,
      isPartOf: { '@id': IDS.site },
      mainEntity: {
        '@type': 'ItemList',
        numberOfItems: list.length,
        itemListElement: list.slice(0, 100).map((e, i) => ({ '@type': 'ListItem', position: i + 1, name: e.name, url: `${ORIGIN}${e.path}` })),
      },
    },
    crumbsLd([['Home', `${ORIGIN}/`], [`${L.Many} A to Z`, azUrl(azIndexPath(kind))], [seo.h1]]),
  ];
  const head: Head = { title: seo.title, description: seo.description, url, ogType: 'website', jsonLd: ld };
  const content =
    `<main id="seo-content"><h1>${esc(seo.h1)}</h1>` +
    `<p>${esc(seo.description)} <a href="${azIndexPath(kind)}">All ${L.many} A to Z</a>.</p>` +
    lettersBar(kind, letters, letter) +
    pager +
    `<ol>${list.map((e) => `<li><a href="${esc(e.path)}">${esc(e.name)}</a>${e.note ? ` — ${esc(e.note)}` : ''}</li>`).join('')}</ol>` +
    pager +
    kindsBar() +
    navHtml() +
    '</main>';
  return withContent(withHead(shell, head), content);
}

/** What an A–Z row says about a built page, read from its HTML: the heading and the grey line under it. */
export function azEntryFromHtml(path: string, html: string): AzEntry | null {
  const at = html.indexOf('id="seo-content"');
  if (at < 0) return null;
  const body = html.slice(at, at + 4000);
  const h1 = /<h1[^>]*>([\s\S]*?)<\/h1>\s*<p>([\s\S]*?)<\/p>/.exec(body);
  if (!h1) return null;
  const decode = (s: string) => s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
  const name = decode(h1[1]);
  // The grey line starts with the kind ("Song · …", "Movie soundtrack · …", "Artist · …"): drop it.
  const parts = decode(h1[2]).split(' · ');
  const note = parts.slice(1).join(' · ');
  return name ? { path, name, ...(note ? { note } : {}), ...(parts[0] ? { tag: parts[0] } : {}) } : null;
}
