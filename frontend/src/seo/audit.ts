/**
 * VinaX SEO — what a crawler reads from one page, and what is wrong with it.
 * The build runs it on every page it writes and fails on a problem, so a
 * thin or mis-tagged page can never ship; the console's Google Search page
 * runs the same checks on the live site (backend api/admin/seo.ts).
 */
import { DESC_MAX, DESC_MIN, TITLE_MAX, wordCount } from './text';

export interface PageAudit {
  path: string;
  title: string | null;
  description: string | null;
  canonical: string | null;
  h1: string | null;
  jsonLd: string[];
  words: number;
  ogImage: boolean;
  noindex: boolean;
  issues: string[];
}

const decode = (s: string): string => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();

/** Words a page needs before it counts as a page and not a stub. */
export const MIN_WORDS = 60;

export function auditHtml(path: string, html: string, origin: string): PageAudit {
  const title = /<title>([^<]*)<\/title>/i.exec(html)?.[1];
  const description = /<meta\s+name="description"\s+content="([^"]*)"/i.exec(html)?.[1];
  const canonicals = [...html.matchAll(/<link\s+rel="canonical"\s+href="([^"]*)"/gi)].map((m) => m[1]);
  const h1s = [...html.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/gi)].map((m) => m[1]);
  const jsonLd = new Set<string>();
  for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/gi)) {
    for (const t of m[1].matchAll(/"@type"\s*:\s*"([A-Za-z]+)"/g)) jsonLd.add(t[1]);
  }
  const at = html.search(/id="seo-content"/);
  const rest = at < 0 ? '' : html.slice(at);
  const stop = rest.search(/<\/main>/i);
  const seo = stop > 0 ? rest.slice(0, stop) : rest.slice(0, 30_000);
  const words = wordCount(seo);
  const noindex = /<meta\s+name="robots"\s+content="[^"]*noindex/i.test(html);
  const ogImage = /<meta\s+property="og:image"/i.test(html);
  const ogTitles = (html.match(/<meta property="og:title"/g) ?? []).length;
  const issues: string[] = [];
  const want = `${origin}${path === '/' ? '/' : path}`;
  const norm = (u: string): string => u.replace(/\/$/, '');
  if (!title) issues.push('no title');
  else if (decode(title).length > TITLE_MAX) issues.push(`title is ${decode(title).length} characters (keep under ${TITLE_MAX})`);
  if (!description) issues.push('no meta description');
  else if (decode(description).length < DESC_MIN || decode(description).length > DESC_MAX) issues.push(`description is ${decode(description).length} characters (${DESC_MIN}–${DESC_MAX})`);
  if (!noindex) {
    if (!canonicals.length) issues.push('no canonical');
    else if (canonicals.length > 1) issues.push(`${canonicals.length} canonicals`);
    else if (norm(canonicals[0]) !== norm(want)) issues.push(`canonical points to ${canonicals[0].replace(origin, '') || '/'}`);
    if (!h1s.length) issues.push('no H1');
    else if (h1s.length > 1) issues.push(`${h1s.length} H1s`);
    if (!jsonLd.size) issues.push('no structured data');
    if (words < MIN_WORDS) issues.push(`only ${words} words of crawlable text`);
    if (ogTitles !== 1) issues.push(`${ogTitles} og:title tags`);
  }
  return {
    path,
    title: title ? decode(title) : null,
    description: description ? decode(description) : null,
    canonical: canonicals[0] ?? null,
    h1: h1s[0] ? decode(h1s[0].replace(/<[^>]+>/g, ' ')) : null,
    jsonLd: [...jsonLd],
    words,
    ogImage,
    noindex,
    issues,
  };
}
