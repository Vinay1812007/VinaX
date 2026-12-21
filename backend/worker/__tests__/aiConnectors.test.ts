/**
 * VinaX AI — connectors: the MCP client against a fake server, sealed keys,
 * the address guard, the built-in tools, the tool loop with a fake provider
 * (OpenAI-compatible and Anthropic), the routes, and a chat that calls a
 * tool and saves what it called.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import worker from '../index';
import { onRequestPost as chatPost } from '../functions/api/ai/chat';
import { onRequestGet as connectorsGet, onRequestPost as connectorsPost } from '../functions/api/ai/connectors';
import { onRequestDelete as connectorDelete, onRequestPatch as connectorPatch } from '../functions/api/ai/connectors/[id]';
import { onRequestGet as modelsGet } from '../functions/api/ai/models';
import {
  activeConnectors, allowedUrl, cleanConnectorIds, cleanTools, contentText, McpClient, McpError, mcpErrorText, MAX_RESPONSE_BYTES, TOOL_RESULT_MAX_CHARS, openSecret, pageText, runBuiltinTool, runToolLoop, sanitizeConnectorSettings, sealSecret, slugFor, supportsToolLoop,
  toolCatalog, type ActiveConnector, type LoopEvent,
} from '../functions/_lib/ai/connectors';
import { buildSystemPrompt, toolsBlock } from '../functions/_lib/ai/instructions';
import { MODELS, modelById } from '../functions/_lib/ai/models';
import { issueSession } from '../functions/_lib/googleAuth';
import { resetSettingsMemo } from '../functions/_lib/settings';
import { _resetRateLimitsForTests } from '../functions/_lib/ratelimit';
import { _resetCooldowns } from '../functions/_lib/ai/cooldown';
import { DB_ENV, fakeDb } from './helpers/fakeDb';
import { readEvents, sseResponse, openAiSse, openAiToolSse } from './helpers/aiStreams';
import type { AiEnv } from '../functions/_lib/ai/types';

const ENV = { GOOGLE_CLIENT_ID: 'x.apps.googleusercontent.com', AUTH_SECRET: 'auth-secret', GROQ_API_KEY: 'gsk_test', NVIDIA_API_KEY: 'nv', ...DB_ENV };
const C1 = '11111111-1111-4111-8111-111111111111';
let ip = 0;
let pending: Array<Promise<unknown>> = [];

const json = (v: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json', ...headers } });
const rpc = (req: RequestInit | undefined): { id?: number; method: string; params: Record<string, unknown> } => JSON.parse(String(req?.body ?? '{}'));

/** A fake MCP server with one tool. */
function fakeMcp(calls: Array<{ method: string; params: Record<string, unknown>; headers: Record<string, string> }> = []): typeof fetch {
  return (async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    const r = rpc(init);
    calls.push({ method: r.method, params: r.params, headers: Object.fromEntries(new Headers(init?.headers).entries()) });
    if (r.method === 'initialize') return json({ jsonrpc: '2.0', id: r.id, result: { protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'fake', version: '1' } } }, 200, { 'mcp-session-id': 'sess-1' });
    if (r.method === 'notifications/initialized') return new Response(null, { status: 202 });
    if (r.method === 'tools/list') return json({ jsonrpc: '2.0', id: r.id, result: { tools: [{ name: 'lookup', description: 'Look a thing up', inputSchema: { type: 'object', properties: { q: { type: 'string' } }, required: ['q'] } }, { name: 'bad name!', description: 'x' }] } });
    if (r.method === 'tools/call') {
      // An SSE answer, as servers may give.
      const body = `event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: r.id, result: { content: [{ type: 'text', text: `Looked up ${(r.params.arguments as { q: string }).q} at ${u}` }] } })}\n\n`;
      return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } });
    }
    return json({ jsonrpc: '2.0', id: r.id, error: { code: -32601, message: 'no' } });
  }) as typeof fetch;
}

