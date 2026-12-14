import { test, expect, type Page } from './support/test';
import { latestNotesFingerprint } from '../src/constants/changelog';

/**
 * Home request load — measured, not estimated. Counts catalogue calls the
 * Home page makes (a) on first paint with nothing scrolled, (b) after
 * scrolling to the bottom, and (c) with the owner having disabled several
 * shelves. Every /api call is answered with an empty payload so the count
 * reflects what the page ASKS for, not what the catalogue returns.
 *
 * Run with E2E_PRINT_REQUESTS=1 to print the per-endpoint tallies.
 */
interface Song {
  kind: 'song'; id: string; title: string; subtitle: string; artists: { id: string; name: string }[];
  album: { id: string; name: string }; images: { quality: string; url: string }[]; audio: { quality: string; url: string }[];
  duration: number; language: string; year: string; explicit: boolean; hasLyrics: boolean; playCount: number;
}
const songs = (base: string): Song[] =>
  Array.from({ length: 14 }, (_, i) => ({
    kind: 'song' as const, id: `s${i}`, title: `Song ${i}`, subtitle: `Artist ${i % 4}`,
    artists: [{ id: `a${i % 4}`, name: `Artist ${i % 4}` }], album: { id: `al${i % 3}`, name: `Album ${i % 3}` },
    images: [{ quality: '500x500', url: `${base}/icons/icon.svg` }], audio: [{ quality: '160kbps', url: `${base}/x.mp4` }],
    duration: 200 + i, language: 'telugu', year: '2020', explicit: false, hasLyrics: false, playCount: 10,
  }));

/**
 * Home's mixes and shelves follow the time of day, and so does what they ask
 * for. Left on the real clock, the first-paint count was 35 in the morning,
 * evening and night and 41 or 42 from noon to 5 pm, so the same build passed
 * or failed by the hour it ran (2026-12-14). Every test sets its own hour.
 */
const MORNING = '2026-12-14T11:15:00+05:30';
const AFTERNOON = '2026-12-14T15:15:00+05:30';

async function seed(page: Page, baseURL: string, ownerHidden: string[] | null, at = MORNING): Promise<void> {
  const list = songs(baseURL);
  const now = new Date(at).getTime();
  await page.clock.setSystemTime(now);
  const entries = Array.from({ length: 30 }, (_, i) => ({ song: list[i % list.length], ts: now - i * 3_600_000, completed: i % 2 === 0 }));
  await page.addInitScript(
    ({ list, entries, fp }) => {
      // Home picks random variants and page offsets so its shelves stay
      // fresh. With every search answered empty, each shelf walks its whole
      // fallback ladder, and when two shelves happen to draw the same query
      // and page they count once: the tally moved between 34 and 37 with luck
      // alone and failed the ceiling about two runs in three (2026-12-07). A
      // seeded generator makes every run ask the same things.
      let seed = 0x2f6e2b1;
      Math.random = () => {
        seed |= 0;
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
      localStorage.setItem('vinax.settings.v1', JSON.stringify({ state: { theme: 'dark', pinnedLanguages: ['telugu', 'hindi'] }, version: 3 }));
      localStorage.setItem('vinax.library.v1', JSON.stringify({ state: { favorites: list.slice(0, 5), saved: [], collections: [], hiddenSongIds: [], later: [], hiddenArtists: [] }, version: 0 }));
      localStorage.setItem('vinax.history.v1', JSON.stringify({ state: { entries }, version: 0 }));
      localStorage.setItem('vinax.onboarded.v1', 'true');
      localStorage.setItem('vinax.user-name', JSON.stringify('Tester'));
      localStorage.setItem('vinax.user-handle', JSON.stringify('tester'));
      localStorage.setItem('vinax.analytics-consent', 'false');
      localStorage.setItem('vinax.last-seen-version', JSON.stringify(fp));
      localStorage.removeItem('vinax.home.design.v1');
    },
    { list, entries, fp: latestNotesFingerprint() },
  );
  const tally = new Map<string, number>();
  const queries = new Set<string>();
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (!url.origin.startsWith('http://localhost')) return route.abort();
    if (url.pathname.startsWith('/api/')) {
      const key = url.pathname.startsWith('/api/cat/') ? 'catalog' : url.pathname;
      tally.set(key, (tally.get(key) ?? 0) + 1);
      // One LOGICAL search = one distinct query string; the API client walks a
      // ladder of alternative paths/providers per search when a provider
      // answers with an unsupported shape (as this mock does), so raw HTTP
      // counts overstate what the page asked for.
      if (key === 'catalog') {
        const q = (url.searchParams.get('query') ?? url.searchParams.get('q') ?? url.pathname).toLowerCase();
        queries.add(`${q}|p${url.searchParams.get('page') ?? url.searchParams.get('p') ?? '1'}`);
      }
      if (url.pathname === '/api/appconfig' && url.searchParams.get('key') === 'client') {
        return route.fulfill({ json: ownerHidden ? { homeLayout: { title: 'Owner', description: 'd', order: [], hidden: ownerHidden } } : {} });
      }
      return route.fulfill({ json: {} });
    }
    return route.continue();
  });
  (page as unknown as { __tally: Map<string, number>; __queries: Set<string> }).__tally = tally;
  (page as unknown as { __tally: Map<string, number>; __queries: Set<string> }).__queries = queries;
}

