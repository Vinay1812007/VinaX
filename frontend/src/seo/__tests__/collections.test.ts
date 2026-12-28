/** The collection pages: read back from built pages, grouped, written, linked, and known to the app. */
import { describe, expect, it } from 'vitest';
import { isCollectionPath } from '@/constants/collections';
import {
  auditHtml, buildCollections, castOf, COLLECTION_MIN, collectionHtml, CollectionIndex, collectionIndexes, collectionIndexHtml, collectionIndexPath, collectionSections, entityHtml, entityLinkCount,
  entitySitemaps, factFromHtml, fromCatalogSong, isPerson, ORIGIN, sitemapPaths, songPage, withoutReissueYears, withRelated, withTrending, type PageFact,
} from '../index';

const SHELL = `<!DOCTYPE html><html><head><meta charset="utf-8"/><title>VinaX</title><meta name="description" content="x"/></head><body><div id="root"><div id="seo-slot"></div></div></body></html>`;

const RAAVANA = fromCatalogSong({
  id: 'dG7VkQKS', name: 'Raavana', type: 'song', year: '2017', duration: 258, language: 'telugu', playCount: 1234567,
  album: { id: '67204435', name: 'Jai Lava Kusa' },
  artists: {
    primary: [{ id: '473376', name: 'Divya Kumar' }],
    all: [{ id: '473376', name: 'Divya Kumar', role: 'singer' }, { id: '2', name: 'Devi Sri Prasad', role: 'music' }, { id: '3', name: 'Simon and Co', role: 'lyricist' }, { id: '1', name: 'Jr NTR', role: 'starring' }],
  },
  image: [{ quality: '500x500', url: 'https://c.saavncdn.com/430/x-500x500.jpg' }],
})!;

const song = (i: number, over: Partial<PageFact> = {}): PageFact => ({
  path: `/song/song-${i}-abcd${String(i).padStart(4, '0')}`, kind: 'song', name: `Song ${String.fromCharCode(65 + (i % 26))}${i}`, tag: 'Song', note: `Singer ${i % 4} · Film ${i} · Telugu · 2017`,
  language: 'telugu', year: 2017, album: `Film ${i}`, singers: [`Singer ${i % 4} Rao`], music: ['A.R. Rahman'], lyrics: ['Traditional'], starring: ['Prabhas'], ...over,
});
const film = (i: number): PageFact => ({ path: `/album/film-${i}-${100 + i}`, kind: 'album', name: `Film ${i}`, tag: 'Movie soundtrack', note: 'Telugu · 2017', language: 'telugu', year: 2017, singers: [], music: [], lyrics: [], starring: [] });
const singer = (i: number): PageFact => ({ path: `/artist/singer-${i}-${200 + i}`, kind: 'artist', name: `Singer ${i} Rao`, tag: 'Artist', note: 'Singer · Telugu', language: 'telugu', role: 'Singer', singers: [], music: [], lyrics: [], starring: [] });

const FACTS = [
  ...Array.from({ length: 14 }, (_, i) => song(i)),
  song(20, { music: ['A. R. Rahman'] }),
  ...Array.from({ length: 16 }, (_, i) => song(100 + i, { year: 1984, music: [], starring: [] })),
  ...Array.from({ length: 5 }, (_, i) => song(200 + i, { language: 'hindi', year: 2001, music: [], starring: [] })),
  ...Array.from({ length: 7 }, (_, i) => film(i)),
  ...Array.from({ length: 12 }, (_, i) => singer(i)),
];
const all = buildCollections(FACTS, (p) => (p === song(3).path ? 9 : 0));
const index = new CollectionIndex(all);