beforeEach(() => { resetSettingsMemo(); _resetRateLimitsForTests(); _resetCooldowns(); pending = []; });
afterEach(() => vi.unstubAllGlobals());

describe('the MCP client', () => {
  it('initializes, keeps the session id, lists clean tools and reads an SSE answer', async () => {
    const calls: Array<{ method: string; params: Record<string, unknown>; headers: Record<string, string> }> = [];
    const client = new McpClient({ url: 'https://mcp.example.com/mcp', headers: { authorization: 'Bearer k' } }, fakeMcp(calls));
    const tools = await client.listTools();
    expect(tools).toEqual([{ name: 'lookup', description: 'Look a thing up', inputSchema: { type: 'object', properties: { q: { type: 'string' } }, required: ['q'] } }]);
    const r = await client.callTool('lookup', { q: 'ragas' });
    expect(r).toEqual({ text: 'Looked up ragas at https://mcp.example.com/mcp', isError: false });
    expect(calls.map((c) => c.method)).toEqual(['initialize', 'notifications/initialized', 'tools/list', 'tools/call']);
    expect(calls[2].headers['mcp-session-id']).toBe('sess-1');
    expect(calls[2].headers.authorization).toBe('Bearer k');
    expect(calls[0].headers['mcp-protocol-version']).toBe('2025-06-18');
  });

  it('cleans tool lists and content, and caps long answers', () => {
    expect(cleanTools([{ name: 'ok', inputSchema: { type: 'string' } }, { name: 'ok' }, { name: 'x y' }, 7])).toEqual([{ name: 'ok', description: '', inputSchema: { type: 'object', properties: {} } }]);
    expect(contentText([{ type: 'text', text: 'a' }, { type: 'image', data: 'x' }, { type: 'resource', resource: { text: 'r' } }])).toBe('a\n[an image]\nr');
    expect(contentText(undefined, { x: 1 })).toBe('{"x":1}');
    expect(contentText([{ type: 'text', text: 'y'.repeat(9_000) }])).toContain('[… cut: the answer was longer]');
  });

  it('refuses a server that answers 401 as `refused`, a bad body as `protocol`', async () => {
    const refused = new McpClient({ url: 'https://mcp.example.com/mcp' }, (async () => new Response('no', { status: 401 })) as typeof fetch);
    await expect(refused.listTools()).rejects.toMatchObject({ kind: 'refused', status: 401 });
    const junk = new McpClient({ url: 'https://mcp.example.com/mcp' }, (async () => new Response('<html>', { status: 200, headers: { 'content-type': 'text/html' } })) as typeof fetch);
    await expect(junk.listTools()).rejects.toMatchObject({ kind: 'protocol' });
  });

  it('reads a whole-document answer of a few megabytes and hands the model only its first part', async () => {
    const big = 'word '.repeat(500_000); // 2.5 MB, like DeepWiki's read_wiki_contents on facebook/react
    const base = fakeMcp();
    const client = new McpClient({ url: 'https://mcp.example.com/mcp' }, (async (url: string | URL | Request, init?: RequestInit) => {
      const r = rpc(init);
      if (r.method === 'tools/call') return json({ jsonrpc: '2.0', id: r.id, result: { content: [{ type: 'text', text: big }] } });
      return base(url, init);
    }) as typeof fetch);
    expect(big.length).toBeGreaterThan(400_000);
    expect(big.length).toBeLessThan(MAX_RESPONSE_BYTES);
    const r = await client.callTool('lookup', { q: 'x' });
    expect(r.isError).toBe(false);
    expect(r.text.length).toBeLessThan(TOOL_RESULT_MAX_CHARS + 100);
    expect(r.text).toMatch(/cut: the answer was longer/);
  });

  it('says why a call failed instead of a bare "did not answer"', () => {
    expect(mcpErrorText(new McpError('timeout'), 'DeepWiki')).toBe('DeepWiki did not answer within 30 seconds.');
    expect(mcpErrorText(new McpError('too_large'), 'DeepWiki')).toMatch(/too large to read \(over 6 MB\)/);
    expect(mcpErrorText(new McpError('refused', 401), 'Notes')).toBe('Notes refused the request (HTTP 401): check its key.');
    expect(mcpErrorText(new McpError('http', 502), 'Notes')).toBe('Notes answered with an error (HTTP 502).');
    expect(mcpErrorText(new McpError('protocol'), 'Notes')).toBe('Notes sent an answer that is not valid MCP.');
    expect(mcpErrorText(new McpError('network'), 'Notes')).toBe('Notes could not be reached.');
    expect(mcpErrorText(new Error('x'), 'Notes')).toBe('Notes did not answer.');
  });
});

