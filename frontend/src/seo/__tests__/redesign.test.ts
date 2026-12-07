/**
 * 2026-12-07 SEO redesign: the A–Z pages, the lists Home and the browse
 * pages carry, the "Trending now" block, the visible breadcrumbs, and kept
 * pages brought up to "VinaX Music" without a re-render.
 */
import { describe, expect, it } from 'vitest';
import {
  AZ_PAGE_SIZE, auditHtml, azEntryFromHtml, azGroups, azIndexHtml, azLetter, azLetterHtml, azPath, azPaths, browseSections, entityHtml, entityLinkCount, fromCatalogSong,
  ORIGIN, pageSeo, refreshEntityHtml, songPage, staticHtml, withTrending, type AzEntry,
} from '../index';

const SHELL = `<!DOCTYPE html><html><head><meta charset="utf-8"/><title>VinaX</title><meta name="description" content="x"/><meta property="og:title" content="VinaX"/><link rel="canonical" href="${ORIGIN}/"/></head><body><div id="root"><div id="seo-slot"></div></div></body></html>`;

const RAAVANA = fromCatalogSong({
  id: 'dG7VkQKS', name: 'Raavana', type: 'song', year: '2017', duration: 258, language: 'telugu',
  album: { id: '67204435', name: 'Jai Lava Kusa' },
  artists: { primary: [{ id: '473376', name: 'Divya Kumar' }], all: [{ id: '473376', name: 'Divya Kumar', role: 'singer' }, { id: '1', name: 'Jr NTR', role: 'starring' }] },
  image: [{ quality: '500x500', url: 'https://c.saavncdn.com/430/x-500x500.jpg' }],
})!;

const songs = (n: number, start = 'S'): AzEntry[] => Array.from({ length: n }, (_, i) => ({ path: `/song/${start.toLowerCase()}${i}-abcdefg${i % 10}`, name: `${start}ong ${String(i).padStart(4, '0')}`, note: `Singer ${i} · Film ${i} · Telugu · 2026`, tag: 'Song' }));

describe('A–Z pages', () => {
  it('files a name under its first Latin letter, everything else under 0–9', () => {
    expect(azLetter('Raavana')).toBe('r');
    expect(azLetter('“Éxito”')).toBe('e');
    expect(azLetter('1999')).toBe('0-9');
    expect(azLetter('ரவுடி பேபி')).toBe('0-9');
  });

  it('groups each kind by letter, sorted, split into pages', () => {
    const entries = [...songs(AZ_PAGE_SIZE + 5), { path: '/album/jai-lava-kusa-67204435', name: 'Jai Lava Kusa', tag: 'Movie soundtrack' }, { path: '/playlist/x-1', name: 'Ignored' }];
    const g = azGroups(entries);
    expect(g.get('songs')!.get('s')).toHaveLength(2);
    expect(g.get('songs')!.get('s')![1]).toHaveLength(5);
    expect(g.get('albums')!.get('j')![0][0].name).toBe('Jai Lava Kusa');
    expect(azPaths(g)).toEqual(expect.arrayContaining(['/songs/', '/songs/s', '/songs/s-2', '/albums/', '/albums/j']));
    expect(azPaths(g)).not.toContain('/artists/');
    expect(azPath('songs', 'a', 3)).toBe('/songs/a-3');
  });

  it('writes letter and index pages that pass the crawler check and link every page', () => {
    const g = azGroups(songs(30));
    const letters = g.get('songs')!;
    const html = azLetterHtml(SHELL, 'songs', 's', 1, letters.get('s')!, letters);
    const a = auditHtml('/songs/s', html, ORIGIN);
    expect(a.issues).toEqual([]);
    expect(a.title).toBe('Songs Starting with S - Telugu, Hindi & Tamil Songs | VinaX Music');
    expect(a.jsonLd).toEqual(expect.arrayContaining(['CollectionPage', 'ItemList', 'BreadcrumbList']));
    expect(entityLinkCount(html)).toBe(30);
    const index = azIndexHtml(SHELL, 'songs', letters);
    expect(auditHtml('/songs/', index, ORIGIN).issues).toEqual([]);
    expect(index).toContain('href="/songs/s"');
  });

  it('reads the name and the grey line back from a built page', () => {
    const html = entityHtml(SHELL, songPage(RAAVANA), () => null);
    expect(azEntryFromHtml('/song/raavana-dG7VkQKS', html)).toEqual({ path: '/song/raavana-dG7VkQKS', name: 'Raavana', note: 'Divya Kumar · Jai Lava Kusa · Telugu · 2017', tag: 'Song' });
  });
});

