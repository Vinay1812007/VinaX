/**
 * Song, album, artist and playlist pages made when somebody asks for them.
 *
 * The website build holds the pages worth crawling first. Everything else in
 * the catalogue used to answer the folder's 404 shell: a shared link had no
 * preview, and a search engine that knew the address dropped it. Here the
 * server makes the page itself, with the engine the build uses
 * (frontend/src/seo/render.ts), so every item in the catalogue has one.
 *
 * - What is kept is the page's content (SQLite, `pages.db` in the data
 *   folder), not its HTML: the app shell around it is always the live
 *   build's, whose file names change with every update.
 * - An address with another slug, or a bare id, is a 301 to the one address.
 * - Links go only to pages the build has, as on the built pages, so crawlers
 *   stay on the pages picked for them; the kept pages that are worth a search
 *   result are listed in /sitemap-more.xml, and the next build takes them in.
 * - A page with too little on it is served noindex (render.ts, worthSong …).
 * - The catalogue is asked for a few pages at a time and never for long: past
 *   the queue or the wait the answer is "busy" (503, try again), and while
 *   the catalogue is down it is the 404 shell, as before.
 */
import { mkdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  auditHtml, CATALOG_SOURCES, CatalogClient, entityHtml, entityKey, entityPathFor, entitySitemap, ORIGIN, pruneEntityLinks, refOf, renderEntity, sitemapPaths, type EntityPage,
} from '../../frontend/src/seo/index';

export type LiveAnswer = { kind: 'page'; html: string } | { kind: 'moved'; to: string } | { kind: 'missing' } | { kind: 'busy' };

export interface LivePages {
  /** The answer for an entity address the build at `root` has no file for. */
  answer(path: string, root: string): Promise<LiveAnswer>;
  /** /sitemap-more.xml. */
  sitemap(): string;
  close(): void;
}

export interface LivePagesOptions {
  dataDir: string;
  sources?: readonly string[];
  fetcher?: typeof fetch;
  now?: () => number;
  /** Pages asked of the catalogue at once, and how many more may wait. */
  active?: number;
  waiting?: number;
  /** How long a visitor waits; the page is still made and kept. */
  waitMs?: number;
  /** Pages kept; the ones asked for longest ago go first. */
  max?: number;
}

const DAY = 86_400_000;
/** A kept page older than this is made again, after it was served. */
const STALE = 30 * DAY;
/** How long "the catalogue does not have it" is remembered. */
const GONE_FOR = DAY / 4;
const GONE_MAX = 5_000;
/** Failures in a row that mean the catalogue is down, and how long it is then left alone. */
const DOWN_AFTER = 5;
const DOWN_FOR = 60_000;

/** An id the catalogue could have: 8 characters for a song, digits (or a short token) for the rest. */
const plausible = (kind: string, id: string): boolean => (kind === 'song' ? /^[\w-]{8}$/.test(id) : /^\w{1,16}$/.test(id));

interface Kept {
  path: string;
  page: string;
  idx: number;
  at: number;
}

