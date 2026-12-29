/**
 * VinaX SEO — the engine every page a search engine reads comes from: the
 * brand graph, the site pages' words, the song / album / artist / playlist
 * pages, the HTML a crawler gets, the sitemaps, llms.txt and the growth rules.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { yearInIndia, 
  albumPage, albumTitle, artistPage, artistTitle, auditHtml, BRAND, brandGraph, brandTitle, chooseChartSongs, entityHtml, entityKey, entitySitemap, fitDesc, fitTitle,
  fromCatalogAlbum, fromCatalogArtist, fromCatalogSong, fromAppSong, hubsSitemap, injectSection, LANGUAGE_PAGES, languagePageSeo, linkedEntities, llmsTxt, matchLanguagePage, matchMoodPage,
  homeFeedRefs, minimumPages, moodHtml, moodPage, moodPageSeo, MOOD_PAGES, MOOD_PATHS, nextPages, ORIGIN, pageRoom, pageSeo, pageTitle, parseRefList, playlistPage, pruneEntityLinks,
  relatedRefs, shellOnly, sitemapIndex, sitemapPaths, songDesc, songIdsIn, songPage, songSections, songTitle, STATIC_PAGES, staticHtml, staticSitemap, wantedPages,
  type SeoSong,
} from '../index';

const SHELL = `<!DOCTYPE html><html><head><meta charset="utf-8"/><title>VinaX</title><meta name="description" content="x"/><meta property="og:title" content="VinaX"/><meta name="twitter:title" content="VinaX"/><link rel="canonical" href="${ORIGIN}/"/><script type="application/ld+json">{"@type":"Organization"}</script></head><body><div id="root"><div id="seo-slot"></div></div></body></html>`;

/** The catalogue's own shape for Raavana (musicapi, 2026-12-03). */
const RAAVANA = {
  id: 'dG7VkQKS', name: 'Raavana', type: 'song', year: '2017', releaseDate: '2017-09-03', duration: 258, label: 'T-Series', playCount: 2565779, language: 'telugu',
  copyright: '℗ 2017 Super Cassettes Industries Private Limited',
  album: { id: '67204435', name: 'Jai Lava Kusa' },
  artists: {
    primary: [{ id: '473376', name: 'Divya Kumar', role: 'primary_artists' }],
    all: [{ id: '455170', name: 'Devi Sri Prasad', role: 'music' }, { id: '473376', name: 'Divya Kumar', role: 'singer' }, { id: '455173', name: 'Chandrabose', role: 'lyricist' }, { id: '1', name: 'Jr NTR', role: 'starring' }],
  },
  image: [{ quality: '50x50', url: 'https://c.saavncdn.com/430/x-50x50.jpg' }, { quality: '500x500', url: 'https://c.saavncdn.com/430/x-500x500.jpg' }],
};

describe('the brand', () => {
  it('names VinaX the ways people search for it', () => {
    const g = brandGraph()['@graph'] as Array<Record<string, unknown>>;
    const site = g.find((n) => n['@type'] === 'WebSite')!;
    const org = g.find((n) => n['@type'] === 'Organization')!;
    for (const node of [site, org]) {
      expect(node.name).toBe('VinaX Music');
      expect(node.alternateName).toEqual(expect.arrayContaining(['VinaX', 'Vinax', 'Vinax Music', 'VinaxMusic', 'vinaxmusic', 'Music VinaX', 'MusicVinaX']));
      expect(node.alternateName).not.toContain('vinaxmusic.online');
    }
    expect(org.founder).toMatchObject({ '@type': 'Person', name: 'Sirimilla Vinay', sameAs: ['https://www.instagram.com/sirimilla_vinay/'] });
    expect(site.potentialAction).toMatchObject({ '@type': 'SearchAction' });
    expect(g.find((n) => n['@type'] === 'SoftwareApplication')).toMatchObject({ offers: { price: '0' }, isAccessibleForFree: true });
    expect(BRAND.description).toContain('VinaX Music');
  });

  it('adds the brand to a title once and keeps it under 70 characters', () => {
    expect(brandTitle('Top Charts')).toBe('Top Charts | VinaX Music');
    expect(brandTitle('About VinaX Music')).toBe('About VinaX Music');
    expect(brandTitle('Raavana - Song by Divya Kumar | Jai Lava Kusa | VinaX Music')).toBe('Raavana - Song by Divya Kumar | Jai Lava Kusa | VinaX Music');
    // No room for the full name: the short one.
    expect(brandTitle(`${'y'.repeat(60)}`)).toBe(`${'y'.repeat(60)} | VinaX`);
    expect(brandTitle('x'.repeat(90)).length).toBeLessThanOrEqual(70);
    expect(brandTitle('x'.repeat(90))).toMatch(/… \| VinaX$/);
  });
});

