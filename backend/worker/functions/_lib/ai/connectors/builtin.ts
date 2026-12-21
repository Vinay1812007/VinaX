/**
 * VinaX AI — the connectors that come with VinaX:
 *
 *   vinax-music   search the catalogue (songs, with their singers, film,
 *                 language and year), and control the listener's player
 *                 (play, pause, resume, next, previous): the control tools
 *                 answer at once and the page does the playing (an `action`
 *                 event, run by the page's music tools).
 *   web           search the web through the search API (search.ts, counted
 *                 against the same daily allowance and the person's own,
 *                 takePersonSearch) and read a page's text.
 *
 * The owner switches each on or off (`vinax-ai.connectors`).
 */
import { searchWeb, topicOf, searchConfigured, takeDaily } from '../search';
import type { AiEnv } from '../types';
import { allowedUrl } from './urlGuard';
import type { ActiveConnector, ToolDef, ToolOutcome } from './types';

export const MUSIC_ID = 'vinax-music';
export const WEB_ID = 'web';
export const BUILTIN_IDS: readonly string[] = [MUSIC_ID, WEB_ID];

const CATALOG = 'https://musicapi.vinaxmusic.online/api';
const PAGE_MAX_BYTES = 400_000;
const PAGE_TEXT_MAX = 12_000;

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

const MUSIC_TOOLS: ToolDef[] = [
  {
    name: 'search_songs',
    description: 'Find songs in the VinaX catalogue by title, singer, film, album, mood or language. Returns up to 8 matches with singers, film, language, year, length and song page.',
    inputSchema: { type: 'object', properties: { query: { type: 'string', description: 'What to find, in a few words.' }, limit: { type: 'integer', description: 'Number of results, 1 to 8 (default 5).' } }, required: ['query'] },
  },
  {
    name: 'play_music',
    description: 'Start playing music on the person’s device: the best match for a song, artist, album, mood or genre. Only when they ask for music to play.',
    inputSchema: { type: 'object', properties: { query: { type: 'string', description: 'What to play, in a few words.' } }, required: ['query'] },
  },
  { name: 'pause_music', description: 'Pause the music playing on the person’s device.', inputSchema: { type: 'object', properties: {} } },
  { name: 'resume_music', description: 'Resume the paused song.', inputSchema: { type: 'object', properties: {} } },
  { name: 'next_song', description: 'Skip to the next song in the queue.', inputSchema: { type: 'object', properties: {} } },
  { name: 'previous_song', description: 'Go back to the song before.', inputSchema: { type: 'object', properties: {} } },
];

const WEB_TOOLS: ToolDef[] = [
  {
    name: 'search',
    description: 'Search the web. Returns up to 6 results, each with a title, address and snippet. For anything recent, or any fact you are not sure of.',
    inputSchema: { type: 'object', properties: { query: { type: 'string', description: 'The query, as a person would type it.' } }, required: ['query'] },
  },
  {
    name: 'read_page',
    description: 'Read a public web page and return its text (about 12,000 characters at most). Use after a search when the details on a page matter.',
    inputSchema: { type: 'object', properties: { url: { type: 'string', description: 'The page’s https address.' } }, required: ['url'] },
  },
];

/**
 * The built-in web search a model may choose (search on Auto, a model that
 * takes tools): the chat runs it through the search API (search.ts, the same
 * daily allowance), numbers the results across the reply's searches, and
 * sends them as the reply's sources. Never named by the page.
 */
export const SEARCH_TOOL_ID = 'web-search';
/** Searches one reply may run through the tool. */
export const SEARCH_TOOL_CALLS = 3;

/**
 * One of the person's own searches today, for the searches a model runs
 * itself (web_search, the Web connector's search): ai_take_daily kind
 * `search:<account>`, capped by the owner's limits.toolSearchesPerDay, on top
 * of the shared allowance searchWeb takes. False when spent.
 */
export const takePersonSearch = (env: AiEnv, account: string, limit: number): Promise<boolean> => takeDaily(env, `search:${account}`, limit);

/** What the model is told when the person's own searches for today are spent. */
export const PERSON_SEARCHES_SPENT = 'This person’s web searches for today are used up. Answer from what you know and say it may be out of date.';

