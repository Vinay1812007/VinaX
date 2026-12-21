/**
 * VinaX AI — the tool loop: a reply that may call tools (connectors, and
 * the built-in web search).
 *
 * The model is asked with the active tools as its function list. When it
 * answers with tool calls, each call is run (at most TOOL_CALLS_PER_ROUND at
 * once), the answers are appended in the provider's own format, and the
 * model is asked again; when it answers with text only, that is the reply.
 * After MAX_ROUNDS rounds it is asked once more without tools, so a reply
 * always ends in words.
 *
 * Two ways to ask:
 *   - `handOver` given (the chat): every round streams. The provider's bytes
 *     go to the page untouched, as on the plain path (passthrough.ts), and
 *     the page reads the text out of them (frontend wire.ts) while it
 *     arrives; once the round has ended its raw lines are read here once,
 *     for the tool calls and the text to save. Text of a round that also
 *     called tools stays on the page, and the next round's text follows a
 *     paragraph break the route sends itself (`text` events).
 *   - no `handOver` (scheduled tasks, tests): plain JSON requests.
 *
 * Providers: the OpenAI-compatible ones (Groq, NVIDIA, OpenRouter, APInex:
 * `tools` with `type: "function"`, `tool_calls` back, `role: "tool"`
 * results), Anthropic (`tools` with `input_schema`, `tool_use` blocks back,
 * `tool_result` blocks in a user turn; thinking blocks go back as they
 * came) and Gemini (`functionDeclarations`, `functionCall` parts back with
 * their thought signatures, `functionResponse` parts in a user turn).
 * Workers AI is not wired in (shared pool; models.ts leaves its `tools`
 * flag off).
 *
 * Tool names reach the model as `<connector slug>__<tool>`, so two
 * connectors with a `search` tool never clash; a `bare` connector's tools
 * keep their own name (the built-in `web_search`).
 */
import { ANTHROPIC_URL, ANTHROPIC_VERSION, anthropicBody, FALLBACK_BETA } from '../adapters/anthropic';
import { geminiBody, geminiModelId } from '../adapters/gemini';
import { OPENAI_COMPAT, requestBody, type OpenAiCompatProvider } from '../adapters/openaiCompat';
import { classifyHttp, errorText, ProviderError } from '../errors';
import type { AiEnv, ChatRequest, ModelSpec } from '../types';
import { TOOL_INPUT_SHOWN, TOOL_OUTPUT_SHOWN, type ActiveConnector, type ToolCallRecord, type ToolOutcome } from './types';

/* eslint-disable @typescript-eslint/no-explicit-any */

export const MAX_ROUNDS = 6;
export const TOOL_CALLS_PER_ROUND = 5;
/** A plain (JSON) round, or a streamed round's wait for its first bytes. */
export const ROUND_TIMEOUT_MS = 90_000;
/** The whole reply, tool calls included (a streamed reply may take the route's own, longer budget). */
export const LOOP_BUDGET_MS = 300_000;
/**
 * A streamed round's raw lines longer than this are not read again for the
 * text when they hold no tool call: the page has the text and saves it
 * (chat.ts PARSE_MAX_CHARS, the same CPU reason).
 */
export const STREAM_PARSE_MAX_CHARS = 1_000_000;
/** Any provider's tool-call marker, looked for in the end of a large round. */
const TOOL_MARK = /"tool_calls"|"tool_use"|"functionCall"/;

const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

/** A tool call as the page watches it: `calling` first, then `done` or `error`. */
export type LiveToolCall = Omit<ToolCallRecord, 'status'> & { status: 'calling' | 'done' | 'error' };

export type LoopEvent =
  | { type: 'tool'; call: LiveToolCall }
  | { type: 'action'; action: NonNullable<ToolOutcome['action']> }
  | { type: 'thinking'; delta: string }
  /** Streamed rounds: text the route sends itself (a paragraph break between rounds). */
  | { type: 'text'; delta: string }
  /** Streamed rounds: a round's text the page has now read from the provider's bytes. */
  | { type: 'shown'; text: string };