const catalogCount = (page: Page): number => (page as unknown as { __tally: Map<string, number> }).__tally.get('catalog') ?? 0;
const searchCount = (page: Page): number => (page as unknown as { __queries: Set<string> }).__queries.size;

async function settle(page: Page, ms = 2500): Promise<void> {
  // Wait until the catalogue count stops moving for `ms`.
  let last = -1;
  let stable = 0;
  const started = Date.now();
  while (stable < ms && Date.now() - started < 20_000) {
    const n = catalogCount(page);
    if (n === last) stable += 250;
    else { stable = 0; last = n; }
    await page.waitForTimeout(250);
  }
}

async function openHome(page: Page): Promise<void> {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.vx-hero', { timeout: 20_000 });
  await settle(page);
}

const report = (label: string, page: Page): void => {
  const t = (page as unknown as { __tally: Map<string, number> }).__tally;
  const q = (page as unknown as { __queries: Set<string> }).__queries;
  const line = `[home-requests] ${label}: searches=${q.size} catalogHttp=${t.get('catalog') ?? 0} other=${[...t.entries()].filter(([k]) => k !== 'catalog').map(([k, v]) => `${k}:${v}`).join(',')}`;
  if (process.env.E2E_PRINT_REQUESTS) {
    console.log(line);
    console.log('[home-requests] queries: ' + [...q].sort().join(' ; '));
  }
};

