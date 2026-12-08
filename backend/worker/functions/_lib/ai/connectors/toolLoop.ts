/**
 * VinaX AI — the tool loop: a reply that may call connectors.
 *
 * The model is asked without streaming, with the active connectors' tools
 * as its function list. When it answers with tool calls, each call goes to
 * its connector (at most TOOL_CALLS_PER_ROUND at once), the answers are
 * appended in the provider's own format, and the model is asked again; when
 * it answers with text, that is the reply. After MAX_ROUNDS rounds it is
 * asked once more without tools, so a reply always ends in words.
 *
 * Providers: the OpenAI-compatible ones (Groq, NVIDIA, OpenRouter: `tools`
 * with `type: "function"`, `tool_calls` back, `role: "tool"` results) and
 * Anthropic (`tools` with `input_schema`, `tool_use` blocks back,
 * `tool_result` blocks in a user turn; thinking blocks are passed back as
 * they came). Gemini and Workers AI are not wired in (models.ts leaves their
 * `tools` flag off).
 *
 * Tool names reach the model as `<connector slug>__<tool>`, so two
 * connectors with a `search` tool never clash, and the model is told which
 * connector each one is.
 */
import { ANTHROPIC_URL, ANTHROPIC_VERSION, anthropicBody, FALLBACK_BETA } from '../adapters/anthropic';
import { OPENAI_COMPAT, requestBody, type OpenAiCompatProvider } from '../adapters/openaiCompat';
import { classifyHttp, errorText, ProviderError } from '../errors';
import type { AiEnv, ChatRequest, ModelSpec } from '../types';
import { TOOL_INPUT_SHOWN, TOOL_OUTPUT_SHOWN, type ActiveConnector, type ToolCallRecord, type ToolOutcome } from './types';

export const MAX_ROUNDS = 6;
export const TOOL_CALLS_PER_ROUND = 5;
export const ROUND_TIMEOUT_MS = 90_000;
/** The whole reply, tool calls included. */
export const LOOP_BUDGET_MS = 300_000;

/** A tool call as the page watches it: `calling` first, then `done` or `error`. */
export type LiveToolCall = Omit<ToolCallRecord, 'status'> & { status: 'calling' | 'done' | 'error' };

export type LoopEvent =
  | { type: 'tool'; call: LiveToolCall }
  | { type: 'action'; action: NonNullable<ToolOutcome['action']> }
  | { type: 'thinking'; delta: string };

export interface LoopOptions {
  env: AiEnv;
  /** The model and the thread, as the chat builds them for any reply (the level's params already in `model`). */
  request: Omit<ChatRequest, 'signal' | 'webSearch' | 'reasoning'>;
  connectors: readonly ActiveConnector[];
  /** Run one tool at one connector. */
  run(connectorId: string, tool: string, args: Record<string, unknown>): Promise<ToolOutcome>;
  signal: AbortSignal;
  onEvent(ev: LoopEvent): void;
  maxRounds?: number;
  fetcher?: typeof fetch;
  now?: () => number;
}

export interface LoopResult {
  text: string;
  thinking: string;
  usage: { input: number; output: number } | null;
  stop: 'end' | 'length' | 'content_filter';
  calls: ToolCallRecord[];
  rounds: number;
}

interface ToolRef { connector: ActiveConnector; tool: string }