export interface LoopOptions {
  env: AiEnv;
  /** The model and the thread, as the chat builds them for any reply (the level's params already in `model`). */
  request: Omit<ChatRequest, 'signal' | 'webSearch' | 'reasoning'>;
  connectors: readonly ActiveConnector[];
  /** Run one tool at one connector. */
  run(connectorId: string, tool: string, args: Record<string, unknown>): Promise<ToolOutcome>;
  signal: AbortSignal;
  onEvent(ev: LoopEvent): void;
  /**
   * Stream every round: hand the provider's bytes to the page and resolve
   * once they have all gone (false: the pipe broke or the page went away).
   */
  handOver?: (live: ReadableStream<Uint8Array>) => Promise<boolean>;
  maxRounds?: number;
  /** The whole loop (default LOOP_BUDGET_MS). */
  budgetMs?: number;
  /** How long the first round may take to start answering (Auto moves on sooner than a picked model). */
  firstByteMs?: number;
  fetcher?: typeof fetch;
  now?: () => number;
}

export interface LoopResult {
  /** The reply's text: the last round's (plain), or everything the page was shown (streamed). */
  text: string;
  thinking: string;
  usage: { input: number; output: number } | null;
  stop: 'end' | 'length' | 'content_filter';
  calls: ToolCallRecord[];
  rounds: number;
  /** The rounds streamed to the page, so the route sends no text of its own. */
  streamed: boolean;
  /** The last round was too large to read again: the page saves the reply (`saved: false`). */
  tooBig?: boolean;
}

interface ToolRef { connector: ActiveConnector; tool: string }
type Catalog = Array<{ name: string; description: string; parameters: Record<string, unknown> }>;

/** The function list for the model, and how to find a call's connector again. */
export function toolCatalog(connectors: readonly ActiveConnector[]): { tools: Catalog; byName: Map<string, ToolRef> } {
  const tools: Catalog = [];
  const byName = new Map<string, ToolRef>();
  for (const c of connectors) {
    for (const t of c.tools) {
      const name = (c.bare ? t.name : `${c.slug}__${t.name}`).slice(0, 64).replace(/[^a-zA-Z0-9_-]/g, '_');
      if (byName.has(name)) continue;
      byName.set(name, { connector: c, tool: t.name });
      tools.push({ name, description: (c.bare ? t.description : `[${c.name}] ${t.description}`).slice(0, 1_024), parameters: t.inputSchema });
    }
  }
  return { tools, byName };
}

const short = (v: unknown, max: number): string => {
  const s = typeof v === 'string' ? v : JSON.stringify(v ?? {});
  return s.length > max ? `${s.slice(0, max)}…` : s;
};

const parseArgs = (raw: unknown): Record<string, unknown> => {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw as Record<string, unknown>;
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const v = JSON.parse(raw);
      return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
    } catch {
      return {};
    }
  }
  return {};
};

/** Every `data:` payload of a whole SSE body. */
export function dataLines(raw: string): string[] {
  const out: string[] = [];
  for (const line of raw.split('\n')) {
    if (!line.startsWith('data:')) continue;
    const d = line.slice(5).trim();
    if (d && d !== '[DONE]') out.push(d);
  }
  return out;
}

const json = (d: string): any => {
  try {
    return JSON.parse(d);
  } catch {
    return null;
  }
};

/** An error object inside a 200 answer (a JSON body or a stream frame). */
function throwIfError(j: any): void {
  if (!j || typeof j !== 'object') return;
  const err = j.error;
  if (!err) return;
  const code = Number(err.code);
  throw classifyHttp(Number.isFinite(code) && code >= 400 ? code : 502, null, String(err.message ?? err.type ?? ''));
}

interface RoundAnswer {
  text: string;
  thinking: string;
  calls: Array<{ id: string; name: string; args: Record<string, unknown> }>;
  /** The assistant turn as the provider wants it back. */
  assistantTurn: unknown;
  stop: 'end' | 'length' | 'content_filter';
  usage: { input: number; output: number } | null;
}

/** One round's request: where it goes, with what, and how its answer is read. */
interface RoundRequest {
  url: string;
  headers: Record<string, string>;
  body: unknown;
  read(raw: string, streamed: boolean): RoundAnswer;
}

