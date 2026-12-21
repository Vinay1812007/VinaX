/**
 * VinaX AI — the tool loop streaming to the page (each round's provider
 * bytes handed on, the text read once afterwards), Gemini function calling
 * against recorded shapes, the model's own web search (web_search), and a
 * Continue that keeps its connectors and skill.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onRequestPost as chatPost, keptToolsOf } from '../functions/api/ai/chat';
import {
  dataLines, geminiDeclarations, geminiSchema, PERSON_SEARCHES_SPENT, readAnthropicStream, readGeminiChunks, readOpenAiStream, resultTurns, runBuiltinTool, runToolLoop, searchToolConnector, STREAM_PARSE_MAX_CHARS, takePersonSearch, toolCatalog,
  type ActiveConnector, type LoopEvent,
} from '../functions/_lib/ai/connectors';
import { toolsBlock } from '../functions/_lib/ai/instructions';
import { MODELS, modelById } from '../functions/_lib/ai/models';
import { issueSession } from '../functions/_lib/googleAuth';
import { resetSettingsMemo } from '../functions/_lib/settings';
import { _resetRateLimitsForTests } from '../functions/_lib/ratelimit';
import { _resetCooldowns } from '../functions/_lib/ai/cooldown';
import { DB_ENV, fakeDb } from './helpers/fakeDb';
import { anthropicSse, openAiSse, openAiToolSse, readEvents, sseResponse } from './helpers/aiStreams';
import type { AiEnv } from '../functions/_lib/ai/types';

const ENV = { GOOGLE_CLIENT_ID: 'x.apps.googleusercontent.com', AUTH_SECRET: 'auth-secret', GROQ_API_KEY: 'gsk_test', NVIDIA_API_KEY: 'nv', GEMINI_API_KEY: 'gem', ...DB_ENV };
const SEARCH_ENV = { ...ENV, SEARCH_API_KEY: 'tvly-test' };
const CONV = '11111111-1111-4111-8111-111111111111';
const U1 = '22222222-2222-4222-8222-222222222221';
const A1 = '22222222-2222-4222-8222-222222222222';
const TAVILY = JSON.stringify({ results: [{ url: 'https://www.espncricinfo.com/final', title: 'Final report', content: 'India won by 6 runs.' }, { url: 'https://bbc.com/sport', title: 'BBC Sport', content: 'Match report.' }] });
const ON = [{ key: 'vinax-ai', value: { enabled: true }, updated_at: 'x', updated_by: 'o' }];

let ip = 0;
let pending: Array<Promise<unknown>> = [];
const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } });
const geminiSse = (chunks: unknown[]) => chunks.map((c) => `data: ${JSON.stringify(c)}\r\n\r\n`).join('');

async function req(body: unknown): Promise<Request> {
  const token = await issueSession(ENV, '1001');
  return new Request('https://www.vinaxmusic.online/api/ai/chat', { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', 'cf-connecting-ip': `198.51.100.${++ip % 250}`, authorization: `Bearer ${token}` } });
}
const chat = async (body: unknown, env: Record<string, unknown> = ENV) => chatPost({ request: await req(body), env: env as never, waitUntil: (p) => { pending.push(p); } });

beforeEach(() => { resetSettingsMemo(); _resetRateLimitsForTests(); _resetCooldowns(); pending = []; });
afterEach(() => vi.unstubAllGlobals());

const music: ActiveConnector = { id: 'vinax-music', slug: 'vinax_music', name: 'VinaX Music', kind: 'builtin', tools: [{ name: 'search_songs', description: 'Search', inputSchema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] } }, { name: 'pause_music', description: 'Pause', inputSchema: { type: 'object', properties: {} } }] };
const groq = modelById(MODELS, 'groq:openai/gpt-oss-120b')!;
const flashLite = modelById(MODELS, 'gemini:gemini-3.1-flash-lite')!;
const request = (model = groq) => ({ model, system: 'SYS', messages: [{ role: 'user' as const, text: 'Find raavana' }], maxOutputTokens: 1024 });

/** A handOver that drains the bytes like the page would, keeping them. */
function collector(): { handOver: (live: ReadableStream<Uint8Array>) => Promise<boolean>; seen: string[] } {
  const seen: string[] = [];
  return { seen, handOver: async (live) => { seen.push(await new Response(live).text()); return true; } };
}

