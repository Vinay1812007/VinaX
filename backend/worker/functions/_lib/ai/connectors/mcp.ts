/**
 * VinaX AI — a small MCP client (Model Context Protocol, Streamable HTTP,
 * spec 2025-06-18): `initialize`, `tools/list`, `tools/call` as JSON-RPC
 * over POST. A server may answer a request with JSON or with an SSE stream
 * whose messages carry the answer; both are read. The session id the server
 * hands back on initialize is sent on the following requests. Nothing from
 * a server reaches a log or a reply unread: tool text is capped, errors are
 * reduced to a short kind.
 */
import { TOOL_NAME, TOOL_RESULT_MAX_CHARS, type JsonSchema, type ToolDef } from './types';

export const MCP_PROTOCOL = '2025-06-18';
export const LIST_TIMEOUT_MS = 10_000;
export const CALL_TIMEOUT_MS = 30_000;
/**
 * The most of a server's answer that is read (bytes). Generous on purpose: a
 * whole-document tool (DeepWiki's read_wiki_contents on a big repository) answers
 * with megabytes, and the JSON must arrive whole to be parsed; only the text the
 * model sees is cut (TOOL_RESULT_MAX_CHARS).
 */
export const MAX_RESPONSE_BYTES = 6_000_000;
export const MAX_TOOLS = 60;

export interface McpTarget {
  url: string;
  headers?: Record<string, string>;
}

/** What the listener and the model read when a call to a connector fails. */
export function mcpErrorText(e: unknown, name: string): string {
  if (!(e instanceof McpError)) return `${name} did not answer.`;
  switch (e.kind) {
    case 'timeout': return `${name} did not answer within ${CALL_TIMEOUT_MS / 1000} seconds.`;
    case 'too_large': return `${name}'s answer was too large to read (over ${MAX_RESPONSE_BYTES / 1_000_000} MB). Ask it for a smaller part.`;
    case 'refused': return `${name} refused the request${e.status ? ` (HTTP ${e.status})` : ''}: check its key.`;
    case 'http': return `${name} answered with an error (HTTP ${e.status ?? '?'}).`;
    case 'protocol': return `${name} sent an answer that is not valid MCP.`;
    default: return `${name} could not be reached.`;
  }
}

export class McpError extends Error {
  constructor(readonly kind: 'network' | 'http' | 'protocol' | 'timeout' | 'too_large' | 'refused', readonly status: number | null = null) {
    super(kind);
    this.name = 'McpError';
  }
}

/** Read a response body, JSON or SSE, into the JSON-RPC message with `id` (or the first message). */
export async function readRpc(res: Response, id: number): Promise<Record<string, unknown> | null> {
  const type = res.headers.get('content-type') ?? '';
  const text = await readCapped(res);
  if (type.includes('text/event-stream')) {
    let first: Record<string, unknown> | null = null;
    for (const block of text.replace(/\r\n/g, '\n').split('\n\n')) {
      const data = block.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('\n');
      if (!data) continue;
      const msg = parse(data);
      if (!msg) continue;
      if (msg.id === id) return msg;
      first ??= msg;
    }
    return first;
  }
  const msg = parse(text);
  if (Array.isArray(msg)) return (msg as Array<Record<string, unknown>>).find((m) => m?.id === id) ?? null;
  return msg;
}

async function readCapped(res: Response): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) return '';
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_RESPONSE_BYTES) {
      void reader.cancel().catch(() => undefined);
      throw new McpError('too_large');
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) { all.set(c, at); at += c.byteLength; }
  return new TextDecoder().decode(all);
}