describe('the site pages', () => {
  it('every page has a title within 70 characters (with the brand) and a description within 50–160', () => {
    for (const p of [...STATIC_PAGES, ...LANGUAGE_PAGES, ...MOOD_PAGES]) {
      expect(pageTitle(p).length, `${p.path} title`).toBeLessThanOrEqual(70);
      expect(p.description.length, `${p.path} desc`).toBeGreaterThanOrEqual(50);
      expect(p.description.length, `${p.path} desc`).toBeLessThanOrEqual(160);
      expect(p.h1).toBeTruthy();
    }
    expect(MOOD_PAGES).toHaveLength(108);
    expect(LANGUAGE_PAGES).toHaveLength(12);
  });

  it('Home and About name VinaX Music; the browse pages are worded as people search', () => {
    expect(pageTitle(pageSeo('/')!)).toContain('VinaX Music');
    expect(pageTitle(pageSeo('/about')!)).toContain('VinaX Music');
    expect(pageSeo('/about')!.description).toContain('Vinax');
    expect(pageTitle(pageSeo('/new-releases')!)).toMatch(/^New Songs \d{4} - Latest Hindi, Telugu & Tamil Songs \| VinaX Music$/);
    expect(languagePageSeo('telugu', 2026).title).toBe('Telugu Songs 2026 - New & Top Telugu Hits Online');
    expect(moodPageSeo('telugu', 'romantic', 2026)).toMatchObject({ path: '/telugu-romantic-songs', title: 'Telugu Romantic Songs 2026 - Best Telugu Romantic Hits', h1: 'Telugu Romantic Songs' });
    expect(moodPageSeo('malayalam', 'devotional', 2026)!.title).toBe('Malayalam Devotional Songs 2026 - Best Devotional Hits');
    expect(pageTitle(moodPageSeo('malayalam', 'devotional', 2026)!)).toBe('Malayalam Devotional Songs 2026 - Best Devotional Hits | VinaX Music');
    expect(moodPageSeo('klingon', 'sad')).toBeNull();
    expect(pageSeo('/nope')).toBeNull();
    expect(matchMoodPage('/hindi-sad-songs')).toEqual({ language: 'hindi', mood: 'sad' });
    expect(matchMoodPage('/hindi-songs')).toBeNull();
    expect(matchLanguagePage('/hindi-songs')).toBe('hindi');
  });

  it('writes a Home page that passes the crawler check and carries the brand graph', () => {
    const html = staticHtml(SHELL, pageSeo('/')!, `<p>${'word '.repeat(70)}</p>`, { pathsWithSlash: new Set(['/charts']) });
    const a = auditHtml('/', html, ORIGIN);
    expect(a.issues).toEqual([]);
    expect(a.jsonLd).toEqual(expect.arrayContaining(['Organization', 'WebSite', 'SoftwareApplication']));
    expect(html).toContain('<meta property="og:site_name" content="VinaX Music"/>');
    expect((html.match(/<meta property="og:title"/g) ?? []).length).toBe(1);
    expect(html).not.toContain('{"@type":"Organization"}</script>');
    expect(html).toContain('href="/charts/"');
  });

  it('the plain shell is noindex with no canonical and no page text', () => {
    const html = shellOnly(SHELL, 'Sign in · VinaX');
    expect(html).toContain('<meta name="robots" content="noindex"/>');
    expect(html).not.toContain('rel="canonical"');
    expect(html).toContain('<title>Sign in · VinaX</title>');
    expect(auditHtml('/login', html, ORIGIN).noindex).toBe(true);
  });
});