describe('the tool loop, streamed', () => {
  it('OpenAI-compatible: every round streams to the page; tool calls are rebuilt from their deltas; the reply is what the page was shown', async () => {
    const bodies: Array<Record<string, unknown>> = [];
    const fetcher = (async (_url: string | URL | Request, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)));
      if (bodies.length === 1) return sseResponse(openAiToolSse([{ id: 'call_1', name: 'vinax_music__search_songs', args: { query: 'raavana' } }], { text: 'Looking.', reasoning: 'Search first.' }));
      return sseResponse(openAiSse('Raavana is by Divya Kumar.'));
    }) as typeof fetch;
    const events: LoopEvent[] = [];
    const page = collector();
    const r = await runToolLoop({ env: ENV as AiEnv, request: request(), connectors: [music], run: async (_c, _t, args) => ({ text: `found ${JSON.stringify(args)}` }), signal: new AbortController().signal, onEvent: (e) => events.push(e), handOver: page.handOver, fetcher });
    expect(r.streamed).toBe(true);
    expect(r.text).toBe('Looking.\n\nRaavana is by Divya Kumar.');
    expect(r.thinking).toBe('Search first.');
    expect(r.calls).toEqual([expect.objectContaining({ id: 'call_1', name: 'search_songs', input: '{"query":"raavana"}', status: 'done' })]);
    // Both rounds' bytes went to the page untouched; the paragraph break is the route's own text.
    expect(page.seen).toHaveLength(2);
    expect(page.seen[1]).toContain('Divya');
    expect(events.map((e) => e.type)).toEqual(['shown', 'text', 'shown', 'tool', 'tool', 'shown']);
    expect(events.find((e) => e.type === 'thinking')).toBeUndefined();
    expect(bodies[0]).toMatchObject({ stream: true, tool_choice: 'auto' });
    const msgs = bodies[1].messages as Array<Record<string, unknown>>;
    expect(msgs.at(-2)).toEqual({ role: 'assistant', content: 'Looking.', tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'vinax_music__search_songs', arguments: '{"query":"raavana"}' } }] });
    expect(msgs.at(-1)).toEqual({ role: 'tool', tool_call_id: 'call_1', content: 'found {"query":"raavana"}' });
  });

  it('reads <think> tags as thinking, and a provider that answers a streamed request with JSON still works (its text goes as the route\'s own)', () => {
    const a = readOpenAiStream(openAiSse('<think>hmm</think>Hello there'));
    expect(a.text).toBe('Hello there');
    expect(a.thinking).toBe('hmm');
    expect(dataLines('data: {"a":1}\n\n: comment\ndata: [DONE]\n')).toEqual(['{"a":1}']);
  });

  it('JSON answer to a streamed request: the text is sent as text events', async () => {
    const fetcher = (async () => json({ choices: [{ message: { content: 'Plain.' }, finish_reason: 'stop' }] })) as typeof fetch;
    const events: LoopEvent[] = [];
    const r = await runToolLoop({ env: ENV as AiEnv, request: request(), connectors: [music], run: async () => ({ text: 'x' }), signal: new AbortController().signal, onEvent: (e) => events.push(e), handOver: collector().handOver, fetcher });
    expect(r.text).toBe('Plain.');
    expect(events).toEqual([{ type: 'text', delta: 'Plain.' }, { type: 'shown', text: 'Plain.' }]);
  });

  it('a final round too large to read again, with no tool call in it, is left to the page to save', async () => {
    const big = openAiSse(`${'word '.repeat(Math.ceil(STREAM_PARSE_MAX_CHARS / 40))}end`);
    const fetcher = (async () => sseResponse(big, 64_000)) as typeof fetch;
    const r = await runToolLoop({ env: ENV as AiEnv, request: request(), connectors: [music], run: async () => ({ text: 'x' }), signal: new AbortController().signal, onEvent: () => undefined, handOver: collector().handOver, fetcher });
    expect(r.tooBig).toBe(true);
    expect(r.stop).toBe('end');
  });

  it('Anthropic stream: thinking with its signature, text and a tool_use whose input came in pieces are rebuilt and passed back', async () => {
    const ev = (type: string, data: Record<string, unknown>) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
    const round1 = ev('message_start', { message: { usage: { input_tokens: 9, output_tokens: 1 } } })
      + ev('content_block_start', { index: 0, content_block: { type: 'thinking', thinking: '' } })
      + ev('content_block_delta', { index: 0, delta: { type: 'thinking_delta', thinking: 'Look it up.' } })
      + ev('content_block_delta', { index: 0, delta: { type: 'signature_delta', signature: 'sig-1' } })
      + ev('content_block_stop', { index: 0 })
      + ev('content_block_start', { index: 1, content_block: { type: 'tool_use', id: 'toolu_1', name: 'vinax_music__search_songs', input: {} } })
      + ev('content_block_delta', { index: 1, delta: { type: 'input_json_delta', partial_json: '{"query":' } })
      + ev('content_block_delta', { index: 1, delta: { type: 'input_json_delta', partial_json: '"raavana"}' } })
      + ev('content_block_stop', { index: 1 })
      + ev('message_delta', { delta: { stop_reason: 'tool_use' }, usage: { output_tokens: 20 } });
    const a = readAnthropicStream(round1);
    expect(a.calls).toEqual([{ id: 'toolu_1', name: 'vinax_music__search_songs', args: { query: 'raavana' } }]);
    expect(a.assistantTurn).toEqual({ role: 'assistant', content: [{ type: 'thinking', thinking: 'Look it up.', signature: 'sig-1' }, { type: 'tool_use', id: 'toolu_1', name: 'vinax_music__search_songs', input: { query: 'raavana' } }] });
    expect(a.usage).toEqual({ input: 9, output: 20 });
    const bodies: Array<Record<string, unknown>> = [];
    const fetcher = (async (_u: string | URL | Request, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)));
      return sseResponse(bodies.length === 1 ? round1 : anthropicSse('Done.'));
    }) as typeof fetch;
    const r = await runToolLoop({ env: { ...ENV, ANTHROPIC_API_KEY: 'sk' } as AiEnv, request: request(modelById(MODELS, 'anthropic:claude-haiku-5-5')!), connectors: [music], run: async () => ({ text: 'found' }), signal: new AbortController().signal, onEvent: () => undefined, handOver: collector().handOver, fetcher });
    expect(r.text).toBe('Done.');
    expect(bodies[0]).toMatchObject({ stream: true });
    expect((bodies[1].messages as unknown[]).at(-1)).toEqual({ role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_1', content: 'found' }] });
  });

  it('an error frame inside a streamed round is a ProviderError', async () => {
    const fetcher = (async () => sseResponse(`data: ${JSON.stringify({ error: { code: 429, message: 'rate limited' } })}\n\n`)) as typeof fetch;
    await expect(runToolLoop({ env: ENV as AiEnv, request: request(), connectors: [music], run: async () => ({ text: 'x' }), signal: new AbortController().signal, onEvent: () => undefined, handOver: collector().handOver, fetcher })).rejects.toMatchObject({ kind: 'rate' });
  });
});

