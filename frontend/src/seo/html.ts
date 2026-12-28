/**
 * VinaX SEO — HTML for a crawler, from the app shell (dist/index.html) and a
 * page model. One head (title, description, canonical, Open Graph, Twitter,
 * JSON-LD) and one body (`<main id="seo-content">`) for every kind of page:
 * the site's own pages (pages.ts), the song, album, artist and playlist
 * pages (entities.ts) and the mood pages (hubs.ts). The app shows the same
 * block to a signed-out visitor (services/seo/serverPage.ts) and replaces it
 * once it starts.
 */
import { BRAND, ORIGIN, brandGraph } from './brand';
import type { EntityPage, SongRow } from './entities';
import { moreLanguageLinks } from './entities';
import { NAV_LINKS, pageJsonLd, pageTitle, pageUrl, type PageSeo } from './pages';
import { clock, esc, jsonForScript } from './text';

export interface Head {
  title: string;
  description: string;
  /** The canonical URL, absolute. */
  url: string;
  ogType?: string;
  image?: string;
  /** Extra Open Graph pairs (music:duration …). */
  og?: Array<[string, string]>;
  jsonLd?: Array<Record<string, unknown>>;
  noindex?: boolean;
}

/** The <head> tags of a page, ready to go before `</head>`. */
export function headTags(h: Head): string {
  const img = h.image ?? BRAND.card;
  return (
    `<link rel="canonical" href="${esc(h.url)}"/>` +
    (h.noindex ? '<meta name="robots" content="noindex,follow"/>' : '<meta name="robots" content="index,follow,max-image-preview:large,max-snippet:-1"/>') +
    `<meta property="og:type" content="${esc(h.ogType ?? 'website')}"/>` +
    `<meta property="og:site_name" content="${esc(BRAND.fullName)}"/>` +
    `<meta property="og:locale" content="en_IN"/>` +
    `<meta property="og:title" content="${esc(h.title)}"/>` +
    `<meta property="og:description" content="${esc(h.description)}"/>` +
    `<meta property="og:url" content="${esc(h.url)}"/>` +
    `<meta property="og:image" content="${esc(img)}"/>` +
    (h.image ? '<meta property="og:image:width" content="500"/><meta property="og:image:height" content="500"/>' : '<meta property="og:image:width" content="1200"/><meta property="og:image:height" content="630"/>') +
    (h.og ?? []).map(([k, v]) => `<meta property="${esc(k)}" content="${esc(v)}"/>`).join('') +
    '<meta name="twitter:card" content="summary_large_image"/>' +
    `<meta name="twitter:title" content="${esc(h.title)}"/>` +
    `<meta name="twitter:description" content="${esc(h.description)}"/>` +
    `<meta name="twitter:image" content="${esc(img)}"/>` +
    (h.jsonLd?.length ? `<script type="application/ld+json">${jsonForScript(h.jsonLd.length === 1 ? h.jsonLd[0] : h.jsonLd)}</script>` : '')
  );
}

/**
 * The shell with the page's own head: the shell's site-wide title,
 * description, canonical, robots, Open Graph, Twitter and JSON-LD tags go
 * (crawlers and link previewers read the first tag they meet), then the
 * page's take their place.
 */