describe('song pages', () => {
  const song = fromCatalogSong(RAAVANA)!;

  it('reads the catalogue shape: singers, composer and lyricist by role', () => {
    expect(song).toMatchObject({ id: 'dG7VkQKS', title: 'Raavana', album: { id: '67204435', name: 'Jai Lava Kusa' }, language: 'telugu', year: '2017', releaseDate: '2017-09-03', duration: 258, image: 'https://c.saavncdn.com/430/x-500x500.jpg' });
    expect(song.credits.map((c) => c.role)).toEqual(['music', 'singer', 'lyricist', 'starring']);
  });

  it('titles and describes the song the way Google ranks music pages', () => {
    expect(songTitle('Raavana', 'Jai Lava Kusa', ['Divya Kumar'], 'telugu')).toBe('Raavana - Song by Divya Kumar | Jai Lava Kusa | VinaX Music');
    // Sentences that fit within 160 characters stay; here the duration does not fit after the album line.
    expect(songDesc(song)).toBe('Listen to Raavana online. Raavana is a Telugu language song and is sung by Divya Kumar. Raavana, from the album Jai Lava Kusa, was released in the year 2017.');
    expect(songDesc({ ...song, album: undefined })).toBe('Listen to Raavana online. Raavana is a Telugu language song and is sung by Divya Kumar. It was released in the year 2017. The duration of the song is 4:18.');
    // A compilation is not a film, a second singer makes way for the film, and a long name is cut at a word.
    expect(songTitle('Kesariya', 'Wedding Love Songs', ['Arijit Singh', 'Shreya Ghoshal'], 'hindi')).toBe('Kesariya - Song by Arijit Singh and Shreya Ghoshal | VinaX Music');
    expect(songTitle('Kesariya', 'Wedding Love Songs', ['Arijit Singh'], 'hindi')).toBe('Kesariya - Song by Arijit Singh | Hindi Song | VinaX Music');
    expect(songTitle('A Very Long Song Name That Goes On And On Forever Without Stopping', 'An Equally Long Film Name Indeed', ['Singer One', 'Singer Two'], 'tamil').length).toBeLessThanOrEqual(70);
    // Without a singer credit the page says "by", never "sung by".
    const noCredit = { ...song, credits: [] };
    expect(songDesc(noCredit)).toContain('song by Divya Kumar.');
  });

  it('builds the page model: details, FAQs, lists and JSON-LD', () => {
    const p = songPage(song, { albumSongs: [{ ...song, id: 'other1', title: 'Nee Kallu Neeli Samudram' }], artistSongs: [{ ...song, id: 'other2', title: 'Tring Tring' }] });
    expect(p.path).toBe('/song/raavana-dG7VkQKS');
    expect(p.details).toEqual(expect.arrayContaining([['Song', 'Raavana'], ['Movie', 'Jai Lava Kusa (2017)'], ['Singer', 'Divya Kumar'], ['Music', 'Devi Sri Prasad'], ['Lyrics', 'Chandrabose'], ['Language', 'Telugu'], ['Duration', '4:18']]));
    expect(p.faq.map(([q]) => q)).toEqual(['Who sang Raavana?', 'Which movie is Raavana from?', 'Who composed the music for Raavana?', 'Who wrote the lyrics of Raavana?', 'How long is Raavana?', 'Where can I listen to Raavana for free?']);
    expect(p.lists.map((l) => l.heading)).toEqual(['More from Jai Lava Kusa', 'More by Divya Kumar']);
    expect(p.jsonLd[0]).toMatchObject({ '@type': 'MusicRecording', name: 'Raavana', duration: 'PT4M18S', inLanguage: 'te', datePublished: '2017-09-03', recordingOf: { '@type': 'MusicComposition' } });
    expect(p.jsonLd[1]).toMatchObject({ '@type': 'BreadcrumbList' });
    expect(p.jsonLd[2]).toMatchObject({ '@type': 'FAQPage' });
    expect(p.og.music).toEqual(expect.arrayContaining([['music:duration', '258'], ['music:album', 'Jai Lava Kusa']]));
  });

  it('renders HTML that passes the crawler check, with one head and the song\'s own tags', () => {
    const html = entityHtml(SHELL, songPage(song), (r) => `/song/x-${r.id}`);
    const a = auditHtml('/song/raavana-dG7VkQKS', html, ORIGIN);
    expect(a.issues).toEqual([]);
    expect(a.title).toBe('Raavana - Song by Divya Kumar | Jai Lava Kusa | VinaX Music');
    expect(a.jsonLd).toEqual(expect.arrayContaining(['MusicRecording', 'MusicGroup', 'MusicAlbum', 'MusicComposition', 'ListenAction', 'BreadcrumbList', 'FAQPage', 'Question', 'Answer']));
    expect(html).toContain('<meta property="og:type" content="music.song"/>');
    expect(html).toContain('<meta property="og:image" content="https://c.saavncdn.com/430/x-500x500.jpg"/>');
    expect(html).toContain('<link rel="canonical" href="https://www.vinaxmusic.online/song/raavana-dG7VkQKS"/>');
    expect(html).toContain('More Telugu music');
  });

  it('keeps a song name from closing the JSON-LD script', () => {
    const html = entityHtml(SHELL, songPage({ ...song, title: 'x</script><script>alert(1)' }), () => null);
    expect(html).not.toContain('</script><script>alert');
  });

  it('the app\'s own Song becomes the same model', () => {
    const s = fromAppSong({
      kind: 'song', id: 'dG7VkQKS', title: 'Raavana', subtitle: 'Divya Kumar', artists: [{ id: '473376', name: 'Divya Kumar' }], album: { id: '67204435', name: 'Jai Lava Kusa' },
      images: [{ quality: '500x500', url: 'https://c.saavncdn.com/430/x-500x500.jpg' }], audio: [], duration: 258, language: 'telugu', year: '2017', explicit: false, hasLyrics: false, playCount: 1,
      credits: [{ id: '473376', name: 'Divya Kumar', role: 'singer' }, { id: '455170', name: 'Devi Sri Prasad', role: 'music' }],
    });
    expect(songPage(s).title).toBe('Raavana - Song by Divya Kumar | Jai Lava Kusa | VinaX Music');
  });
});