describe('keys and addresses', () => {
  it('seals a key so the plain value never sits in the database, and opens it again only with the same secret', async () => {
    const sealed = await sealSecret(ENV, 'sk-secret-key');
    expect(sealed).toMatch(/^v1\./);
    expect(sealed).not.toContain('sk-secret');
    expect(await openSecret(ENV, sealed!)).toBe('sk-secret-key');
    expect(await openSecret({ ...ENV, AUTH_SECRET: 'other' }, sealed!)).toBeNull();
    expect(await sealSecret({}, 'x')).toBeNull();
  });

  it('allows public https hosts only: no IP literals, localhost, internal names or this site\'s API', () => {
    expect(allowedUrl('https://mcp.example.com/mcp')).not.toBeNull();
    for (const bad of ['http://mcp.example.com/mcp', 'https://localhost/mcp', 'https://127.0.0.1/mcp', 'https://[::1]/mcp', 'https://169.254.169.254/latest', 'https://foo.internal/x', 'https://intranet/x', 'https://user:pw@mcp.example.com/', 'https://api.vinaxmusic.online/mcp', 'https://www.vinaxmusic.online/api/ai/chat', 'ftp://x.example.com/']) {
      expect(allowedUrl(bad), bad).toBeNull();
    }
    expect(allowedUrl('http://mcp.example.com/mcp', { allowHttp: true })).not.toBeNull();
  });

  it('settings default to everything on, and ids are cleaned', () => {
    expect(sanitizeConnectorSettings(undefined)).toEqual({ enabled: true, custom: true, maxPerAccount: 10, music: true, web: true });
    expect(sanitizeConnectorSettings({ custom: false, maxPerAccount: 999, web: false })).toMatchObject({ custom: false, maxPerAccount: 50, web: false });
    expect(cleanConnectorIds(['vinax-music', 'web', C1, 'web', 'junk', 5])).toEqual(['vinax-music', 'web', C1]);
    expect(slugFor('My Notes!', new Set(['my_notes']))).toBe('my_notes_2');
  });
});