describe('entity pages', () => {
  it('show the breadcrumb trail and the brand line people search for', () => {
    const html = entityHtml(SHELL, songPage(RAAVANA), () => null);
    expect(html).toContain('<nav aria-label="Breadcrumb"><p><a href="/">Home</a> › <a href="/telugu-songs/">Telugu Songs</a> › <a href="/album/jai-lava-kusa-67204435">Jai Lava Kusa</a> › Raavana</p></nav>');
    expect(html).toContain('VinaxMusic');
    expect(html).toContain('href="/songs/"');
  });

  it('carry a "Trending now" block that a later build replaces, never doubles, and that leaves the page itself out', () => {
    const html = entityHtml(SHELL, songPage(RAAVANA), () => null);
    const rows = [{ path: '/song/raavana-dG7VkQKS', title: 'Raavana' }, { path: '/song/other-abcdefgh', title: 'Other', artist: 'Someone' }];
    const once = withTrending(html, '/song/raavana-dG7VkQKS', rows);
    const twice = withTrending(once, '/song/raavana-dG7VkQKS', rows);
    expect(twice).toBe(once);
    expect(once).toContain('<h2>Trending now on VinaX Music</h2><ol><li><a href="/song/other-abcdefgh">Other</a> — Someone</li></ol>');
    expect(once.match(/seo-trending/g)).toHaveLength(1);
    expect(auditHtml('/song/raavana-dG7VkQKS', once, ORIGIN).issues).toEqual([]);
  });

  it('a page an earlier build wrote takes "VinaX Music" where it fits, and today\'s nav', () => {
    const old =
      `<html><head><title>Raavana - Song by Divya Kumar | Jai Lava Kusa | VinaX</title><meta name="description" content="Listen to Raavana online. Stream free on VinaX."/>` +
      `<meta property="og:title" content="Raavana - Song by Divya Kumar | Jai Lava Kusa | VinaX"/></head><body><main id="seo-content"><h1>Raavana</h1><p>Song</p><p>Stream more songs free on VinaX.</p>` +
      `<nav aria-label="VinaX"><a href="/">Home</a></nav></main></body></html>`;
    const out = refreshEntityHtml(old);
    expect(out).toContain('<title>Raavana - Song by Divya Kumar | Jai Lava Kusa | VinaX Music</title>');
    expect(out).toContain('<meta property="og:title" content="Raavana - Song by Divya Kumar | Jai Lava Kusa | VinaX Music"/>');
    expect(out).toContain('content="Listen to Raavana online. Stream free on VinaX Music."');
    expect(out).toContain('Stream more songs free on VinaX Music.');
    expect(out).toContain('href="/artists/"');
    expect(refreshEntityHtml(out)).toBe(out);
    // A title with no room keeps the short brand.
    const long = `<title>${'x'.repeat(63)} | VinaX</title>`;
    expect(refreshEntityHtml(long)).toBe(long);
  });
});

describe('Home and the browse pages', () => {
  const entries = [
    ...songs(40),
    ...Array.from({ length: 25 }, (_, i) => ({ path: `/album/film-${i}-${100 + i}`, name: `Film ${i}`, tag: i % 2 ? 'Movie soundtrack' : 'Album' })),
    ...Array.from({ length: 25 }, (_, i) => ({ path: `/artist/singer-${i}-${200 + i}`, name: `Singer ${i}`, tag: 'Artist' })),
  ];
  const rows = Array.from({ length: 30 }, (_, i) => ({ path: `/song/s${i}-abcdefg${i % 10}`, id: `x${i}`, title: `Song ${i}`, artist: 'Singer', album: 'Film', lang: 'telugu', year: 2026, plays: 1000 - i }));
  const sections = browseSections(entries, (p) => (p.endsWith('-200') ? 99 : 0), rows, 2026);

  it('Home links trending songs, films, albums, artists and the A–Z pages', () => {
    expect(entityLinkCount(sections['/'])).toBeGreaterThanOrEqual(60);
    expect(sections['/']).toContain('<h2>Trending now</h2>');
    expect(sections['/']).toContain('href="/songs/"');
    // The most linked page comes first.
    expect(sections['/top-artists'].indexOf('/artist/singer-0-200')).toBeLessThan(sections['/top-artists'].indexOf('/artist/singer-1-201'));
  });

  it('no browse page is left without links (the Soft 404 Search Console reported on /most-searched)', () => {
    for (const route of ['/most-searched', '/top-artists', '/movies', '/discover']) expect(entityLinkCount(sections[route]), route).toBeGreaterThanOrEqual(10);
    // Too few playlists: that list is left out, the albums still fill the page.
    expect(sections['/top-playlists']).not.toContain('Top playlists');
  });

  it('one album or singer cannot fill a list; chart songs lead', () => {
    const same = Array.from({ length: 20 }, (_, i) => ({ path: `/song/kid-${i}-abcdefg${i % 10}`, name: `Kid ${i}`, note: 'Sach Din · Kids Party Hits · English · 2025', tag: 'Song' }));
    const other = Array.from({ length: 20 }, (_, i) => ({ path: `/song/hit-${i}-hgfedcb${i % 10}`, name: `Hit ${i}`, note: `Singer ${i} · Film ${i} · Hindi · 2026`, tag: 'Song' }));
    const s = browseSections([...same, ...other], (p) => (p.includes('/kid-') ? 50 : 1), [{ path: other[5].path, title: 'Hit 5', artist: 'Singer 5', album: 'Film 5', lang: 'hindi', year: 2026, plays: 9 }], 2026)['/most-searched'];
    // Each listed song appears twice: the link and the ItemList entry.
    expect((s.match(/<a href="\/song\/kid-/g) ?? []).length).toBe(2);
    expect(s.indexOf(other[5].path)).toBeLessThan(s.indexOf('/song/kid-'));
  });

  it('personal and player pages are noindex', () => {
    const html = staticHtml(SHELL, pageSeo('/made-for-you')!, '', { pathsWithSlash: new Set() });
    expect(html).toContain('<meta name="robots" content="noindex,follow"/>');
    expect(auditHtml('/made-for-you/', html, ORIGIN).noindex).toBe(true);
  });
});