// ------------------------------------------------------- OpenAI-compatible

const openAiStop = (r: unknown): RoundAnswer['stop'] => (r === 'length' ? 'length' : r === 'content_filter' ? 'content_filter' : 'end');
const noThinkTags = (s: string): string => s.replace(/<think>[\s\S]*?<\/think>\s*/g, '').replace(/^\s*<think>[\s\S]*$/, '');

/** A plain answer (`choices[0].message`). */
export function readOpenAiJson(j: any): RoundAnswer {
  throwIfError(j);
  const choice = j?.choices?.[0] ?? {};
  const msg = choice.message ?? {};
  const rawCalls: any[] = Array.isArray(msg.tool_calls) ? msg.tool_calls : [];
  const calls = rawCalls.filter((c) => c?.function?.name).map((c, i) => ({ id: String(c.id ?? `call_${i}`), name: String(c.function.name), args: parseArgs(c.function.arguments) }));
  const text = typeof msg.content === 'string' ? noThinkTags(msg.content) : Array.isArray(msg.content) ? msg.content.map((p: any) => (typeof p?.text === 'string' ? p.text : '')).join('') : '';
  const thinking = typeof msg.reasoning === 'string' ? msg.reasoning : typeof msg.reasoning_content === 'string' ? msg.reasoning_content : '';
  const u = (j.usage ?? j.x_groq?.usage) as { prompt_tokens?: number; completion_tokens?: number } | undefined;
  return {
    text,
    thinking,
    calls,
    assistantTurn: { role: 'assistant', content: msg.content ?? (calls.length ? null : ''), ...(rawCalls.length ? { tool_calls: rawCalls } : {}) },
    stop: openAiStop(choice.finish_reason),
    usage: u ? { input: u.prompt_tokens ?? 0, output: u.completion_tokens ?? 0 } : null,
  };
}

/** A streamed answer: content and reasoning deltas, and tool calls built up by index. */
export function readOpenAiStream(raw: string): RoundAnswer {
  let content = '';
  let thinking = '';
  let stop: RoundAnswer['stop'] = 'end';
  let usage: RoundAnswer['usage'] = null;
  const byIndex = new Map<number, { id: string; name: string; args: string }>();
  for (const d of dataLines(raw)) {
    const j = json(d);
    if (!j) continue;
    throwIfError(j);
    const choice = j.choices?.[0];
    const delta = choice?.delta ?? {};
    const thought = delta.reasoning ?? delta.reasoning_content;
    if (typeof thought === 'string') thinking += thought;
    if (typeof delta.content === 'string') content += delta.content;
    for (const tc of Array.isArray(delta.tool_calls) ? delta.tool_calls : []) {
      const i = Number.isInteger(tc?.index) ? tc.index : byIndex.size;
      const cur = byIndex.get(i) ?? { id: '', name: '', args: '' };
      if (typeof tc?.id === 'string' && tc.id) cur.id = tc.id;
      if (typeof tc?.function?.name === 'string') cur.name += tc.function.name;
      if (typeof tc?.function?.arguments === 'string') cur.args += tc.function.arguments;
      byIndex.set(i, cur);
    }
    if (choice?.finish_reason) stop = openAiStop(choice.finish_reason);
    const u = j.usage ?? j.x_groq?.usage;
    if (u) usage = { input: u.prompt_tokens ?? 0, output: u.completion_tokens ?? 0 };
  }
  // Reasoning written inline in <think> tags is thinking, not answer text.
  const tagged = /^\s*<think>([\s\S]*?)(<\/think>|$)/.exec(content);
  if (tagged) thinking = [thinking, tagged[1].trim()].filter(Boolean).join('\n');
  const text = noThinkTags(content);
  const list = [...byIndex.entries()].sort((a, b) => a[0] - b[0]).map(([, c], i) => ({ ...c, id: c.id || `call_${i}` })).filter((c) => c.name);
  const rawCalls = list.map((c) => ({ id: c.id, type: 'function', function: { name: c.name, arguments: c.args || '{}' } }));
  return {
    text,
    thinking,
    calls: list.map((c) => ({ id: c.id, name: c.name, args: parseArgs(c.args) })),
    assistantTurn: { role: 'assistant', content: content || (list.length ? null : ''), ...(rawCalls.length ? { tool_calls: rawCalls } : {}) },
    stop,
    usage,
  };
}