describe('album, artist and playlist pages', () => {
  const album = fromCatalogAlbum({ id: '67204435', name: 'Jai Lava Kusa', year: 2017, language: 'telugu', image: 'https://img/x.jpg', artists: { primary: [{ id: '455170', name: 'Devi Sri Prasad', role: '' }] }, songs: [RAAVANA, { ...RAAVANA, id: 'q2', name: 'Tring Tring', artists: { primary: [{ id: '2', name: 'Rahul Sipligunj' }], all: [{ id: '455170', name: 'Devi Sri Prasad', role: 'music' }, { id: '2', name: 'Rahul Sipligunj', role: 'singer' }] } }] })!;

  it('names albums as people search for them', () => {
    expect(albumTitle('Gangs Of Godavari', '2024', 'telugu', true)).toBe('Gangs Of Godavari Songs - Telugu Movie Songs 2024 | VinaX Music');
    expect(albumTitle('Wedding Love Songs', '2026', 'hindi', false)).toBe('Wedding Love Songs - Hindi Album 2026 | VinaX Music');
    expect(albumTitle('Mahi (From "Deewana")', '2024', 'punjabi', false)).toBe('Mahi (From "Deewana") | Punjabi Song | VinaX Music');
    const p = albumPage(album);
    expect(p.title).toBe('Jai Lava Kusa Songs - Telugu Movie Songs 2017 | VinaX Music');
    expect(p.description).toBe('Listen to Jai Lava Kusa songs online. Jai Lava Kusa is a Telugu movie soundtrack released in 2017. There are a total of 2 songs in Jai Lava Kusa.');
    expect(p.details).toEqual(expect.arrayContaining([['Movie', 'Jai Lava Kusa (2017)'], ['Music', 'Devi Sri Prasad'], ['Singers', 'Divya Kumar and Rahul Sipligunj']]));
    expect(p.jsonLd[0]).toMatchObject({ '@type': 'MusicAlbum', albumProductionType: 'https://schema.org/SoundtrackAlbum', numTracks: 2 });
    expect(auditHtml(p.path, entityHtml(SHELL, p, () => null), ORIGIN).issues).toEqual([]);
  });

  it('names artists by their songs and main language, and builds their page', () => {
    expect(artistTitle('Anirudh Ravichander', 'tamil')).toBe('Anirudh Ravichander Songs - Top Tamil Hits | VinaX Music');
    const ar = fromCatalogArtist({ id: '455170', name: 'Devi Sri Prasad', dominantLanguage: 'telugu', dominantType: 'music director', availableLanguages: ['telugu', 'tamil', 'hindi'], bio: [], followerCount: 5008364, image: 'https://img/a.jpg', topSongs: [RAAVANA], topAlbums: [{ id: '67204435', name: 'Jai Lava Kusa', year: '2017' }] })!;
    expect(ar).toMatchObject({ role: 'composer', language: 'telugu', otherLanguages: ['tamil', 'hindi'], followers: 5008364 });
    const p = artistPage(ar);
    expect(p.title).toBe('Devi Sri Prasad Songs - Top Telugu Hits | VinaX Music');
    expect(p.description).toBe('Listen to Devi Sri Prasad songs online: Raavana and more. Devi Sri Prasad is a Telugu music director known for Jai Lava Kusa. Stream free on VinaX Music.');
    expect(p.paragraph).toContain('mostly in Telugu, with others in Tamil and Hindi');
    expect(p.jsonLd[0]).toMatchObject({ '@type': ['MusicGroup', 'Person'] });
    expect(auditHtml(p.path, entityHtml(SHELL, p, () => null), ORIGIN).issues).toEqual([]);
  });

  it('builds a playlist page that passes the crawler check', () => {
    const p = playlistPage({ id: '1134543272', title: 'Hindi: India Superhits Top 50', description: 'Top 50 Hindi songs.', language: 'hindi', songs: [fromCatalogSong(RAAVANA)!] });
    expect(p.title).toBe('Hindi: India Superhits Top 50 - Playlist of Hindi Songs | VinaX Music');
    expect(auditHtml(p.path, entityHtml(SHELL, p, () => null), ORIGIN).issues).toEqual([]);
  });
});

