#!/usr/bin/env node
/**
 * VinaX SEO build — writes every page a search engine reads, as static files
 * in dist/, after `vite build`. One script, one engine (src/seo/, loaded
 * through Vite so it runs the same TypeScript the app imports):
 *
 *   dist/index.html, dist/<page>/index.html   the site's own pages and the language pages
 *   dist/<lang>-<mood>-songs.html             the mood pages (constants/hubs.ts), with their songs
 *   dist/songs|albums|artists/index.html, <letter>.html   the A–Z browse pages
 *   dist/telugu-songs-2017.html, composer/<name>.html …   the collection pages (src/seo/collections.ts)
 *   dist/song|album|artist|playlist/<slug>-<id>.html   the entity pages (static-host builds)
 *   dist/<dir>/404.html, login.html …         noindex app shells for addresses with no page
 *   dist/sitemap*.xml, entity-pages.xml, llms.txt, robots.txt
 *
 * Every page is audited before it is written (src/seo/audit.ts); a site page
 * with a problem fails the build. Entity pages cost the Worker nothing: they
 * come from VinaX's own catalogue API and the public mirrors, never /api.
 *
 * Growth (static-host builds, CF_PAGES=1 or PRERENDER_ENTITIES=1): every
 * build keeps the pages the live site already has (a page store, seeded from
 * the live sitemap), rebuilds the charts' pages, re-renders the oldest
 * ENTITY_REFRESH, and adds up to ENTITY_MAX_LINKED new pages (the ones Google
 * asks for, the ones visitors opened on the server, then the ones built pages
 * link to most), within ENTITY_MAX_TOTAL and the host's file limit. A build that would shrink the live site fails.
 *
 * Environment: PRERENDER_DIST, PRERENDER_ENTITIES, CF_PAGES, ENTITY_MIN_PAGES,
 * ENTITY_SONGS_PER_LANG, ENTITY_MAX_ALBUMS, ENTITY_MAX_ARTISTS,
 * ENTITY_MAX_HUB_SONGS, ENTITY_MAX_HOME, ENTITY_MAX_LINKED, ENTITY_CORPUS_DIR, ENTITY_SEED_FROM,
 * ENTITY_MAX_TOTAL, ENTITY_REFRESH, PAGES_FILE_LIMIT, ENTITY_CONCURRENCY,
 * ENTITY_BUDGET_MS, VINAX_ROBOTS_URL. README.md (SEO and indexing).
 */
/* global fetch, AbortSignal */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';

const HERE = dirname(fileURLToPath(import.meta.url));
const DIST = resolve(process.env.PRERENDER_DIST || 'dist');
const ORIGIN = 'https://www.vinaxmusic.online';

const num = (v, d) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d);
/** Like num(), but 0 is a real value. */
const num0 = (v, d) => (v !== undefined && v !== '' && Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : d);

const ENABLED = process.env.PRERENDER_ENTITIES === '1' || (process.env.CF_PAGES === '1' && process.env.PRERENDER_ENTITIES !== '0');
const MIN_PAGES = num0(process.env.ENTITY_MIN_PAGES, 300);
const SONGS_PER_LANG = num(process.env.ENTITY_SONGS_PER_LANG, 30);
const MAX_ALBUMS = num(process.env.ENTITY_MAX_ALBUMS, 400);
const MAX_ARTISTS = num(process.env.ENTITY_MAX_ARTISTS, 400);
const MAX_HUB_SONGS = num(process.env.ENTITY_MAX_HUB_SONGS, 1500);
const MAX_LINKED = num0(process.env.ENTITY_MAX_LINKED, 300);
const MAX_HOME = num0(process.env.ENTITY_MAX_HOME, 600);
const CORPUS_DIR = resolve(process.env.ENTITY_CORPUS_DIR || 'node_modules/.cache/vinax/seo-corpus');
const SEED_FROM = (process.env.ENTITY_SEED_FROM ?? ORIGIN).replace(/\/$/, '');
const MAX_TOTAL = num(process.env.ENTITY_MAX_TOTAL, 18_800);
const REFRESH = num0(process.env.ENTITY_REFRESH, 0);
const FILE_LIMIT = num(process.env.PAGES_FILE_LIMIT, 20_000);
const FILE_MARGIN = 300;
const CONCURRENCY = num(process.env.ENTITY_CONCURRENCY, 8);
const BUDGET_MS = num(process.env.ENTITY_BUDGET_MS, 12 * 60_000);
const ROBOTS_URL = (process.env.VINAX_ROBOTS_URL || `${ORIGIN}/api/robots`).trim();