function openAiRound(o: LoopOptions, extra: unknown[], tools: Catalog | null, stream: boolean): RoundRequest {
  const provider = o.request.model.provider as OpenAiCompatProvider;
  const opts = OPENAI_COMPAT[provider];
  const key = opts.key(o.env)?.trim();
  if (!key) throw new ProviderError('not_configured');
  const base = requestBody({ ...o.request, reasoning: 'default', webSearch: false, signal: o.signal }) as Record<string, unknown>;
  return {
    url: opts.url,
    headers: { authorization: `Bearer ${key}`, ...opts.headers },
    body: {
      ...base,
      stream,
      messages: [...(base.messages as unknown[]), ...extra],
      ...(tools ? { tools: tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } })), tool_choice: 'auto', parallel_tool_calls: true } : {}),
    },
    read: (raw, streamed) => (streamed ? readOpenAiStream(raw) : readOpenAiJson(json(raw) ?? {})),
  };
}

// --------------------------------------------------------------- Anthropic

const anthropicStop = (r: unknown): RoundAnswer['stop'] => (r === 'max_tokens' ? 'length' : r === 'refusal' ? 'content_filter' : 'end');

function anthropicAnswer(blocks: any[], stopReason: unknown, usage: RoundAnswer['usage']): RoundAnswer {
  const text = blocks.filter((b) => b?.type === 'text' && typeof b.text === 'string').map((b) => b.text).join('');
  const thinking = blocks.filter((b) => b?.type === 'thinking' && typeof b.thinking === 'string').map((b) => b.thinking).join('\n');
  const calls = blocks.filter((b) => b?.type === 'tool_use' && typeof b.name === 'string').map((b, i) => ({ id: String(b.id ?? `toolu_${i}`), name: String(b.name), args: parseArgs(b.input) }));
  return { text, thinking, calls, assistantTurn: { role: 'assistant', content: blocks }, stop: anthropicStop(stopReason), usage };
}

export function readAnthropicJson(j: any): RoundAnswer {
  throwIfError(j);
  const u = j?.usage as { input_tokens?: number; output_tokens?: number } | undefined;
  return anthropicAnswer(Array.isArray(j?.content) ? j.content : [], j?.stop_reason, u ? { input: u.input_tokens ?? 0, output: u.output_tokens ?? 0 } : null);
}

/** A streamed answer: the content blocks rebuilt from their start, delta and stop events. */
export function readAnthropicStream(raw: string): RoundAnswer {
  const blocks: any[] = [];
  const partial = new Map<number, string>();
  let stopReason: unknown = null;
  let input = 0;
  let output = 0;
  let sawUsage = false;
  for (const d of dataLines(raw)) {
    const j = json(d);
    if (!j) continue;
    throwIfError(j);
    if (j.type === 'message_start') {
      const u = j.message?.usage;
      if (u) { input = u.input_tokens ?? 0; output = u.output_tokens ?? 0; sawUsage = true; }
    } else if (j.type === 'content_block_start' && j.content_block) {
      const b = { ...j.content_block };
      if (b.type === 'tool_use') b.input = {};
      blocks[j.index] = b;
    } else if (j.type === 'content_block_delta') {
      const b = blocks[j.index];
      const delta = j.delta ?? {};
      if (!b) continue;
      if (delta.type === 'text_delta') b.text = (b.text ?? '') + (delta.text ?? '');
      else if (delta.type === 'thinking_delta') b.thinking = (b.thinking ?? '') + (delta.thinking ?? '');
      else if (delta.type === 'signature_delta') b.signature = (b.signature ?? '') + (delta.signature ?? '');
      else if (delta.type === 'input_json_delta') partial.set(j.index, (partial.get(j.index) ?? '') + (delta.partial_json ?? ''));
    } else if (j.type === 'content_block_stop') {
      const b = blocks[j.index];
      if (b?.type === 'tool_use') b.input = parseArgs(partial.get(j.index) ?? '');
    } else if (j.type === 'message_delta') {
      if (j.delta?.stop_reason) stopReason = j.delta.stop_reason;
      if (j.usage?.output_tokens != null) { output = j.usage.output_tokens; sawUsage = true; }
    }
  }
  return anthropicAnswer(blocks.filter(Boolean), stopReason, sawUsage ? { input, output } : null);
}