const parse = (text: string): Record<string, unknown> | null => {
  try {
    const v = JSON.parse(text);
    return v && typeof v === 'object' ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
};

export class McpClient {
  private sessionId: string | null = null;
  private nextId = 1;
  private initialized = false;

  constructor(private readonly target: McpTarget, private readonly fetcher: typeof fetch = fetch) {}

  private async rpc(method: string, params: Record<string, unknown>, timeoutMs: number, notify = false): Promise<Record<string, unknown> | null> {
    const id = this.nextId++;
    const body = notify ? { jsonrpc: '2.0', method, params } : { jsonrpc: '2.0', id, method, params };
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), timeoutMs);
    let res: Response;
    try {
      res = await this.fetcher(this.target.url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          'mcp-protocol-version': MCP_PROTOCOL,
          ...(this.sessionId ? { 'mcp-session-id': this.sessionId } : {}),
          ...(this.target.headers ?? {}),
        },
        body: JSON.stringify(body),
        signal: ac.signal,
        redirect: 'error',
      });
    } catch {
      clearTimeout(timer);
      throw new McpError(ac.signal.aborted ? 'timeout' : 'network');
    }
    try {
      const sid = res.headers.get('mcp-session-id');
      if (sid && /^[\w.:-]{1,200}$/.test(sid)) this.sessionId = sid;
      if (notify) {
        await res.body?.cancel().catch(() => undefined);
        return null;
      }
      if (res.status === 401 || res.status === 403) throw new McpError('refused', res.status);
      if (!res.ok) throw new McpError('http', res.status);
      const msg = await readRpc(res, id);
      if (!msg) throw new McpError('protocol', res.status);
      if (msg.error) throw new McpError('protocol', res.status);
      return msg;
    } finally {
      clearTimeout(timer);
    }
  }

  async initialize(): Promise<void> {
    if (this.initialized) return;
    const msg = await this.rpc('initialize', {
      protocolVersion: MCP_PROTOCOL,
      capabilities: {},
      clientInfo: { name: 'VinaX AI', version: '1.0' },
    }, LIST_TIMEOUT_MS);
    const result = msg?.result as Record<string, unknown> | undefined;
    if (!result || typeof result !== 'object') throw new McpError('protocol');
    this.initialized = true;
    try {
      await this.rpc('notifications/initialized', {}, LIST_TIMEOUT_MS, true);
    } catch {
      /* a server that refuses the notification still lists tools */
    }
  }

  /** The server's tools, cleaned: a safe name, a short description, an object schema. */
  async listTools(): Promise<ToolDef[]> {
    await this.initialize();
    const msg = await this.rpc('tools/list', {}, LIST_TIMEOUT_MS);
    const result = (msg?.result ?? {}) as { tools?: unknown };
    return cleanTools(result.tools);
  }

  /** Call a tool; the answer as text (images and other content become a note). */
  async callTool(name: string, args: Record<string, unknown>): Promise<{ text: string; isError: boolean }> {
    await this.initialize();
    const msg = await this.rpc('tools/call', { name, arguments: args }, CALL_TIMEOUT_MS);
    const result = (msg?.result ?? {}) as { content?: unknown; isError?: unknown; structuredContent?: unknown };
    return { text: contentText(result.content, result.structuredContent), isError: result.isError === true };
  }
}

/** Tool definitions as the model may see them; junk is dropped, never thrown. */
export function cleanTools(raw: unknown): ToolDef[] {
  if (!Array.isArray(raw)) return [];
  const out: ToolDef[] = [];
  const seen = new Set<string>();
  for (const t of raw as Array<Record<string, unknown>>) {
    const name = typeof t?.name === 'string' ? t.name : '';
    if (!TOOL_NAME.test(name) || seen.has(name)) continue;
    const description = typeof t.description === 'string' ? t.description.replace(/\s+/g, ' ').trim().slice(0, 1_000) : '';
    const schemaRaw = (t.inputSchema ?? t.input_schema ?? t.parameters) as JsonSchema | undefined;
    const inputSchema: JsonSchema = schemaRaw && typeof schemaRaw === 'object' && !Array.isArray(schemaRaw) ? schemaRaw : { type: 'object', properties: {} };
    if (inputSchema.type !== 'object') inputSchema.type = 'object';
    if (!inputSchema.properties || typeof inputSchema.properties !== 'object') inputSchema.properties = {};
    seen.add(name);
    out.push({ name, description, inputSchema });
    if (out.length >= MAX_TOOLS) break;
  }
  return out;
}

/** The text of an MCP content list, capped. */
export function contentText(content: unknown, structured?: unknown): string {
  const parts: string[] = [];
  if (Array.isArray(content)) {
    for (const c of content as Array<Record<string, unknown>>) {
      if (c?.type === 'text' && typeof c.text === 'string') parts.push(c.text);
      else if (c?.type === 'image') parts.push('[an image]');
      else if (c?.type === 'audio') parts.push('[audio]');
      else if (c?.type === 'resource' && c.resource && typeof c.resource === 'object') {
        const r = c.resource as { text?: unknown; uri?: unknown };
        parts.push(typeof r.text === 'string' ? r.text : `[resource ${typeof r.uri === 'string' ? r.uri : ''}]`);
      }
    }
  }
  if (!parts.length && structured !== undefined) parts.push(JSON.stringify(structured));
  const text = parts.join('\n').trim();
  return text.length > TOOL_RESULT_MAX_CHARS ? `${text.slice(0, TOOL_RESULT_MAX_CHARS)}\n[… cut: the answer was longer]` : text;
}
