/**
 * The website from the server's own disk: the frontend's built `dist/`,
 * answered the way Cloudflare Pages answered it, so no address changes.
 *
 * - `_redirects`: first match wins, before files are looked at. Whole-address
 *   sources (https://host/*), `*` with `:splat`, `:name` placeholders, 200 =
 *   serve another path without a redirect. `/* /index.html 200` is skipped as
 *   Pages does: the app shell is already the answer when nothing else is.
 * - Clean addresses: `/x` serves x.html, `/x/` serves x/index.html, and the
 *   other spelling (`/x.html`, `/x/index.html`, `/x` for a folder) is a 308.
 * - A miss answers the nearest 404.html up the path with a 404; with none, the
 *   app shell with a 200 (the app has its own routes).
 * - `_headers`: every matching rule applies; the default Cache-Control asks
 *   the browser to check back each time. A 404 is never stored.
 *
 * - An entity address with no file (/song/…, /album/…, /artist/…,
 *   /playlist/…) is made on request when `pages` is given (livePages.ts), and
 *   robots.txt comes from `robots`, with the build's file behind it.
 *
 * `dir` is a symlink the updater (deploy/site-update.sh) swaps to a new build
 * in one step; it is looked up again every few seconds. A hashed file the new
 * build no longer has is still served from the previous one, so a page opened
 * before the update can finish loading its parts.
 */
import { createHash } from 'node:crypto';
import { readFile, realpath, stat } from 'node:fs/promises';
import { extname, join, sep } from 'node:path';
import type { LivePages } from './livePages';

export interface SiteExtras {
  /** Pages the build does not have, and /sitemap-more.xml. */
  pages?: Pick<LivePages, 'answer' | 'sitemap'>;
  /** robots.txt as the console has it now; null (or a throw) = use the build's file. */
  robots?: () => Promise<string | null>;
}

const ENTITY = /^\/(?:song|album|artist|playlist)\/[\w-]+$/;
/** Longest wait for the console's robots.txt before the build's file answers. */
const ROBOTS_WAIT_MS = 1_500;

export interface Site {
  fetch(request: Request): Promise<Response>;
}

interface RedirectRule {
  host: string | null;
  re: RegExp;
  to: string;
  status: number;
}

interface HeaderRule {
  host: string | null;
  re: RegExp;
  set: Array<[string, string]>;
}

const RECHECK_MS = 3_000;
const DEFAULT_CACHE = 'public, max-age=0, must-revalidate';
/** Build files that configure the host and are not pages. */
const PRIVATE = new Set(['/_headers', '/_redirects', '/_routes.json', '/_worker.js']);

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript',
  '.mjs': 'application/javascript',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.map': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.xml': 'application/xml',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.gif': 'image/gif',
  '.ico': 'image/vnd.microsoft.icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.glb': 'model/gltf-binary',
};

const escape = (s: string): string => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&');

/** A rule's source: `/a/:id/*` or `https://host/*`, as a host and a path pattern. */
function source(from: string): { host: string | null; re: RegExp } | null {
  let host: string | null = null;
  let path = from;
  const absolute = /^https?:\/\/([^/]+)(\/.*)?$/.exec(from);
  if (absolute) {
    host = absolute[1].toLowerCase();
    path = absolute[2] ?? '/';
  }
  if (!path.startsWith('/')) return null;
  const pattern = path
    .split(/(\*|:[A-Za-z]\w*)/)
    .map((part) => (part === '*' ? '(?<splat>.*)' : /^:[A-Za-z]\w*$/.test(part) ? `(?<${part.slice(1)}>[^/]+)` : escape(part)))
    .join('');
  try {
    return { host, re: new RegExp(`^${pattern}$`) };
  } catch {
    return null; // The same placeholder twice: not a rule Pages accepts either.
  }
}

export function parseRedirects(text: string): RedirectRule[] {
  const rules: RedirectRule[] = [];
  for (const line of text.split(/\r?\n/)) {
    const [from, to, code] = line.replace(/(^|\s)#.*$/, '').trim().split(/\s+/);
    if (!from || !to) continue;
    const status = code ? Number(code) : 302;
    if (![200, 301, 302, 303, 307, 308].includes(status)) continue;
    if (from === '/*' && status === 200) continue;
    const src = source(from);
    if (src) rules.push({ ...src, to, status });
  }
  return rules;
}

export function parseHeaders(text: string): HeaderRule[] {
  const rules: HeaderRule[] = [];
  let current: HeaderRule | null = null;
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    if (!/^\s/.test(line)) {
      const src = source(line.trim());
      current = src ? { ...src, set: [] } : null;
      if (current) rules.push(current);
      continue;
    }
    const at = line.indexOf(':');
    if (current && at > 0) current.set.push([line.slice(0, at).trim(), line.slice(at + 1).trim()]);
  }
  return rules;
}