describe('what a built page says about itself', () => {
  it('reads back a song page, a composer with "and" in the name whole', () => {
    const f = factFromHtml('/song/raavana-dG7VkQKS', entityHtml(SHELL, songPage(RAAVANA), () => null));
    expect(f).toEqual({
      path: '/song/raavana-dG7VkQKS', kind: 'song', name: 'Raavana', tag: 'Song', note: 'Divya Kumar · Jai Lava Kusa · Telugu · 2017', language: 'telugu', year: 2017, album: 'Jai Lava Kusa',
      singers: ['Divya Kumar'], music: ['Devi Sri Prasad'], lyrics: ['Simon and Co'], starring: ['Jr NTR'], plays: 1234567,
    });
    expect(factFromHtml('/playlist/x-1', '<main id="seo-content"><h1>X</h1><p>Playlist</p></main>')).toBeNull();
    expect(factFromHtml('/song/x-1', '<p>nothing</p>')).toBeNull();
  });

  it('a film song on a compilation: the film without a year, and the record it sits on', () => {
    const old = { ...RAAVANA, title: 'Pagale Vennela (From "Pooja Phalamu")', album: { id: '9', name: 'Classic Memorables of ANR' } };
    const page = songPage(old);
    expect(page.details).toEqual(expect.arrayContaining([['Movie', 'Pooja Phalamu'], ['Album', 'Classic Memorables of ANR']]));
    expect(JSON.stringify(page)).not.toContain('2017 Telugu movie Pooja Phalamu');
    expect(factFromHtml('/song/pagale-vennela-kwCjWLgI', entityHtml(SHELL, page, () => null))).toMatchObject({ album: 'Pooja Phalamu', record: 'Classic Memorables of ANR', year: 2017 });
  });

  it('the year of a compilation is not the year of its songs', () => {
    const rows = [
      song(1),
      song(2, { album: 'Pooja Phalamu', record: 'Memorables' }), song(3, { album: 'Prem Nagar', record: 'Memorables' }), song(4, { album: 'Memorables' }),
      song(5, { album: 'Gilli', record: 'Isai Sangamam' }), song(6, { album: 'Isai Sangamam' }),
      song(7, { album: 'Tamil on Repeat 2026' }), song(8, { album: 'Best of Deva' }), song(9, { album: undefined }), film(1),
    ];
    expect(withoutReissueYears(rows).map((f) => f.year)).toEqual([2017, undefined, undefined, undefined, undefined, 2017, undefined, undefined, 2017, 2017]);
    expect(rows[1].year).toBe(2017);
  });

  it('credits that name nobody are no person', () => {
    for (const n of ['Traditional', 'Traditional Xx', 'Various Artists', 'N/A', 'Unknown', '12']) expect(isPerson(n), n).toBe(false);
    for (const n of ['Pritam', 'A.R. Rahman', 'Nani']) expect(isPerson(n), n).toBe(true);
  });

  it('an actor credited on fewer than half of a film\'s songs is a slip', () => {
    const rows = [song(1, { album: 'JLK', starring: ['Jr NTR'] }), song(2, { album: 'JLK', starring: ['Jr NTR'] }), song(3, { album: 'JLK', starring: ['Jr NTR', 'Asin'] })];
    expect(castOf(rows).get(rows[2].path)).toEqual(['Jr NTR']);
  });
});