function anthropicRound(o: LoopOptions, extra: unknown[], tools: Catalog | null, stream: boolean): RoundRequest {
  const key = o.env.ANTHROPIC_API_KEY?.trim();
  if (!key) throw new ProviderError('not_configured');
  const base = anthropicBody({ ...o.request, reasoning: 'default', webSearch: false, signal: o.signal }) as Record<string, unknown>;
  return {
    url: ANTHROPIC_URL,
    // A model with server-side fallback (models.ts claudeFallback) needs its beta header here too, as in the streamed adapter.
    headers: { 'x-api-key': key, 'anthropic-version': ANTHROPIC_VERSION, ...(base.fallbacks != null ? { 'anthropic-beta': FALLBACK_BETA } : {}) },
    body: {
      ...base,
      stream,
      messages: [...(base.messages as unknown[]), ...extra],
      ...(tools ? { tools: tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters })) } : {}),
    },
    read: (raw, streamed) => (streamed ? readAnthropicStream(raw) : readAnthropicJson(json(raw) ?? {})),
  };
}

// ------------------------------------------------------------------ Gemini

const GEMINI_KEEP = new Set(['type', 'format', 'description', 'nullable', 'enum', 'properties', 'required', 'items', 'minItems', 'maxItems', 'minimum', 'maximum', 'minLength', 'maxLength', 'pattern', 'anyOf']);

/**
 * A tool's JSON Schema in the subset Gemini's function declarations take:
 * unknown keywords out, `type: [x, "null"]` as `nullable`, `required` only
 * for properties that exist, and an object without properties left bare
 * (Gemini refuses `properties: {}`). Null when nothing is left to declare.
 */
export function geminiSchema(schema: unknown): Record<string, unknown> | null {
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) return null;
  const s = schema as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(s)) {
    if (!GEMINI_KEEP.has(k)) continue;
    if (k === 'type' && Array.isArray(v)) {
      const types = v.filter((t) => t !== 'null');
      out.type = types[0] ?? 'string';
      if (types.length < v.length) out.nullable = true;
    } else if (k === 'properties' && v && typeof v === 'object' && !Array.isArray(v)) {
      const props: Record<string, unknown> = {};
      for (const [name, sub] of Object.entries(v as Record<string, unknown>)) {
        const clean = geminiSchema(sub);
        if (clean) props[name] = clean;
      }
      if (Object.keys(props).length) out.properties = props;
    } else if (k === 'items') {
      const clean = geminiSchema(v);
      if (clean) out.items = clean;
    } else if (k === 'anyOf' && Array.isArray(v)) {
      const list = v.map(geminiSchema).filter((x): x is Record<string, unknown> => !!x);
      if (list.length) out.anyOf = list;
    } else if (k === 'enum' && Array.isArray(v)) {
      out.enum = v.map(String);
    } else out[k] = v;
  }
  if (Array.isArray(out.required)) {
    const props = (out.properties ?? {}) as Record<string, unknown>;
    const req = (out.required as unknown[]).filter((r): r is string => typeof r === 'string' && r in props);
    if (req.length) out.required = req;
    else delete out.required;
  }
  if (typeof out.type === 'string') out.type = out.type.toLowerCase();
  if (out.type === 'object' && !out.properties) return Object.keys(out).length > 1 ? { type: 'object', ...(out.description ? { description: out.description } : {}) } : null;
  if (!out.type && !out.anyOf && !out.properties) return null;
  return out;
}