describe('mood pages', () => {
  it('builds all 72, each with its songs as an ItemList, and passes the crawler check', () => {
    expect(MOOD_PATHS).toHaveLength(108);
    const songs: SeoSong[] = [fromCatalogSong(RAAVANA)!];
    const p = moodPage('telugu', 'romantic', songs)!;
    expect(p.jsonLd[0]).toMatchObject({ '@type': 'CollectionPage', mainEntity: { numberOfItems: 1 } });
    const html = moodHtml(SHELL, p, (r) => `/song/raavana-${r.id}`);
    expect(auditHtml('/telugu-romantic-songs', html, ORIGIN).issues).toEqual([]);
    expect(songIdsIn(html)).toEqual(['dG7VkQKS']);
    expect(html).toContain('<a href="/telugu-sad-songs">Telugu Sad Songs</a>');
    // With no songs the page still reads as a page.
    expect(auditHtml('/telugu-romantic-songs', moodHtml(SHELL, moodPage('telugu', 'romantic', [])!, () => null), ORIGIN).issues).toEqual([]);
  });
});

describe('sitemaps and llms.txt', () => {
  it('the index lists the maps the build wrote; the maps list the pages, with cover art', () => {
    const idx = sitemapIndex(new Date('2026-12-03T00:00:00Z'));
    expect(sitemapPaths(idx)).toEqual(['/sitemap-static.xml', '/sitemap-hubs.xml']);
    expect(sitemapPaths(sitemapIndex(undefined, ['sitemap-songs-1.xml']))).toContain('/sitemap-songs-1.xml');
    expect(idx).toContain('<lastmod>2026-12-03</lastmod>');
    const stat = sitemapPaths(staticSitemap());
    expect(stat[0]).toBe('/');
    expect(stat).toContain('/charts/');
    expect(stat).toContain('/telugu-songs/');
    // Pages with no catalogue of their own (personal mixes, the radio and video players) are noindex and left out.
    expect(stat).toHaveLength(STATIC_PAGES.filter((p) => !p.noindex).length + 12);
    expect(stat).not.toContain('/made-for-you/');
    expect(sitemapPaths(hubsSitemap())).toHaveLength(108);
    expect(sitemapPaths(hubsSitemap(['/songs/', '/songs/a']))).toEqual(expect.arrayContaining(['/songs/', '/songs/a']));
    const ent = entitySitemap(['/song/a-1', '/album/b-2'], new Map([['/song/a-1', 'https://img/x.jpg?a=1&b=2']]), new Map([['/song/a-1', '2026-12-07'], ['/album/b-2', 'junk']]));
    expect(ent).toContain('<image:loc>https://img/x.jpg?a=1&amp;b=2</image:loc>');
    expect(ent).toContain('<loc>https://www.vinaxmusic.online/song/a-1</loc><lastmod>2026-12-07</lastmod>');
    expect(ent).not.toContain('junk');
    expect(sitemapPaths(ent)).toEqual(['/song/a-1', '/album/b-2']);
    expect(sitemapPaths(`<loc>https://evil.example/x</loc><loc>${ORIGIN}/a</loc>`)).toEqual(['/a']);
  });

  it('llms.txt names the brand and every browse page', () => {
    const t = llmsTxt();
    expect(t.startsWith('# VinaX Music')).toBe(true);
    expect(t).toContain('Vinax');
    expect(t).toContain(`${ORIGIN}/charts/`);
    expect(t).toContain(`${ORIGIN}/telugu-songs/`);
    expect(t).toContain(BRAND.email);
  });
});