export function searchToolConnector(): ActiveConnector {
  return {
    id: SEARCH_TOOL_ID,
    slug: 'web_search',
    name: 'Web search',
    kind: 'builtin',
    bare: true,
    tools: [{
      name: 'web_search',
      description: 'Search the web. Use it for anything recent or time-sensitive (news, prices, scores, schedules, releases, weather) and for facts you are not sure of; skip it for what you know well. Returns up to 6 numbered results; put [n] after each sentence that uses result n.',
      inputSchema: { type: 'object', properties: { query: { type: 'string', description: 'The query, as a person would type it, in a few words.' } }, required: ['query'] },
    }],
  };
}

/** The numbered results as the model reads them. */
export function searchToolText(items: ReadonlyArray<{ n: number; title: string; url: string; snippet?: string }>): string {
  return items.map((s) => `[${s.n}] ${s.title.replace(/\s+/g, ' ').slice(0, 200)} (${s.url})\n${(s.snippet ?? '').replace(/\s+/g, ' ').slice(0, 600)}`).join('\n\n');
}

export interface BuiltinSettings {
  music: boolean;
  web: boolean;
}

/** The built-in connectors the owner has on; the Web one needs the search key only for its search tool. */
export function builtinConnectors(env: AiEnv, s: BuiltinSettings): ActiveConnector[] {
  const out: ActiveConnector[] = [];
  if (s.music) out.push({ id: MUSIC_ID, slug: 'vinax_music', name: 'VinaX Music', kind: 'builtin', tools: MUSIC_TOOLS });
  if (s.web) out.push({ id: WEB_ID, slug: 'web', name: 'Web', kind: 'builtin', tools: searchConfigured(env) ? WEB_TOOLS : WEB_TOOLS.filter((t) => t.name !== 'search') });
  return out;
}

/** What a built-in connector is, for the page (GET /api/ai/models). */
export const describeBuiltin = (c: ActiveConnector): { id: string; name: string; description: string; tools: string[] } => ({
  id: c.id,
  name: c.name,
  description: c.id === MUSIC_ID ? 'Search VinaX’s catalogue and control what is playing.' : 'Search the web and read pages.',
  tools: c.tools.map((t) => t.name),
});

/* eslint-disable @typescript-eslint/no-explicit-any */
async function searchSongs(query: string, limit: number, fetcher: typeof fetch): Promise<string> {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), 8_000);
  try {
    const r = await fetcher(`${CATALOG}/search/songs?query=${encodeURIComponent(query)}&limit=${limit}`, { signal: ac.signal, headers: { accept: 'application/json' } });
    if (!r.ok) return `The catalogue could not be searched (HTTP ${r.status}).`;
    const j = (await r.json()) as any;
    const results: any[] = j?.data?.results ?? [];
    if (!results.length) return `No songs found for "${query}".`;
    const plain = (s: unknown) => String(s ?? '').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, '&').trim();
    const slug = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'x';
    return results.slice(0, limit).map((s, i) => {
      const singers = (s?.artists?.all ?? []).filter((a: any) => a?.role === 'singer').map((a: any) => plain(a.name));
      const lead = singers.length ? singers : (s?.artists?.primary ?? []).map((a: any) => plain(a.name));
      const dur = Number(s?.duration) ? `${Math.floor(s.duration / 60)}:${String(Math.floor(s.duration % 60)).padStart(2, '0')}` : '';
      return `${i + 1}. ${plain(s?.name)} — ${lead.slice(0, 3).join(', ')}${s?.album?.name ? ` · ${plain(s.album.name)}` : ''}${s?.language ? ` · ${s.language}` : ''}${s?.year ? ` · ${s.year}` : ''}${dur ? ` · ${dur}` : ''} · https://www.vinaxmusic.online/song/${slug(plain(s?.name))}-${s?.id}`;
    }).join('\n');
  } catch {
    return 'The catalogue did not answer in time.';
  } finally {
    clearTimeout(t);
  }
}

/** A page's visible text: scripts, styles and tags out, whitespace tidied, capped. */
export function pageText(html: string): string {
  const title = /<title[^>]*>([^<]*)<\/title>/i.exec(html)?.[1]?.trim();
  const body = html
    .replace(/<head[\s\S]*?<\/head>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<(br|p|div|li|h[1-6]|tr|section|article)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n\n+/g, '\n')
    .trim();
  const text = `${title ? `${title}\n\n` : ''}${body}`;
  return text.length > PAGE_TEXT_MAX ? `${text.slice(0, PAGE_TEXT_MAX)}\n[… cut: the page goes on]` : text;
}