/** The function list for the model, and how to find a call's connector again. */
export function toolCatalog(connectors: readonly ActiveConnector[]): { tools: Array<{ name: string; description: string; parameters: Record<string, unknown> }>; byName: Map<string, ToolRef> } {
  const tools: Array<{ name: string; description: string; parameters: Record<string, unknown> }> = [];
  const byName = new Map<string, ToolRef>();
  for (const c of connectors) {
    for (const t of c.tools) {
      const name = `${c.slug}__${t.name}`.slice(0, 64).replace(/[^a-zA-Z0-9_-]/g, '_');
      if (byName.has(name)) continue;
      byName.set(name, { connector: c, tool: t.name });
      tools.push({ name, description: `[${c.name}] ${t.description}`.slice(0, 1_024), parameters: t.inputSchema });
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

interface RoundAnswer {
  text: string;
  thinking: string;
  calls: Array<{ id: string; name: string; args: Record<string, unknown> }>;
  /** The assistant turn as the provider wants it back. */
  assistantTurn: unknown;
  stop: 'end' | 'length' | 'content_filter';
  usage: { input: number; output: number } | null;
}

async function post(url: string, headers: Record<string, string>, body: unknown, signal: AbortSignal, fetcher: typeof fetch): Promise<Record<string, unknown>> {
  const res = await fetcher(url, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json', ...headers }, body: JSON.stringify(body), signal });
  if (!res.ok) throw classifyHttp(res.status, res.headers, await errorText(res));
  const text = await res.text();
  try {
    const j = JSON.parse(text) as Record<string, unknown>;
    if (j && typeof j === 'object' && j.error) {
      const err = j.error as { code?: unknown; message?: unknown };
      const code = Number(err.code);
      throw classifyHttp(Number.isFinite(code) && code >= 400 ? code : 502, null, String(err.message ?? ''));
    }
    return j;
  } catch (e) {
    if (e instanceof ProviderError) throw e;
    throw new ProviderError('upstream');
  }
}

/* eslint-disable @typescript-eslint/no-explicit-any */
async function openAiRound(o: LoopOptions, extra: unknown[], tools: ReturnType<typeof toolCatalog>['tools'] | null, signal: AbortSignal): Promise<RoundAnswer> {
  const provider = o.request.model.provider as OpenAiCompatProvider;
  const opts = OPENAI_COMPAT[provider];
  const key = opts.key(o.env)?.trim();
  if (!key) throw new ProviderError('not_configured');
  const base = requestBody({ ...o.request, reasoning: 'default', webSearch: false, signal }) as Record<string, unknown>;
  const body = {
    ...base,
    stream: false,
    messages: [...(base.messages as unknown[]), ...extra],
    ...(tools ? { tools: tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } })), tool_choice: 'auto', parallel_tool_calls: true } : {}),
  };
  const j = await post(opts.url, { authorization: `Bearer ${key}`, ...opts.headers }, body, signal, o.fetcher ?? fetch);
  const choice = (j.choices as any[])?.[0] ?? {};
  const msg = choice.message ?? {};
  const rawCalls: any[] = Array.isArray(msg.tool_calls) ? msg.tool_calls : [];
  const calls = rawCalls.filter((c) => c?.function?.name).map((c, i) => ({ id: String(c.id ?? `call_${i}`), name: String(c.function.name), args: parseArgs(c.function.arguments) }));
  const text = typeof msg.content === 'string' ? msg.content.replace(/<think>[\s\S]*?<\/think>\s*/g, '') : Array.isArray(msg.content) ? msg.content.map((p: any) => (typeof p?.text === 'string' ? p.text : '')).join('') : '';
  const thinking = typeof msg.reasoning === 'string' ? msg.reasoning : typeof msg.reasoning_content === 'string' ? msg.reasoning_content : '';
  const u = (j.usage ?? (j as any).x_groq?.usage) as { prompt_tokens?: number; completion_tokens?: number } | undefined;
  return {
    text,
    thinking,
    calls,
    assistantTurn: { role: 'assistant', content: msg.content ?? (calls.length ? null : ''), ...(rawCalls.length ? { tool_calls: rawCalls } : {}) },
    stop: choice.finish_reason === 'length' ? 'length' : choice.finish_reason === 'content_filter' ? 'content_filter' : 'end',
    usage: u ? { input: u.prompt_tokens ?? 0, output: u.completion_tokens ?? 0 } : null,
  };
}

async function anthropicRound(o: LoopOptions, extra: unknown[], tools: ReturnType<typeof toolCatalog>['tools'] | null, signal: AbortSignal): Promise<RoundAnswer> {
  const key = o.env.ANTHROPIC_API_KEY?.trim();
  if (!key) throw new ProviderError('not_configured');
  const base = anthropicBody({ ...o.request, reasoning: 'default', webSearch: false, signal }) as Record<string, unknown>;
  const body = {
    ...base,
    stream: false,
    messages: [...(base.messages as unknown[]), ...extra],
    ...(tools ? { tools: tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters })) } : {}),
  };
  // A model with server-side fallback (models.ts claudeFallback) needs its beta header here too, as in the streamed adapter.
  const j = await post(ANTHROPIC_URL, { 'x-api-key': key, 'anthropic-version': ANTHROPIC_VERSION, ...(base.fallbacks != null ? { 'anthropic-beta': FALLBACK_BETA } : {}) }, body, signal, o.fetcher ?? fetch);
  const blocks: any[] = Array.isArray(j.content) ? j.content : [];
  const text = blocks.filter((b) => b?.type === 'text' && typeof b.text === 'string').map((b) => b.text).join('');
  const thinking = blocks.filter((b) => b?.type === 'thinking' && typeof b.thinking === 'string').map((b) => b.thinking).join('\n');
  const calls = blocks.filter((b) => b?.type === 'tool_use' && typeof b.name === 'string').map((b, i) => ({ id: String(b.id ?? `toolu_${i}`), name: String(b.name), args: parseArgs(b.input) }));
  const stop = j.stop_reason === 'max_tokens' ? 'length' : j.stop_reason === 'refusal' ? 'content_filter' : 'end';
  const u = j.usage as { input_tokens?: number; output_tokens?: number } | undefined;
  return { text, thinking, calls, assistantTurn: { role: 'assistant', content: blocks }, stop, usage: u ? { input: u.input_tokens ?? 0, output: u.output_tokens ?? 0 } : null };
}