/** Gemini's function list (`tools[].functionDeclarations`). */
export const geminiDeclarations = (tools: Catalog): Array<Record<string, unknown>> => tools.map((t) => {
  const parameters = geminiSchema(t.parameters);
  return { name: t.name, description: t.description, ...(parameters && parameters.properties ? { parameters } : {}) };
});

const geminiStop = (r: unknown): RoundAnswer['stop'] | null => {
  if (typeof r !== 'string' || r === 'FINISH_REASON_UNSPECIFIED') return null;
  if (r === 'MAX_TOKENS') return 'length';
  if (/SAFETY|PROHIBITED|BLOCKLIST|RECITATION|SPII/.test(r)) return 'content_filter';
  return 'end';
};

/**
 * Gemini's answer from its chunks (one for a plain request, many streamed):
 * text and thought parts, function calls with their ids and thought
 * signatures, kept in order for the turn that goes back (neighbouring text
 * parts of one kind joined).
 */
export function readGeminiChunks(chunks: any[]): RoundAnswer {
  const parts: any[] = [];
  let stop: RoundAnswer['stop'] = 'end';
  let usage: RoundAnswer['usage'] = null;
  let blocked = false;
  for (const j of chunks) {
    throwIfError(j);
    if (j?.promptFeedback?.blockReason) blocked = true;
    const cand = j?.candidates?.[0];
    for (const p of cand?.content?.parts ?? []) {
      if (!p || typeof p !== 'object') continue;
      const last = parts[parts.length - 1];
      if (typeof p.text === 'string' && !p.functionCall && last && typeof last.text === 'string' && !!last.thought === !!p.thought && !last.thoughtSignature) {
        last.text += p.text;
        if (p.thoughtSignature) last.thoughtSignature = p.thoughtSignature;
      } else parts.push({ ...p });
    }
    const f = geminiStop(cand?.finishReason);
    if (f) stop = f;
    const u = j?.usageMetadata;
    if (u) usage = { input: u.promptTokenCount ?? 0, output: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0) };
  }
  if (blocked) stop = 'content_filter';
  const text = parts.filter((p) => typeof p.text === 'string' && p.thought !== true).map((p) => p.text).join('');
  const thinking = parts.filter((p) => typeof p.text === 'string' && p.thought === true).map((p) => p.text).join('');
  const calls = parts.filter((p) => p.functionCall?.name).map((p, i) => ({ id: String(p.functionCall.id ?? `gcall_${i}`), name: String(p.functionCall.name), args: parseArgs(p.functionCall.args) }));
  return { text, thinking, calls, assistantTurn: { role: 'model', parts }, stop, usage };
}

function geminiRound(o: LoopOptions, extra: unknown[], tools: Catalog | null, stream: boolean, all: Catalog): RoundRequest {
  const key = o.env.GEMINI_API_KEY?.trim();
  if (!key) throw new ProviderError('not_configured');
  const base = geminiBody({ ...o.request, reasoning: 'default', webSearch: false, signal: o.signal }, false);
  // The last round keeps the declarations (the thread holds calls to them) with calling switched off.
  const declared = tools ?? (extra.length && all.length ? all : null);
  const id = encodeURIComponent(geminiModelId(o.request.model.upstream));
  return {
    url: `${GEMINI_BASE}/${id}:${stream ? 'streamGenerateContent?alt=sse' : 'generateContent'}`,
    headers: { 'x-goog-api-key': key },
    body: {
      ...base,
      contents: [...(base.contents as unknown[]), ...extra],
      ...(declared ? { tools: [{ functionDeclarations: geminiDeclarations(declared) }], toolConfig: { functionCallingConfig: { mode: tools ? 'AUTO' : 'NONE' } } } : {}),
    },
    read: (raw, streamed) => readGeminiChunks(streamed ? dataLines(raw).map(json).filter(Boolean) : [json(raw) ?? {}]),
  };
}

// ------------------------------------------------------------------ results

