/**
 * VinaX AI — connectors, the way Claude's work: a connector is a set of
 * tools a reply may call. Two built in (VinaX Music and the Web) and any
 * number the listener adds, each a remote MCP server (Model Context
 * Protocol, Streamable HTTP) with an optional key. The chat turns the active
 * connectors' tools into the model's function list; a call goes to the
 * connector and its answer back to the model (toolLoop.ts).
 */

/** A JSON Schema object, as MCP and the providers take it. */
export type JsonSchema = Record<string, unknown>;

export interface ToolDef {
  /** The tool's own name at its connector. */
  name: string;
  description: string;
  inputSchema: JsonSchema;
}

export interface ConnectorAuth {
  /** `bearer`: `Authorization: Bearer <value>`; `header`: `<header>: <value>`. */
  kind: 'bearer' | 'header';
  header?: string;
  /** The sealed secret (secret.ts), never the plain value. */
  sealed: string;
}

export interface ConnectorRow {
  id: string;
  account_id: string;
  name: string;
  url: string;
  auth: ConnectorAuth | null;
  enabled: boolean;
  tools: ToolDef[] | null;
  tools_at: string | null;
  last_error: string | null;
  created_at: string;
  updated_at: string;
}

/** A connector as the chat uses it: built in or a listener's. */
export interface ActiveConnector {
  id: string;
  /** For tool names: letters, digits, `_`; unique among the active connectors. */
  slug: string;
  name: string;
  kind: 'builtin' | 'mcp';
  tools: ToolDef[];
  /** Its tools reach the model under their own names, not `<slug>__<tool>` (the built-in `web_search`). */
  bare?: boolean;
  /** An MCP server's address and key (kind `mcp`). */
  url?: string;
  auth?: ConnectorAuth | null;
}

/** What a tool answered: text for the model, and anything the page should do. */
export interface ToolOutcome {
  text: string;
  /** Something the listener's device must do (play a song…), passed to the page as an `action` event. */
  action?: { kind: 'music'; name: string; args: Record<string, unknown> };
  error?: boolean;
}

/** One tool call of a reply, as the page shows it and the message keeps it. */
export interface ToolCallRecord {
  id: string;
  connector: string;
  connectorName: string;
  name: string;
  /** The arguments as short JSON. */
  input: string;
  /** The answer's first part. */
  output: string;
  status: 'done' | 'error';
  ms: number;
}

export const TOOL_NAME = /^[a-zA-Z0-9_-]{1,64}$/;
/** How much of a tool's answer the model is sent. */
export const TOOL_RESULT_MAX_CHARS = 8_000;
/** How much of the input and the output the page is shown and the message keeps. */
export const TOOL_INPUT_SHOWN = 400;
export const TOOL_OUTPUT_SHOWN = 1_200;
