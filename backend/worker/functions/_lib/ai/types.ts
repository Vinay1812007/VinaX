/**
 * VinaX AI — the shapes every part of the chat shares: the model registry
 * entry, the request an adapter gets, and the normalised events every
 * adapter yields whatever its provider streams. See README.md (VinaX AI).
 */
import type { AuthEnv } from '../googleAuth';
import type { DbEnv } from '../db';

/** `anthropic` (Claude) is paid and locked to the accounts in claudeAccess.ts. */
export type ProviderId = 'groq' | 'gemini' | 'openrouter' | 'nvidia' | 'cloudflare' | 'anthropic' | 'apinex';

/** Where a model's reasoning arrives: a separate delta field, <think> tags in the text, Gemini thought parts, or nowhere. */
export type ThinkFormat = 'field' | 'tags' | 'parts' | 'none';

export interface ModelFlags {
  vision: boolean;
  pdf: boolean;
  /** Native web-search grounding that is free on the current tier (phase 3 turns it on). */
  grounding: boolean;
  reasoning: boolean;
  /** May follow the artifacts contract: on by default; false for a specialist that cannot (instructions/artifacts.ts `artifactsOffered` also needs room). */
  artifacts: boolean;
  /** Accepts a system role; false means the system text is put in front of the first user turn. */
  systemRole: boolean;
  /** Takes function calling (OpenAI `tools`, Anthropic `tools` or Gemini `functionDeclarations`), so tools may be used with it (connectors/toolLoop.ts). */
  tools: boolean;
  thinkFormat: ThinkFormat;
}

/**
 * Picker groups; null = never shown (web search only). `more` holds niche and
 * slow-to-start models.
 */
export type ModelGroup = 'fast' | 'balanced' | 'smart' | 'vision' | 'code' | 'more' | 'cloudflare' | 'claude' | 'apinex';

export interface ModelSpec {
  /** Registry id, unique across providers: `<provider>:<upstream id>`. */
  id: string;
  provider: ProviderId;
  /** The id the provider's API takes. */
  upstream: string;
  name: string;
  group: ModelGroup | null;
  /** 'fast' models get the compact system prompt. */
  tier: 'fast' | 'full';
  description: string;
  flags: ModelFlags;
  maxContextChars: number;
  maxOutput: number;
  /** Extra request fields sent on every call (provider-specific). */
  params?: Record<string, unknown>;
  /** Extra request fields when Extended thinking asks for reasoning 'high'. */
  highParams?: Record<string, unknown>;
  /** Extra request fields when reasoning is 'off' (short backstage tasks such as titles). */
  offParams?: Record<string, unknown>;
  /** Set when the id still needs confirming against the owner's account (ai-probe). */
  unconfirmed?: boolean;
  /**
   * Time to wait for this model's first event when it is picked or probed,
   * for models that take tens of seconds to start (the owner's probe timed
   * them). Never in an Auto ladder: Auto moves on long before this.
   */
  firstEventMs?: number;
}

export interface MessagePart {
  type: 'text' | 'attachment';
  text?: string;
  id?: string;
  /** Attachments: what the page shows without another query. */
  name?: string;
  mime?: string;
  kind?: 'image' | 'pdf' | 'text';
  size?: number;
  pages?: number;
}

/** One turn as the adapters see it. */
export interface NormalizedMessage {
  role: 'user' | 'assistant';
  text: string;
  /** Images for a vision model (base64). */
  images?: Array<{ mime: string; data: string }>;
  /** Files Gemini reads itself (Files API uris), e.g. PDFs. */
  files?: Array<{ mime: string; uri: string }>;
}

export interface ChatRequest {
  model: ModelSpec;
  system: string;
  messages: NormalizedMessage[];
  maxOutputTokens: number;
  temperature?: number;
  reasoning: 'off' | 'default' | 'high';
  webSearch: boolean;
  signal: AbortSignal;
}

/** A stretch of the answer (ending with `text`, at UTF-8 byte `endIndex`) backed by sources `ns` (1-based). */
export interface GroundingSupport {
  text: string;
  endIndex: number;
  ns: number[];
}

export interface Source {
  n: number;
  url: string;
  title: string;
  site: string;
  snippet?: string;
}

export type ProviderEvent =
  | { type: 'text'; delta: string }
  | { type: 'thinking'; delta: string }
  /** Search grounding: the sources, the queries the model ran, Google's search-suggestions HTML, and which text each source supports. */
  | { type: 'sources'; items: Source[]; queries: string[]; entryPointHtml?: string; supports?: GroundingSupport[] }
  | { type: 'usage'; input: number; output: number }
  | { type: 'end'; reason: 'stop' | 'length' | 'content_filter' };

/** The Workers AI binding, as much of it as VinaX uses. */
export interface WorkersAiBinding {
  run(model: string, input: Record<string, unknown>): Promise<unknown>;
  /** The binding's model search (@cloudflare/workers-types `Ai.models`). */
  models?(params?: { task?: string; per_page?: number; page?: number; search?: string; author?: string; hide_experimental?: boolean }): Promise<unknown[]>;
}

export interface AiKeysEnv {
  GROQ_API_KEY?: string;
  GEMINI_API_KEY?: string;
  OPENROUTER_API_KEY?: string;
  NVIDIA_API_KEY?: string;
  /** APInex (api.apinex.bond, OpenAI-compatible): its free/* models, 15 requests a minute for the whole account. */
  APINEX_API_KEY?: string;
  /** Claude (Anthropic Messages API); only the accounts in claudeAccess.ts may use it. */
  ANTHROPIC_API_KEY?: string;
  AI?: WorkersAiBinding;
  SEARCH_API_KEY?: string;
  SEARCH_API_PROVIDER?: string;
  SEARCH_DAILY_LIMIT?: string;
}

export type AiEnv = AuthEnv & DbEnv & AiKeysEnv & { TELEMETRY_PEPPER?: string };

export interface Adapter {
  stream(env: AiEnv, req: ChatRequest): AsyncGenerator<ProviderEvent>;
}

/**
 * How a provider's raw stream is written, for the page that reads it
 * (`data:` lines of OpenAI-style chunks, Gemini's candidates, Workers AI's
 * `response` frames, or Anthropic's Messages API events).
 */
export type WireFormat = 'openai' | 'gemini' | 'workers-ai' | 'anthropic';

/**
 * An adapter in two halves, so the chat can hand the provider's bytes to the
 * page untouched (POST /api/ai/chat, "Pass-through"): `open` starts the
 * request and answers the raw SSE body (a refusal throws a ProviderError);
 * `parse` reads such a body into events. `stream` is the two together.
 */
export interface WireAdapter extends Adapter {
  wire: WireFormat;
  open(env: AiEnv, req: ChatRequest): Promise<ReadableStream<Uint8Array>>;
  parse(body: ReadableStream<Uint8Array> | null, signal?: AbortSignal): AsyncGenerator<ProviderEvent>;
}
