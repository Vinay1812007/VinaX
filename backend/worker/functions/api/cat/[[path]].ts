/**
 * Self-hosted catalog API (4.20.0) — /api/cat/* speaks the same route dialect
 * as the community wrappers the client already uses, but lives on
 * OUR origin and talks straight to the upstream catalogue's public web API.
 *
 * Why: 2026-08-18 total catalog outage — saavn.sumit.co started answering
 * 429 (rate-limited) and nepotuneapi.vercel.app 402 (Vercel bill), taking
 * down shelves, search and playlist resolution at once. Every community
 * mirror is somebody else's weekend project; this one scales with the site
 * and cannot be turned off from outside. External mirrors remain in the
 * client's fallback ladder BEHIND this base.
 *
 * Streams: upstream v4 payloads carry encrypted_media_url. Songs get
 * downloadUrl entries pointing at /api/cat/stream?e=<encrypted>&q=<bitrate>;
 * at PLAY time that endpoint DES-decrypts the encrypted url locally
 * (functions/_lib/des.ts) and 302s to the direct, unsigned aac.saavncdn.com
 * URL — audio bytes never proxy through us, and CSP's `media-src https:`
 * already allows the CDN. Play-outage fix 2026-08-20: this used to ask
 * upstream song.generateAuthToken instead, but the signed web.saavncdn.com
 * URLs that call hands to Cloudflare-edge callers began answering
 * "Access Denied", stalling every play; generateAuthToken remains only as
 * a fallback for inputs the decryptor can't parse.
 *
 * Path shape: [[path]] catch-all param segment — NOT a new dotted function
 * filename (dotted names kill the whole Pages deploy; ops rule from the
 * 4.14.x ads.txt outage).
 */
/* eslint-disable @typescript-eslint/no-explicit-any */

import { decryptMediaUrl } from '../../_lib/des';
import { breakerFor, isDownStatus } from '../../_lib/breaker';
import { cachedJson, type AnswerCache } from '../../_lib/cache';

/**
 * 14.0.4 — every provider lives on the Worker, in secrets, and the app only
 * ever talks to this route. CATALOG_UPSTREAMS is an ordered, comma-separated
 * list of wrapper base URLs that speak this same dialect (the owner's own
 * wrapper leads it); each request tries them in order, with a 6 s deadline
 * and a one-minute bench after a failure, and falls back to the built-in
 * translation against the upstream web API (CATALOG_DIRECT_URL overrides that
 * one). Nothing here is visible to the browser: the bundle holds /api/cat.
 */
export interface CatalogEnv {
  CATALOG_UPSTREAMS?: string;
  CATALOG_DIRECT_URL?: string;
  /** The server's shared answer cache (_lib/cache.ts). */
  CACHE?: AnswerCache;
}

const DEFAULT_DIRECT = 'https://www.jiosaavn.com/api.php';
const COMMON = '_format=json&_marker=0&api_version=4&ctx=web6dot0';
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
const WRAPPER_TIMEOUT_MS = 6000;
const BENCH_MS = 60_000;

/** The configured wrapper bases, in order; empty when the secret is unset. */
export function upstreamBases(env: CatalogEnv | undefined): string[] {
  return (env?.CATALOG_UPSTREAMS ?? '')
    .split(',')
    .map((u) => u.trim().replace(/\/+$/, ''))
    .filter((u) => /^https:\/\/[^\s/]+/.test(u));
}

/**
 * 1.28 — who sits out, and for what. One wrapper serves about a dozen kinds
 * of request (songs, search, videos, lyrics…). Until now ANY answer that was
 * not a 200 benched the whole wrapper for a minute, and the catalogue says
 * 404 for every song without lyrics: on the API server (one process for
 * everybody) that kept it benched most of the day, and since only a wrapper
 * knew the video routes, Flow had no videos. Now:
 *
 *  - "not found" and "bad request" in JSON are ANSWERS: nobody is benched;
 *  - a failure (a timeout, 429, 5xx, a page that is not JSON) benches that
 *    wrapper for that KIND of request only;
 *  - three failures in a row bench the wrapper altogether; requests of one
 *    kind that fail together count as one.
 */