/** Tool results as the provider wants them back. */
export function resultTurns(provider: ModelSpec['provider'], results: Array<{ id: string; name: string; text: string; error: boolean }>): unknown[] {
  if (provider === 'anthropic') {
    return [{ role: 'user', content: results.map((r) => ({ type: 'tool_result', tool_use_id: r.id, content: r.text || '(no answer)', ...(r.error ? { is_error: true } : {}) })) }];
  }
  if (provider === 'gemini') {
    return [{
      role: 'user',
      parts: results.map((r) => ({
        functionResponse: {
          // Gemini's own call ids go back; ours (gcall_n) were made up here.
          ...(r.id.startsWith('gcall_') ? {} : { id: r.id }),
          name: r.name,
          response: r.error ? { error: r.text || '(no answer)' } : { result: r.text || '(no answer)' },
        },
      })),
    }];
  }
  return results.map((r) => ({ role: 'tool', tool_call_id: r.id, content: r.text || '(no answer)' }));
}

const TOOL_PROVIDERS: ReadonlySet<ModelSpec['provider']> = new Set(['anthropic', 'groq', 'nvidia', 'openrouter', 'apinex', 'gemini']);
export const supportsToolLoop = (spec: ModelSpec): boolean => spec.flags.tools && TOOL_PROVIDERS.has(spec.provider);

/** How a large streamed round ended, from its last lines. */
const tailStop = (raw: string): 'length' | 'end' => (/"finish_reason"\s*:\s*"length"|"finishReason"\s*:\s*"MAX_TOKENS"|"stop_reason"\s*:\s*"max_tokens"/.test(raw.slice(-20_000)) ? 'length' : 'end');