export function createLivePages(o: LivePagesOptions): LivePages {
  const now = o.now ?? Date.now;
  const active = o.active ?? 4;
  const waiting = o.waiting ?? 16;
  const waitMs = o.waitMs ?? 4_000;
  const max = o.max ?? 50_000;
  const fetcher = o.fetcher ?? fetch;

  mkdirSync(o.dataDir, { recursive: true });
  const db = new DatabaseSync(join(o.dataDir, 'pages.db'));
  // A cache: losing the last pages in a crash costs nothing.
  db.exec('PRAGMA busy_timeout = 2000; PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL');
  db.exec('CREATE TABLE IF NOT EXISTS pages (key TEXT PRIMARY KEY, path TEXT NOT NULL, page TEXT NOT NULL, idx INTEGER NOT NULL, at INTEGER NOT NULL, used INTEGER NOT NULL) WITHOUT ROWID');
  db.exec('CREATE INDEX IF NOT EXISTS pages_used ON pages (used)');
  const read = db.prepare('SELECT path, page, idx, at FROM pages WHERE key = ?');
  const save = db.prepare('INSERT INTO pages (key, path, page, idx, at, used) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (key) DO UPDATE SET path = excluded.path, page = excluded.page, idx = excluded.idx, at = excluded.at, used = excluded.used');
  const touch = db.prepare('UPDATE pages SET used = ? WHERE key = ? AND used < ?');
  const drop = db.prepare('DELETE FROM pages WHERE key = ?');
  const count = db.prepare('SELECT count(*) AS n FROM pages');
  const trim = db.prepare('DELETE FROM pages WHERE key IN (SELECT key FROM pages ORDER BY used LIMIT ?)');
  const listed = db.prepare('SELECT path, at FROM pages WHERE idx = 1 ORDER BY path LIMIT 45000');

  /** The build's pages ("song:<id>" → path) and its shell. */
  let build: { root: string; paths: Map<string, string>; shell: string } | null = null;
  let loading: { root: string; done: Promise<void> } | null = null;
  const load = async (root: string): Promise<void> => {
    const [xml, shell] = await Promise.all([readFile(join(root, 'entity-pages.xml'), 'utf8').catch(() => ''), readFile(join(root, 'song/404.html'), 'utf8').catch(() => '')]);
    const paths = new Map<string, string>();
    for (const p of sitemapPaths(xml)) {
      const k = entityKey(p);
      if (k) paths.set(k, p);
    }
    build = { root, paths, shell };
  };
  const buildAt = async (root: string) => {
    if (build?.root !== root) {
      if (loading?.root !== root) loading = { root, done: load(root) };
      await loading.done;
    }
    return build!;
  };

  const gone = new Map<string, number>();
  const making = new Map<string, Promise<Kept | null | 'failed'>>();
  let running = 0;
  const queue: Array<() => void> = [];
  let failures = 0;
  let downUntil = 0;

  const make = async (key: string): Promise<Kept | null | 'failed'> => {
    if (running >= active) await new Promise<void>((go) => queue.push(go));
    running++;
    try {
      const [kind, id] = refOf(key);
      // "Not in the catalogue" and "the catalogue did not answer" both read as null: tell them apart by what came back.
      let said404 = false;
      const catalog = new CatalogClient(o.sources ?? CATALOG_SOURCES, {
        timeoutMs: 6_000,
        fetcher: async (input, init) => {
          const r = await fetcher(input, init);
          if (r.status === 404) said404 = true;
          return r;
        },
      });
      const made = await renderEntity(catalog, kind, id, 2_000);
      if (!made) {
        if (!said404) throw new Error('no catalogue source answered');
        failures = 0;
        if (gone.size >= GONE_MAX) gone.delete(gone.keys().next().value!);
        gone.set(key, now() + GONE_FOR);
        drop.run(key);
        return null;
      }
      failures = 0;
      const { page } = made;
      const thin = auditHtml(page.path, entityHtml('<html><head><title></title><meta name="description" content=""/></head><body><div id="seo-slot"></div></body></html>', page, () => null), ORIGIN).issues.length > 0;
      const kept: Kept = { path: page.path, page: JSON.stringify(page), idx: made.index && !thin ? 1 : 0, at: now() };
      const over = (count.get() as { n: number }).n + 1 - max;
      // A tenth at a time, so a full table is not trimmed on every page.
      if (over > 0) trim.run(over + Math.floor(max / 10));
      save.run(key, kept.path, kept.page, kept.idx, kept.at, kept.at);
      return kept;
    } catch (e) {
      if (++failures >= DOWN_AFTER) downUntil = now() + DOWN_FOR;
      console.warn(`[pages] ${key}: ${e instanceof Error ? e.message : String(e)}`);
      return 'failed';
    } finally {
      running--;
      queue.shift()?.();
    }
  };

  /** Make a page once, however many ask for it; null when there is no room to wait. */
  const start = (key: string): Promise<Kept | null | 'failed'> | null => {
    const going = making.get(key);
    if (going) return going;
    if (queue.length >= waiting) return null;
    const p = make(key).finally(() => making.delete(key));
    making.set(key, p);
    return p;
  };

  const show = (kept: Kept, b: NonNullable<typeof build>): string => {
    const page = JSON.parse(kept.page) as EntityPage;
    const html = entityHtml(b.shell, page, (row) => entityPathFor('song', row.id, row.title), { noindex: kept.idx !== 1 });
    return pruneEntityLinks(html, b.paths);
  };

  return {
    async answer(path, root) {
      const key = entityKey(path);
      if (!key) return { kind: 'missing' };
      const [kind, id] = refOf(key);
      if (!plausible(kind, id)) return { kind: 'missing' };
      const b = await buildAt(root);
      const built = b.paths.get(key);
      if (built && built !== path) return { kind: 'moved', to: built };
      if (!b.shell) return { kind: 'missing' };

      let kept = read.get(key) as unknown as Kept | undefined;
      const t = now();
      const down = t < downUntil;
      if (kept) {
        touch.run(t, key, t - DAY);
        if (t - kept.at > STALE && !down) void start(key);
      } else {
        const until = gone.get(key);
        if (until && until > t) return { kind: 'missing' };
        gone.delete(key);
        if (down) return { kind: 'missing' };
        const job = start(key);
        if (!job) return { kind: 'busy' };
        let timer: ReturnType<typeof setTimeout> | undefined;
        const made = await Promise.race([job, new Promise<'slow'>((r) => { timer = setTimeout(() => r('slow'), waitMs); })]);
        clearTimeout(timer);
        if (made === 'slow' || made === 'failed') return { kind: 'busy' };
        if (!made) return { kind: 'missing' };
        kept = made;
      }
      return kept.path === path ? { kind: 'page', html: show(kept, b) } : { kind: 'moved', to: kept.path };
    },
    sitemap() {
      const rows = listed.all() as unknown as Array<{ path: string; at: number }>;
      return entitySitemap(rows.map((r) => r.path), undefined, new Map(rows.map((r) => [r.path, new Date(Number(r.at)).toISOString().slice(0, 10)])));
    },
    close() {
      db.close();
    },
  };
}