export function withHead(shell: string, h: Head): string {
  return shell
    .replace(/<title>[^<]*<\/title>/, `<title>${esc(h.title)}</title>`)
    .replace(/(<meta name="description" content=")[^"]*(")/, `$1${esc(h.description)}$2`)
    .replace(/<link rel="canonical" href="[^"]*"\s*\/?>\s*/g, '')
    .replace(/<meta name="robots" content="[^"]*"\s*\/?>\s*/g, '')
    .replace(/<meta property="(?:og|music|article|profile):[^"]*" content="[^"]*"\s*\/?>\s*/g, '')
    .replace(/<meta name="twitter:[^"]*" content="[^"]*"\s*\/?>\s*/g, '')
    .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>\s*/g, '')
    .replace('</head>', `${headTags(h)}</head>`);
}

/** Put the crawlable block into the shell: the slot of a plain shell, or the block an earlier render left. */
export function withContent(shell: string, content: string): string {
  if (shell.includes('<div id="seo-slot"></div>')) return shell.replace('<div id="seo-slot"></div>', content);
  return shell.replace(/<(div|main) id="seo-content">[\s\S]*?<\/\1>/, content);
}

/**
 * The brand line at the foot of every page: the name in each way people type
 * it ("VinaX Music", "VinaxMusic", the domain), so a search for any of them
 * finds words on the page and not only in the markup.
 */
export const BRAND_LINE = `<p>${esc(BRAND.name)} (VinaxMusic, also written Vinax or Vinax Music) · <a href="/">vinaxmusic.online</a> · free music streaming for India, on the web and on Android.</p>`;

/** The browse bar at the foot of every static page (the site's pages, trailing-slash form), then the brand line. */
export const navHtml = (): string =>
  `<nav aria-label="Browse VinaX">${NAV_LINKS.map(([p, l]) => `<a href="${p === '/' ? '/' : `${p}/`}">${esc(l)}</a>`).join(' ')}</nav>${BRAND_LINE}`;

/** Links inside rendered bodies to the site's pages take the trailing-slash form too. */
export function slashLinks(html: string, paths: ReadonlySet<string>): string {
  return html.replace(/href="(\/[A-Za-z][\w-]*)"/g, (m, p: string) => (paths.has(p) ? `href="${p}/"` : m));
}

/** An <ol> of songs: "Title — Singer · Film (3:12)", linked when the row has a path. */
export function songListHtml(rows: readonly SongRow[], hrefOf: (row: SongRow) => string | null, max = 40): string {
  if (!rows.length) return '';
  return `<ol>${rows
    .slice(0, max)
    .map((r) => {
      const href = hrefOf(r);
      return `<li>${href ? `<a href="${esc(href)}">${esc(r.title)}</a>` : esc(r.title)}${r.artist ? ` — ${esc(r.artist)}` : ''}${r.from ? ` · ${esc(r.from)}` : ''}${r.duration ? ` (${clock(r.duration)})` : ''}</li>`;
    })
    .join('')}</ol>`;
}

/** "Track details" style list. */
export const detailsHtml = (heading: string, rows: ReadonlyArray<[string, string]>): string =>
  rows.length ? `<h2>${esc(heading)}</h2><ul>${rows.map(([k, v]) => `<li><strong>${esc(k)}:</strong> ${esc(v)}</li>`).join('')}</ul>` : '';

/** Questions and answers as text (the FAQPage JSON-LD carries the same). */
export const faqHtml = (heading: string, faq: ReadonlyArray<[string, string]>): string =>
  faq.length ? `<h2>${esc(heading)}</h2>${faq.map(([q, a]) => `<h3>${esc(q)}</h3><p>${esc(a)}</p>`).join('')}` : '';

/** The links to a language's page and its mood pages. */
export function languageLinksHtml(language: string | undefined): string {
  const more = moreLanguageLinks(language);
  if (!more) return '';
  return `<h2>More ${esc(more.label)} music</h2><p><a href="${more.hub}">${esc(more.label)} songs</a>: trending, new releases, top artists and a guide to ${esc(more.label)} music. By mood: ${more.moods.map((m) => `<a href="${m.href}">${esc(m.label)}</a>`).join(' · ')}.</p>`;
}

const ENTITY_NAV = `<nav aria-label="VinaX"><a href="/">Home</a> <a href="/charts/">Top Charts</a> <a href="/trending/">Trending</a> <a href="/new-releases/">New Releases</a> <a href="/discover/">Discover</a> <a href="/telugu-songs/">Telugu Songs</a> <a href="/hindi-songs/">Hindi Songs</a> <a href="/tamil-songs/">Tamil Songs</a> <a href="/songs/">Songs A–Z</a> <a href="/albums/">Albums A–Z</a> <a href="/artists/">Artists A–Z</a> <a href="/collections/">Collections</a> <a href="/download/">Get the app</a></nav>${BRAND_LINE}`;

/** Where the build puts the "Trending now" block on an entity page (replaced on every build, so a kept page never carries a stale one). */
export const TRENDING_MARK = '<section id="seo-trending">';

/** The "Trending now" block every entity page carries: built songs only, so a new page is a few clicks from any other. */
export function trendingBlockHtml(rows: ReadonlyArray<{ path: string; title: string; artist?: string }>): string {
  if (!rows.length) return '';
  return `${TRENDING_MARK}<h2>Trending now on ${esc(BRAND.name)}</h2><ol>${rows.map((r) => `<li><a href="${esc(r.path)}">${esc(r.title)}</a>${r.artist ? ` — ${esc(r.artist)}` : ''}</li>`).join('')}</ol></section>`;
}

/** Put (or replace) the "Trending now" block on an entity page, before its nav; the page itself is left out of the list. */
export function withTrending(html: string, path: string, rows: ReadonlyArray<{ path: string; title: string; artist?: string }>): string {
  const clean = html.replace(/<section id="seo-trending">[\s\S]*?<\/section>/, '');
  const block = trendingBlockHtml(rows.filter((r) => r.path !== path).slice(0, 10));
  const at = clean.indexOf('<nav aria-label="VinaX">');
  if (!block || at < 0) return clean;
  return clean.slice(0, at) + block + clean.slice(at);
}

/** The visible breadcrumb trail ("Home › Telugu Songs › Jai Lava Kusa › Raavana"), from the same crumbs as the JSON-LD. */
export function crumbsHtml(crumbs: ReadonlyArray<{ name: string; item?: string }>): string {
  if (crumbs.length < 2) return '';
  return `<nav aria-label="Breadcrumb"><p>${crumbs.map((c) => (c.item ? `<a href="${esc(c.item.startsWith(ORIGIN) ? c.item.slice(ORIGIN.length) || '/' : c.item)}">${esc(c.name)}</a>` : esc(c.name))).join(' › ')}</p></nav>`;
}

/** The crawlable body of a song, album, artist or playlist page. */
export function entityBodyHtml(p: EntityPage, hrefOf: (row: SongRow) => string | null): string {
  const detailsHeading = p.kind === 'song' ? 'Track details' : p.kind === 'album' ? 'Album details' : p.kind === 'artist' ? 'Artist details' : 'Playlist details';
  const faqHeading = p.kind === 'song' ? `${p.h1} song FAQs` : p.kind === 'album' ? `${p.h1} songs FAQs` : `${p.h1} FAQs`;
  return (
    `<main id="seo-content"><h1>${esc(p.h1)}</h1><p>${esc(p.sub)}</p>${crumbsHtml(p.crumbs)}<p>${esc(p.paragraph)}</p>` +
    (p.links.length ? `<p>${p.links.map((l) => `<a href="${esc(l.href)}">${esc(l.label)}</a>`).join(' · ')}</p>` : '') +
    (p.image ? `<img src="${esc(p.image)}" alt="${esc(p.h1)}" width="300" height="300"/>` : '') +
    p.lists.map((l) => `<h2>${esc(l.heading)}</h2>${songListHtml(l.songs, hrefOf)}`).join('') +
    detailsHtml(detailsHeading, p.details) +
    faqHtml(faqHeading, p.faq) +
    languageLinksHtml(p.language) +
    ENTITY_NAV +
    '</main>'
  );
}

/** A whole entity page from the shell. */
export function entityHtml(shell: string, p: EntityPage, hrefOf: (row: SongRow) => string | null, opts: { noindex?: boolean } = {}): string {
  const head: Head = {
    title: p.title,
    description: p.description,
    url: `${ORIGIN}${p.path}`,
    ogType: p.og.type,
    image: p.image,
    og: p.og.music,
    jsonLd: p.jsonLd,
    noindex: opts.noindex,
  };
  return withContent(withHead(shell, head), entityBodyHtml(p, hrefOf));
}

/**
 * A whole site page from the shell. `body` is the page's own text (a
 * rendered React page, a help article, a song list); the heading and the
 * description lead it unless the body carries its own <h1>.
 */
export function staticHtml(shell: string, p: PageSeo, body: string, opts: { pathsWithSlash: ReadonlySet<string>; url?: string; extraLd?: Array<Record<string, unknown>> } ): string {
  const url = opts.url ?? pageUrl(p.path);
  const own = /<h1[\s>]/i.test(body);
  const intro = own ? '' : `<h1>${esc(p.h1)}</h1><p>${esc(p.intro ?? p.description)}</p>${p.more ? `<p>${esc(p.more)}</p>` : ''}`;
  const ld = [...(p.kind === 'home' ? [brandGraph()] : []), ...(pageJsonLd(p) ? [pageJsonLd(p)!] : []), ...(opts.extraLd ?? [])];
  const head: Head = { title: pageTitle(p), description: p.description, url, ogType: 'website', jsonLd: ld, noindex: p.noindex };
  const content = slashLinks(`<main id="seo-content">${intro}${body}${navHtml()}</main>`, opts.pathsWithSlash);
  return withContent(withHead(shell, head), content);
}

/**
 * The plain app shell for an address with no page of its own (an unbuilt
 * song, the sign-in pages): noindex, no canonical, no page text, so a
 * crawler never files it as a copy of Home. Listeners still get the app.
 */
export function shellOnly(shell: string, title: string = BRAND.name): string {
  return withContent(
    shell
      .replace(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`)
      .replace(/<link rel="canonical" href="[^"]*"\s*\/?>\s*/g, '')
      .replace(/<meta name="robots" content="[^"]*"\s*\/?>\s*/g, '')
      .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>\s*/g, '')
      .replace('</head>', '<meta name="robots" content="noindex"/></head>'),
    '<div id="seo-slot"></div>',
  );
}

const decodeAttr = (s: string): string => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');

/** "… | VinaX" → "… | VinaX Music" when it still fits in 70 characters. */
function rebrandTitle(escaped: string): string {
  if (!/ \| VinaX$/.test(escaped)) return escaped;
  return decodeAttr(escaped).length + ' Music'.length <= 70 ? `${escaped} Music` : escaped;
}

/** "… free on VinaX." → "… free on VinaX Music." when it still fits in 160 characters. */
function rebrandDesc(escaped: string): string {
  if (!/free on VinaX[.,]/.test(escaped) || decodeAttr(escaped).length + ' Music'.length > 160) return escaped;
  return escaped.replace(/free on VinaX([.,])/, 'free on VinaX Music$1');
}

/**
 * An entity page an earlier build wrote, brought up to today's wording
 * without fetching it again: the title and description name "VinaX Music"
 * where they have room, the copy says "free on VinaX Music", and the foot
 * carries today's nav and brand line. A page this build rendered passes
 * through unchanged.
 */
export function refreshEntityHtml(html: string): string {
  let out = html
    .replace(/<title>([^<]*)<\/title>/, (_m, t: string) => `<title>${rebrandTitle(t)}</title>`)
    .replace(/(<meta (?:property="og:title"|name="twitter:title") content=")([^"]*)(")/g, (_m, a: string, t: string, b: string) => `${a}${rebrandTitle(t)}${b}`)
    .replace(/(<meta (?:name="description"|property="og:description"|name="twitter:description") content=")([^"]*)(")/g, (_m, a: string, t: string, b: string) => `${a}${rebrandDesc(t)}${b}`);
  const at = out.indexOf('id="seo-content"');
  if (at >= 0) {
    const end = out.indexOf('</main>', at);
    if (end > at) {
      const body = out
        .slice(at, end)
        .replace(/free on VinaX(?! Music)/g, 'free on VinaX Music')
        .replace(/<nav aria-label="VinaX">[\s\S]*?<\/nav>(?:<p>VinaX Music \(VinaxMusic[\s\S]*?<\/p>)?/, ENTITY_NAV);
      out = out.slice(0, at) + body + out.slice(end);
    }
  }
  return out;
}