const benched = new Map<string, number>();
const failures = new Map<string, number>();
const HOST_DOWN_AFTER = 3;

const isBenched = (key: string): boolean => (benched.get(key) ?? 0) > Date.now();

/** A connection the other side closed or lost, as opposed to one that was slow or refused. */
const DROPPED = new Set(['ECONNRESET', 'EPIPE', 'UND_ERR_SOCKET']);

const reasonOf = (e: unknown): string => {
  const { name, message, cause } = e as Error & { cause?: { code?: string } };
  if (name === 'AbortError') return 'no answer in time';
  return cause?.code ?? (name === 'SyntaxError' ? 'not JSON' : message);
};

/** One line a minute for each source and reason, so an outage does not fill the log. Never the address or the search. */
const said = new Map<string, number>();
function note(source: string, what: string): void {
  const line = `[catalogue] ${source}: ${what}`;
  if (Date.now() - (said.get(line) ?? -Infinity) < 60_000) return;
  said.set(line, Date.now());
  console.warn(line);
}

/**
 * 2026-12-31 — the catalogue's edge sometimes closes a connection halfway
 * through the TLS handshake, and that one drop was a 502 for the listener.
 * These are all reads, so a call dropped before any answer is made once more,
 * within the same deadline (`signal`).
 */
async function ask(source: string, url: string, signal: AbortSignal): Promise<Response> {
  const init = { headers: { accept: 'application/json', 'user-agent': UA }, signal };
  try {
    return await fetch(url, init);
  } catch (e) {
    const code = (e as { cause?: { code?: string } }).cause?.code ?? '';
    if (signal.aborted || !DROPPED.has(code)) throw e;
    note(source, `connection dropped (${code}), asked again`);
    return fetch(url, init);
  }
}

/** A wrapper's 4xx that is about the request, not about the wrapper's health. */
const isAnswer = (status: number): boolean => status === 400 || status === 404 || status === 410 || status === 422;

/**
 * Forward one catalogue request to a wrapper. Answers the wrapper's JSON as
 * it is (it speaks the dialect the app reads), or null when it is benched,
 * slow, errors, has nothing for this request, or answers something that is
 * not JSON. Null always means "try the next source".
 */
/** A wrapper's answer: its response, `null` when it said "no such thing"
 *  (a 4xx answer: try the next source), or `'down'` when it could not answer
 *  at all (benched, timed out, 5xx, not JSON). */