describe('growth: keep what is live, add what pages link to, link only to built pages', () => {
  it('keys an entity path by type and id, whatever its slug (song ids may hold a dash)', () => {
    expect(entityKey('/song/raavana-dG7VkQKS')).toBe('song:dG7VkQKS');
    expect(entityKey('/song/some-title-H7SU6-O2')).toBe('song:H7SU6-O2');
    expect(entityKey('/album/jai-lava-kusa-67204435')).toBe('album:67204435');
    expect(entityKey('/playlist/x-1')).toBe('playlist:1');
    expect(entityKey('/charts')).toBeNull();
  });

  it('counts links, unlinks unbuilt pages and points the rest at the built path', () => {
    const html = '<a href="/song/a-1">A</a> <a href="/song/old-slug-1">A again</a> <a href="/album/b-2">B</a>';
    expect([...linkedEntities(html).entries()]).toEqual([['song:1', 2], ['album:2', 1]]);
    expect(pruneEntityLinks(html, new Map([['song:1', '/song/new-slug-1']]))).toBe('<a href="/song/new-slug-1">A</a> <a href="/song/new-slug-1">A again</a> B');
  });

  it('plans within the host\'s file limit and the cap, most-linked and wanted pages first', () => {
    expect(pageRoom(1_000, 18_800, 20_000, 300)).toBe(18_700);
    expect(pageRoom(19_900, 18_800, 20_000, 300)).toBe(0);
    const links = new Map([['song:a', 5], ['song:b', 9], ['album:c', 7], ['song:d', 1]]);
    expect(nextPages(links, new Map([['album:c', '/album/c']]), new Set(['song:d']), 10, 1)).toEqual([['song', 'b']]);
    expect(nextPages(links, new Map(), new Set(), 2, 10)).toEqual([['song', 'b'], ['album', 'c']]);
    expect(wantedPages([['song', 'x'], ['song', 'x'], ['song', 'y'], ['album', 'z']], new Map([['song:y', '/song/y']]), new Set(['album:z']), 5)).toEqual([['song', 'x']]);
    expect(minimumPages(10_000, 300)).toBe(8_000);
    expect(minimumPages(null, 300)).toBe(300);
    expect(minimumPages(10_000, 0)).toBe(0);
  });

  it('the priority and wanted lists in the repo are well formed', () => {
    for (const name of ['priority.txt', 'wanted.txt']) {
      const text = readFileSync(resolve(__dirname, '../../../scripts/seo', name), 'utf8');
      const lines = text.split('\n').filter((l) => l && !l.startsWith('#'));
      expect(parseRefList(text).length, name).toBe(lines.length);
    }
  });

  it('chooses each language\'s most played songs, one page per song, and their albums and artists', () => {
    const song = fromCatalogSong(RAAVANA)!;
    const dupe = { ...song, id: 'dupe0001', title: 'Raavana (Lyrical)', playCount: 20_000 };
    const tiny = { ...song, id: 'tiny0001', title: 'Tiny', playCount: 5 };
    const other = { ...song, id: 'oth00001', title: 'Other Song', artists: [{ id: '9', name: 'Someone' }], album: { id: '77', name: 'Else' } };
    const info = new Map();
    const chosen = chooseChartSongs(new Map([['telugu', [tiny, dupe, song, other, { ...song, id: 'hind0001', language: 'hindi' }]]]), 5, info);
    expect(chosen.map((s) => s.id)).toEqual(['dG7VkQKS', 'oth00001']);
    expect(info.get('dG7VkQKS')).toMatchObject({ lang: 'telugu', title: 'Raavana', artist: 'Divya Kumar', album: 'Jai Lava Kusa', year: 2017 });
    expect(relatedRefs(chosen, 10, 10)).toEqual([['album', '67204435'], ['album', '77'], ['artist', '473376'], ['artist', '9']]);
  });

  it('builds the browse pages\' song lists and puts them before the nav', () => {
    const rows = [
      { path: '/song/a-1', lang: 'telugu', title: 'A', artist: 'X', album: 'Film A', year: 2026, plays: 100 },
      { path: '/song/b-2', lang: 'telugu', title: 'B', artist: 'Y', album: 'B', year: 2020, plays: 90 },
      { path: '/song/c-3', lang: 'hindi', title: 'C', artist: 'Z', album: 'Film C', year: 2026, plays: 80 },
    ];
    const s = songSections(rows, 2026);
    expect(s['/charts']).toContain('<h2>Top 10 Telugu songs</h2>');
    expect(s['/charts']).toContain('<a href="/song/a-1">A</a> — X · Film A');
    expect(s['/charts']).toContain('<a href="/song/b-2">B</a> — Y</li>');
    expect(s['/top-songs']).toContain('"@type":"ItemList"');
    expect(Object.keys(s)).toEqual(expect.arrayContaining(['/charts', '/top-songs', '/trending', '/new-releases', '/telugu-songs', '/hindi-songs']));
    expect(injectSection('<main>x<nav aria-label="Browse VinaX">n</nav></main>', '<h2>S</h2>')).toBe('<main>x<h2>S</h2><nav aria-label="Browse VinaX">n</nav></main>');
    expect(injectSection('<main>x</main>', '<h2>S</h2>')).toBe('<main>x</main>');
  });
});