const readText = (path: string): Promise<string> => readFile(path, 'utf8').catch(() => '');

const isFile = async (path: string): Promise<boolean> => {
  try {
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
};

interface Build {
  root: string;
  redirects: RedirectRule[];
  headers: HeaderRule[];
  etags: Map<string, string>;
}

/** What a path comes to: a file with a status, or the address it really has. */
type Found = { file: string; status: 200 | 404 } | { location: string };

async function find(root: string, path: string): Promise<Found> {
  const at = (p: string): string => join(root, p);
  if (path.endsWith('/index.html')) return { location: path.slice(0, -'index.html'.length) };
  if (!PRIVATE.has(path)) {
    if (path.endsWith('/')) {
      if (await isFile(at(`${path}index.html`))) return { file: at(`${path}index.html`), status: 200 };
      if (path !== '/' && (await isFile(at(`${path.slice(0, -1)}.html`)))) return { location: path.slice(0, -1) };
    } else {
      if (await isFile(at(path))) return path.endsWith('.html') ? { location: path.slice(0, -'.html'.length) } : { file: at(path), status: 200 };
      if (await isFile(at(`${path}.html`))) return { file: at(`${path}.html`), status: 200 };
      if (await isFile(at(`${path}/index.html`))) return { location: `${path}/` };
    }
  }
  for (let dir = path; dir !== ''; ) {
    dir = dir.slice(0, dir.lastIndexOf('/'));
    if (await isFile(at(`${dir}/404.html`))) return { file: at(`${dir}/404.html`), status: 404 };
  }
  return { file: at('/index.html'), status: 200 };
}

/** The browser already has this version. Cloudflare marks the tag weak when it compresses the answer. */
const sameTag = (request: Request, etag: string): boolean =>
  (request.headers.get('if-none-match') ?? '').split(',').some((t) => t.trim().replace(/^W\//, '') === etag || t.trim() === '*');

const notFound = (): Response =>
  new Response(JSON.stringify({ error: 'not_found' }), { status: 404, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export function createSite(dir: string, now: () => number = Date.now, extras: SiteExtras = {}): Site {
  let build: Build | null = null;
  let previous: Build | null = null;
  let checked = -Infinity;
  let robots: string | null = null;

  /** The console's robots.txt; the last good one when it cannot be read; null before there ever was one. */
  const liveRobots = async (): Promise<string | null> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const text = await Promise.race([extras.robots!(), new Promise<null>((r) => { timer = setTimeout(() => r(null), ROBOTS_WAIT_MS); })]);
      if (text && /^User-agent:\s*\*/m.test(text) && /^Sitemap:\s*https:\/\//m.test(text)) robots = text;
    } catch {
      /* the last good one */
    } finally {
      clearTimeout(timer);
    }
    return robots;
  };

  const current = async (): Promise<Build | null> => {
    if (now() - checked < RECHECK_MS) return build;
    checked = now();
    let root: string;
    try {
      root = await realpath(dir);
    } catch {
      return build; // Not there yet, or mid-swap: keep the one in hand.
    }
    if (root !== build?.root) {
      const [redirects, headers] = await Promise.all([readText(join(root, '_redirects')), readText(join(root, '_headers'))]);
      if (build) previous = build;
      build = { root, redirects: parseRedirects(redirects), headers: parseHeaders(headers), etags: new Map() };
    }
    return build;
  };

  return {
    async fetch(request) {
      const url = new URL(request.url);
      const host = url.hostname.toLowerCase();
      // The API host carries no pages, and an /api/ address no route took is
      // a mistake or a retired route: say so, never the app shell.
      if (host.startsWith('api.') || url.pathname.startsWith('/api/')) return notFound();
      if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method Not Allowed', { status: 405, headers: { allow: 'GET, HEAD' } });

      const site = await current();
      if (!site) return new Response('The website is not on this server yet.', { status: 503, headers: { 'retry-after': '30', 'cache-control': 'no-store' } });

      let path: string;
      try {
        path = decodeURIComponent(url.pathname);
      } catch {
        return new Response('Bad Request', { status: 400 });
      }
      if (path.includes('\0') || path.includes('\\') || path.split('/').includes('..')) return new Response('Bad Request', { status: 400 });
      const asked = path;
      // status.vinaxmusic.online is the status page (a zone rule does this too).
      if (host.startsWith('status.') && !path.startsWith('/status/')) path = `/status${path}`;

      const headersFor = (cache: string, stored: boolean): Headers => {
        const h = new Headers({ 'cache-control': cache });
        const set = new Set<string>();
        for (const rule of site.headers) {
          if (rule.host !== null && rule.host !== host) continue;
          if (!rule.re.test(asked)) continue;
          for (const [name, value] of rule.set) {
            const key = name.toLowerCase();
            if (key === 'cache-control' && !stored) continue;
            if (set.has(key)) h.append(key, value);
            else h.set(key, value);
            set.add(key);
          }
        }
        return h;
      };
      const redirect = (location: string, status: number): Response => {
        const h = headersFor(DEFAULT_CACHE, false);
        h.delete('cache-control');
        h.set('location', location);
        return new Response(null, { status, headers: h });
      };

      /** Text made here rather than read from a file. */
      const made = (text: string, type: string): Response => {
        const h = headersFor(DEFAULT_CACHE, true);
        h.set('content-type', TYPES[type]);
        const etag = `"${createHash('sha1').update(text).digest('hex')}"`;
        h.set('etag', etag);
        if (sameTag(request, etag)) return new Response(null, { status: 304, headers: h });
        const body = Buffer.from(text);
        h.set('content-length', String(body.byteLength));
        return new Response(request.method === 'HEAD' ? null : new Uint8Array(body), { status: 200, headers: h });
      };
      const publicHost = !/^(?:admin|status|update)\./.test(host);
      if (publicHost && path === '/robots.txt' && extras.robots) {
        const text = await liveRobots();
        if (text) return made(text, '.txt');
      }
      if (publicHost && path === '/sitemap-more.xml' && extras.pages) return made(extras.pages.sitemap(), '.xml');

      for (const rule of site.redirects) {
        if (rule.host !== null && rule.host !== host) continue;
        const m = rule.re.exec(path);
        if (!m) continue;
        const to = rule.to.replace(/:([A-Za-z]\w*)/g, (whole, name: string) => m.groups?.[name] ?? whole);
        if (rule.status === 200) {
          path = to;
          break;
        }
        // A path that fills a placeholder must not turn into another host (//evil.example).
        const target = /^https?:\/\//.test(rule.to) ? encodeURI(to) : encodeURI(to).replace(/^\/{2,}/, '/');
        return redirect(target.includes('?') ? target : target + url.search, rule.status);
      }

      let found = await find(site.root, path);
      if ('location' in found) return redirect(encodeURI(found.location).replace(/^\/{2,}/, '/') + url.search, 308);
      if (found.status === 404 && path.startsWith('/assets/') && previous) {
        const old = join(previous.root, path);
        if (await isFile(old)) found = { file: old, status: 200 };
      }

      let busy = false;
      if (found.status === 404 && publicHost && extras.pages && ENTITY.test(path)) {
        const live = await extras.pages.answer(path, site.root).catch((e: unknown) => {
          console.error(`[pages] ${path}`, e);
          return { kind: 'missing' } as const;
        });
        if (live.kind === 'page') return made(live.html, '.html');
        // Not for an address a rule rewrote (/artist/x/songs): the app reads the one that was asked for.
        if (live.kind === 'moved' && path === asked) return redirect(encodeURI(live.to) + url.search, 301);
        busy = live.kind === 'busy';
      }

      let body: Buffer;
      try {
        body = await readFile(found.file);
      } catch {
        return new Response('Not Found', { status: 404, headers: { 'cache-control': 'no-store' } });
      }
      const ok = found.status === 200;
      const h = headersFor(ok ? DEFAULT_CACHE : 'no-store', ok);
      if (!h.has('content-type')) h.set('content-type', TYPES[extname(found.file).toLowerCase()] ?? 'application/octet-stream');
      if (ok) {
        const key = found.file.split(sep).join('/');
        let etag = site.etags.get(key);
        if (!etag) {
          etag = `"${createHash('sha1').update(body).digest('hex')}"`;
          site.etags.set(key, etag);
        }
        h.set('etag', etag);
        if (sameTag(request, etag)) return new Response(null, { status: 304, headers: h });
      }
      // The app opens from this shell either way; 503 tells a crawler to come back instead of dropping the address.
      if (busy) h.set('retry-after', '120');
      h.set('content-length', String(body.byteLength));
      return new Response(request.method === 'HEAD' ? null : new Uint8Array(body), { status: busy ? 503 : found.status, headers: h });
    },
  };
}