async function viaWrapper(base: string, seg: string[], search: string): Promise<Response | null | 'down'> {
  const family = `${base} ${seg[0] ?? ''}`;
  if (isBenched(base) || isBenched(family)) return 'down';
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), WRAPPER_TIMEOUT_MS);
  try {
    const r = await ask('wrapper', `${base}/${seg.map(encodeURIComponent).join('/')}${search}`, ctrl.signal);
    const isJson = (r.headers.get('content-type') ?? '').includes('json');
    if (isJson && isAnswer(r.status)) {
      failures.delete(base);
      return null;
    }
    if (!r.ok || !isJson) throw new Error(`wrapper ${r.status}`);
    const text = await r.text();
    if (!text.trim().startsWith('{') && !text.trim().startsWith('[')) throw new Error('wrapper body');
    failures.delete(base);
    // 1.3 — radio answers are per-station and the wrapper marks them no-store;
    // caching them would replay the same "next songs" to every listener.
    const noStore = /no-store|private/i.test(r.headers.get('cache-control') ?? '');
    return new Response(text, {
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': noStore ? 'no-store' : 'public, max-age=60, s-maxage=600',
        'access-control-allow-origin': '*',
        'x-vinax-source': 'upstream',
      },
    });
  } catch (e) {
    note('wrapper', `failed (${reasonOf(e)})`);
    // Flow asks seven searches at once: when they all time out together that is
    // one failure of one kind of request, not seven of the whole wrapper.
    if (isBenched(base) || isBenched(family)) return 'down';
    const n = (failures.get(base) ?? 0) + 1;
    failures.set(base, n);
    benched.set(n >= HOST_DOWN_AFTER ? base : family, Date.now() + BENCH_MS);
    if (n >= HOST_DOWN_AFTER) failures.delete(base);
    return 'down';
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 1.35 — a search one source answers with an empty list may still be in the
 * next one (their indexes differ, and a tired wrapper answers "nothing"
 * rather than an error): it is kept only as the answer of last resort.
 */
async function isEmptySearch(res: Response, seg: string[]): Promise<boolean> {
  if (seg[0] !== 'search') return false;
  try {
    const body = (await res.clone().json()) as any;
    const d = body?.data ?? body;
    if (seg[1]) return Array.isArray(d?.results) && d.results.length === 0;
    const groups = ['topQuery', 'songs', 'albums', 'artists', 'playlists'].map((k) => d?.[k]?.results ?? d?.[k]?.data);
    return groups.some(Array.isArray) && groups.every((g) => !Array.isArray(g) || g.length === 0);
  } catch {
    return false;
  }
}

let directUrl = DEFAULT_DIRECT;

async function upstream(params: string): Promise<any> {
  const breaker = breakerFor('catalogue');
  if (!breaker.allows()) throw new Error('upstream resting');
  const startedAt = Date.now();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 7000);
  try {
    const r = await ask('direct', `${directUrl}?${params}&${COMMON}`, ctrl.signal);
    if (isDownStatus(r.status) || r.status === 429) throw new Error(`upstream ${r.status}`);
    const text = await r.text();
    breaker.succeeded();
    if (!r.ok) throw new Error(`upstream ${r.status}`);
    return JSON.parse(text);
  } catch (e) {
    note('direct', `failed (${reasonOf(e)})`);
    breaker.failed(startedAt);
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

const BITRATES = ['48', '96', '160', '320'];

/** Play-time resolver URLs for a raw upstream song (no DES: see /stream). */
export function streamUrls(raw: any, origin: string): Array<{ quality: string; url: string }> {
  const enc = raw?.more_info?.encrypted_media_url ?? raw?.encrypted_media_url;
  if (typeof enc !== 'string' || !enc) return [];
  return BITRATES.map((q) => ({
    quality: `${q}kbps`,
    url: `${origin}/api/cat/stream?e=${encodeURIComponent(enc)}&q=${q}`,
  }));
}

/** Light massage: raw v4 objects already match the client's normalize.ts
 *  (more_info.artistMap, string images, top-level language/year) — we only
 *  add `name` (client checks name before title) and the downloadUrl array. */
export function mapSong(raw: any, origin: string): any {
  if (!raw || typeof raw !== 'object') return raw;
  const prim = raw?.more_info?.artistMap?.primary_artists;
  return {
    ...raw,
    name: raw.title ?? raw.name,
    // Flattened for consumers that don't dig into more_info (the edge
    // renderer's songRows, some client subtitle fallbacks).
    primaryArtists: Array.isArray(prim) ? prim.map((a: any) => a?.name).filter(Boolean).join(', ') : raw.primaryArtists,
    downloadUrl: streamUrls(raw, origin),
  };
}

function mapList(list: unknown, origin: string): any[] {
  return Array.isArray(list) ? list.map((s) => mapSong(s, origin)) : [];
}

const httpsUrl = (v: unknown): string | null => (typeof v === 'string' && /^https?:\/\//.test(v) ? v.replace(/^http:/, 'https:') : null);

/**
 * 1.28 — a raw v4 video in the wrapper's video shape (what
 * frontend/src/services/api/videos.ts reads), so Flow and the video canvas
 * keep working while no wrapper answers.
 */
export function mapVideo(raw: any): any {
  if (!raw || typeof raw !== 'object' || !raw.id) return null;
  const m = raw.more_info ?? {};
  const artists = (list: unknown) => (Array.isArray(list) ? list.map((a: any) => ({ id: String(a?.id ?? ''), name: String(a?.name ?? ''), role: a?.role })).filter((a) => a.id && a.name) : []);
  const duration = Number(m.duration);
  const songs = Array.isArray(m.song_mappings) ? m.song_mappings : typeof m.song_mappings === 'string' ? m.song_mappings.split(',') : [];
  return {
    id: String(raw.id),
    name: String(raw.title ?? raw.name ?? ''),
    type: 'video',
    language: raw.language ?? null,
    year: raw.year ?? null,
    duration: Number.isFinite(duration) && duration > 0 ? duration : null,
    label: m.label ?? null,
    thumbnail: httpsUrl(m.thumbnail_url) ?? httpsUrl(raw.image),
    previewUrl: httpsUrl(m.preview_url),
    streamUrl: httpsUrl(m.encrypted_media_url),
    songIds: songs.map((x: unknown) => String(x).trim()).filter(Boolean),
    artists: { primary: artists(m.artistMap?.primary_artists), all: artists(m.artistMap?.artists) },
  };
}

function json(data: unknown, sMaxAge = 600): Response {
  return new Response(JSON.stringify({ success: true, data }), {
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': `public, max-age=60, s-maxage=${sMaxAge}`,
      'access-control-allow-origin': '*',
    },
  });
}

const unavailable = () => new Response(JSON.stringify({ success: false, data: null }), { status: 502, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const nf = () => new Response(JSON.stringify({ success: false, data: null }), { status: 404, headers: { 'content-type': 'application/json' } });

type Ctx = { request: Request; params: { path?: string[] }; env?: CatalogEnv };

/** Nothing found may only mean a tired source: asked again after a minute. */
const EMPTY_SEC = 60;

/**
 * Every answer but /stream (worked out here, no upstream) goes through the
 * shared cache for as long as its own `s-maxage` says. The site's address is
 * part of the key: song links in the answer carry it.
 */
export const onRequestGet = (context: Ctx): Promise<Response> => {
  const seg = context.params.path ?? [];
  if (seg[0] === 'stream') return answer(context);
  const url = new URL(context.request.url);
  url.searchParams.sort();
  return cachedJson(context.env?.CACHE, `cat:1:${url.origin}/${seg.join('/')}?${url.searchParams}`, () => answer(context), async (res, seconds) => ((await isEmptySearch(res, seg)) ? Math.min(seconds, EMPTY_SEC) : seconds));
};

const answer = async (context: Ctx): Promise<Response> => {
  const url = new URL(context.request.url);
  const origin = url.origin;
  const seg = (context.params.path ?? []).map((s) => decodeURIComponent(String(s)));
  const q = (k: string) => url.searchParams.get(k) ?? '';
  const limit = Math.min(Number(q('limit') || q('n') || 20) || 20, 50);
  const page = Math.max(Number(q('page') || q('p') || 1) || 1, 1);
  directUrl = context.env?.CATALOG_DIRECT_URL?.trim() || DEFAULT_DIRECT;

  // The configured wrappers first, in order; /stream stays local (its DES
  // step needs no upstream and must stay deterministic for the edge cache).
  // Only the first page: on a later one, an empty list is the end.
  let empty: Response | null = null;
  // QA 2026-12-21: a wrapper that could not answer left feeds only the
  // wrappers serve (home, trending…) to the local code below, which does not
  // know them and said 404 — "no such thing" — when the truth was "try again".
  let wrapperDown = false;
  if (seg[0] !== 'stream') {
    for (const base of upstreamBases(context.env)) {
      const res = await viaWrapper(base, seg, url.search);
      if (res === 'down') {
        wrapperDown = true;
        continue;
      }
      if (!res) continue;
      if (page > 1 || !(await isEmptySearch(res, seg))) return res;
      empty ??= res;
    }
  }

  try {
    // /stream?e=<encrypted>&q=<bitrate> → 302 to the real CDN URL.
    if (seg[0] === 'stream') {
      const enc = q('e');
      const rate = BITRATES.includes(q('q')) ? q('q') : '160';
      if (!enc) return nf();
      // Primary: local DES decrypt → direct unsigned CDN URL. The decrypted
      // URL carries a default bitrate suffix (usually _96); swap it for the
      // requested one — a missing variant 404s and the client's audio engine
      // simply advances to its next quality source.
      const direct = decryptMediaUrl(enc);
      if (direct) {
        const url = direct.replace(/_(?:12|48|96|160|320)(\.\w+)$/, `_${rate}$1`);
        // Deterministic mapping (no expiring token), so the redirect is
        // cacheable at the edge. 1.16 — ACAO lets a web save (a CORS fetch,
        // services/downloads/web.ts) follow it from any VinaX host; the CDN
        // itself answers `*`. Still no audio bytes through the Worker.
        return new Response(null, {
          status: 302,
          headers: { location: url, 'cache-control': 'public, max-age=86400', 'access-control-allow-origin': '*' },
        });
      }
      // Fallback for inputs the decryptor can't parse: upstream auth token.
      const j = await upstream(`__call=song.generateAuthToken&url=${encodeURIComponent(enc)}&bitrate=${rate}`);
      const auth = typeof j?.auth_url === 'string' ? j.auth_url : typeof j?.[0]?.auth_url === 'string' ? j[0].auth_url : '';
      if (!auth.startsWith('http')) return nf();
      // NOT Response.redirect(): that normalizes the URL and can percent-
      // encode signature characters (…&Signature=abc~def), invalidating the
      // CDN's signed URL. Emit the Location header byte-for-byte.
      return new Response(null, {
        status: 302,
        headers: { location: auth.replace(/^http:/, 'https:'), 'cache-control': 'no-store', 'access-control-allow-origin': '*' },
      });
    }

    // /search/songs|albums|artists|playlists?query=&page=&limit=
    if (seg[0] === 'search' && seg[1]) {
      const CALLS: Record<string, string> = {
        songs: 'search.getResults',
        albums: 'search.getAlbumResults',
        artists: 'search.getArtistResults',
        playlists: 'search.getPlaylistResults',
      };
      const call = CALLS[seg[1]];
      if (!call) return nf();
      const j = await upstream(`__call=${call}&q=${encodeURIComponent(q('query'))}&n=${limit}&p=${page}`);
      const results = Array.isArray(j?.results) ? j.results : [];
      // The catalogue's match count ("5,273 results"), when it sends one.
      const total = Number(j?.total);
      return json({
        ...(Number.isFinite(total) && total > 0 ? { total } : {}),
        results: seg[1] === 'songs' ? mapList(results, origin) : results,
      });
    }

    // /search?query= → grouped autocomplete (client reads d.<kind>.data).
    if (seg[0] === 'search') {
      const j = await upstream(`__call=autocomplete.get&query=${encodeURIComponent(q('query'))}&cc=in&includeMetaTags=1`);
      // 13.7 — the best match ("arijit" → the artist Arijit Singh) comes only
      // in topquery; the three artist rows often miss it. Songs in it are
      // mapped like every other song row; artists/albums pass as they are.
      const top: unknown[] = Array.isArray(j?.topquery?.data) ? j.topquery.data : [];
      return json({
        topQuery: { data: top.map((t) => ((t as { type?: unknown })?.type === 'song' ? (mapList([t], origin)[0] ?? t) : t)) },
        songs: { data: mapList(j?.songs?.data, origin) },
        albums: { data: j?.albums?.data ?? [] },
        artists: { data: j?.artists?.data ?? [] },
        playlists: { data: j?.playlists?.data ?? [] },
      });
    }

    // /videos?query=&page=&limit= | /videos/:id
    if (seg[0] === 'videos') {
      if (seg[1]) {
        const j = await upstream(`__call=video.getDetails&video_pid=${encodeURIComponent(seg[1])}`);
        const video = mapVideo(j?.data ?? j?.[seg[1]] ?? j);
        return video ? json(video, 3600) : nf();
      }
      if (!q('query')) return nf();
      const j = await upstream(`__call=search.getVideoResults&q=${encodeURIComponent(q('query'))}&n=${limit}&p=${page}`);
      // Anything but a list is a broken answer: cached as "no videos" it would end everybody's Flow for ten minutes.
      if (!Array.isArray(j?.results)) throw new Error('video search body');
      const total = Number(j.total);
      return json({
        ...(Number.isFinite(total) && total > 0 ? { total } : {}),
        results: j.results.map(mapVideo).filter(Boolean),
      });
    }

    // /songs/:id | /songs?id=   (+ /songs/:id/suggestions, /songs/:id/lyrics)
    if (seg[0] === 'songs' || seg[0] === 'song') {
      const id = seg[1] && seg[1] !== 'undefined' ? seg[1] : q('id');
      if (!id) return nf();
      if (seg[2] === 'suggestions') {
        const j = await upstream(`__call=reco.getreco&pid=${encodeURIComponent(id)}`);
        const list = Array.isArray(j) ? j : Array.isArray(j?.data) ? j.data : [];
        return json(mapList(list, origin), 1800);
      }
      if (seg[2] === 'lyrics') {
        const j = await upstream(`__call=lyrics.getLyrics&lyrics_id=${encodeURIComponent(id)}`);
        return json(j, 86400);
      }
      const j = await upstream(`__call=song.getDetails&pids=${encodeURIComponent(id)}`);
      const list = Array.isArray(j?.songs) ? j.songs : [];
      return json(mapList(list, origin), 3600);
    }

    // /albums?id= | /albums/:id
    if (seg[0] === 'albums' || seg[0] === 'album') {
      const id = seg[1] ?? q('id');
      if (!id) return nf();
      const j = await upstream(`__call=content.getAlbumDetails&albumid=${encodeURIComponent(id)}`);
      if (!j || typeof j !== 'object') return nf();
      return json({ ...j, name: j.title ?? j.name, songs: mapList(j.list, origin) }, 3600);
    }

    // /playlists?id= | /playlist?id=
    if (seg[0] === 'playlists' || seg[0] === 'playlist') {
      const id = seg[1] ?? q('id');
      if (!id) return nf();
      const j = await upstream(`__call=playlist.getDetails&listid=${encodeURIComponent(id)}&n=${Math.min(Number(q('limit') || 100) || 100, 200)}&p=1`);
      if (!j || typeof j !== 'object') return nf();
      return json({ ...j, name: j.title ?? j.listname ?? j.name, songs: mapList(j.list, origin) }, 1800);
    }

    // /artists/:id (+ /artists/:id/songs)
    if (seg[0] === 'artists' || seg[0] === 'artist') {
      const id = seg[1] ?? q('id');
      if (!id) return nf();
      // 1.35 — the artist page holds only the first few songs; the list behind it has them all, in pages.
      if (seg[2] === 'songs' && (url.searchParams.has('page') || q('sortBy'))) {
        const at = Math.max(Number(q('page')) || 0, 0); // this route counts from 0
        const by = ['latest', 'alphabetical'].includes(q('sortBy')) ? q('sortBy') : 'popularity';
        const way = q('sortOrder') === 'asc' ? 'asc' : 'desc';
        const more = await upstream(`__call=artist.getArtistMoreSong&artistId=${encodeURIComponent(id)}&page=${at}&category=${by}&sort_order=${way}`).catch(() => null);
        const list = more?.topSongs?.songs;
        if (Array.isArray(list) && (list.length || at > 0)) {
          const total = Number(more.topSongs.total);
          return json({ ...(Number.isFinite(total) && total > 0 ? { total } : {}), songs: mapList(list, origin) }, 1800);
        }
        // Nothing past the first page without that list: say so, never page 1 again.
        if (at > 0) return json({ songs: [] }, 600);
      }
      const j = await upstream(`__call=artist.getArtistPageDetails&artistId=${encodeURIComponent(id)}`);
      if (!j || typeof j !== 'object') return nf();
      const top = mapList(j.topSongs?.songs ?? j.topSongs, origin);
      if (seg[2] === 'songs') return json({ songs: top }, 1800);
      return json({ ...j, id: j.artistId ?? j.id ?? id, topSongs: top }, 3600);
    }

    // /lyrics?id=
    if (seg[0] === 'lyrics') {
      const id = q('id');
      if (!id) return nf();
      const j = await upstream(`__call=lyrics.getLyrics&lyrics_id=${encodeURIComponent(id)}`);
      return json(j, 86400);
    }

    return wrapperDown ? unavailable() : nf();
  } catch {
    if (empty) return empty;
    // Upstream failure → 502 so the client's orchestrator moves down its
    // fallback ladder instead of treating an empty 200 as a real answer.
    return unavailable();
  }
};