describe('Gemini function calling', () => {
  // Recorded shapes (Gemini API v1beta, generateContent / streamGenerateContent).
  const CALL_CHUNK = {
    candidates: [{ content: { role: 'model', parts: [{ text: 'Thinking about it', thought: true }, { functionCall: { id: 'fc-7', name: 'vinax_music__search_songs', args: { query: 'raavana' } }, thoughtSignature: 'c2lnLTE=' }] }, finishReason: 'STOP' }],
    usageMetadata: { promptTokenCount: 40, candidatesTokenCount: 12, thoughtsTokenCount: 5 },
  };
  const ANSWER_CHUNKS = [
    { candidates: [{ content: { role: 'model', parts: [{ text: 'Raavana is ' }] } }] },
    { candidates: [{ content: { role: 'model', parts: [{ text: 'by Divya Kumar.' }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 60, candidatesTokenCount: 8 } },
  ];

  it('declares the tools in Gemini\'s schema subset', () => {
    expect(geminiSchema({ type: 'object', $schema: 'x', additionalProperties: false, properties: { q: { type: ['string', 'null'], description: 'Q', default: 'a' }, n: { type: 'integer', minimum: 1 } }, required: ['q', 'gone'] }))
      .toEqual({ type: 'object', properties: { q: { type: 'string', nullable: true, description: 'Q' }, n: { type: 'integer', minimum: 1 } }, required: ['q'] });
    const decl = geminiDeclarations(toolCatalog([music]).tools);
    expect(decl[0]).toEqual({ name: 'vinax_music__search_songs', description: '[VinaX Music] Search', parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] } });
    // A tool without parameters is declared without them (Gemini refuses an empty object).
    expect(decl[1]).toEqual({ name: 'vinax_music__pause_music', description: '[VinaX Music] Pause' });
  });

  it('reads functionCall parts (with the thought signature kept in the turn that goes back) and writes functionResponse parts', () => {
    const a = readGeminiChunks([CALL_CHUNK]);
    expect(a.calls).toEqual([{ id: 'fc-7', name: 'vinax_music__search_songs', args: { query: 'raavana' } }]);
    expect(a.thinking).toBe('Thinking about it');
    expect(a.text).toBe('');
    expect(a.usage).toEqual({ input: 40, output: 17 });
    expect(a.assistantTurn).toEqual({ role: 'model', parts: CALL_CHUNK.candidates[0].content.parts });
    const b = readGeminiChunks(ANSWER_CHUNKS);
    expect(b.text).toBe('Raavana is by Divya Kumar.');
    expect((b.assistantTurn as { parts: unknown[] }).parts).toEqual([{ text: 'Raavana is by Divya Kumar.' }]);
    expect(resultTurns('gemini', [{ id: 'fc-7', name: 'vinax_music__search_songs', text: 'found', error: false }, { id: 'gcall_1', name: 'x', text: 'no', error: true }])).toEqual([{
      role: 'user',
      parts: [
        { functionResponse: { id: 'fc-7', name: 'vinax_music__search_songs', response: { result: 'found' } } },
        { functionResponse: { name: 'x', response: { error: 'no' } } },
      ],
    }]);
  });

  it('plain round trip: generateContent with functionDeclarations, the call run, the answer read', async () => {
    const calls: Array<{ url: string; body: Record<string, unknown>; headers: Record<string, string> }> = [];
    const fetcher = (async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), body: JSON.parse(String(init?.body)), headers: init?.headers as Record<string, string> });
      return json(calls.length === 1 ? CALL_CHUNK : { ...ANSWER_CHUNKS[1], candidates: [{ content: { role: 'model', parts: [{ text: 'Raavana is by Divya Kumar.' }] }, finishReason: 'STOP' }] });
    }) as typeof fetch;
    const ran: unknown[] = [];
    const events: LoopEvent[] = [];
    const r = await runToolLoop({ env: ENV as AiEnv, request: request(flashLite), connectors: [music], run: async (c, t, args) => { ran.push([c, t, args]); return { text: 'found' }; }, signal: new AbortController().signal, onEvent: (e) => events.push(e), fetcher });
    expect(r.text).toBe('Raavana is by Divya Kumar.');
    expect(ran).toEqual([['vinax-music', 'search_songs', { query: 'raavana' }]]);
    expect(calls[0].url).toMatch(/\/models\/gemini-3\.1-flash-lite:generateContent$/);
    expect(calls[0].headers['x-goog-api-key']).toBe('gem');
    expect(calls[0].body).toMatchObject({ tools: [{ functionDeclarations: [{ name: 'vinax_music__search_songs' }, { name: 'vinax_music__pause_music' }] }], toolConfig: { functionCallingConfig: { mode: 'AUTO' } } });
    const contents = calls[1].body.contents as unknown[];
    expect(contents.at(-2)).toEqual({ role: 'model', parts: CALL_CHUNK.candidates[0].content.parts });
    expect(contents.at(-1)).toEqual({ role: 'user', parts: [{ functionResponse: { id: 'fc-7', name: 'vinax_music__search_songs', response: { result: 'found' } } }] });
    expect(events.map((e) => e.type)).toEqual(['thinking', 'tool', 'tool']);
  });

  it('streamed round trip, and the last round keeps the declarations with calling switched off', async () => {
    const bodies: Array<{ url: string; body: Record<string, unknown> }> = [];
    const fetcher = (async (url: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      bodies.push({ url: String(url), body });
      const mode = (body.toolConfig as { functionCallingConfig: { mode: string } } | undefined)?.functionCallingConfig.mode;
      return sseResponse(geminiSse(mode === 'AUTO' ? [CALL_CHUNK] : ANSWER_CHUNKS));
    }) as typeof fetch;
    const page = collector();
    const r = await runToolLoop({ env: ENV as AiEnv, request: request(flashLite), connectors: [music], run: async () => ({ text: 'found' }), signal: new AbortController().signal, onEvent: () => undefined, handOver: page.handOver, fetcher, maxRounds: 1 });
    expect(r.text).toBe('Raavana is by Divya Kumar.');
    expect(r.rounds).toBe(2);
    expect(bodies[0].url).toContain(':streamGenerateContent?alt=sse');
    expect(bodies[1].body.toolConfig).toEqual({ functionCallingConfig: { mode: 'NONE' } });
    expect(page.seen).toHaveLength(2);
  });

  it('the Gemini chat models take tools now; Gemma and the robotics model do not', () => {
    expect(flashLite.flags.tools).toBe(true);
    expect(modelById(MODELS, 'gemini:gemini-3.6-flash')!.flags.tools).toBe(true);
    expect(modelById(MODELS, 'gemini:gemma-4-26b-a4b-it')!.flags.tools).toBe(false);
    expect(modelById(MODELS, 'gemini:gemini-robotics-er-2-preview')!.flags.tools).toBe(false);
  });
});