test.describe('Home request load', () => {
  test('first paint asks the catalogue for the hero and the first two blocks only', async ({ page, baseURL }) => {
    await seed(page, baseURL!, null);
    await openHome(page);
    report('initial', page);
    const initial = searchCount(page);
    expect(initial).toBeGreaterThan(0);
    // Measured 2026-09-16 on this seed (two pinned languages, 30 plays,
    // five favourites): the untouched HEAD fired 45 logical searches (226
    // HTTP calls through the fallback ladder) before any scroll; with
    // visibility-mounted blocks it is 18 (124). The hero (mixes + daily +
    // trending) and the first two blocks are all that may run unscrolled.
    // 2026-09-21 (7.2): 23 on an idle machine. This seed writes history and
    // favourites but no taste profile, so the cold-start path adds the liked
    // songs' artists and languages as extra searches — on a device with a
    // profile they do not run, and in production the gather's soft deadline
    // drops whatever has not answered (here every mock answers instantly).
    // The ceiling is 28 to leave room for that timing, not for new sources:
    // a real increase in what Home asks for must be measured and justified here.
    // 2026-10-29 (1.2.5): 29 measured. Trending Now asks the catalogue's
    // trending feed (/trending/songs) first; this mock answers it empty, so
    // the old searches still run after it (+1). With the feed answering, those
    // four "trending now" searches do not run at all. Ceiling 28 -> 30.
    // 2026-10-31 (1.3.11): 32–35 measured locally over five runs, 33 in each
    // of three CI runs. #177 made Home read two shared feeds, /home and
    // /trending; this mock answers both empty, so they count (+2) and the
    // shelves behind them still fall back to their searches. With the feeds
    // answering, those fallback searches do not run. Ceiling 30 -> 36.
    // 2026-12-07 (1.25.0): with Math.random seeded (see seed()) it is 36 on
    // every run, where luck used to give 34 to 37. The ceiling keeps one
    // search of room for a slower runner's timing. Ceiling 36 -> 37.
    expect(initial).toBeLessThanOrEqual(37);
    // Scrolling must still load the rest. Step down the page the way a
    // listener does: since 8.4.0 Home ends with the About VinaX text, and an
    // instant jump to the very bottom lands past the visibility-mounted
    // blocks without ever bringing them near the viewport.
    for (let i = 0; i < 40; i += 1) {
      await page.evaluate(() => {
        document.querySelector('#main-content')?.scrollBy(0, 500);
        window.scrollBy(0, 500);
      });
      await page.waitForTimeout(120);
    }
    await settle(page);
    report('after-scroll', page);
    expect(searchCount(page)).toBeGreaterThan(initial);
  });

  test('the afternoon asks for no more than its own few extra searches', async ({ page, baseURL }) => {
    // Measured 2026-12-14: 41 here, against 35 in the morning. With every
    // search answered empty, the afternoon's shelves walk six steps further
    // down their fallback ladders. One search of room, as above.
    await seed(page, baseURL!, null, AFTERNOON);
    await openHome(page);
    report('afternoon', page);
    expect(searchCount(page)).toBeLessThanOrEqual(42);
  });

  test('owner-disabled shelves never fetch', async ({ page, baseURL }) => {
    await seed(page, baseURL!, ['moods', 'artists', 'albums', 'discovery', 'seasonal', 'daypicks']);
    await openHome(page);
    for (let i = 0; i < 6; i += 1) {
      await page.evaluate(() => document.querySelector('#main-content')?.scrollTo(0, 1e9));
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await page.waitForTimeout(400);
    }
    await settle(page);
    report('owner-hidden-scrolled', page);
    const text = await page.evaluate(() => document.body.innerText);
    expect(text).not.toMatch(/Mood Playlists|Trending Artists|Trending Albums/i);
    // The six hidden blocks account for the mood (6), artists, albums, day
    // picks, seasonal and the whole discovery band — none may be requested.
    // Measured: HEAD still ran all 46 searches with these hidden; now 22.
    const queries = [...(page as unknown as { __queries: Set<string> }).__queries];
    // 1.14.0: the shelves' own requests (first pages) are counted on their
    // own, with a firm ceiling: 16 every run. The endless feed below them
    // loads later pages (p3, p4…) for as long as the test keeps scrolling, so
    // the total moved between 16 and 31 with timing alone and failed the old
    // single ceiling of 30 about one run in three, before and after 1.14.0.
    // The total keeps a looser ceiling against runaway fetching.
    expect(queries.filter((q) => q.endsWith('|p1')).length, 'shelf requests').toBeLessThanOrEqual(20);
    expect(searchCount(page)).toBeLessThanOrEqual(40);
    // Mood-shelf queries by their exact seed phrases — the endless feed's own
    // templates ("party songs", "chill lofi songs") must not count as a hit.
    expect(queries.some((q) => /gym motivation|lofi relax|focus study|soothing ambient|party dance hits|road trip driving|morning fresh|evening relax|rainy day monsoon|feel good happy/.test(q)), 'no mood-shelf query').toBe(false);
    expect(queries.some((q) => /trending albums|artists 2026|underrated|new .* artists/.test(q)), 'no artists/albums/discovery query').toBe(false);
  });
});