/** Tool results as the provider wants them back. */
function resultTurns(provider: ModelSpec['provider'], results: Array<{ id: string; text: string; error: boolean }>): unknown[] {
  if (provider === 'anthropic') {
    return [{ role: 'user', content: results.map((r) => ({ type: 'tool_result', tool_use_id: r.id, content: r.text || '(no answer)', ...(r.error ? { is_error: true } : {}) })) }];
  }
  return results.map((r) => ({ role: 'tool', tool_call_id: r.id, content: r.text || '(no answer)' }));
}

export const supportsToolLoop = (spec: ModelSpec): boolean => spec.flags.tools && (spec.provider === 'anthropic' || spec.provider === 'groq' || spec.provider === 'nvidia' || spec.provider === 'openrouter' || spec.provider === 'apinex');

/** Run the loop; throws a ProviderError when the model itself fails (before any text reached the page). */
export async function runToolLoop(o: LoopOptions): Promise<LoopResult> {
  const now = o.now ?? Date.now;
  const started = now();
  const { tools, byName } = toolCatalog(o.connectors);
  const round = o.request.model.provider === 'anthropic' ? anthropicRound : openAiRound;
  const extra: unknown[] = [];
  const calls: ToolCallRecord[] = [];
  let thinking = '';
  let usage: { input: number; output: number } | null = null;
  const maxRounds = Math.max(1, o.maxRounds ?? MAX_ROUNDS);
  for (let r = 1; r <= maxRounds + 1; r++) {
    if (o.signal.aborted) throw new ProviderError('timeout');
    const ac = new AbortController();
    const onOuter = (): void => ac.abort();
    o.signal.addEventListener('abort', onOuter, { once: true });
    const left = LOOP_BUDGET_MS - (now() - started);
    const timer = setTimeout(() => ac.abort(), Math.max(1_000, Math.min(ROUND_TIMEOUT_MS, left)));
    let answer: RoundAnswer;
    try {
      // The last allowed round goes without tools, so the reply ends in words.
      answer = await round(o, extra, r <= maxRounds && tools.length ? tools : null, ac.signal);
    } catch (e) {
      if (ac.signal.aborted) throw new ProviderError('timeout');
      throw e instanceof ProviderError ? e : new ProviderError('network');
    } finally {
      clearTimeout(timer);
      o.signal.removeEventListener('abort', onOuter);
    }
    if (answer.usage) usage = usage ? { input: usage.input + answer.usage.input, output: usage.output + answer.usage.output } : answer.usage;
    if (answer.thinking) {
      thinking = [thinking, answer.thinking].filter(Boolean).join('\n\n');
      o.onEvent({ type: 'thinking', delta: answer.thinking });
    }
    if (!answer.calls.length) {
      if (!answer.text.trim() && answer.stop !== 'content_filter') throw new ProviderError(answer.stop === 'length' ? 'spent' : 'empty');
      return { text: answer.text, thinking, usage, stop: answer.stop, calls, rounds: r };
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
      return { id: c.id, text: outcome.text, error: !!outcome.error };
    }));
    // Calls past the batch cap are answered as refused, so the provider's turn pairing stays whole.
    for (const c of answer.calls.slice(TOOL_CALLS_PER_ROUND)) results.push({ id: c.id, text: 'Too many tool calls at once; call this one in your next turn.', error: true });
    extra.push(...resultTurns(o.request.model.provider, results));
  }
  throw new ProviderError('empty');
}