describe('the model\'s own web search', () => {
  it('web_search keeps its own name and the prompt tells the model how to cite', () => {
    const cat = toolCatalog([music, searchToolConnector()]);
    expect(cat.tools.map((t) => t.name)).toContain('web_search');
    expect(toolsBlock([{ name: 'Web search', tools: ['web_search'] }])).toContain('Put [n] right after each sentence');
    expect(toolsBlock([{ name: 'Notes', tools: ['a'] }])).not.toContain('web_search');
  });

  it('Auto with a tool model: the model calls web_search, the search API answers, status + sources + tool events, the answer streams, and the reply is saved with its sources', async () => {
    let n = 0;
    let tavilyQuery = '';
    const bodies: Array<Record<string, unknown>> = [];
    const fake = fakeDb({ accounts: [{ id: '1001', name: 'Asha' }], settings: ON }, (url, init) => {
      const body = String(init?.body ?? '');
      if (body.includes('Name a chat.')) return sseResponse(openAiSse('Final'));
      if (url.includes('tavily')) { tavilyQuery = JSON.parse(body).query; return new Response(TAVILY, { status: 200 }); }
      n++;
      const b = JSON.parse(body);
      bodies.push(b);
      if (n === 1) return sseResponse(openAiToolSse([{ id: 's1', name: 'web_search', args: { query: 'final result today' } }]));
      return sseResponse(openAiSse('India won by 6 runs.[1]'));
    });
    fake.answer('rpc/ai_take_daily', () => json(true));
    const events = await readEvents(await chat({ conversationId: null, content: [{ type: 'text', text: 'Who won the final today?' }], mode: 'auto' }, SEARCH_ENV));
    await Promise.all(pending);
    expect(tavilyQuery).toBe('final result today');
    expect((bodies[0].tools as Array<{ function: { name: string } }>).map((t) => t.function.name)).toEqual(['web_search']);
    expect(String((bodies[0].messages as Array<{ content: string }>)[0].content)).toContain('web_search: search when');
    expect(String((bodies[1].messages as Array<{ role: string; content: string }>).at(-1)?.content)).toContain('[1] Final report (https://www.espncricinfo.com/final)');
    const names = events.map((e) => e.event);
    expect(names.indexOf('status')).toBeLessThan(names.indexOf('sources'));
    expect(names.indexOf('sources')).toBeLessThan(names.indexOf('text'));
    expect(events.filter((e) => e.event === 'tool').map((e) => e.data)).toEqual([expect.objectContaining({ connector: 'web-search', name: 'web_search', status: 'calling' }), expect.objectContaining({ status: 'done' })]);
    expect(events.find((e) => e.event === 'sources')?.data).toMatchObject({ via: 'search', items: [{ n: 1, site: 'espncricinfo.com' }, { n: 2 }], queries: ['final result today'] });
    expect(events.filter((e) => e.event === 'text').map((e) => e.data.delta).join('')).toBe('India won by 6 runs.[1]');
    expect(events.at(-1)).toMatchObject({ event: 'done', data: { stopReason: 'end', saved: true } });
    const reply = fake.rows('ai_messages').find((m) => m.role === 'assistant') as { content: Array<{ text: string }>; sources: { via: string; items: unknown[] }; tools: unknown[] };
    expect(reply.content[0].text).toBe('India won by 6 runs.[1]');
    expect(reply.sources).toMatchObject({ via: 'search', items: [{ n: 1 }, { n: 2 }] });
    expect(reply.tools).toEqual([expect.objectContaining({ name: 'web_search', status: 'done' })]);
  });

  it('a second search numbers its results after the first; past three searches the tool refuses', async () => {
    let n = 0;
    const fake = fakeDb({ accounts: [{ id: '1001' }], settings: ON }, (url, init) => {
      const body = String(init?.body ?? '');
      if (body.includes('Name a chat.')) return sseResponse(openAiSse('T'));
      if (url.includes('tavily')) return new Response(TAVILY, { status: 200 });
      n++;
      if (n === 1) return sseResponse(openAiToolSse([{ id: 'a', name: 'web_search', args: { query: 'one' } }, { id: 'b', name: 'web_search', args: { query: 'two' } }]));
      if (n === 2) return sseResponse(openAiToolSse([{ id: 'c', name: 'web_search', args: { query: 'three' } }, { id: 'd', name: 'web_search', args: { query: 'four' } }]));
      return sseResponse(openAiSse('Done [3].'));
    });
    fake.answer('rpc/ai_take_daily', () => json(true));
    const events = await readEvents(await chat({ conversationId: null, content: [{ type: 'text', text: 'Compare the latest news' }], mode: 'auto' }, SEARCH_ENV));
    await Promise.all(pending);
    const last = events.filter((e) => e.event === 'sources').at(-1)!.data as { items: Array<{ n: number }>; queries: string[] };
    expect(last.items.map((i) => i.n)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(last.queries).toHaveLength(3);
    const done = events.filter((e) => e.event === 'tool' && e.data.status !== 'calling');
    expect(done.filter((e) => e.data.status === 'error')).toHaveLength(1);
  });

  it('each person has their own daily allowance of the model\'s searches, on top of the shared one', async () => {
    let n = 0;
    let searched = 0;
    const second: string[] = [];
    const fake = fakeDb({ accounts: [{ id: '1001' }], settings: [{ key: 'vinax-ai', value: { enabled: true, limits: { toolSearchesPerDay: 7 } }, updated_at: 'x', updated_by: 'o' }] }, (url, init) => {
      const body = String(init?.body ?? '');
      if (body.includes('Name a chat.')) return sseResponse(openAiSse('T'));
      if (url.includes('tavily')) { searched++; return new Response(TAVILY, { status: 200 }); }
      n++;
      if (n === 1) return sseResponse(openAiToolSse([{ id: 's1', name: 'web_search', args: { query: 'final result today' } }]));
      second.push(String((JSON.parse(body).messages as Array<{ content: string }>).at(-1)?.content));
      return sseResponse(openAiSse('From what I know.'));
    });
    const kinds: Array<{ p_kind: string; p_limit: number }> = [];
    // The person's own allowance is spent; the shared one is not.
    fake.answer('rpc/ai_take_daily', (call) => { const b = call.body as { p_kind: string; p_limit: number }; kinds.push(b); return json(!b.p_kind.startsWith('search:')); });
    const events = await readEvents(await chat({ conversationId: null, content: [{ type: 'text', text: 'Who won the final today?' }], mode: 'auto' }, SEARCH_ENV));
    await Promise.all(pending);
    expect(kinds).toContainEqual({ p_kind: 'search:1001', p_limit: 7 });
    expect(kinds.some((k) => k.p_kind === 'search')).toBe(false);
    expect(searched).toBe(0);
    expect(second[0]).toContain(PERSON_SEARCHES_SPENT);
    expect(events.filter((e) => e.event === 'tool' && e.data.status === 'error')).toHaveLength(1);
    expect(events.at(-1)).toMatchObject({ event: 'done' });
  });

  it('the Web connector\'s search counts against the person\'s allowance too', async () => {
    const fake = fakeDb({ accounts: [{ id: '1001' }] });
    fake.answer('rpc/ai_take_daily', () => json(false));
    const r = await runBuiltinTool(SEARCH_ENV as AiEnv, 'web', 'search', { query: 'news' }, { account: '1001', perPerson: 5 });
    expect(r).toEqual({ text: PERSON_SEARCHES_SPENT, error: true });
    expect(fake.calls.filter((c) => c.table === 'rpc/ai_take_daily').map((c) => c.body)).toEqual([{ p_kind: 'search:1001', p_limit: 5 }]);
    expect(await takePersonSearch(SEARCH_ENV as AiEnv, '1001', 0)).toBe(false);
  });

  it('the Web connector no longer turns automatic search off: web_search is offered and the connector keeps read_page', async () => {
    let tools: string[] = [];
    fakeDb({ accounts: [{ id: '1001' }], settings: ON }, (_url, init) => {
      const body = String(init?.body ?? '');
      if (body.includes('Name a chat.')) return sseResponse(openAiSse('T'));
      tools = (JSON.parse(body).tools ?? []).map((t: { function: { name: string } }) => t.function.name);
      return sseResponse(openAiSse('Hello.'));
    });
    await readEvents(await chat({ conversationId: null, content: [{ type: 'text', text: 'hi' }], mode: 'auto', connectors: ['web'] }, SEARCH_ENV));
    await Promise.all(pending);
    expect(tools.sort()).toEqual(['web__read_page', 'web_search']);
  });

  it('a model without tools keeps the message\'s own search cues; search off or no key offers no web_search', async () => {
    let order: string[] = [];
    let geminiBody: Record<string, unknown> | null = null;
    const fake = fakeDb({ accounts: [{ id: '1001' }], settings: ON }, (url, init) => {
      const body = String(init?.body ?? '');
      if (body.includes('Name a chat.')) return sseResponse(openAiSse('T'));
      if (url.includes('tavily')) { order.push('search'); return new Response(TAVILY, { status: 200 }); }
      order.push('model');
      geminiBody = JSON.parse(body);
      return sseResponse(geminiSse([{ candidates: [{ content: { parts: [{ text: 'News [1].' }] }, finishReason: 'STOP' }] }]));
    });
    fake.answer('rpc/ai_take_daily', (call) => json((call.body as { p_kind: string }).p_kind === 'search'));
    const events = await readEvents(await chat({ conversationId: null, content: [{ type: 'text', text: 'latest news today' }], mode: 'model', model: 'gemini:gemini-robotics-er-2-preview' }, SEARCH_ENV));
    await Promise.all(pending);
    expect(order).toEqual(['search', 'model']);
    expect(geminiBody!.tools).toBeUndefined();
    expect(events.find((e) => e.event === 'tool')).toBeUndefined();
    // Search off: the tool model gets no tools at all, and the plain path streams as before.
    resetSettingsMemo();
    order = [];
    let tools: unknown = 'unset';
    fakeDb({ accounts: [{ id: '1001' }], settings: ON }, (url, init) => {
      const body = String(init?.body ?? '');
      if (body.includes('Name a chat.')) return sseResponse(openAiSse('T'));
      if (url.includes('tavily')) order.push('search');
      tools = JSON.parse(body).tools;
      return sseResponse(openAiSse('Hi.'));
    });
    await readEvents(await chat({ conversationId: null, content: [{ type: 'text', text: 'latest news' }], mode: 'auto', webSearch: 'off' }, SEARCH_ENV));
    await Promise.all(pending);
    expect(tools).toBeUndefined();
    expect(order).toEqual([]);
  });
});

describe('the tool path in the chat', () => {
  it('Auto: a model that fails before any text is replaced by the next; one that fails after text reports the error with the text kept', async () => {
    let groqAsked = 0;
    fakeDb({ accounts: [{ id: '1001' }], settings: ON }, (url, init) => {
      const body = String(init?.body ?? '');
      if (body.includes('Name a chat.')) return sseResponse(openAiSse('T'));
      if (url.includes('groq')) { groqAsked++; return new Response('{"error":{"message":"busy"}}', { status: 503 }); }
      return sseResponse(openAiSse('From the next model.'));
    });
    const events = await readEvents(await chat({ conversationId: null, content: [{ type: 'text', text: 'Play something calm' }], mode: 'auto', connectors: ['vinax-music'] }));
    await Promise.all(pending);
    expect(groqAsked).toBe(1);
    expect(events.filter((e) => e.event === 'meta')).toHaveLength(2);
    expect(events.filter((e) => e.event === 'text').map((e) => e.data.delta).join('')).toBe('From the next model.');
    expect(events.at(-1)).toMatchObject({ event: 'done', data: { stopReason: 'end', saved: true } });

    resetSettingsMemo();
    _resetCooldowns();
    let k = 0;
    fakeDb({ accounts: [{ id: '1001' }], settings: ON }, (_url, init) => {
      const body = String(init?.body ?? '');
      if (body.includes('Name a chat.')) return sseResponse(openAiSse('T'));
      k++;
      if (k === 1) return sseResponse(openAiToolSse([{ id: 'c1', name: 'vinax_music__pause_music', args: {} }], { text: 'Pausing now.' }));
      return new Response('{"error":{"message":"busy"}}', { status: 503 });
    });
    const again = await readEvents(await chat({ conversationId: null, content: [{ type: 'text', text: 'Pause it' }], mode: 'auto', connectors: ['vinax-music'] }));
    await Promise.all(pending);
    expect(again.filter((e) => e.event === 'meta')).toHaveLength(1);
    expect(again.find((e) => e.event === 'error')).toBeTruthy();
    expect(again.filter((e) => e.event === 'action')).toHaveLength(1);
    expect(again.at(-1)).toMatchObject({ event: 'done', data: { stopReason: 'error', saved: false } });
  });

  it('a picked Gemini model calls a connector tool through the chat route', async () => {
    let k = 0;
    const fake = fakeDb({ accounts: [{ id: '1001' }], settings: ON }, (url, init) => {
      const body = String(init?.body ?? '');
      if (body.includes('Name a chat.')) return sseResponse(openAiSse('T'));
      if (url.includes('musicapi')) return json({ data: { results: [{ id: 'dG7VkQKS', name: 'Raavana', artists: { primary: [{ name: 'Divya Kumar' }] } }] } });
      k++;
      if (k === 1) return sseResponse(geminiSse([{ candidates: [{ content: { parts: [{ functionCall: { name: 'vinax_music__search_songs', args: { query: 'raavana' } }, thoughtSignature: 'sig' }] }, finishReason: 'STOP' }] }]));
      expect(JSON.parse(body).contents.at(-1).parts[0].functionResponse).toMatchObject({ name: 'vinax_music__search_songs', response: { result: expect.stringContaining('Raavana') } });
      return sseResponse(geminiSse([{ candidates: [{ content: { parts: [{ text: 'Divya Kumar sang it.' }] }, finishReason: 'STOP' }] }]));
    });
    const events = await readEvents(await chat({ conversationId: null, content: [{ type: 'text', text: 'Who sang Raavana?' }], mode: 'model', model: 'gemini:gemini-3.1-flash-lite', connectors: ['vinax-music'] }));
    await Promise.all(pending);
    expect(events.find((e) => e.event === 'note')).toBeUndefined();
    expect((events[0].data as { wire: string }).wire).toBe('gemini');
    expect(events.filter((e) => e.event === 'text').map((e) => e.data.delta).join('')).toBe('Divya Kumar sang it.');
    const reply = fake.rows('ai_messages').find((m) => m.role === 'assistant') as { content: Array<{ text: string }> };
    expect(reply.content[0].text).toBe('Divya Kumar sang it.');
  });
});

describe('Continue keeps the reply\'s connectors and skill', () => {
  it('reads them from the saved tool calls', () => {
    expect(keptToolsOf({ tools: [{ id: 'skill-docs', connector: 'skills' }, { id: 'c1', connector: 'vinax-music' }, { id: 's', connector: 'web-search' }, { id: 'x', connector: 'vinax-music' }] })).toEqual({ connectors: ['vinax-music'], skill: 'docs' });
    expect(keptToolsOf({ tools: null })).toEqual({ connectors: [], skill: null });
  });

  it('a Continue offers the same connector tools and the same skill, and keeps the calls with the reply', async () => {
    let body: Record<string, unknown> | null = null;
    const fake = fakeDb({
      accounts: [{ id: '1001' }], settings: ON,
      ai_conversations: [{ id: CONV, account_id: '1001', title: 'Songs', starred: false, model_pref: 'auto', active_leaf_id: A1, created_at: 'x', updated_at: 'x', deleted_at: null }],
      ai_messages: [
        { id: U1, conversation_id: CONV, parent_id: null, role: 'user', content: [{ type: 'text', text: 'Write a doc about Raavana' }], created_at: '2026-10-30T10:00:00Z' },
        { id: A1, conversation_id: CONV, parent_id: U1, role: 'assistant', content: [{ type: 'text', text: 'Raavana is' }], stop_reason: 'length', tools: [{ id: 'skill-docs', connector: 'skills', connectorName: 'Docs', name: 'use_skill', input: '{}', output: 'x', status: 'done', ms: 0 }, { id: 'c1', connector: 'vinax-music', connectorName: 'VinaX Music', name: 'search_songs', input: '{}', output: 'x', status: 'done', ms: 1 }], created_at: '2026-10-30T10:00:01Z' },
      ],
    }, (_url, init) => {
      body = JSON.parse(String(init?.body));
      return sseResponse(openAiSse(' a song.'));
    });
    const events = await readEvents(await chat({ conversationId: CONV, continueFrom: A1, content: [], mode: 'auto', connectors: [] }));
    await Promise.all(pending);
    expect((events[0].data as { continued: boolean; connectors: string[] })).toMatchObject({ continued: true, connectors: ['vinax-music'] });
    expect(((body!.tools ?? []) as Array<{ function: { name: string } }>).map((t) => t.function.name)).toContain('vinax_music__search_songs');
    expect(String((body!.messages as Array<{ content: string }>)[0].content)).toContain('## Skill: Documents');
    const saved = fake.rows('ai_messages').find((m) => m.id === A1) as { content: Array<{ text: string }>; tools: Array<{ id: string }> };
    expect(saved.content[0].text).toBe('Raavana is a song.');
    expect(saved.tools.map((t) => t.id)).toEqual(['skill-docs', 'c1']);
  });
});