describe('the built-in connectors', () => {
  it('search_songs reads the catalogue; the player tools answer at once with an action for the page', async () => {
    const fetcher = (async (url: string | URL | Request) => {
      expect(String(url)).toContain('musicapi.vinaxmusic.online/api/search/songs?query=raavana');
      return json({ data: { results: [{ id: 'dG7VkQKS', name: 'Raavana', year: '2017', duration: 258, language: 'telugu', album: { name: 'Jai Lava Kusa' }, artists: { primary: [{ name: 'Divya Kumar' }], all: [{ name: 'Divya Kumar', role: 'singer' }] } }] } });
    }) as typeof fetch;
    const r = await runBuiltinTool(ENV as AiEnv, 'vinax-music', 'search_songs', { query: 'raavana' }, { fetcher });
    expect(r.text).toBe('1. Raavana — Divya Kumar · Jai Lava Kusa · telugu · 2017 · 4:18 · https://www.vinaxmusic.online/song/raavana-dG7VkQKS');
    const play = await runBuiltinTool(ENV as AiEnv, 'vinax-music', 'play_music', { query: 'Raavana' });
    expect(play.action).toEqual({ kind: 'music', name: 'play_music', args: { query: 'Raavana' } });
    expect((await runBuiltinTool(ENV as AiEnv, 'vinax-music', 'pause_music', {})).action).toEqual({ kind: 'music', name: 'pause_music', args: {} });
    expect((await runBuiltinTool(ENV as AiEnv, 'vinax-music', 'nope', {})).error).toBe(true);
  });

  it('read_page returns a page\'s text and refuses private addresses; without a search key the Web connector has no search tool', async () => {
    const fetcher = (async () => new Response('<html><head><title>T</title><style>x{}</style></head><body><script>1</script><h1>Hello</h1><p>World &amp; co</p></body></html>', { headers: { 'content-type': 'text/html' } })) as typeof fetch;
    expect((await runBuiltinTool(ENV as AiEnv, 'web', 'read_page', { url: 'https://example.com/a' }, { fetcher })).text).toBe('T\n\nHello\nWorld & co');
    expect((await runBuiltinTool(ENV as AiEnv, 'web', 'read_page', { url: 'https://127.0.0.1/a' }, { fetcher })).error).toBe(true);
    expect(pageText('<p>a</p><p>b</p>')).toBe('a\nb');
    const list = await activeConnectors({ ...ENV } as never, '1001', ['web', 'vinax-music'], sanitizeConnectorSettings({}));
    expect(list.map((c) => [c.id, c.tools.map((t) => t.name)])).toEqual([['vinax-music', ['search_songs', 'play_music', 'pause_music', 'resume_music', 'next_song', 'previous_song']], ['web', ['read_page']]]);
    expect((await activeConnectors({ ...ENV, SEARCH_API_KEY: 'tv' } as never, '1001', ['web'], sanitizeConnectorSettings({})))[0].tools.map((t) => t.name)).toEqual(['search', 'read_page']);
  });
});