/** Run the loop; throws a ProviderError when the model itself fails. */
export async function runToolLoop(o: LoopOptions): Promise<LoopResult> {
  const now = o.now ?? Date.now;
  const fetcher = o.fetcher ?? fetch;
  const started = now();
  const budget = o.budgetMs ?? LOOP_BUDGET_MS;
  const streamed = !!o.handOver;
  const { tools, byName } = toolCatalog(o.connectors);
  const provider = o.request.model.provider;
  const extra: unknown[] = [];
  const calls: ToolCallRecord[] = [];
  let thinking = '';
  let shown = '';
  let usage: { input: number; output: number } | null = null;
  const maxRounds = Math.max(1, o.maxRounds ?? MAX_ROUNDS);
  for (let r = 1; r <= maxRounds + 1; r++) {
    if (o.signal.aborted) throw new ProviderError('timeout');
    // The last allowed round goes without tools, so the reply ends in words.
    const offered = r <= maxRounds && tools.length ? tools : null;
    const req = provider === 'anthropic' ? anthropicRound(o, extra, offered, streamed)
      : provider === 'gemini' ? geminiRound(o, extra, offered, streamed, tools)
        : openAiRound(o, extra, offered, streamed);
    const ac = new AbortController();
    const onOuter = (): void => ac.abort();
    o.signal.addEventListener('abort', onOuter, { once: true });
    const left = budget - (now() - started);
    const wait = r === 1 && o.firstByteMs ? Math.min(o.firstByteMs, ROUND_TIMEOUT_MS) : ROUND_TIMEOUT_MS;
    // Plain: the whole round within ROUND_TIMEOUT_MS. Streamed: the first bytes within it, then the rest of the budget.
    let timer = setTimeout(() => ac.abort(), Math.max(1_000, Math.min(wait, left)));
    let raw: string;
    try {
      const res = await fetcher(req.url, { method: 'POST', headers: { 'content-type': 'application/json', accept: streamed ? 'text/event-stream' : 'application/json', ...req.headers }, body: JSON.stringify(req.body), signal: ac.signal });
      if (!res.ok) throw classifyHttp(res.status, res.headers, await errorText(res));
      const sse = (res.headers.get('content-type') ?? '').includes('event-stream');
      if (streamed && sse && res.body) {
        clearTimeout(timer);
        timer = setTimeout(() => ac.abort(), Math.max(1_000, budget - (now() - started)));
        const [live, save] = res.body.tee();
        const ok = await o.handOver!(live);
        if (!ok) ac.abort();
        // Read only after the page's copy has gone (passthrough.ts: reading both at once held the page's back).
        raw = await new Response(save).text();
      } else raw = await res.text();
    } catch (e) {
      if (ac.signal.aborted || o.signal.aborted) throw new ProviderError('timeout');
      throw e instanceof ProviderError ? e : new ProviderError('network');
    } finally {
      clearTimeout(timer);
      o.signal.removeEventListener('abort', onOuter);
    }
    const wasStream = streamed && /^\s*(data:|event:|:)/.test(raw.slice(0, 200));
    if (wasStream && raw.length > STREAM_PARSE_MAX_CHARS && !TOOL_MARK.test(raw.slice(-200_000))) {
      // Too large to read again within the CPU allowance, and no tool call in it: the page saves what it showed.
      return { text: shown, thinking, usage, stop: tailStop(raw), calls, rounds: r, streamed, tooBig: true };
    }
    let answer: RoundAnswer;
    try {
      answer = req.read(raw, wasStream);
    } catch (e) {
      throw e instanceof ProviderError ? e : new ProviderError('upstream');
    }
    if (answer.usage) usage = usage ? { input: usage.input + answer.usage.input, output: usage.output + answer.usage.output } : answer.usage;
    if (answer.thinking) {
      thinking = [thinking, answer.thinking].filter(Boolean).join('\n\n');
      // Streamed thinking reached the page in the provider's own lines.
      if (!wasStream) o.onEvent({ type: 'thinking', delta: answer.thinking });
    }
    if (streamed && answer.text) {
      if (!wasStream) {
        // A provider that answered a streamed request with JSON: its text goes as the route's own events.
        o.onEvent({ type: 'text', delta: answer.text });
      }
      shown += answer.text;
      o.onEvent({ type: 'shown', text: answer.text });
    }
    if (!answer.calls.length) {
      if (!answer.text.trim() && answer.stop !== 'content_filter') throw new ProviderError(answer.stop === 'length' ? 'spent' : 'empty');
      return { text: streamed ? shown : answer.text, thinking, usage, stop: answer.stop, calls, rounds: r, streamed };
    }
    if (streamed && answer.text.trim() && !/\s$/.test(shown)) {
      // Words before the tool calls stay on the page; the next round's answer starts a new paragraph.
      shown += '\n\n';
      o.onEvent({ type: 'text', delta: '\n\n' });
      o.onEvent({ type: 'shown', text: '\n\n' });
    }
    extra.push(answer.assistantTurn);
    const batch = answer.calls.slice(0, TOOL_CALLS_PER_ROUND);
    const results = await Promise.all(batch.map(async (c) => {
      const ref = byName.get(c.name);
      const t0 = now();
      const record: LiveToolCall = {
        id: c.id, connector: ref?.connector.id ?? 'unknown', connectorName: ref?.connector.name ?? 'Unknown connector', name: ref?.tool ?? c.name,
        input: short(c.args, TOOL_INPUT_SHOWN), output: '', status: 'calling', ms: 0,
      };
      o.onEvent({ type: 'tool', call: { ...record } });
      let outcome: ToolOutcome;
      if (!ref) outcome = { text: `There is no tool named ${c.name}.`, error: true };
      else {
        try {
          outcome = await o.run(ref.connector.id, ref.tool, c.args);
        } catch {
          outcome = { text: 'The connector did not answer.', error: true };
        }
      }
      const done: ToolCallRecord = { ...record, output: short(outcome.text, TOOL_OUTPUT_SHOWN), status: outcome.error ? ('error' as const) : ('done' as const), ms: now() - t0 };
      calls.push(done);
      o.onEvent({ type: 'tool', call: { ...done } });
      if (outcome.action) o.onEvent({ type: 'action', action: outcome.action });
      return { id: c.id, name: c.name, text: outcome.text, error: !!outcome.error };
    }));
    // Calls past the batch cap are answered as refused, so the provider's turn pairing stays whole.
    for (const c of answer.calls.slice(TOOL_CALLS_PER_ROUND)) results.push({ id: c.id, name: c.name, text: 'Too many tool calls at once; call this one in your next turn.', error: true });
    extra.push(...resultTurns(provider, results));
  }
  throw new ProviderError('empty');
}