/**
 * Site pages that must link to at least MIN_PAGE_LINKS song, album or artist
 * pages in a static-host build. LINKED_PAGES are filled from every built page
 * (sections.ts browseSections), so a shortfall is a fault and fails the
 * build; CHART_PAGES are filled from the day's chart searches, which a
 * catalogue hiccup can empty, so a shortfall there is only reported.
 */
const LINKED_PAGES = ['/', '/most-searched', '/top-artists', '/movies', '/discover'];
const CHART_PAGES = ['/charts', '/top-songs', '/trending', '/new-releases', '/telugu-songs', '/hindi-songs', '/tamil-songs'];
const MIN_PAGE_LINKS = num(process.env.SEO_MIN_PAGE_LINKS, 20);

const LANGS = ['telugu', 'hindi', 'tamil', 'punjabi', 'kannada', 'malayalam', 'bengali', 'marathi', 'bhojpuri', 'gujarati', 'urdu', 'english'];
const SHELL_DIRS = ['song', 'album', 'artist', 'playlist', 'lyrics', 'composer', 'lyricist', 'actor'];

const log = (...a) => console.log('seo:', ...a);
const warn = (...a) => console.warn('seo:', ...a);

/** React markup for a component, without React's hoisted resource hints. */
const markup = (el) => renderToStaticMarkup(createElement(MemoryRouter, null, el)).replace(/<link [^>]*>/g, '');

/** A body that is safe to publish as robots.txt. */
export function looksLikeRobots(text) {
  return typeof text === 'string' && text.length > 40 && text.length < 20000 && /^User-agent:\s*\*/m.test(text) && /^Sitemap:\s*https:\/\//m.test(text) && !/<html/i.test(text);
}

/** Every file under a directory, counted (the static host's limit is per file). */
function countFiles(dir) {
  let n = 0;
  for (const e of readdirSync(dir, { withFileTypes: true })) n += e.isDirectory() ? countFiles(join(dir, e.name)) : 1;
  return n;
}