describe('the tool loop', () => {
  const music: ActiveConnector = { id: 'vinax-music', slug: 'vinax_music', name: 'VinaX Music', kind: 'builtin', tools: [{ name: 'search_songs', description: 'Search', inputSchema: { type: 'object', properties: { query: { type: 'string' } } } }] };
  const groq = modelById(MODELS, 'groq:openai/gpt-oss-120b')!;
  const claude = modelById(MODELS, 'anthropic:claude-haiku-5-5')!;
  const request = (model = groq) => ({ model, system: 'SYS', messages: [{ role: 'user' as const, text: 'Find raavana' }], maxOutputTokens: 1024 });

  it('names tools by connector, and the prompt names the connectors', () => {
    const cat = toolCatalog([music, { ...music, id: 'c2', slug: 'notes', name: 'Notes', kind: 'mcp' }]);
    expect(cat.tools.map((t) => t.name)).toEqual(['vinax_music__search_songs', 'notes__search_songs']);
    expect(cat.tools[1].description).toBe('[Notes] Search');
    expect(toolsBlock([{ name: 'Notes', tools: ['search_songs'] }])).toContain('- Notes: search_songs');
    const p = buildSystemPrompt({ spec: groq, vars: { now: new Date(), timezone: 'UTC', locale: 'en', firstName: null, modelName: 'x', providerName: 'y' }, artifacts: false, connectors: [{ name: 'Notes', tools: ['a'] }] });
    expect(p).toContain('## Tools');
    expect(supportsToolLoop(groq)).toBe(true);
    expect(supportsToolLoop(modelById(MODELS, 'gemini:gemini-3.1-flash-lite')!)).toBe(true);
    expect(supportsToolLoop(modelById(MODELS, 'gemini:gemini-robotics-er-2-preview')!)).toBe(false);
    expect(supportsToolLoop(modelById(MODELS, 'cloudflare:@cf/openai/gpt-oss-120b')!)).toBe(false);
  });

  it('OpenAI-compatible: calls the tool, feeds the answer back, returns the final text and the calls made', async () => {
    const bodies: Array<Record<string, unknown>> = [];
    const fetcher = (async (_url: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      bodies.push(body);
      if (bodies.length === 1) {
        return json({ choices: [{ message: { role: 'assistant', content: null, reasoning: 'I should search.', tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'vinax_music__search_songs', arguments: '{"query":"raavana"}' } }] }, finish_reason: 'tool_calls' }], usage: { prompt_tokens: 10, completion_tokens: 5 } });
      }
      return json({ choices: [{ message: { role: 'assistant', content: 'Raavana is by Divya Kumar.' }, finish_reason: 'stop' }], usage: { prompt_tokens: 20, completion_tokens: 8 } });
    }) as typeof fetch;
    const events: LoopEvent[] = [];
    const r = await runToolLoop({ env: ENV as AiEnv, request: request(), connectors: [music], run: async (c, t, args) => ({ text: `${c}/${t}: ${JSON.stringify(args)}` }), signal: new AbortController().signal, onEvent: (e) => events.push(e), fetcher });
    expect(r.text).toBe('Raavana is by Divya Kumar.');
    expect(r.thinking).toBe('I should search.');
    expect(r.usage).toEqual({ input: 30, output: 13 });
    expect(r.calls).toEqual([{ id: 'call_1', connector: 'vinax-music', connectorName: 'VinaX Music', name: 'search_songs', input: '{"query":"raavana"}', output: 'vinax-music/search_songs: {"query":"raavana"}', status: 'done', ms: expect.any(Number) }]);
    expect(events.map((e) => e.type)).toEqual(['thinking', 'tool', 'tool']);
    // The first request carried the tools and no streaming; the second carried the assistant turn and the tool result.
    expect(bodies[0]).toMatchObject({ stream: false, tool_choice: 'auto' });
    expect((bodies[0].tools as unknown[]).length).toBe(1);
    const msgs = bodies[1].messages as Array<Record<string, unknown>>;
    expect(msgs.at(-2)).toMatchObject({ role: 'assistant', tool_calls: [{ id: 'call_1' }] });
    expect(msgs.at(-1)).toEqual({ role: 'tool', tool_call_id: 'call_1', content: 'vinax-music/search_songs: {"query":"raavana"}' });
  });

  it('Anthropic: a model with server-side fallback sends its beta header on every tool round; one without does not', async () => {
    const headers: Array<Record<string, string>> = [];
    const fetcher = (async (_url: string | URL | Request, init?: RequestInit) => {
      headers.push(init?.headers as Record<string, string>);
      return json({ content: [{ type: 'text', text: 'Done.' }], stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } });
    }) as typeof fetch;
    const run = (id: string) => runToolLoop({ env: { ...ENV, ANTHROPIC_API_KEY: 'sk' } as AiEnv, request: request(modelById(MODELS, id)!), connectors: [music], run: async () => ({ text: 'x' }), signal: new AbortController().signal, onEvent: () => undefined, fetcher });
    await run('anthropic:claude-opus-5-5');
    expect(headers[0]['anthropic-beta']).toBe('server-side-fallback-2026-07-01');
    await run('anthropic:claude-haiku-5-5');
    expect(headers[1]).not.toHaveProperty('anthropic-beta');
  });

  it('Anthropic: tool_use blocks go to the connector and come back as tool_result blocks; thinking blocks are passed back as they came', async () => {
    const bodies: Array<Record<string, unknown>> = [];
    const fetcher = (async (_url: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      bodies.push(body);
      if (bodies.length === 1) return json({ content: [{ type: 'thinking', thinking: 'hm', signature: 'sig' }, { type: 'tool_use', id: 'toolu_1', name: 'vinax_music__search_songs', input: { query: 'raavana' } }], stop_reason: 'tool_use', usage: { input_tokens: 3, output_tokens: 4 } });
      return json({ content: [{ type: 'text', text: 'Done.' }], stop_reason: 'end_turn', usage: { input_tokens: 5, output_tokens: 1 } });
    }) as typeof fetch;
    const r = await runToolLoop({ env: { ...ENV, ANTHROPIC_API_KEY: 'sk' } as AiEnv, request: request(claude), connectors: [music], run: async () => ({ text: 'found' }), signal: new AbortController().signal, onEvent: () => undefined, fetcher });
    expect(r.text).toBe('Done.');
    expect(bodies[0]).toMatchObject({ stream: false, tools: [{ name: 'vinax_music__search_songs', input_schema: { type: 'object' } }] });
    const msgs = bodies[1].messages as Array<Record<string, unknown>>;
    expect(msgs.at(-2)).toEqual({ role: 'assistant', content: [{ type: 'thinking', thinking: 'hm', signature: 'sig' }, { type: 'tool_use', id: 'toolu_1', name: 'vinax_music__search_songs', input: { query: 'raavana' } }] });
    expect(msgs.at(-1)).toEqual({ role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_1', content: 'found' }] });
  });

  it('after the last round the model is asked without tools; an unknown tool is answered as such; a failing provider throws a ProviderError', async () => {
    let n = 0;
    const fetcher = (async (_url: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      n++;
      if (body.tools) return json({ choices: [{ message: { content: null, tool_calls: [{ id: `c${n}`, function: { name: 'nope__x', arguments: '{}' } }] }, finish_reason: 'tool_calls' }] });
      return json({ choices: [{ message: { content: 'Final.' }, finish_reason: 'stop' }] });
    }) as typeof fetch;
    const r = await runToolLoop({ env: ENV as AiEnv, request: request(), connectors: [music], run: async () => ({ text: 'x' }), signal: new AbortController().signal, onEvent: () => undefined, fetcher, maxRounds: 2 });
    expect(r.text).toBe('Final.');
    expect(r.rounds).toBe(3);
    expect(r.calls.every((c) => c.status === 'error' && c.output.includes('no tool named'))).toBe(true);
    const failing = (async () => new Response('{"error":{"message":"rate"}}', { status: 429 })) as typeof fetch;
    await expect(runToolLoop({ env: ENV as AiEnv, request: request(), connectors: [music], run: async () => ({ text: 'x' }), signal: new AbortController().signal, onEvent: () => undefined, fetcher: failing })).rejects.toMatchObject({ kind: 'rate' });
  });
});