describe('the collections', () => {
  it('makes a page for each group with enough songs, and none for a thin one', () => {
    expect(all.map((c) => c.path).sort()).toEqual(['/actor/prabhas', '/composer/a-r-rahman', '/telugu-80s-songs', '/telugu-movie-songs-2017', '/telugu-singers', '/telugu-songs-1984', '/telugu-songs-2017', '/telugu-2010s-songs'].sort());
    // Two spellings are one person, under the one used most; "Traditional" wrote nothing.
    expect(index.byPath.get('/composer/a-r-rahman')).toMatchObject({ person: 'A.R. Rahman', total: 15 });
    expect(COLLECTION_MIN.year).toBeGreaterThan(5);
  });

  it('names films and albums, never a compilation', () => {
    const rows = Array.from({ length: 12 }, (_, i) => song(i, { album: ['Maas', 'Leo', 'Jersey', 'Tamil on Repeat 2026', 'Kollywood Hits'][i % 5] }));
    const text = buildCollections(rows).find((c) => c.family === 'year')!.paragraphs.join(' ');
    expect(text).toContain('They come from 3 films and albums');
    expect(text).not.toMatch(/Repeat|Kollywood/);
  });

  it('puts the best ranked song first', () => {
    expect(index.byPath.get('/telugu-songs-2017')!.items[0].path).toBe(song(3).path);
  });

  it('every address is one the app opens; others are not', () => {
    for (const c of all) expect(isCollectionPath(c.path), c.path).toBe(true);
    for (const p of ['/collections', '/collections/', '/actors', '/lyricist/x-y']) expect(isCollectionPath(p), p).toBe(true);
    for (const p of ['/telugu-songs', '/telugu-romantic-songs', '/klingon-songs-2017', '/telugu-songs-3017', '/composer/', '/song/x-1', '/telugu-songs-2017/x', '/collection/x']) expect(isCollectionPath(p), p).toBe(false);
  });

  it('every page passes the crawler check, with its own title, and links only to built pages and collections', () => {
    const paths = new Set(FACTS.map((f) => f.path));
    const titles = new Set<string>();
    for (const c of all) {
      const html = collectionHtml(SHELL, c, index, (n) => (n === 'A.R. Rahman' ? '/artist/a-r-rahman-456' : undefined));
      const a = auditHtml(c.path, html, ORIGIN);
      expect(a.issues, c.path).toEqual([]);
      expect(a.jsonLd).toEqual(expect.arrayContaining(['CollectionPage', 'ItemList', 'BreadcrumbList', 'FAQPage']));
      titles.add(a.title!);
      for (const m of html.matchAll(/href="(\/(?:song|album|artist)\/[^"]+)"/g)) expect(paths.has(m[1]) || m[1] === '/artist/a-r-rahman-456', m[1]).toBe(true);
      expect(entityLinkCount(html)).toBeGreaterThanOrEqual(COLLECTION_MIN[c.family]);
    }
    expect(titles.size).toBe(all.length);
    expect(collectionHtml(SHELL, index.byPath.get('/composer/a-r-rahman')!, index, () => '/artist/a-r-rahman-456')).toContain('href="/artist/a-r-rahman-456"');
  });

  it('writes the index pages that have something to list', () => {
    expect(collectionIndexes(index)).toEqual(['collections', 'composers', 'actors']);
    for (const n of collectionIndexes(index)) expect(auditHtml(collectionIndexPath(n), collectionIndexHtml(SHELL, n, index), ORIGIN).issues, n).toEqual([]);
    expect(collectionIndexHtml(SHELL, 'collections', index)).toContain('href="/telugu-songs-2017"');
    expect(collectionIndexes(new CollectionIndex([]))).toEqual([]);
    expect(collectionSections(new CollectionIndex([]))).toEqual({});
    expect(collectionSections(index)['/telugu-songs']).toContain('href="/telugu-movie-songs-2017"');
  });
});

describe('links from the entity pages', () => {
  it('a song links to its composer, cast, year, film year and decade, once however often it is built', () => {
    const f = song(1);
    const mine = index.forFact(f);
    expect(mine.map((c) => c.path)).toEqual(['/composer/a-r-rahman', '/actor/prabhas', '/telugu-songs-2017', '/telugu-movie-songs-2017', '/telugu-2010s-songs']);
    const html = withTrending(entityHtml(SHELL, songPage(RAAVANA), () => null), '/song/raavana-dG7VkQKS', [{ path: '/song/o-abcdefgh', title: 'O' }]);
    const once = withRelated(html, mine);
    expect(withRelated(once, mine)).toBe(once);
    expect(once.indexOf('seo-related')).toBeLessThan(once.indexOf('seo-trending'));
    expect(withRelated(once, [])).toBe(html);
    expect(auditHtml('/song/raavana-dG7VkQKS', once, ORIGIN).issues).toEqual([]);
  });
});

describe('sitemaps by kind', () => {
  it('splits each kind at the size, and loses nothing', () => {
    const paths = [...Array.from({ length: 5 }, (_, i) => `/song/s-${i}`), '/album/a-1', '/playlist/p-1'];
    const maps = entitySitemaps(paths, undefined, undefined, 2);
    expect(maps.map((m) => m.name)).toEqual(['sitemap-songs-1.xml', 'sitemap-songs-2.xml', 'sitemap-songs-3.xml', 'sitemap-albums-1.xml', 'sitemap-playlists-1.xml']);
    expect(maps.flatMap((m) => sitemapPaths(m.xml))).toEqual(paths);
  });
});
