/**
 * Pins the self-hosted catalog's mapping contract (4.20.0): raw JioSaavn v4
 * objects pass through with `name`, flattened `primaryArtists`, and
 * play-time-resolved downloadUrl entries pointing at /api/cat/stream —
 * exactly the wrapper dialect src/services/api/normalize.ts consumes.
 */
import { describe, expect, it } from 'vitest';
import { mapSong, streamUrls } from './[[path]]';

const ORIGIN = 'https://www.vinaxmusic.online';
const RAW = {
  id: 'abc123',
  title: 'Naatu Naatu',
  subtitle: 'Rahul Sipligunj, Kaala Bhairava',
  image: 'https://c.saavncdn.com/x/RRR-150x150.jpg',
  language: 'telugu',
  year: '2022',
  play_count: '1000',
  more_info: {
    album: 'RRR',
    duration: '212',
    encrypted_media_url: 'ENCRYPTED+BLOB==',
    artistMap: { primary_artists: [{ id: 'a1', name: 'Rahul Sipligunj' }, { id: 'a2', name: 'Kaala Bhairava' }] },
  },
};

describe('mapSong', () => {
  it('adds name, flattened primaryArtists and stream-resolver downloadUrl', () => {
    const s = mapSong(RAW, ORIGIN);
    expect(s.name).toBe('Naatu Naatu');
    expect(s.primaryArtists).toBe('Rahul Sipligunj, Kaala Bhairava');
    expect(s.downloadUrl).toHaveLength(4);
    expect(s.downloadUrl[3]).toStrictEqual({
      quality: '320kbps',
      url: `${ORIGIN}/api/cat/stream?e=ENCRYPTED%2BBLOB%3D%3D&q=320`,
    });
    // Raw v4 fields normalize.ts reads survive untouched.
    expect(s.more_info.artistMap.primary_artists[0].name).toBe('Rahul Sipligunj');
    expect(s.language).toBe('telugu');
  });
  it('is defensive on junk and songs without an encrypted url', () => {
    expect(mapSong(null, ORIGIN)).toBeNull();
    expect(streamUrls({}, ORIGIN)).toStrictEqual([]);
    expect(mapSong({ id: 'x', title: 'T' }, ORIGIN).downloadUrl).toStrictEqual([]);
  });
});

/**
 * 14.0.4 — the upstream list is a secret. CATALOG_UPSTREAMS names wrapper
 * bases tried in order; a wrapper that fails is benched for a minute; with
 * none configured (or all failing) the built-in JioSaavn translation
 * answers; /stream never leaves the Worker.
 */
import { afterEach, beforeEach, vi } from 'vitest';
import { onRequestGet, upstreamBases } from './[[path]]';

const calls: string[] = [];
let answer: (url: string) => Response | Promise<Response>;

beforeEach(() => {
  calls.length = 0;
  vi.stubGlobal('fetch', (input: RequestInfo | URL) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    calls.push(url);
    return Promise.resolve(answer(url));
  });
});
afterEach(() => vi.unstubAllGlobals());

const jsonRes = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const get = (path: string, env?: { CATALOG_UPSTREAMS?: string; CATALOG_DIRECT_URL?: string }) =>
  onRequestGet({ request: new Request(`${ORIGIN}/api/cat/${path}`), params: { path: path.split('?')[0].split('/') }, env });

describe('upstreamBases', () => {
  it('reads an ordered https list from the secret and ignores junk', () => {
    expect(upstreamBases(undefined)).toEqual([]);
    expect(upstreamBases({ CATALOG_UPSTREAMS: ' https://a.example/api/ , http://plain.example , https://b.example/api,, x' })).toEqual([
      'https://a.example/api',
      'https://b.example/api',
    ]);
  });
});