describe('text rules', () => {
  it('fits titles and descriptions', () => {
    expect(fitTitle(['a'.repeat(80), 'short'])).toBe('short');
    expect(fitTitle(['word '.repeat(20)]).length).toBeLessThanOrEqual(70);
    expect(fitDesc(['One.', 'Two.', 'x'.repeat(200), 'Three.'])).toBe('One. Two. Three.');
    expect(fitDesc(['x'.repeat(170), 'Short second.'])).toBe('Short second.');
  });
});

describe('homeFeedRefs (QA 2026-12-21)', () => {
  it('lists what the live Home links to, most visible shelf first, once each', () => {
    const feed = {
      success: true,
      data: {
        podcasts: [{ id: 'p1', type: 'show' }],
        newReleases: { songs: [{ id: 'n-1', type: 'song' }], albums: [{ id: '84870926', type: 'album' }] },
        charts: [{ id: '945969391', type: 'playlist' }],
        trending: { songs: [{ id: 'ISio-iOf', type: 'song' }, { id: 'n-1', type: 'song' }], playlists: [{ id: '1199709032', type: 'playlist' }] },
        popularArtists: [{ id: '459320', type: 'artist' }, { id: 'bad id!', type: 'artist' }],
        cityTrending: { items: [{ id: 'c1', type: 'song' }] },
      },
    };
    expect(homeFeedRefs(feed)).toEqual([
      ['song', 'ISio-iOf'], ['song', 'n-1'], ['playlist', '1199709032'], ['playlist', '945969391'], ['album', '84870926'], ['artist', '459320'], ['song', 'c1'],
    ]);
  });
  it('a missing or broken feed is no pages', () => {
    expect(homeFeedRefs(null)).toEqual([]);
    expect(homeFeedRefs({ data: 'x' })).toEqual([]);
  });
});

describe('2026-12-29 — the name Google shows, and the year', () => {
  it('Home opens with the site name on its own', () => {
    const html = staticHtml(SHELL, pageSeo('/')!, '', { pathsWithSlash: new Set() });
    const first = JSON.parse(/<script type="application\/ld\+json">(.*?)<\/script>/s.exec(html)![1]) as Record<string, unknown>;
    expect(first).toMatchObject({ '@type': 'WebSite', name: 'VinaX Music', url: 'https://www.vinaxmusic.online/' });
    expect(JSON.stringify(first)).not.toMatch(/"vinaxmusic\.online"/);
  });
  it('the year turns at midnight in India', () => {
    expect(yearInIndia(Date.parse('2026-12-31T18:29:00Z'))).toBe(2026);
    expect(yearInIndia(Date.parse('2026-12-31T20:30:00Z'))).toBe(2027);
  });
  it('Listen Together has a page of its own', () => {
    expect(pageSeo('/together')!.title).toMatch(/Listen Together/);
  });
});