function write(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

/* ---- the page store (static-host builds): a manifest and one HTML file per page ---- */
const storeFile = (path) => join(CORPUS_DIR, 'pages', `${path.slice(1)}.html`);
function loadStore(entityKey) {
  try {
    const m = JSON.parse(readFileSync(join(CORPUS_DIR, 'manifest.json'), 'utf8'));
    const out = new Map();
    for (const [key, v] of Object.entries(m?.pages ?? {})) {
      if (v && typeof v.path === 'string' && entityKey(v.path) === key && existsSync(storeFile(v.path))) out.set(key, { path: v.path, at: Number(v.at) || 0 });
    }
    return out;
  } catch {
    return new Map();
  }
}
function saveStore(store) {
  const pages = {};
  for (const [key, v] of store) pages[key] = { path: v.path, at: v.at };
  write(join(CORPUS_DIR, 'manifest.json'), JSON.stringify({ version: 2, pages }));
}
function putStore(store, key, path, html, at) {
  write(storeFile(path), html);
  store.set(key, { path, at });
}

/** Pages the live site lists but the store lacks, downloaded from the live site (static files, no Worker requests). */
async function seedFromLive(seo, store, skip) {
  if (!SEED_FROM) return null;
  let paths;
  try {
    const r = await fetch(`${SEED_FROM}/entity-pages.xml`, { signal: AbortSignal.timeout(20_000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    paths = seo.sitemapPaths(await r.text()).filter((p) => seo.entityKey(p));
  } catch (e) {
    warn(`could not read the live sitemap (${e && e.message}); building without it`);
    return null;
  }
  const todo = paths.filter((p) => {
    const k = seo.entityKey(p);
    return k && !store.has(k) && !skip.has(k);
  });
  let got = 0;
  let next = 0;
  const worker = async () => {
    while (next < todo.length) {
      const path = todo[next++];
      try {
        const r = await fetch(`${SEED_FROM}${path}`, { signal: AbortSignal.timeout(15_000), headers: { 'user-agent': 'VinaX-build' } });
        const html = r.ok ? await r.text() : '';
        if (html.includes('id="seo-content"') && html.includes(`<link rel="canonical" href="${ORIGIN}${path}"`)) {
          putStore(store, seo.entityKey(path), path, html, 0);
          got++;
        }
      } catch {
        /* rebuilt or added again later */
      }
    }
  };
  await Promise.all(Array.from({ length: 16 }, worker));
  log(`the live site lists ${paths.length} entity pages; ${todo.length} were missing here, ${got} downloaded`);
  return paths.length;
}

/** The pages the server made because somebody opened them (backend/server/livePages.ts), as refs; [] when there are none. */
async function pagesAskedFor(seo) {
  if (!SEED_FROM) return [];
  try {
    const r = await fetch(`${SEED_FROM}/sitemap-more.xml`, { signal: AbortSignal.timeout(20_000) });
    // A server without this map answers the app shell.
    const xml = r.ok ? await r.text() : '';
    return seo.sitemapPaths(xml).map((p) => seo.entityKey(p)).filter(Boolean).map(seo.refOf);
  } catch (e) {
    warn(`could not read the pages made on request (${e && e.message})`);
    return [];
  }
}

/** The file a page path is served from: flat .html files answer with a 200 at the path itself. */
const fileFor = (path) => (/^\/(song|album|artist|playlist)\/[\w-]+$/.test(path) || /^\/[a-z]+-[a-z0-9]+-songs$/.test(path) ? join(DIST, `${path.slice(1)}.html`) : null);

async function main() {
  const started = Date.now();
  let shell;
  try {
    shell = readFileSync(join(DIST, 'index.html'), 'utf8');
  } catch (e) {
    console.error('seo: cannot read dist/index.html:', e && e.message);
    process.exit(1);
  }
  // Static pages inline the built stylesheet (first paint needs only the HTML); entity pages link it (thousands of files).
  let inlined = shell;
  try {
    const cssLink = shell.match(/<link rel="stylesheet"[^>]*href="\/(assets\/[^"]+\.css)"[^>]*>/);
    if (cssLink) {
      const css = readFileSync(join(DIST, cssLink[1]), 'utf8');
      if (css && !css.includes('</style')) inlined = shell.replace(cssLink[0], `<style>${css}</style>`);
    }
  } catch (e) {
    warn('css inline skipped:', e && e.message);
  }

  const vite = await createServer({ logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true, include: [] } });
  const failures = [];
  const urls = [];
  const images = new Map();
  const lastmods = new Map();
  const azPaths = [];
  const collectionPaths = [];
  let asked = [];
  let liveCount = null;
  let written = 0;
  try {
    const seo = await vite.ssrLoadModule('/src/seo/index.ts');
    const load = (p) => vite.ssrLoadModule(p);
    const sitePaths = new Set([...seo.STATIC_PAGES, ...seo.LANGUAGE_PAGES].map((p) => p.path));

    /* ---- 1. the site's own pages ---- */
    const pageComponents = { '/about': 'AboutPage', '/privacy': 'PrivacyPage', '/terms': 'TermsPage', '/contact': 'ContactPage', '/dmca': 'DmcaPage' };
    const bodies = {};
    for (const [route, name] of Object.entries(pageComponents)) bodies[route] = markup(createElement((await load(`/src/pages/${name}.tsx`)).default));
    const { HomeAbout } = await load('/src/features/home/HomeAbout.tsx');
    const { LanguageGuide } = await load('/src/features/discover/LanguageGuide.tsx');
    const { GUIDES, FAQ, SHORTCUTS } = await load('/src/features/help/helpContent.ts');
    const { MOOD_HUBS, hubName } = await load('/src/constants/hubs.ts');
    const esc = seo.esc;
    const groups = [...new Set(GUIDES.map((g) => g.group))];
    const helpBody =
      '<h2>How to use VinaX</h2>' +
      groups.map((group) => `<h3>${esc(group)}</h3>${GUIDES.filter((g) => g.group === group).map((g) => `<p><strong>${esc(g.title)}</strong></p><ol>${g.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>`).join('')}`).join('') +
      '<h2>Frequently asked questions</h2>' +
      FAQ.map((f) => `<h3>${esc(f.q)}</h3><p>${esc(f.a)}</p>`).join('') +
      `<h2>Keyboard and gesture shortcuts</h2><dl>${SHORTCUTS.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>` +
      `<p>Something not working? Write to <a href="mailto:${seo.BRAND.email}">${seo.BRAND.email}</a> or use the feedback form on this page.</p>`;
    const helpLd = { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: FAQ.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) };
    const HOME_PROMISE =
      `<p><strong>${esc(seo.BRAND.fullName)} is free, and stays free.</strong> No subscription, no premium tier and no ads in the player: ` +
      'sign in with Google or your email and press play. Hindi, Telugu, Tamil, Punjabi and 8 more languages, with top charts, new releases, synced lyrics, Radio, ' +
      'Listen Together rooms and offline downloads in the Android app. People also write it as Vinax, Vinax Music, VinaxMusic, Music Vinax or MusicVinax; this is the only VinaX Music, at vinaxmusic.online.</p>';
    const LANGS_ALL = seo.LANGUAGE_PAGES.map((p) => p.path.slice(1).replace(/-songs$/, ''));
    const moodsBody = MOOD_HUBS.map((m) => `<h2>${esc(m.label)} songs</h2><p>${esc(m.blurb.charAt(0).toUpperCase() + m.blurb.slice(1))}. ${LANGS_ALL.map((l) => `<a href="/${l}-${m.slug}-songs">${esc(hubName(seo.langLabel(l), m, true))}</a>`).join(' · ')}</p>`).join('');
    const languagesBody = seo.LANGUAGE_PAGES.map((p) => {
      const l = p.path.slice(1).replace(/-songs$/, '');
      const L = seo.langLabel(l);
      return `<h2><a href="${p.path}">${esc(L)} songs</a></h2><p>${esc(p.description)} By mood: ${MOOD_HUBS.map((m) => `<a href="/${l}-${m.slug}-songs">${esc(m.label.toLowerCase())}</a>`).join(' · ')}.</p>`;
    }).join('');
    const bodyFor = (p) => {
      if (bodies[p.path]) return bodies[p.path];
      if (p.path === '/') return HOME_PROMISE + markup(createElement(HomeAbout));
      if (p.path === '/help') return helpBody;
      if (p.path === '/moods') return moodsBody;
      if (p.path === '/languages') return languagesBody;
      const lang = seo.matchLanguagePage(p.path);
      if (lang) {
        const label = seo.langLabel(lang);
        return markup(createElement(LanguageGuide, { language: lang, label })) + `<h2>${esc(label)} songs by mood</h2><p>${MOOD_HUBS.map((m) => `<a href="/${lang}-${m.slug}-songs">${esc(hubName(label, m, true))}</a>`).join(' · ')}</p>`;
      }
      return '';
    };
    let sitePages = 0;
    for (const p of [...seo.STATIC_PAGES, ...seo.LANGUAGE_PAGES]) {
      try {
        const html = seo.staticHtml(inlined, p, bodyFor(p), { pathsWithSlash: sitePaths, extraLd: p.path === '/help' ? [helpLd] : [] });
        const audit = seo.auditHtml(p.path, html, ORIGIN);
        if (audit.issues.length) failures.push(`${p.path}: ${audit.issues.join('; ')}`);
        write(p.path === '/' ? join(DIST, 'index.html') : join(DIST, p.path.slice(1), 'index.html'), html);
        sitePages++;
      } catch (e) {
        failures.push(`${p.path}: ${e && e.message}`);
      }
    }
    log(`wrote ${sitePages} site pages`);

    /* ---- 2. noindex shells for addresses with no page of their own ---- */
    for (const d of SHELL_DIRS) write(join(DIST, d, '404.html'), seo.shellOnly(shell));
    for (const [file, title] of [['login', 'Sign in'], ['signup', 'Create your account'], ['forgot-password', 'Set a new password']]) write(join(DIST, `${file}.html`), seo.shellOnly(shell, `${title} · VinaX`));

    /* ---- 3. the mood pages ---- */
    const catalog = new seo.CatalogClient(seo.CATALOG_SOURCES, { timeoutMs: 8_000 });
    const hubSongs = [];
    const moodFiles = [];
    let moods = 0;
    {
      const todo = [...seo.MOOD_PATHS];
      const worker = async () => {
        while (todo.length) {
          const path = todo.shift();
          const m = seo.matchMoodPage(path);
          if (!m) continue;
          try {
            const songs = ENABLED ? await catalog.searchSongs(seo.moodQuery(m.language, m.mood), 30) : [];
            const page = seo.moodPage(m.language, m.mood, songs);
            const html = seo.moodHtml(shell, page, (row) => `/song/${seo.slugify(row.title)}-${row.id}`);
            const audit = seo.auditHtml(path, html, ORIGIN);
            if (audit.issues.length) failures.push(`${path}: ${audit.issues.join('; ')}`);
            write(fileFor(path), html);
            moodFiles.push(fileFor(path));
            hubSongs.push(...seo.songIdsIn(html));
            moods++;
          } catch (e) {
            failures.push(`${path}: ${e && e.message}`);
          }
        }
      };
      await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    }
    log(`wrote ${moods} mood pages`);

    /* ---- 4. the entity pages (static-host builds) ---- */
    if (!ENABLED) {
      log('entity pages skipped (static-host builds only; PRERENDER_ENTITIES=1 to run here)');
    } else {
      const info = new Map();
      const byLang = new Map();
      const year = new Date().getFullYear();
      for (const lang of LANGS) {
        const pool = [];
        for (const q of [`top ${lang} songs ${year}`, `${lang} popular songs`, `${lang} trending now`]) pool.push(...(await catalog.searchSongs(q, 40)));
        byLang.set(lang, pool);
      }
      const chart = seo.chooseChartSongs(byLang, SONGS_PER_LANG, info);
      const picked = [...chart.map((s) => ['song', s.id]), ...seo.relatedRefs(chart, MAX_ALBUMS, MAX_ARTISTS)];
      const fromHubs = [...new Set(hubSongs)].slice(0, MAX_HUB_SONGS).map((id) => ['song', id]);
      const have = new Set(fromHubs.map(([, id]) => id));
      const readList = (name) => {
        try {
          return seo.parseRefList(readFileSync(join(HERE, name), 'utf8'));
        } catch {
          return [];
        }
      };
      // QA 2026-12-21 — what the live Home shows (guests' default languages first, then each
      // language's Home), so its trending songs and top playlists stop answering 404.
      const homeRefs = [];
      for (const lang of ['english,hindi', ...LANGS]) homeRefs.push(...seo.homeFeedRefs(await catalog.json(`home?language=${encodeURIComponent(lang)}&limit=20`)));
      const fromHome = [...new Map(homeRefs.map((r) => [seo.keyOf(r), r])).values()].slice(0, MAX_HOME);
      log(`${fromHome.length} pages the live Home links to`);
      const todo = [...readList('priority.txt'), ...fromHome, ...fromHubs, ...picked.filter(([t, id]) => t !== 'song' || !have.has(id))];
      const room = Math.max(0, seo.pageRoom(countFiles(DIST), MAX_TOTAL, FILE_LIMIT, FILE_MARGIN) - seo.AZ_FILE_RESERVE);
      const store = loadStore(seo.entityKey);
      liveCount = await seedFromLive(seo, store, new Set(todo.map(seo.keyOf)));
      log(`${store.size} entity pages kept from earlier builds; ${todo.length} chart pages to rebuild; room for ${room} (${CONCURRENCY} at a time, ${Math.round(BUDGET_MS / 1000)} s budget)`);
      const built = new Map();
      const tried = new Set();
      const links = new Map();
      let rendered = 0;
      let failed = 0;
      let thin = 0;
      let entityIssues = 0;
      const linkAll = (row) => `/song/${seo.slugify(row.title)}-${row.id}`;
      const renderEntity = async (kind, id) => {
        const r = await seo.renderEntity(catalog, kind, id);
        return r && { index: r.index, path: r.page.path, html: seo.entityHtml(shell, r.page, linkAll), image: r.page.image };
      };
      /** `growing`: new pages with too little on them are left to the server, which answers them noindex. */
      const buildAll = async (list, growing = false) => {
        let next = 0;
        const worker = async () => {
          while (next < list.length && Date.now() - started < BUDGET_MS) {
            const [kind, id] = list[next++];
            const key = `${kind}:${id}`;
            if (tried.has(key)) continue;
            if (!built.has(key) && built.size >= room) continue;
            tried.add(key);
            try {
              const page = await renderEntity(kind, id);
              const file = page && fileFor(page.path);
              if (!page || !file) { failed++; continue; }
              if (growing && !page.index) { thin++; continue; }
              const k = seo.entityKey(page.path) ?? key;
              const old = store.get(k);
              if (old && old.path !== page.path) store.delete(k);
              write(file, page.html);
              putStore(store, k, page.path, page.html, Date.now());
              built.set(k, page.path);
              if (page.image) images.set(page.path, page.image);
              seo.linkedEntities(page.html, links);
              if (seo.auditHtml(page.path, page.html, ORIGIN).issues.length) entityIssues++;
              rendered++;
            } catch {
              failed++;
            }
          }
        };
        await Promise.all(Array.from({ length: CONCURRENCY }, worker));
        return list.length - next;
      };
      let skipped = await buildAll(todo);
      let kept = 0;
      for (const [k, v] of store) {
        if (built.has(k) || built.size >= room) continue;
        const file = fileFor(v.path);
        if (!file) continue;
        let html;
        try {
          html = readFileSync(storeFile(v.path), 'utf8');
        } catch {
          continue;
        }
        write(file, html);
        built.set(k, v.path);
        const img = /<meta property="og:image" content="(https:\/\/[^"]+)"/.exec(html)?.[1];
        // A copy: the piece cut out by the match keeps its whole page in memory (V8 sliced strings), 2 GB at 23,000 pages.
        if (img) images.set(v.path, JSON.parse(JSON.stringify(img)).replace(/&amp;/g, '&'));
        seo.linkedEntities(html, links);
        kept++;
      }
      asked = await pagesAskedFor(seo);
      const wanted = MAX_LINKED > 0 ? seo.wantedPages([...readList('wanted.txt'), ...asked], built, tried, room - built.size) : [];
      const wantedKeys = new Set(wanted.map(seo.keyOf));
      const linked = seo.nextPages(links, built, tried, room - built.size - wanted.length, MAX_LINKED).filter((r) => !wantedKeys.has(seo.keyOf(r)));
      log(`${kept} entity pages kept as they were; ${wanted.length} new ones Google or visitors asked for; ${linked.length} new ones that built pages link to`);
      if (!skipped) skipped = await buildAll([...wanted, ...linked], true);
      // New pages first, then the time that is left re-renders the oldest ones.
      if (REFRESH > 0 && !skipped) {
        const oldest = [...store.entries()].filter(([k]) => !tried.has(k)).sort((a, b) => a[1].at - b[1].at).slice(0, REFRESH).map(([k]) => seo.refOf(k));
        skipped += await buildAll(oldest);
      }
      urls.push(...built.values());
      log(`${urls.length} entity pages in this build (${rendered} rendered, ${kept} kept, ${failed} unavailable, ${thin} too thin to add, ${entityIssues} with a crawler issue${skipped > 0 ? `, ${skipped} left for the time budget` : ''}) in ${Math.round((Date.now() - started) / 1000)} s`);

      // Song lists into the browse pages, then links to unbuilt pages become text everywhere.
      const rows = [];
      for (const [id, s] of info) {
        const path = built.get(`song:${id}`);
        if (path) rows.push({ path, ...s });
      }
      const byPlays = [...rows].sort((x, y) => y.plays - x.plays);
      const trendingRows = byPlays.filter((r) => r.year >= year - 1).concat(byPlays).filter((r, i, all) => all.findIndex((x) => x.path === r.path) === i).slice(0, 11);
      // Every entity page: links to unbuilt pages become text, a kept page gets today's wording, and the "Trending now" block is (re)placed.
      let pruned = 0;
      const entries = [];
      const read = [];
      for (const path of built.values()) {
        const file = fileFor(path);
        if (!file) continue;
        try {
          const html = readFileSync(file, 'utf8');
          const out = seo.withTrending(seo.refreshEntityHtml(seo.pruneEntityLinks(html, built)), path, trendingRows);
          if (out !== html) { writeFileSync(file, out); pruned++; }
          const entry = seo.azEntryFromHtml(path, out);
          if (entry) entries.push(entry);
          const fact = seo.factFromHtml(path, out);
          if (fact) read.push(fact);
        } catch {
          /* not written */
        }
      }
      for (const file of moodFiles) {
        try {
          const html = readFileSync(file, 'utf8');
          const out = seo.pruneEntityLinks(html, built);
          if (out !== html) writeFileSync(file, out);
        } catch {
          /* not written */
        }
      }
      log(`${pruned} entity pages updated (links, wording, Trending now)`);

      // Songs by year, film, composer, actor …: grouped from what the built pages say, then linked from those pages.
      const facts = seo.withoutReissueYears(read);
      const rank = (path) => links.get(seo.entityKey(path) ?? '') ?? 0;
      // By plays where a page states a real number of them, else by how many built pages link to it.
      const plays = new Map(facts.filter((f) => f.plays >= 100_000).map((f) => [f.path, 1_000_000 + f.plays]));
      const collections = new seo.CollectionIndex(seo.buildCollections(facts, (path) => plays.get(path) ?? rank(path)));
      const artists = new Map(facts.filter((f) => f.kind === 'artist').sort((x, y) => rank(x.path) - rank(y.path)).map((f) => [seo.slugify(f.name), f.path]));
      const writeCollection = (path, file, html) => {
        const audit = seo.auditHtml(path, html, ORIGIN);
        if (audit.issues.length) { failures.push(`${path}: ${audit.issues.join('; ')}`); return; }
        write(file, html);
        collectionPaths.push(path);
      };
      for (const name of seo.collectionIndexes(collections)) writeCollection(seo.collectionIndexPath(name), join(DIST, name, 'index.html'), seo.collectionIndexHtml(inlined, name, collections));
      for (const c of collections.all) writeCollection(c.path, join(DIST, `${c.path.slice(1)}.html`), seo.collectionHtml(shell, c, collections, (name) => artists.get(seo.slugify(name))));
      const cast = seo.castOf(facts.filter((f) => f.kind === 'song'));
      let related = 0;
      for (const f of facts) {
        const html = readFileSync(fileFor(f.path), 'utf8');
        const out = seo.withRelated(html, collections.forFact(f, cast.get(f.path) ?? []));
        if (out !== html) { writeFileSync(fileFor(f.path), out); related++; }
      }
      log(`${collectionPaths.length} collection pages; ${related} entity pages link to theirs`);

      // Song lists and browse lists into the site's pages.
      let injected = 0;
      for (const set of [seo.songSections(rows), seo.browseSections(entries, rank, rows), seo.collectionSections(collections)]) {
        for (const [route, section] of Object.entries(set)) {
          const file = route === '/' ? join(DIST, 'index.html') : join(DIST, route.slice(1), 'index.html');
          try {
            const html = readFileSync(file, 'utf8');
            // Home: the catalogue first, then the About text.
            const out = seo.injectSection(html, section, route === '/' ? '<section class="vx-section vxh-about"' : undefined);
            if (out !== html) { writeFileSync(file, out); injected++; }
          } catch {
            /* not a page of this build */
          }
        }
      }
      log(`lists on ${injected} site pages`);
      // A browse page with no song, album or artist links reads as empty to Google (a "soft 404"): fail the build instead.
      for (const route of [...LINKED_PAGES, ...CHART_PAGES]) {
        const file = route === '/' ? join(DIST, 'index.html') : join(DIST, route.slice(1), 'index.html');
        let n = 0;
        try {
          n = seo.entityLinkCount(readFileSync(file, 'utf8'));
        } catch {
          /* counted as 0 */
        }
        if (n >= MIN_PAGE_LINKS) continue;
        const why = `${route}: only ${n} links to song, album or artist pages (at least ${MIN_PAGE_LINKS})`;
        if (LINKED_PAGES.includes(route)) failures.push(why);
        else warn(`${why}; the chart searches came back short today`);
      }

      // The A–Z pages: every built song, album and artist page, linked once.
      const groups = seo.azGroups(entries);
      for (const [kind, letters] of groups) {
        if (!letters.size) continue;
        const indexPath = seo.azIndexPath(kind);
        const index = seo.azIndexHtml(inlined, kind, letters);
        const ia = seo.auditHtml(indexPath, index, ORIGIN);
        if (ia.issues.length) failures.push(`${indexPath}: ${ia.issues.join('; ')}`);
        write(join(DIST, kind, 'index.html'), index);
        for (const [letter, pages] of letters) {
          pages.forEach((_, i) => {
            const path = seo.azPath(kind, letter, i + 1);
            const html = seo.azLetterHtml(shell, kind, letter, i + 1, pages, letters);
            const audit = seo.auditHtml(path, html, ORIGIN);
            if (audit.issues.length) failures.push(`${path}: ${audit.issues.join('; ')}`);
            write(join(DIST, `${path.slice(1)}.html`), html);
          });
        }
      }
      azPaths.push(...seo.azPaths(groups));
      log(`${azPaths.length} A–Z pages for ${entries.length} entity pages`);
      // A page's lastmod is the day this or an earlier build rendered it (pages copied from the live site have none).
      for (const [k, v] of store) if (built.get(k) === v.path && v.at) lastmods.set(v.path, new Date(v.at).toISOString().slice(0, 10));
      saveStore(store);
      written = urls.length;
    }
    if (!ENABLED) {
      // Off the static host every song link on a mood page would be a 404: plain text instead.
      for (const file of moodFiles) {
        const html = readFileSync(file, 'utf8');
        writeFileSync(file, seo.pruneEntityLinks(html, new Map()));
      }
    }

    /* ---- 5. sitemaps, llms.txt, robots.txt ---- */
    write(join(DIST, 'sitemap-static.xml'), seo.staticSitemap());
    write(join(DIST, 'sitemap-hubs.xml'), seo.hubsSitemap(azPaths));
    const maps = seo.entitySitemaps(urls.sort(), images, lastmods);
    for (const m of maps) write(join(DIST, m.name), m.xml);
    if (collectionPaths.length) write(join(DIST, 'sitemap-collections.xml'), seo.collectionsSitemap(collectionPaths));
    // The server answers sitemap-more.xml; it is listed once it has a page in it (an empty map is an error in Search Console).
    write(join(DIST, 'sitemap.xml'), seo.sitemapIndex(new Date(), [...(collectionPaths.length ? ['sitemap-collections.xml'] : []), ...maps.map((m) => m.name), ...(asked.length ? ['sitemap-more.xml'] : [])]));
    // Every entity page in one file: what the next build, the server and the console read.
    write(join(DIST, 'entity-pages.xml'), seo.entitySitemap(urls, images, lastmods));
    write(join(DIST, 'llms.txt'), seo.llmsTxt());
    if (process.env.CF_PAGES === '1' || process.env.VINAX_ROBOTS_URL !== undefined) {
      try {
        const res = await fetch(ROBOTS_URL, { signal: AbortSignal.timeout(8000) });
        const text = res.ok ? await res.text() : '';
        if (looksLikeRobots(text)) { write(join(DIST, 'robots.txt'), text); log('robots.txt follows the console settings'); } else warn(`${ROBOTS_URL} answered ${res.status} without a robots file; keeping public/robots.txt`);
      } catch (e) {
        warn(`could not read ${ROBOTS_URL} (${e && e.message}); keeping public/robots.txt`);
      }
    } else log('not a static-host build: keeping public/robots.txt');
  } finally {
    await vite.close();
  }

  if (failures.length) {
    console.error(`seo: ${failures.length} page(s) failed the crawler check:`);
    for (const f of failures.slice(0, 40)) console.error(`  ${f}`);
    process.exit(1);
  }
  if (ENABLED) {
    const min = minimumPages(liveCount);
    if (MIN_PAGES > 0 && written < min) {
      console.error(`seo: only ${written} entity pages in this build (minimum ${min}; the live site lists ${liveCount ?? 'an unknown number'}); failing so the live site keeps its pages. Check the catalogue sources; ENTITY_MIN_PAGES=0 overrides.`);
      process.exit(1);
    }
  }
}

/** The fewest entity pages a static-host build may write: the floor, and most of what is live. */
export function minimumPages(liveCount, floor = MIN_PAGES, keep = 0.8) {
  return floor > 0 ? Math.max(floor, Math.floor((Number(liveCount) || 0) * keep)) : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then(
    () => process.exit(0),
    (e) => {
      console.error('seo: build failed:', e && (e.stack || e.message));
      process.exit(1);
    },
  );
}
