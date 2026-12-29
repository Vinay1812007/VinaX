// @vitest-environment jsdom
/**
 * 13.8 — the rebuilt owner console (public/admin: core.js + pages/*.js + app.js).
 *
 * Loads the real core and every real page file into a DOM and pins:
 *  - index.html loads every page file (and only existing ones), core first,
 *    the shell last — scripts/admin-stamp.mjs can only stamp what it lists;
 *  - every page registers a unique id, a known sidebar group, a sprite icon,
 *    and either render() or tabs with unique ids and render functions;
 *  - no console script builds markup from strings (innerHTML and friends),
 *    so listener names, song titles and feedback text are always text;
 *  - every page and tab survives EMPTY ANSWERS (every endpoint answering an
 *    empty object) and a SERVER FAILURE (every endpoint failing) without
 *    throwing and without printing undefined / NaN / [object Object].
 *  - 14.0 — the database is back: every page talks to the server only
 *    through /api/admin.
 *  - Console rebuild — the shared controls in kit/, the console lands on
 *    the Dashboard, old addresses redirect, and the spec's plain words.
 *  - One job per page — every old tab is its own page, each with a one-line
 *    description; old page/tab addresses go to the page that does that job
 *    now. Each page declares its own section (the eight in app.js GROUPS)
 *    and its place in it.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const ADMIN = join(__dirname, '..', '..', 'public', 'admin');
const read = (rel: string): string => readFileSync(join(ADMIN, rel), 'utf8');
const indexHtml = read('index.html');
const pageFiles = readdirSync(join(ADMIN, 'pages')).filter((f) => f.endsWith('.js')).sort();
const HOSTILE = '<img src=x onerror="window.__pwned=1">';
const GROUPS = ['Home', 'People', 'Music', 'Notifications', 'App Settings', 'Health', 'Growth', 'System'];
const KIT = ['kit/controls.js', 'kit/settings.js', 'kit/menu.js'];

interface Tab { id: string; label: string; render: (host: HTMLElement, ctx: unknown) => unknown }
interface PageDef { id: string; title: string; group: string; icon?: string; desc?: string; hidden?: boolean; render?: Tab['render']; tabs?: Tab[] }
interface ApiRes { ok: boolean; status: number; data: unknown; error: string | null; message: string }
interface VXType {
  h: (sel: string, ...rest: unknown[]) => HTMLElement;
  pages: () => PageDef[];
  api: { get: (...a: unknown[]) => Promise<ApiRes>; post: (...a: unknown[]) => Promise<ApiRes>; blob: (...a: unknown[]) => Promise<unknown>; clearMemo: () => void };
  fmt: Record<string, (...a: unknown[]) => string>;
  MENU: Array<{ label: string; items: Array<{ title: string; icon: string; pages: string[] }> }>;
}

let VX: VXType;
const flush = async (): Promise<void> => {
  for (let i = 0; i < 12; i += 1) await new Promise((r) => setTimeout(r, 0));
};

beforeAll(() => {
  document.body.innerHTML = '<div id="toasts"></div>';
  // jsdom has no layout/scroll APIs some panels touch.
  Element.prototype.scrollIntoView = Element.prototype.scrollIntoView || (() => {});
  const w = window as unknown as Record<string, unknown>;
  const run = (src: string, name: string) => {
    new Function('window', 'document', `${src}\n//# sourceURL=${name}`)(window, document);
  };
  run(read('core.js'), 'core.js');
  for (const f of KIT) run(read(f), f);
  for (const f of pageFiles) run(read(`pages/${f}`), f);
  (w.VX as { me: unknown }).me = { email: 'owner@example.com', role: 'owner', via: 'google' };
  VX = w.VX as VXType;
});

describe('index.html', () => {
  const scripts = [...indexHtml.matchAll(/<script src="([^"]+)"><\/script>/g)].map((m) => m[1]);

  it('loads every page file, core before the pages, the shell last', () => {
    const pages = scripts.filter((s) => s.startsWith('/admin/pages/')).map((s) => s.slice('/admin/pages/'.length)).sort();
    expect(pages).toEqual(pageFiles);
    const core = scripts.indexOf('/admin/core.js');
    const app = scripts.indexOf('/admin/app.js');
    expect(core).toBeGreaterThanOrEqual(0);
    // The shared controls load right after core, before any page.
    expect(scripts.slice(core + 1, core + 1 + KIT.length)).toEqual(KIT.map((k) => `/admin/${k}`));
    expect(app).toBe(scripts.length - 1);
    for (const s of scripts.filter((x) => x.startsWith('/admin/pages/'))) {
      expect(scripts.indexOf(s)).toBeGreaterThan(core);
    }
  });

  it('keeps the strict CSP: no inline script, scripts only from self, Google sign-in and Cloudflare Turnstile', () => {
    expect(indexHtml).toContain("script-src 'self' https://accounts.google.com/gsi/client https://challenges.cloudflare.com;");
    expect(indexHtml).toContain('frame-src https://accounts.google.com/gsi/ https://challenges.cloudflare.com"');
    expect(indexHtml).toMatch(/connect-src 'self' https:\/\/accounts\.google\.com\/gsi\/;/);
    expect(indexHtml).not.toMatch(/<script>(?!<\/script>)/);
    expect(indexHtml).not.toMatch(/\son[a-z]+="/);
  });
});

describe('page registry', () => {
  it('every page file registers well-formed pages, one job each', () => {
    const pages = VX.pages();
    const ids = pages.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.sort()).toEqual([
      'ab-tests', 'admins', 'alerts', 'api-keys', 'app-errors', 'app-settings/features', 'app-settings/help-center',
      'app-settings/home-screen', 'app-settings/maintenance', 'app-settings/privacy', 'app-settings/search',
      'app-settings/updates', 'app-versions', 'at-risk', 'automatic-notifications', 'blocked-music', 'change-log', 'coming-back',
      'dashboard', 'db-maintenance', 'db-tables', 'email-results', 'feature-use', 'feedback', 'find-music', 'google-search',
      'languages', 'listen-together', 'listening-hours', 'listening-now', 'listening-time', 'music-sources', 'notification-rules',
      'notification-setup', 'page-check', 'phones-browsers', 'recent-activity', 'rising-songs', 'room-reports', 'saved-audiences',
      'scheduled-jobs', 'search-console', 'search-no-results', 'search-overview', 'search-pins', 'send-email',
      'send-notification', 'sent-notifications', 'server-checks', 'signup-journey', 'skipped-songs', 'song-problems',
      'top-artists', 'top-listeners', 'top-songs', 'trending', 'user', 'users', 'where-users-are',
    ]);
    // Only a person's profile stays out of the menu.
    expect(pages.filter((p) => p.hidden).map((p) => p.id)).toEqual(['user']);
    for (const p of pages) {
      expect(p.title, p.id).toBeTruthy();
      // Every page says in one plain sentence what it is for.
      expect(p.desc, `${p.id} description`).toMatch(/^[A-Z].{15,}[.?]$/);
      // One job per page: no tabs inside the console's own pages.
      expect(p.tabs, p.id).toBeUndefined();
      expect(GROUPS, p.id).toContain(p.group);
      expect(indexHtml, `${p.id} icon`).toContain(`id="i-${p.icon}"`);
      if (p.tabs) {
        expect(p.tabs.length, p.id).toBeGreaterThan(0);
        const tabIds = p.tabs.map((t) => t.id);
        expect(new Set(tabIds).size, p.id).toBe(tabIds.length);
        for (const t of p.tabs) {
          expect(typeof t.render, `${p.id}/${t.id}`).toBe('function');
          expect(t.label, `${p.id}/${t.id}`).toBeTruthy();
        }
      } else {
        expect(typeof p.render, p.id).toBe('function');
      }
    }
  });

  it('the shell lands on the Dashboard and sends old addresses to the new pages', () => {
    const app = read('app.js');
    expect(app).toContain("'': 'dashboard', overview: 'dashboard', listeners: 'users'");
    for (const pair of ["publish: 'app-settings/home-screen'", "notify: 'send-notification'", "analytics: 'top-songs'", "catalog: 'find-music'", "experiments: 'ab-tests'", "seo: 'google-search'"]) expect(app).toContain(pair);
    expect(app).toContain("setHash('dashboard'");
    expect(app).toContain('ui.notFound(');
    // Redirect targets and the tabs other pages link to exist.
    const ids = new Set(VX.pages().map((p) => p.id));
    const block = /var REDIRECTS = \{([\s\S]*?)\};/.exec(app)?.[1] ?? '';
    const pairs = [...block.matchAll(/'?([\w/-]*)'?:\s*'([^']+)'/g)].map((m) => [m[1], m[2]]);
    expect(pairs.length).toBeGreaterThan(40);
    for (const [, t] of pairs) expect(ids.has(t), t).toBe(true);
    const map = Object.fromEntries(pairs);
    // Every tab of the old pages still lands on a page (alerts already on phones and bookmarks carry them).
    expect(map).toMatchObject({
      'health/errors': 'app-errors', 'health/checks': 'server-checks', 'health/keys': 'api-keys',
      'database/changes': 'change-log', 'database/maintenance': 'db-maintenance',
      'notifications/compose': 'send-notification', 'notifications/setup': 'notification-setup',
      'live/now': 'listening-now', 'live/rooms': 'listen-together',
      'song-stats/places': 'where-users-are', 'song-stats/funnel': 'signup-journey',
      'library/blocked': 'blocked-music', 'search-insights/pins': 'search-pins',
      'google-search/pages': 'page-check', 'app-settings/notification-rules': 'notification-rules',
    });
    // A redirect target is never itself redirected (no loops).
    for (const [, t] of pairs) expect(Object.prototype.hasOwnProperty.call(map, t), t).toBe(false);
    // Pages link to each other by today's ids only.
    for (const f of ['core.js', 'app.js', ...KIT, ...pageFiles.map((x) => `pages/${x}`)]) {
      for (const m of read(f).matchAll(/\bgo\('([^']+)'/g)) expect(ids.has(m[1]), `${f} links to ${m[1]}`).toBe(true);
    }
  });

  it('the menu gives every page exactly one place, and stays short enough to read at a glance', () => {
    const items = VX.MENU.flatMap((s) => s.items);
    const placed = items.flatMap((i) => i.pages);
    expect(new Set(placed).size).toBe(placed.length);
    expect([...placed].sort()).toEqual(VX.pages().filter((p) => !p.hidden).map((p) => p.id).sort());
    expect(new Set(items.map((i) => i.title)).size).toBe(items.length);
    expect(items.length).toBeLessThanOrEqual(22);
    for (const i of items) {
      expect(indexHtml, i.title).toContain(`id="i-${i.icon}"`);
      expect(i.pages.length, i.title).toBeLessThanOrEqual(7);
    }
  });

  it('every group has its own pages', () => {
    const counts = Object.fromEntries(GROUPS.map((g) => [g, VX.pages().filter((p) => p.group === g && !p.hidden).length]));
    expect(counts).toEqual({ Home: 6, People: 11, Music: 12, Notifications: 8, 'App Settings': 7, Health: 5, Growth: 4, System: 5 });
  });

  it('each page declares its own section and place, with no two pages sharing a place', () => {
    const order = (p: PageDef) => (p as { order?: number }).order ?? 50;
    const menu = (g: string) => VX.pages().filter((p) => p.group === g && !p.hidden).sort((a, b) => order(a) - order(b));
    for (const g of GROUPS) {
      const places = menu(g).map(order);
      expect(new Set(places).size, `${g}: two pages share a place`).toBe(places.length);
    }
    const titles = (g: string) => menu(g).map((p) => p.title);
    expect(titles('Home')).toEqual(['Dashboard', 'Listening Now', 'Recent Activity', 'Listen Together Rooms', 'Room Reports', 'Smart Alerts']);
    expect(titles('People')).toEqual(['All Users', 'Top Listeners', 'At Risk', 'Feedback', 'Where Users Are', 'How Much They Listen', 'When They Listen', 'Do They Come Back', 'Sign-up Journey', 'Phones & Browsers', 'Feature Use']);
    expect(titles('Music')).toEqual(['Top Songs', 'Rising Songs', 'Top Artists', 'Languages', 'Trending', 'Songs People Skip', 'Songs With Problems', 'Search Overview', 'Searches That Found Nothing', 'Pins & Synonyms', 'Find Music', 'Blocked Songs & Albums']);
    expect(titles('Notifications')).toEqual(['Send Notification', 'Send Email', 'Sent History', 'Saved Audiences', 'Notification Rules', 'Setup Check', 'Automatic Notifications', 'Email Results']);
    expect(titles('Health')).toEqual(['App Errors', 'Server Checks', 'Music Sources', 'App Versions', 'API Keys Status']);
    expect(titles('Growth')).toEqual(['Google Search', 'Page Check', 'Search Console', 'A/B Tests']);
    expect(titles('System')).toEqual(['Database Tables', 'Scheduled Jobs', 'Change Log', 'Database Maintenance', 'Admins & Roles']);
    // No page declares an old section name any more (core.js no longer folds them).
    expect(read('core.js')).not.toContain('GROUP_MOVES');
  });

  it('App Settings pages are listed under one group, in the spec order', () => {
    const titles = VX.pages().filter((p) => p.group === 'App Settings').sort((a, b) => ((a as { order?: number }).order ?? 0) - ((b as { order?: number }).order ?? 0)).map((p) => p.title);
    expect(titles).toEqual(['Home Screen', 'Features', 'App Updates', 'Maintenance', 'Search & Music Sources', 'Help Center', 'Data & Privacy']);
    // Notification Rules lives with the other notification pages.
    expect(VX.pages().find((p) => p.id === 'notification-rules')?.group).toBe('Notifications');
  });

  it('uses the plain words from the spec: no Publish, App default, Device only or usage sharing', () => {
    for (const f of ['index.html', 'app.js', ...KIT, ...pageFiles.map((x) => `pages/${x}`)]) {
      const src = read(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
      expect(src, f).not.toMatch(/['"`>][^'"`<]*\b(Publish|App default|Device only|devices sharing usage|usage sharing)\b/);
    }
  });

  it('the console talks to the database only through the Worker (/api/admin), never to Supabase', () => {
    // supabase.co is the database's own address; a link to the dashboard (supabase.com) is fine.
    for (const f of ['index.html', 'core.js', 'app.js', ...KIT, ...pageFiles.map((x) => `pages/${x}`)]) {
      expect(read(f), f).not.toMatch(/supabase\.co\b|supabase-js|service_role|SUPABASE_SERVICE_ROLE_KEY=/);
    }
    const apiPaths = new Set<string>();
    for (const f of [...KIT, ...pageFiles.map((x) => `pages/${x}`)]) for (const m of read(f).matchAll(/VX\.api\.(?:get|post)\('([^']+)'/g)) apiPaths.add(m[1]);
    // /changelog.json is the static release-notes file of this same site (App Versions → What's new in the console).
    for (const p of apiPaths) expect(p, p).toMatch(/^\/api\/(admin\/|version$)|^\/changelog\.json$/);
  });
});

describe('no markup from strings', () => {
  const files = ['core.js', 'app.js', ...KIT, ...pageFiles.map((f) => `pages/${f}`)];
  it.each(files)('%s never assigns HTML strings', (f) => {
    const src = read(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    expect(src).not.toMatch(/\.innerHTML\s*[+]?=/);
    expect(src).not.toMatch(/\.outerHTML\s*=/);
    expect(src).not.toMatch(/insertAdjacentHTML|document\.write|\beval\(|new Function\(/);
  });

  it.each(pageFiles)('pages/%s goes through VX.api (owner token on our routes, never on third-party hosts)', (f) => {
    expect(read(`pages/${f}`)).not.toMatch(/(^|[^.\w])fetch\(|XMLHttpRequest|navigator\.sendBeacon/);
  });

  it('VX.h renders data as text', () => {
    const el = VX.h('div', HOSTILE, VX.h('span', { title: HOSTILE }, HOSTILE));
    expect(el.querySelector('img')).toBeNull();
    expect(el.textContent).toContain('<img');
  });
});

function makeCtx(params: Record<string, string> = {}) {
  return {
    tab: null,
    page: 'test',
    range: { key: '7', days: 7, from: null, to: null, label: 'Last 7 days' },
    onLeave: () => {},
    stamp: () => {},
    params,
    setParam: (k: string, v: string) => { params[k] = v; },
    refresh: () => {},
    every: () => {},
    onDispose: () => {},
    go: () => {},
  };
}

async function renderAll(respond: (path: string) => ApiRes): Promise<Array<{ where: string; text: string; error?: unknown }>> {
  const api = VX.api;
  const orig = { get: api.get, post: api.post, blob: api.blob };
  api.get = (path: unknown) => Promise.resolve(respond(String(path)));
  api.post = (path: unknown) => Promise.resolve(respond(String(path)));
  api.blob = () => Promise.resolve({ ok: false, status: 0 });
  const out: Array<{ where: string; text: string; error?: unknown }> = [];
  try {
    for (const p of VX.pages()) {
      for (const t of p.tabs ?? [{ id: '', label: '', render: p.render as Tab['render'] }]) {
        const host = document.createElement('div');
        document.body.appendChild(host);
        const where = `${p.id}${t.id ? '/' + t.id : ''}`;
        try {
          await Promise.resolve(t.render(host, makeCtx()));
          await flush();
          out.push({ where, text: host.textContent ?? '' });
        } catch (error) {
          out.push({ where, text: host.textContent ?? '', error });
        }
        host.remove();
        document.querySelectorAll('#drawer, .scrim').forEach((n) => n.remove());
      }
    }
  } finally {
    Object.assign(api, orig);
  }
  return out;
}

const BAD_TEXT = /\bundefined\b|\bNaN\b|\[object Object\]/;

describe('empty and failing answers', () => {
  it('every page and tab renders from empty answers without errors or junk text', async () => {
    const results = await renderAll(() => ({ ok: true, status: 200, data: {}, error: null, message: '' }));
    const failures = results.filter((r) => r.error || BAD_TEXT.test(r.text)).map((r) => `${r.where}: ${r.error ? String(r.error) : r.text.match(BAD_TEXT)?.[0]}`);
    expect(failures).toEqual([]);
    const tabs = VX.pages().reduce((n, p) => n + (p.tabs ? p.tabs.length : 1), 0);
    expect(results.length).toBe(tabs);
    expect(tabs).toBeGreaterThanOrEqual(40);
  });

  it('every page and tab shows an error state, not a crash, when the server fails', async () => {
    const results = await renderAll(() => ({ ok: false, status: 502, data: { error: 'upstream_unavailable' }, error: 'upstream_unavailable', message: 'The server could not answer right now.' }));
    const failures = results.filter((r) => r.error || BAD_TEXT.test(r.text)).map((r) => `${r.where}: ${r.error ? String(r.error) : 'junk text'}`);
    expect(failures).toEqual([]);
  });
});

describe('the daily request meter (Server Checks)', () => {
  const card = (d: unknown): HTMLElement => (window as unknown as { VX: { health: { meterCard: (d: unknown, ctx: unknown) => HTMLElement } } }).VX.health.meterCard(d, makeCtx());
  it('without its two keys it is a setup card that names them', () => {
    const t = card({ configured: false, missing: ['CF_ANALYTICS_TOKEN', 'CF_ACCOUNT_ID'], allowance: 100000 }).textContent ?? '';
    expect(t).toContain('Daily request meter is not set up');
    expect(t).toContain('CF_ANALYTICS_TOKEN');
    expect(t).toContain('Account Analytics');
    expect(t).not.toMatch(BAD_TEXT);
  });
  it('shows today’s count against the allowance, and warns from 80%', () => {
    const ok = card({ configured: true, requests: 41250, errors: 0, allowance: 100000, resetsAt: '2026-11-18T00:00:00.000Z', checkedAt: new Date().toISOString(), byScript: [{ script: 'vinax-api', requests: 41250, errors: 0 }], byStatus: [{ status: 'success', requests: 41250 }] });
    expect(ok.textContent).toContain('Server requests today');
    expect(ok.textContent).toContain('41%');
    expect(ok.querySelector('.notice')).toBeNull();
    expect(ok.querySelector('[role="meter"]')?.getAttribute('aria-valuenow')).toBe('41');
    const high = card({ configured: true, requests: 86000, allowance: 100000, byScript: [], byStatus: [] });
    expect(high.querySelector('.notice.warn')?.textContent).toContain('86% used');
    expect(card({ configured: true, requests: 100500, allowance: 100000 }).querySelector('.notice.bad')?.textContent).toContain('run out');
    expect(card({ configured: true }).textContent).not.toMatch(BAD_TEXT);
  });
});

describe('charts', () => {
  const axis = (values: number[]): string[] => {
    const ui = (VX as unknown as { ui: { chart: (o: unknown) => HTMLElement } }).ui;
    const el = ui.chart({ labels: values.map((_, i) => `d${i}`), series: [{ name: 'n', values }], type: 'bar' });
    return [...el.querySelectorAll('.chart-y span')].map((s) => s.textContent ?? '');
  };

  it('a count axis is whole numbers with no repeated labels', () => {
    // 14.0.1: a top of 1 over four divisions printed "1 1 1 0 0" on a young
    // database's Overview charts.
    expect(axis([0, 0, 1])).toEqual(['0', '1']);
    expect(axis([2, 1, 0])).toEqual(['0', '1', '2']);
    expect(axis([5, 2])).toEqual(['0', '1', '2', '3', '4', '5']);
    expect(axis([7, 1])).toEqual(['0', '2', '4', '6', '8', '10']);
    expect(axis([20, 1])).toEqual(['0', '5', '10', '15', '20']);
    for (const v of [[1], [2], [3], [4], [6], [9], [13], [48], [250], [999]]) {
      const labels = axis(v);
      expect(new Set(labels).size, `distinct labels for ${v}`).toBe(labels.length);
    }
  });

  it('a fractional axis keeps four divisions', () => {
    expect(axis([0.5, 0.25]).length).toBe(5);
  });
});