// ---------------------------------------------------------------- the routes

async function req(path: string, init: RequestInit & { sub?: string | null } = {}): Promise<Request> {
  const sub = init.sub === undefined ? '1001' : init.sub;
  const token = sub ? await issueSession(ENV, sub) : null;
  return new Request(`https://www.vinaxmusic.online${path}`, { ...init, headers: { 'content-type': 'application/json', 'cf-connecting-ip': `198.51.100.${++ip % 250}`, ...(token ? { authorization: `Bearer ${token}` } : {}) } });
}

describe('/api/ai/connectors', () => {
  it('GET lists the built-in connectors and the listener\'s own, without keys', async () => {
    fakeDb({ accounts: [{ id: '1001' }], settings: [], ai_connectors: [{ id: C1, account_id: '1001', name: 'Notes', url: 'https://mcp.example.com/mcp', auth: { kind: 'bearer', sealed: 'v1.x.y' }, enabled: true, tools: [{ name: 'lookup', description: 'd', inputSchema: {} }], tools_at: 'x', last_error: null, created_at: 'x', updated_at: 'x' }] });
    const res = await connectorsGet({ request: await req('/api/ai/connectors'), env: ENV as never });
    const body = await res.json() as { builtin: Array<{ id: string }>; items: Array<Record<string, unknown>> };
    expect(body.builtin.map((b) => b.id)).toEqual(['vinax-music', 'web']);
    expect(body.items[0]).toMatchObject({ id: C1, name: 'Notes', hasAuth: true, authKind: 'bearer', tools: [{ name: 'lookup', description: 'd' }] });
    expect(JSON.stringify(body)).not.toContain('v1.x.y');
    expect((await connectorsGet({ request: await req('/api/ai/connectors', { sub: null }), env: ENV as never })).status).toBe(401);
  });

  it('POST connects first and keeps the server with its tools and a sealed key; a bad address or a dead server is refused', async () => {
    const fake = fakeDb({ accounts: [{ id: '1001' }], settings: [] }, (url, init) => fakeMcp()(url, init));
    const res = await connectorsPost({ request: await req('/api/ai/connectors', { method: 'POST', body: JSON.stringify({ name: 'Notes', url: 'https://mcp.example.com/mcp', auth: { token: 'tok-123' } }) }), env: ENV as never });
    expect(res.status).toBe(201);
    const body = await res.json() as { connector: Record<string, unknown> };
    expect(body.connector).toMatchObject({ name: 'Notes', hasAuth: true, tools: [{ name: 'lookup' }] });
    const row = fake.rows('ai_connectors')[0] as { auth: { sealed: string } };
    expect(row.auth.sealed).toMatch(/^v1\./);
    expect(JSON.stringify(row)).not.toContain('tok-123');
    expect((await connectorsPost({ request: await req('/api/ai/connectors', { method: 'POST', body: JSON.stringify({ url: 'https://10.0.0.1/mcp' }) }), env: ENV as never })).status).toBe(400);
    fakeDb({ accounts: [{ id: '1001' }], settings: [] }, () => new Response('down', { status: 503 }));
    const dead = await connectorsPost({ request: await req('/api/ai/connectors', { method: 'POST', body: JSON.stringify({ url: 'https://dead.example.com/mcp' }) }), env: ENV as never });
    expect(dead.status).toBe(422);
    expect(await dead.json()).toEqual({ error: 'cannot_connect', reason: 'http' });
  });

  it('the owner can switch custom connectors off; PATCH renames and disables; DELETE removes; the routes are reachable through the router', async () => {
    fakeDb({ accounts: [{ id: '1001' }], settings: [{ key: 'vinax-ai', value: { connectors: { custom: false } }, updated_at: 'x', updated_by: 'o' }] });
    expect((await connectorsPost({ request: await req('/api/ai/connectors', { method: 'POST', body: JSON.stringify({ url: 'https://mcp.example.com/mcp' }) }), env: ENV as never })).status).toBe(403);
    resetSettingsMemo();
    const fake = fakeDb({ accounts: [{ id: '1001' }], settings: [], ai_connectors: [{ id: C1, account_id: '1001', name: 'Notes', url: 'https://mcp.example.com/mcp', auth: null, enabled: true, tools: [], tools_at: 'x', last_error: null, created_at: 'x', updated_at: 'x' }] });
    const patched = await connectorPatch({ request: await req(`/api/ai/connectors/${C1}`, { method: 'PATCH', body: JSON.stringify({ name: 'My notes', enabled: false }) }), env: ENV as never, params: { id: C1 } });
    expect(patched.status).toBe(200);
    expect(fake.rows('ai_connectors')[0]).toMatchObject({ name: 'My notes', enabled: false });
    expect((await connectorDelete({ request: await req(`/api/ai/connectors/${C1}`, { method: 'DELETE' }), env: ENV as never, params: { id: C1 } })).status).toBe(200);
    expect(fake.rows('ai_connectors')).toHaveLength(0);
    const routed = await worker.fetch(await req(`/api/ai/connectors/${C1}`, { method: 'DELETE' }), ENV as never, { waitUntil: () => undefined });
    expect(routed.status).toBe(404);
  });

  it('GET /api/ai/models says which connectors the + menu may offer', async () => {
    fakeDb({ settings: [{ key: 'vinax-ai', value: { enabled: true }, updated_at: 'x', updated_by: 'o' }] });
    const res = await modelsGet({ request: await req('/api/ai/models', { sub: null }), env: ENV as never });
    const body = await res.json() as { connectors: { enabled: boolean; custom: boolean; builtin: Array<{ id: string; tools: string[] }> } };
    expect(body.connectors.enabled).toBe(true);
    expect(body.connectors.builtin.map((b) => b.id)).toEqual(['vinax-music', 'web']);
  });
});