describe('/api/cat with CATALOG_UPSTREAMS', () => {
  it('answers from the first wrapper that works, in order, forwarding the path and query', async () => {
    answer = (url) => (url.startsWith('https://a.example/') ? jsonRes({ success: true, data: { results: [{ id: 'from-a' }] } }) : jsonRes({ data: { results: [] } }));
    const res = await get('search/songs?query=naatu&limit=3', { CATALOG_UPSTREAMS: 'https://a.example/api,https://b.example/api' });
    expect(res.status).toBe(200);
    expect(res.headers.get('x-vinax-source')).toBe('upstream');
    expect(await res.json()).toEqual({ success: true, data: { results: [{ id: 'from-a' }] } });
    expect(calls).toEqual(['https://a.example/api/search/songs?query=naatu&limit=3']);
  });

  it('moves to the next wrapper on a failure, then to the direct translation, and benches the failed one', async () => {
    answer = (url) => {
      if (url.startsWith('https://a.example/')) return new Response('rate limited', { status: 429 });
      if (url.startsWith('https://b.example/')) return new Response('<html>', { status: 200, headers: { 'content-type': 'text/html' } });
      return jsonRes({ results: [{ id: 'direct', title: 'T', more_info: {} }] }); // JioSaavn's own shape
    };
    const env = { CATALOG_UPSTREAMS: 'https://a.example/api,https://b.example/api' };
    const res = await get('search/songs?query=x', env);
    expect(res.status).toBe(200);
    expect(res.headers.get('x-vinax-source')).toBeNull();
    expect((await res.json()).data.results[0].name).toBe('T');
    expect(calls.map((u) => new URL(u).host)).toEqual(['a.example', 'b.example', 'www.jiosaavn.com']);
    // Benched: the next request skips both wrappers straight to the translation.
    calls.length = 0;
    await get('search/songs?query=y', env);
    expect(calls.map((u) => new URL(u).host)).toEqual(['www.jiosaavn.com']);
  });

  it('1.35 — a search one source has nothing for is asked of the next, and "nothing" is the answer only when all agree', async () => {
    const env = { CATALOG_UPSTREAMS: 'https://thin.example/api,https://full.example/api' };
    answer = (url) => jsonRes({ success: true, data: { results: url.startsWith('https://full.example/') ? [{ id: 'there' }] : [] } });
    expect((await (await get('search/songs?query=rare&page=1', env)).json()).data.results[0].id).toBe('there');
    // Page 2 and on: an empty list is the end of the results, not a reason to ask around.
    calls.length = 0;
    await get('search/songs?query=rare&page=2', env);
    expect(calls).toHaveLength(1);
    answer = (url) => (url.includes('api.php') ? new Response('down', { status: 503 }) : jsonRes({ success: true, data: { results: [] } }));
    const none = await get('search/songs?query=zzz', env);
    expect(none.status).toBe(200);
    expect((await none.json()).data.results).toEqual([]);
  });

  it('1.35 — an artist’s songs come in pages past the first few, and page 1 is never repeated', async () => {
    answer = (url) => {
      if (url.includes('artist.getArtistMoreSong')) return jsonRes({ topSongs: { total: 120, songs: url.includes('page=3') ? [{ id: 'p3', title: 'Deep cut', more_info: {} }] : [] } });
      return jsonRes({ artistId: '9', topSongs: [{ id: 'top', title: 'Hit', more_info: {} }] });
    };
    const third = (await (await get('artists/9/songs?page=3&sortBy=latest&sortOrder=desc')).json()).data;
    expect(third).toMatchObject({ total: 120, songs: [{ id: 'p3', name: 'Deep cut' }] });
    expect((await (await get('artists/9/songs?page=4&sortBy=popularity')).json()).data.songs).toEqual([]);
    // The first page still answers when that list is empty.
    expect((await (await get('artists/9/songs?page=0&sortBy=popularity')).json()).data.songs[0].id).toBe('top');
  });

  it('a song without lyrics (a JSON 404) benches nobody: videos still come from the wrapper', async () => {
    const env = { CATALOG_UPSTREAMS: 'https://healthy.example/api' };
    answer = (url) => {
      if (url.includes('/lyrics')) return jsonRes({ success: false, message: 'lyrics not found for this song' }, 404);
      if (url.startsWith('https://healthy.example/')) return jsonRes({ success: true, data: { total: 9, results: [{ id: 'v1' }] } });
      return jsonRes({ status: 'failure' });
    };
    for (let i = 0; i < 5; i += 1) await get(`songs/s${i}/lyrics`, env);
    const res = await get('videos?query=telugu%20video%20songs&page=1&limit=10', env);
    expect(res.headers.get('x-vinax-source')).toBe('upstream');
    expect((await res.json()).data.results[0].id).toBe('v1');
  });

  it('one failing kind of request leaves the others on the wrapper; three failures in a row bench it', async () => {
    const env = { CATALOG_UPSTREAMS: 'https://flaky.example/api' };
    const hosts = () => calls.map((u) => new URL(u).host);
    answer = (url) => (url.startsWith('https://flaky.example/api/search') ? new Response('slow', { status: 503 }) : jsonRes({ success: true, data: { results: [] } }));
    await get('search/songs?query=x', env);
    calls.length = 0;
    await get('videos?query=x', env);
    expect(hosts()).toEqual(['flaky.example']);
    answer = (url) => (url.startsWith('https://flaky.example/') ? new Response('down', { status: 503 }) : jsonRes({ results: [] }));
    for (const kind of ['videos?query=x', 'albums/a', 'playlists/p']) await get(kind, env);
    calls.length = 0;
    await get('artists/z', env);
    expect(hosts()).toEqual(['www.jiosaavn.com']);
  });

  it('searches that fail together count once: songs stay on the wrapper', async () => {
    const env = { CATALOG_UPSTREAMS: 'https://burst.example/api' };
    answer = (url) => (url.startsWith('https://burst.example/api/videos') ? new Response('slow', { status: 503 }) : jsonRes({ success: true, results: [], data: [] }));
    await Promise.all(Array.from({ length: 7 }, (_, i) => get(`videos?query=x${i}`, env)));
    calls.length = 0;
    await get('songs/s1', env);
    expect(calls.map((u) => new URL(u).host)).toEqual(['burst.example']);
  });

  it('a direct video answer without a list is a failure, never a cached "no videos"', async () => {
    answer = () => jsonRes({ error: 'busy' });
    expect((await get('videos?query=x')).status).toBeGreaterThanOrEqual(500);
  });

  it('videos are answered directly when no wrapper can, in the wrapper’s shape', async () => {
    answer = (url) => {
      expect(url).toContain('__call=search.getVideoResults');
      return jsonRes({
        total: 1327,
        results: [{
          id: 'KmN', title: 'Hoyna Hoyna (Lyric Video)', language: 'Telugu', year: '2021', image: 'http://c.example/x-150x150.jpg',
          more_info: { duration: '220', preview_url: 'https://v.example/a_v_540p_p.mp4', encrypted_media_url: 'https://v.example/a_master', thumbnail_url: 'https://c.example/x-1920x1080.jpg', song_mappings: ['o5z'], artistMap: { primary_artists: [{ id: '455663', name: 'Anirudh Ravichander' }], artists: [] } },
        }],
      });
    };
    const body = await (await get('videos?query=telugu%20video%20songs&page=3&limit=10')).json();
    expect(body.data.total).toBe(1327);
    expect(body.data.results[0]).toMatchObject({
      id: 'KmN', name: 'Hoyna Hoyna (Lyric Video)', language: 'Telugu', duration: 220, songIds: ['o5z'],
      previewUrl: 'https://v.example/a_v_540p_p.mp4', thumbnail: 'https://c.example/x-1920x1080.jpg',
      artists: { primary: [{ id: '455663', name: 'Anirudh Ravichander' }] },
    });
  });

  it('keeps the wrapper’s no-store (radio) and caches everything else', async () => {
    const env = { CATALOG_UPSTREAMS: 'https://cachehdr.example/api' };
    answer = (url) =>
      new Response(JSON.stringify({ success: true, data: { stationId: 's', songs: [] } }), {
        headers: { 'content-type': 'application/json', 'cache-control': url.includes('/radio') ? 'no-store' : 'public, max-age=0' },
      });
    expect((await get('radio/songs?stationId=s&limit=5', env)).headers.get('cache-control')).toBe('no-store');
    expect((await get('trending?language=hindi', env)).headers.get('cache-control')).toBe('public, max-age=60, s-maxage=600');
  });

  it('without the secret, only the direct translation is used, and CATALOG_DIRECT_URL can move it', async () => {
    answer = () => jsonRes({ results: [] });
    await get('search/songs?query=x');
    expect(calls).toHaveLength(1);
    expect(calls[0].startsWith('https://www.jiosaavn.com/api.php?')).toBe(true);
    calls.length = 0;
    await get('search/songs?query=x', { CATALOG_DIRECT_URL: 'https://direct.example/api.php' });
    expect(calls[0].startsWith('https://direct.example/api.php?')).toBe(true);
  });

  it('QA 2026-12-21 — a feed only wrappers serve answers 502 (try again), not 404, while every wrapper is down', async () => {
    const env = { CATALOG_UPSTREAMS: 'https://home-down.example/api' };
    answer = () => new Response('busy', { status: 503 });
    const down = await get('home?language=hindi&limit=20', env);
    expect(down.status).toBe(502);
    expect(down.headers.get('cache-control')).toBe('no-store');
    // Benched now: still 502, never a cacheable "no such feed".
    expect((await get('home?language=hindi&limit=20', env)).status).toBe(502);
    // A wrapper that says "no such thing" (a JSON 404) is an answer: 404 stays 404.
    answer = () => jsonRes({ success: false }, 404);
    expect((await get('no-such-feed', { CATALOG_UPSTREAMS: 'https://home-answers.example/api' })).status).toBe(404);
    // With no wrappers at all, an unknown route is simply not there.
    expect((await get('no-such-feed')).status).toBe(404);
  });

  it('/stream never goes to a wrapper', async () => {
    answer = () => jsonRes({});
    const res = await get('stream?e=junk&q=160', { CATALOG_UPSTREAMS: 'https://a.example/api' });
    expect(res.status).toBe(404);
    expect(calls.some((u) => u.startsWith('https://a.example/'))).toBe(false);
  });
});