async function readPage(raw: string, fetcher: typeof fetch): Promise<ToolOutcome> {
  const url = allowedUrl(raw);
  if (!url) return { text: 'That address cannot be read: only public https pages, by host name.', error: true };
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), 15_000);
  try {
    const r = await fetcher(url.toString(), { signal: ac.signal, redirect: 'follow', headers: { accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5', 'user-agent': 'VinaX-AI (+https://www.vinaxmusic.online)' } });
    if (!r.ok) return { text: `The page answered HTTP ${r.status}.`, error: true };
    const type = r.headers.get('content-type') ?? '';
    if (!/text\/|json|xml/.test(type)) return { text: `The page is ${type.split(';')[0] || 'not text'}, which cannot be read as text.`, error: true };
    const reader = r.body?.getReader();
    if (!reader) return { text: 'The page was empty.', error: true };
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      chunks.push(value);
      if (size > PAGE_MAX_BYTES) { void reader.cancel().catch(() => undefined); break; }
    }
    const all = new Uint8Array(Math.min(size, PAGE_MAX_BYTES));
    let at = 0;
    for (const c of chunks) { const n = Math.min(c.byteLength, all.length - at); all.set(c.subarray(0, n), at); at += n; if (at >= all.length) break; }
    const text = new TextDecoder().decode(all);
    return { text: /html/.test(type) ? pageText(text) : text.slice(0, PAGE_TEXT_MAX) };
  } catch {
    return { text: ac.signal.aborted ? 'The page did not answer in time.' : 'The page could not be reached.', error: true };
  } finally {
    clearTimeout(t);
  }
}

/** Run one tool of a built-in connector. */
export async function runBuiltinTool(env: AiEnv, connectorId: string, name: string, args: Record<string, unknown>, opts: { fetcher?: typeof fetch; ownerCap?: number | null; account?: string; perPerson?: number } = {}): Promise<ToolOutcome> {
  const fetcher = opts.fetcher ?? fetch;
  if (connectorId === MUSIC_ID) {
    if (name === 'search_songs') {
      const query = str(args.query);
      if (!query) return { text: 'Say what to search for.', error: true };
      const limit = Math.min(8, Math.max(1, Math.round(Number(args.limit) || 5)));
      return { text: await searchSongs(query.slice(0, 200), limit, fetcher) };
    }
    if (name === 'play_music') {
      const query = str(args.query).slice(0, 200);
      if (!query) return { text: 'Say what to play.', error: true };
      return { text: `VinaX is playing the best match for "${query}" on the person's device. Tell them in a few words what you asked it to play; the exact song is not reported back.`, action: { kind: 'music', name: 'play_music', args: { query } } };
    }
    const control: Record<string, string> = { pause_music: 'paused', resume_music: 'resumed', next_song: 'skipped to the next song', previous_song: 'gone back to the previous song' };
    if (control[name]) return { text: `The person's player has ${control[name]}.`, action: { kind: 'music', name, args: {} } };
    return { text: `Unknown tool ${name}.`, error: true };
  }
  if (connectorId === WEB_ID) {
    if (name === 'search') {
      const query = str(args.query).slice(0, 300);
      if (!query) return { text: 'Say what to search for.', error: true };
      if (opts.account && !(await takePersonSearch(env, opts.account, opts.perPerson ?? 0))) return { text: PERSON_SEARCHES_SPENT, error: true };
      const r = await searchWeb(env, query, topicOf(query), Date.now(), opts.ownerCap ?? null);
      if (!r.ok) return { text: r.reason === 'daily_limit' ? 'Today’s web search allowance is used up.' : 'The web search did not answer.', error: true };
      return { text: r.sources.map((s) => `${s.n}. ${s.title}\n${s.url}\n${s.snippet ?? ''}`).join('\n\n') };
    }
    if (name === 'read_page') return readPage(str(args.url), fetcher);
    return { text: `Unknown tool ${name}.`, error: true };
  }
  return { text: 'Unknown connector.', error: true };
}