describe('a chat with a connector on', () => {
  it('takes the tools ladder, calls the tool, streams tool events then the text, and saves the calls with the reply', async () => {
    let n = 0;
    const fake = fakeDb({ accounts: [{ id: '1001', name: 'Asha' }], settings: [{ key: 'vinax-ai', value: { enabled: true }, updated_at: 'x', updated_by: 'o' }] }, (url, init) => {
      const body = String(init?.body ?? '');
      if (body.includes('Name a chat.')) return sseResponse(openAiSse('Raavana'));
      if (String(url).includes('musicapi')) return json({ data: { results: [{ id: 'dG7VkQKS', name: 'Raavana', artists: { primary: [{ name: 'Divya Kumar' }] } }] } });
      n++;
      const b = JSON.parse(body);
      // Every round streams to the page.
      expect(b.stream).toBe(true);
      if (b.tools && n === 1) return sseResponse(openAiToolSse([{ id: 'c1', name: 'vinax_music__search_songs', args: { query: 'raavana' } }]));
      return sseResponse(openAiSse('Raavana is sung by Divya Kumar.'));
    });
    const res = await chatPost({
      request: await req('/api/ai/chat', { method: 'POST', body: JSON.stringify({ conversationId: null, content: [{ type: 'text', text: 'Who sang Raavana?' }], mode: 'auto', connectors: ['vinax-music'] }) }),
      env: ENV as never, waitUntil: (p) => { pending.push(p); },
    });
    expect(res.status).toBe(200);
    const events = await readEvents(res);
    await Promise.all(pending);
    const names = events.map((e) => e.event);
    expect(names.slice(0, 2)).toEqual(['meta', 'title']);
    expect(names.filter((e) => e === 'tool')).toHaveLength(2);
    expect(events.find((e) => e.event === 'tool')!.data).toMatchObject({ connector: 'vinax-music', name: 'search_songs', status: 'calling' });
    expect(events.filter((e) => e.event === 'tool')[1].data).toMatchObject({ status: 'done', output: expect.stringContaining('Raavana') });
    expect(events.filter((e) => e.event === 'text').map((e) => e.data.delta).join('')).toBe('Raavana is sung by Divya Kumar.');
    expect(events.at(-1)).toMatchObject({ event: 'done', data: { stopReason: 'end', saved: true } });
    expect((events[0].data as { connectors: string[] }).connectors).toEqual(['vinax-music']);
    expect((events[0].data as { model: { id: string } }).model.id).toBe('groq:openai/gpt-oss-120b');
    const reply = fake.rows('ai_messages').find((m) => m.role === 'assistant') as { tools: unknown[]; content: Array<{ text: string }> };
    expect(reply.content[0].text).toBe('Raavana is sung by Divya Kumar.');
    expect(reply.tools).toEqual([expect.objectContaining({ name: 'search_songs', status: 'done' })]);
  });

  it('a picked model that takes no tools answers without them and the page is told', async () => {
    fakeDb({ accounts: [{ id: '1001', name: 'Asha' }], settings: [{ key: 'vinax-ai', value: { enabled: true }, updated_at: 'x', updated_by: 'o' }] }, (_url, init) => (String(init?.body ?? '').includes('Name a chat.') ? sseResponse(openAiSse('T')) : sseResponse(`data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Hi.' }] }, finishReason: 'STOP' }] })}\n\n`)));
    const res = await chatPost({
      request: await req('/api/ai/chat', { method: 'POST', body: JSON.stringify({ conversationId: null, content: [{ type: 'text', text: 'hi' }], mode: 'model', model: 'gemini:gemini-robotics-er-2-preview', connectors: ['web'] }) }),
      env: { ...ENV, GEMINI_API_KEY: 'g' } as never, waitUntil: (p) => { pending.push(p); },
    });
    const events = await readEvents(res);
    await Promise.all(pending);
    expect(events.find((e) => e.event === 'note')?.data.message).toContain("can't use connectors");
    expect(events.filter((e) => e.event === 'text').map((e) => e.data.delta).join('')).toBe('Hi.');
  });
});
