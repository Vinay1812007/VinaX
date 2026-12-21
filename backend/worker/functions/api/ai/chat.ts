/**
 * VinaX AI — POST /api/ai/chat: send a message, stream the reply (SSE).
 *
 *   Authorization: Bearer <session>
 *   { conversationId: uuid | null,        // null = start a new conversation
 *     parentMessageId?: uuid | "root",     // where the new message hangs (edit = a sibling);
 *                                          // absent = after the conversation's active leaf;
 *                                          // "root" = a new first message (editing the first one)
 *     content: [{ type: "text", text }, { type: "attachment", id }],   // files from POST /api/ai/attachments;
 *                                          // empty + parentMessageId of a user message = retry
 *     continueFrom?: uuid,                 // an assistant message that was cut off: write on from where it stopped
 *     mode: "auto" | "model", model?: "<registry id>",
 *     thinking?: "auto" | "fast" | "standard" | "extended" | "max",   // thinking.ts
 *     webSearch?, artifacts? (default true), timezone?, locale?,
 *     research?: true,                    // Research (research.ts): several planned searches, then a cited report
 *     personal?: { name?, about?, instructions?, style?, customStyle?, language?, styleSet? },    // VinaX AI settings → Personalisation; used for this reply only, never stored;
 *                                          // fields left out come from the account's saved settings (ai_settings, userSettings.ts);
 *                                          // styleSet: true = style/customStyle is this chat's pick and wins, even 'normal'
 *     projectId?: uuid,                   // a new conversation starts in this project (its instructions and files join every reply)
 *     incognito?: true,                    // a chat that never reads or writes memory; kept on a new chat (memory.ts)
 *     connectors?: ["vinax-music" | "web" | <connector uuid>],   // connectors/: tools this reply may call
 *     skill?: "<built-in skill id>" | <skill uuid>,   // skills/: the skill this reply uses (the page picks it)
 *     skillsOff?: ["<built-in skill id>"] }            // built-in skills the listener switched off
 *
 *   → 200 text/event-stream, named events, one JSON object per data line:
 *       meta     { conversationId, userMessageId, assistantMessageId, model: { id, name, provider }, continued?,
 *                  thinking: { choice, level, used },   // the composer's choice, the level wanted, the level this model answers at
 *                  route?: { task, complexity } }        // Auto: what kind of message it judged this to be
 *                (sent again when a failover changes the model; the page then clears any reasoning shown)
 *       title    { title }      (new conversations: a generated 2–6 word title, when it arrives in time)
 *       status   { step: "searching", query } · { step: "searched", count, sites }
 *                · Research: { step: "planning" } · { step: "researching", queries, done } · { step: "research_limit" } (today's Research used up: one search instead)
 *       progress { step: "reading", count, names }   (the reply reads the thread's files or the project's; older pages ignore it)
 *       sources  { items: [{ n, url, title, site, snippet? }], via: "grounding" | "search" | "research", queries?, entryPointHtml?, markers? }
 *                (search: before the text, the model cites [n] itself; grounding: after the text,
 *                 with `markers` [{ at, ns }] saying where [n] goes in it)
 *       note     { message }   (a line for the listener: e.g. the model's thinking took the whole reply, so it is asked once more at Fast)
 *       tool     { id, connector, connectorName, name, input, output, status: calling | done | error, ms }   (a connector tool call, twice: calling, then done;
 *                connector "web-search" is the model's own web search, which also sends status and sources)
 *       action   { kind: "music", name, args }   (something the page does for a tool: play, pause, skip)
 *       error    { code, message, retryable, alternatives? }
 *       done     { stopReason: end | length | aborted | error, usage?, saved }
 *
 *   Pass-through: between the opening events and the
 *   closing ones (error, sources, done) come the provider's own `data:` lines,
 *   (with tools on, one stretch of them per round of the tool loop, with the
 *   tool events and a `text` paragraph break between them),
 *   untouched and without an event name; `meta.wire` says how they are
 *   written and the page reads the text out of them (frontend vinaxai/wire.ts).
 *   Relaying them token by token cost about a second of CPU for a long reply
 *   and the free plan's 10 ms limit cut such replies off; bytes handed on
 *   cost almost nothing (passthrough.ts).
 *   → 400 bad_request | bad_attachment | too_many_images | model_cannot_see_images · 409 too_many_files
 *   → 400 bad_request · 401 signed_out · 404 not_found · 409 conversation_full · 413 too_large
 *   → 400 unknown_model · 403 model_locked (Claude, for an account not in claudeAccess.ts)
 *   → 429 rate_limited · 503 ai_not_configured | ai_disabled | unavailable
 *
 * The listener's message is saved before streaming; the reply is saved when
 * it ends. One that did not end on its own (Stop, a broken stream) is only
 * whole on the page, which saves it (POST /api/ai/keep; `done.saved` false).
 * A continued reply is appended to the message it continues.
 * Logs carry route, model, provider, latency, status and token counts, never
 * message text. See README.md (VinaX AI).
 */
import { bearer, readSession } from '../../_lib/googleAuth';
import { CORS, accountOf, json } from '../../_lib/authShared';
import { readJsonCapped } from '../../_lib/body';
import { bindingAllows, rateLimitAsync } from '../../_lib/ratelimit';
import { db, dbConfigured, q } from '../../_lib/db';
import {
  attachmentPart, loadAttachments, type AttachmentRow,
} from '../../_lib/ai/attachments';
import { fileSignals, materialize, newMemo, toTurns } from '../../_lib/ai/materialize';
import { ADAPTERS, anyProviderConfigured, PROVIDER_NAMES, providerConfigured } from '../../_lib/ai/adapters';
import { aiOpenFor, aiSettings, LIMIT_RANGES, registryFor } from '../../_lib/ai/config';
import { claudeAllowed, isLockedModel } from '../../_lib/ai/claudeAccess';
import { isCooling, noteFailure } from '../../_lib/ai/cooldown';
import { fallbackTitle, latestLeaf, pathTo, textOf, trimHistory, typedText } from '../../_lib/ai/history';
import { ladderModels, makerOf, modelById, type LadderName } from '../../_lib/ai/models';
import { generateTitle } from '../../_lib/ai/title';
import { buildSystemPrompt, firstNameOf, safeLocale, safeTimezone, sanitizePersonal, type SearchBlock } from '../../_lib/ai/instructions';
import {
  applyMarkers, buildQuery, GROUNDING_DAILY_LIMIT, placeMarkers, providerOf, QUERY_MAX, searchConfigured, searchMode, searchWeb, takeDaily, topicOf, wantsSearch,
  type Marker, type SearchResult,
} from '../../_lib/ai/search';
import { researchWeb } from '../../_lib/ai/research';
import { humanReason, pickLadder, preferFit, type RunOptions } from '../../_lib/ai/router';
import { assessTask, autoLevel, parseThinking, preferLevel, resolveLevel, specAtLevel, TASK_NAMES, type ThinkingLevel } from '../../_lib/ai/thinking';
import { collect, openModel, textBody } from '../../_lib/ai/passthrough';
import { sseFrame } from '../../_lib/ai/sse';
import { artifactsInThread, artifactsOf } from '../../_lib/ai/artifacts';
import { getProject, knowledgeFor, loadProjectContext, longKnowledge, withKnowledge } from '../../_lib/ai/projects';
import { learnCandidates, learnFromChat, markIncognito, memoryBlock, memoryFor, NO_MEMORY, shouldLearn } from '../../_lib/ai/memory';
import { mergePersonal, readUserSettings } from '../../_lib/ai/userSettings';
import { recallChats, refersToPastChats } from '../../_lib/ai/recall';
import {
  createConversation, getConversation, insertMessage, isUuid, listMessages, MAX_MESSAGES, replaceKeptPart, updateConversation, updateMessage,
  type ConversationRow, type MessageRow,
} from '../../_lib/ai/store';
import { ProviderError } from '../../_lib/ai/errors';
import { orderByRest } from '../../_lib/ai/router';
import { activeSkill, BUILTIN_SKILL_IDS, cleanSkillId, type ActiveSkill } from '../../_lib/ai/skills';
import {
  activeConnectors, authHeaders, BUILTIN_IDS, cleanConnectorIds, McpClient, mcpErrorText, PERSON_SEARCHES_SPENT, runBuiltinTool, runToolLoop, SEARCH_TOOL_CALLS, SEARCH_TOOL_ID, searchToolConnector, searchToolText, supportsToolLoop, takePersonSearch, WEB_ID,
  type ActiveConnector, type ToolCallRecord, type ToolOutcome,
} from '../../_lib/ai/connectors';
import type { AiEnv, MessagePart, ModelSpec, Source } from '../../_lib/ai/types';

/** Files travel separately (POST /api/ai/attachments, by id), so a chat body is only text. */
export const MAX_BODY_BYTES = 2_000_000;
export const MAX_TEXT_CHARS = 400_000;
export const FIRST_EVENT_MS = 12_000;
export const FIRST_EVENT_SLOW_MS = 25_000;
/** Room for a long page or app (16K tokens at ~60 a second, after thinking). */
export const REPLY_BUDGET_MS = 360_000;
export const REPLY_BUDGET_SLOW_MS = 600_000;

/**
 * How long to wait for the first event: longer for the deep ladder and a
 * picked model, and as long as a picked model's own `firstEventMs` when it
 * is slow to start.
 */
export function firstEventMsFor(slow: boolean, picked: ModelSpec | null): number {
  return Math.max(slow ? FIRST_EVENT_SLOW_MS : FIRST_EVENT_MS, picked?.firstEventMs ?? 0);
}
/**
 * A finished reply larger than this (the provider's raw lines) is not read
 * again here to be saved: parsing it costs more CPU than the free plan
 * allows (about 8 ms a megabyte; a 16K-token NVIDIA reply is about 5 MB of
 * lines, 40 ms, and Cloudflare cut it off before the closing events,
 * 2026-11-12). The page, which already has
 * the text, saves it instead (POST /api/ai/keep), told by `saved: false`.
 */
export const PARSE_MAX_CHARS = 1_000_000;

/** How a reply too large to parse ended, from its last lines: the length limit, or its own end. */
export function tailStop(raw: string): 'length' | 'end' {
  return /"finish_reason"\s*:\s*"length"|"finishReason"\s*:\s*"MAX_TOKENS"|"stop_reason"\s*:\s*"max_tokens"/.test(raw.slice(-20_000)) ? 'length' : 'end';
}

/** How long the end of a first reply waits for its generated title. */
export const TITLE_WAIT_MS = 1_500;

/** The turn added to ask a model to carry on a reply that was cut off. */
export const CONTINUE_PROMPT = 'Your last reply was cut off. Carry on from the exact point where it stopped, without repeating or summarising anything; if it stopped inside a sentence or a code block, continue that sentence or block.';

type StopReason = 'end' | 'length' | 'aborted' | 'error';

interface ChatBody {
  conversationId?: unknown;
  parentMessageId?: unknown;
  content?: unknown;
  mode?: unknown;
  model?: unknown;
  continueFrom?: unknown;
  webSearch?: unknown;
  research?: unknown;
  artifacts?: unknown;
  thinking?: unknown;
  timezone?: unknown;
  locale?: unknown;
  personal?: unknown;
  projectId?: unknown;
  incognito?: unknown;
  connectors?: unknown;
  skill?: unknown;
  skillsOff?: unknown;
}

interface Ctx {
  request: Request;
  env: AiEnv;
  waitUntil?: (p: Promise<unknown>) => void;
}

const SSE_HEADERS = {
  'content-type': 'text/event-stream; charset=utf-8',
  'cache-control': 'no-store, no-transform',
  'x-accel-buffering': 'no',
  ...CORS,
};

export const onRequestOptions = async (): Promise<Response> => new Response(null, { status: 204, headers: { ...CORS, 'access-control-allow-methods': 'POST, OPTIONS' } });

/** The text parts and the attachment ids of a message body, or an error code. */
export function parseContent(raw: unknown): { ok: true; parts: MessagePart[]; text: string; files: string[] } | { ok: false; error: string } {
  if (raw == null) return { ok: true, parts: [], text: '', files: [] };
  if (!Array.isArray(raw) || raw.length > 50) return { ok: false, error: 'bad_request' };
  const parts: MessagePart[] = [];
  const files: string[] = [];
  for (const p of raw as Array<Record<string, unknown>>) {
    if (!p || typeof p !== 'object') return { ok: false, error: 'bad_request' };
    if (p.type === 'text' && typeof p.text === 'string') parts.push({ type: 'text', text: p.text });
    else if (p.type === 'attachment' && isUuid(p.id)) { if (!files.includes(p.id)) files.push(p.id); }
    else return { ok: false, error: 'bad_request' };
  }
  // The owner's files-per-message limit is checked by the route; this is the ceiling it can be set to.
  if (files.length > LIMIT_RANGES.filesPerMessage[1]) return { ok: false, error: 'bad_attachment' };
  const text = textOf(parts);
  if (text.length > MAX_TEXT_CHARS) return { ok: false, error: 'too_long' };
  return { ok: true, parts: text.trim() ? parts : [], text, files };
}

const errorCode = (err: ProviderError, exhausted: boolean): string => {
  if (exhausted) return 'all_busy';
  switch (err.kind) {
    case 'rate':
    case 'quota': return 'model_busy';
    case 'timeout': return 'model_timeout';
    case 'empty': return 'empty_reply';
    case 'spent': return 'thinking_overrun';
    default: return 'model_unavailable';
  }
};

const enc = new TextEncoder();

/**
 * The response body: the platform's native pipe on Workers (bytes piped
 * into it never wake this code; a page that goes away fails the pipe), a
 * plain TransformStream elsewhere (tests), which says so through `onCancel`.
 */
function makePipe(onCancel: () => void): { readable: ReadableStream<Uint8Array>; writable: WritableStream<Uint8Array> } {
  const Native = (globalThis as { IdentityTransformStream?: new () => { readable: ReadableStream<Uint8Array>; writable: WritableStream<Uint8Array> } }).IdentityTransformStream;
  return Native ? new Native() : new TransformStream<Uint8Array, Uint8Array>({ cancel: onCancel } as Transformer<Uint8Array, Uint8Array>);
}

/**
 * What a reply being continued used: the connectors its saved tool calls
 * went to (not the model's own web search) and its skill (`skill-<id>`), so
 * a Continue carries on with the same tools.
 */
export function keptToolsOf(row: Pick<MessageRow, 'tools'>): { connectors: string[]; skill: string | null } {
  const list = Array.isArray(row.tools) ? (row.tools as Array<{ id?: unknown; connector?: unknown }>) : [];
  const connectors = cleanConnectorIds(list.map((t) => t?.connector).filter((c) => c !== SEARCH_TOOL_ID));
  const skill = list.find((t) => t?.connector === 'skills' && typeof t.id === 'string' && t.id.startsWith('skill-'));
  return { connectors, skill: skill ? String(skill.id).slice('skill-'.length) : null };
}

const modelInfo = (spec: ModelSpec): { id: string; name: string; provider: string } => ({ id: spec.id, name: spec.name, provider: PROVIDER_NAMES[spec.provider] });

export const onRequestPost = async (ctx: Ctx): Promise<Response> => {
  const { request, env } = ctx;
  // The owner's per-minute limit (memoised setting read), with a burst of twice that.
  const perMinute = dbConfigured(env) ? (await aiSettings(env)).limits.messagesPerMinute : 10;
  const limited = await rateLimitAsync(request, 'ai-chat', { capacity: perMinute * 2, refillPerMinute: perMinute }, env);
  if (limited) return limited;
  const sub = await readSession(env, bearer(request));
  if (!sub) return json({ error: 'signed_out' }, 401);
  if ((await bindingAllows(env, 'RATE_LIMIT_30', `ai-chat|account|${sub}`)) === false) {
    return new Response(JSON.stringify({ error: 'rate_limited', retryAfter: 60 }), { status: 429, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'retry-after': '60', ...CORS } });
  }
  if (!anyProviderConfigured(env)) return json({ error: 'ai_not_configured' }, 503);
  if (!dbConfigured(env)) return json({ error: 'unavailable' }, 503);
  const settings = await aiSettings(env);
  if (!aiOpenFor(settings, sub)) return json({ error: 'ai_disabled' }, 503);

  const read = await readJsonCapped<ChatBody | null>(request, MAX_BODY_BYTES);
  if (!read.ok) return json({ error: read.reason === 'too_large' ? 'too_large' : 'bad_request' }, read.reason === 'too_large' ? 413 : 400);
  const body = read.value && typeof read.value === 'object' ? read.value : {};
  const content = parseContent(body.content);
  if (!content.ok) return json({ error: content.error }, content.error === 'too_long' ? 413 : 400);
  if (content.files.length > settings.limits.filesPerMessage) return json({ error: 'bad_attachment' }, 400);
  // The owner's daily message limit per person (vinax-ai.dailyLimit). The
  // shared ai_take_daily counter refuses once the day's count is reached;
  // an unreadable counter lets the message through rather than lock people out.
  // Counted while the conversation loads; answered before anything is written.
  const dailyJob = settings.dailyLimit ? db.rpc<boolean>(env, 'ai_take_daily', { p_kind: `msg:${sub}`, p_limit: settings.dailyLimit }) : null;
  const mode = body.mode === 'model' ? 'model' : 'auto';
  /** The composer's Thinking choice; Auto judges each message (thinking.ts). */
  const thinkingChoice = parseThinking(body.thinking);
  const parentRaw = body.parentMessageId;
  if (body.conversationId != null && !isUuid(body.conversationId)) return json({ error: 'not_found' }, 404);
  if (parentRaw != null && parentRaw !== 'root' && !isUuid(parentRaw)) return json({ error: 'bad_request' }, 400);
  const continueFrom = body.continueFrom;
  if (continueFrom != null && !isUuid(continueFrom)) return json({ error: 'bad_request' }, 400);
  if (body.projectId != null && !isUuid(body.projectId)) return json({ error: 'bad_request' }, 400);

  // Which models may answer.
  const registry = registryFor(settings).filter((spec) => providerConfigured(env, spec.provider));
  let candidates: ModelSpec[];
  let ladder: LadderName | null = null;
  if (mode === 'model') {
    // A curated, approved model (never an arbitrary id).
    const spec = modelById(registry, body.model);
    if (!spec || spec.group === null || !providerConfigured(env, spec.provider)) return json({ error: 'unknown_model' }, 400);
    // Claude: only the accounts in claudeAccess.ts (the picker shows it locked to everyone else).
    if (isLockedModel(spec) && !(await claudeAllowed(env, sub))) return json({ error: 'model_locked' }, 403);
    candidates = [spec];
  } else candidates = [];

  // The conversation and the message tree.
  // The listener's name for the prompt, read while the rest is checked (it never blocks a refusal).
  const accountJob = accountOf(env, sub).catch(() => ({ ok: false as const }));
  // Memory too, from the start: each database round trip from here is 300-500 ms
  // before the model is even asked (2026-11-12), so nothing that can wait is waited for.
  const memoryJob = memoryFor(env, sub, isUuid(body.conversationId) ? body.conversationId : null, body.incognito === true).catch(() => NO_MEMORY);
  // The account's saved preferences and style (schema 33); a failed read means none.
  const savedJob = readUserSettings(env, sub).then((r) => (r.ok ? r.value : null)).catch(() => null);
  let conv: ConversationRow | null = null;
  let rows: MessageRow[] = [];
  if (isUuid(body.conversationId)) {
    // Both at once; the messages are used only once the conversation is known to be this account's.
    const [c, m] = await Promise.all([getConversation(env, sub, body.conversationId), listMessages(env, body.conversationId)]);
    if (!c.ok) return json({ error: 'unavailable' }, 503);
    if (!c.value) return json({ error: 'not_found' }, 404);
    conv = c.value;
    if (!m.ok) return json({ error: 'unavailable' }, 503);
    rows = m.rows;
  }
  if (dailyJob) {
    const took = await dailyJob;
    if (took.ok && took.value !== true) return json({ error: 'daily_limit', limit: settings.dailyLimit }, 429);
  }

  let userMsg: MessageRow;
  /** A new message (not a retry or a Continue). */
  let fresh = false;
  /** The new question's save, run while the model starts; the reply is saved only once it is in. */
  let userSaved: Promise<boolean> = Promise.resolve(true);
  /** This request made the conversation. */
  let created = false;
  /** The new conversation's row, written in the background (true once it is in). */
  let creating: Promise<boolean> | null = null;
  /** The cut-off reply being continued, if this is a Continue. */
  let continuing: MessageRow | null = null;
  if (isUuid(continueFrom)) {
    const target = conv ? rows.find((r) => r.id === continueFrom && r.role === 'assistant') : undefined;
    const question = target?.parent_id ? rows.find((r) => r.id === target.parent_id && r.role === 'user') : undefined;
    if (!conv) return json({ error: 'bad_request' }, 400);
    if (!target || !question) return json({ error: 'not_found' }, 404);
    continuing = target;
    userMsg = question;
  } else if (!content.parts.length && !content.files.length) {
    // Retry: a new answer to an existing question.
    const target = conv && isUuid(parentRaw) ? rows.find((r) => r.id === parentRaw && r.role === 'user') : undefined;
    if (!conv) return json({ error: 'bad_request' }, 400);
    if (!target) return json({ error: 'not_found' }, 404);
    userMsg = target;
  } else {
    if (rows.length >= MAX_MESSAGES) return json({ error: 'conversation_full' }, 409);
    // Files: the account's own, not yet in another conversation, within the limits.
    let newFiles: AttachmentRow[] = [];
    if (content.files.length) {
      const r = await loadAttachments(env, sub, content.files);
      if (!r.ok) return json({ error: 'unavailable' }, 503);
      const byId = new Map(r.rows.map((a) => [a.id, a]));
      newFiles = content.files.map((id) => byId.get(id)).filter((a): a is AttachmentRow => !!a);
      if (newFiles.length !== content.files.length || newFiles.some((a) => a.conversation_id && a.conversation_id !== conv?.id)) return json({ error: 'bad_attachment' }, 400);
      const images = newFiles.filter((a) => a.kind === 'image').length;
      if (images > settings.limits.imagesPerMessage) return json({ error: 'too_many_images' }, 400);
      if (images && mode === 'model' && !candidates[0].flags.vision) return json({ error: 'model_cannot_see_images' }, 400);
      if (conv) {
        const have = await db.count(env, 'ai_attachments', q().eq('conversation_id', conv.id));
        const adding = newFiles.filter((a) => !a.conversation_id).length;
        if (have.ok && have.value + adding > settings.limits.filesPerChat) return json({ error: 'too_many_files' }, 409);
      }
    }
    let parentId: string | null;
    if (parentRaw === 'root') parentId = null;
    else if (isUuid(parentRaw)) {
      if (!rows.some((r) => r.id === parentRaw)) return json({ error: 'not_found' }, 404);
      parentId = parentRaw;
    } else {
      const active = conv?.active_leaf_id && rows.some((r) => r.id === conv?.active_leaf_id) ? conv.active_leaf_id : null;
      parentId = active ?? latestLeaf(rows)?.id ?? null;
    }
    if (!conv) {
      // A new chat started in a project: the project must be the account's own.
      let projectId: string | null = null;
      if (isUuid(body.projectId)) {
        const p = await getProject(env, sub, body.projectId);
        if (!p.ok) return json({ error: 'unavailable' }, 503);
        if (!p.value) return json({ error: 'not_found' }, 404);
        projectId = p.value.id;
      }
      const fresh_ = { id: crypto.randomUUID(), account_id: sub, title: fallbackTitle(content.text || newFiles.map((a) => a.name).join(', ')), model_pref: mode === 'model' ? candidates[0].id : 'auto', project_id: projectId };
      if (newFiles.length) {
        // Files are linked to the conversation below, so it must exist first.
        const made = await createConversation(env, fresh_);
        // 23503: the account row is gone (deleted elsewhere), so the session no longer stands.
        if (!made.ok) return made.code === '23503' ? json({ error: 'signed_out' }, 401) : json({ error: 'unavailable' }, 503);
        if (!made.rows[0]) return json({ error: 'unavailable' }, 503);
        conv = made.rows[0];
      } else {
        // Made while the model starts (one round trip less before the first word); the
        // question and the reply are saved only once it is in (userSaved).
        const now = new Date().toISOString();
        conv = { ...fresh_, starred: false, active_leaf_id: null, created_at: now, updated_at: now, deleted_at: null };
        creating = createConversation(env, fresh_).then((made) => made.ok && !!made.rows[0]).catch(() => false);
      }
      created = true;
    }
    const unlinked = newFiles.filter((a) => !a.conversation_id).map((a) => a.id);
    if (unlinked.length) {
      const linked = await db.update(env, 'ai_attachments', q().eq('account_id', sub).in('id', unlinked).is('conversation_id', 'null'), { conversation_id: conv.id });
      if (!linked.ok) return json({ error: 'unavailable' }, 503);
    }
    // Files first, as the page shows them above the text.
    const row = { id: crypto.randomUUID(), conversation_id: conv.id, parent_id: parentId, role: 'user' as const, content: [...newFiles.map(attachmentPart), ...content.parts], created_at: new Date().toISOString() };
    const convId = conv.id;
    const markFirst = created && body.incognito === true;
    const made = creating;
    userSaved = (async () => {
      if (made && !(await made)) return false;
      if (markFirst) await markIncognito(env, sub, convId);
      return (await insertMessage(env, row)).ok;
    })().catch(() => false);
    userMsg = { thinking: null, thinking_ms: null, sources: null, artifacts: null, model_id: null, provider: null, stop_reason: null, usage: null, ...row };
    fresh = true;
    rows = [...rows, userMsg];
  }
  const isNew = rows.length === 1;
  const conversation = conv;
  const turns = toTurns(pathTo(rows, continuing ? continuing.id : userMsg.id));
  if (continuing) turns.push({ role: 'user', text: CONTINUE_PROMPT, files: [] });
  // Every file the thread refers to, loaded once.
  const fileIds = [...new Set(turns.flatMap((t) => t.files))];
  const fileRows = new Map<string, AttachmentRow>();
  if (fileIds.length) {
    const r = await loadAttachments(env, sub, fileIds);
    if (r.ok) for (const a of r.rows) fileRows.set(a.id, a);
  }
  const signals = fileSignals(turns, fileRows);
  // The chat's project (its instructions and knowledge), when it has one.
  const project = await loadProjectContext(env, sub, conversation.project_id);
  const threadSize = (project?.chars ?? 0) + turns.reduce((n, t) => n + t.text.length + t.files.reduce((m, id) => m + (fileRows.get(id)?.extracted_text?.length ?? 0), 0), 0);
  const latestText = typedText(userMsg.content);
  // Reference past chats: snippets of earlier chats when this message refers to one (recall.ts).
  const recallJob = memoryJob.then((m) => (m.recall && refersToPastChats(latestText) ? recallChats(env, sub, latestText, conversation.id) : [])).catch(() => []);
  // How hard this message looks, and the thinking level it gets (Auto) or was given.
  const task = assessTask({ text: latestText, hasImages: signals.hasImages, hasPdf: signals.hasPdf });
  const wanted: ThinkingLevel = thinkingChoice === 'auto' ? autoLevel(task) : thinkingChoice;

  if (mode === 'auto') {
    // Hard questions go to the deep ladder, except code, whose own ladder already reasons well.
    const deep = wanted === 'extended' || wanted === 'max' ? thinkingChoice !== 'auto' || task.kind !== 'code' : false;
    ladder = pickLadder({ text: latestText, threadChars: threadSize, hasImages: signals.hasImages, hasPdf: signals.hasPdf || longKnowledge(project), deep });
    candidates = ladderModels(registry, ladder);
    if (!candidates.length) candidates = ladderModels(registry, 'default');
    // Never Claude (claudeAccess.ts): it is paid, and only some accounts may use it.
    if (!candidates.length) candidates = registry.filter((spec) => spec.group !== null && !isLockedModel(spec));
    if (!candidates.length) return json({ error: 'ai_not_configured' }, 503);
    // Capabilities first (sees the images, holds the thread), then models that have the wanted level.
    candidates = preferLevel(preferFit(candidates, { hasImages: signals.hasImages, threadChars: threadSize }), wanted);
  }

  // Connectors (connectors/): the tools this reply may call; a Continue keeps the ones the reply used
  // (its saved tool calls). A picked model that takes no tools answers without them (the page is told);
  // Auto takes the tools ladder.
  const kept = continuing ? keptToolsOf(continuing) : null;
  const connectorIds = kept ? kept.connectors : cleanConnectorIds(body.connectors);
  let connectors: ActiveConnector[] = connectorIds.length ? await activeConnectors(env, sub, connectorIds, settings.connectors) : [];
  let connectorsNote: string | null = null;
  if (connectors.length) {
    if (mode === 'model') {
      if (!supportsToolLoop(candidates[0])) {
        connectorsNote = `${candidates[0].name} can't use connectors, so this reply goes without them.`;
        connectors = [];
      }
    } else {
      const withTools = preferLevel(preferFit(ladderModels(registry, 'tools').filter((spec) => supportsToolLoop(spec) && providerConfigured(env, spec.provider)), { hasImages: signals.hasImages, threadChars: threadSize }), wanted);
      if (withTools.length) candidates = withTools;
      else {
        connectorsNote = 'No model that can use connectors is available right now, so this reply goes without them.';
        connectors = [];
      }
    }
  }

  // Skills (skills/): the one skill this reply uses, picked by the page; a Continue keeps the reply's own.
  const skillsOff = Array.isArray(body.skillsOff) ? body.skillsOff.filter((v): v is string => typeof v === 'string' && BUILTIN_SKILL_IDS.includes(v)) : [];
  const skillId = kept ? cleanSkillId(kept.skill) : cleanSkillId(body.skill);
  const skill: ActiveSkill | null = skillId ? await activeSkill(env, sub, skillId, kept ? [] : skillsOff).catch(() => null) : null;
  const skillCall: ToolCallRecord | null = skill
    ? { id: `skill-${skill.id}`, connector: 'skills', connectorName: skill.name, name: 'use_skill', input: JSON.stringify({ skill: skill.name }), output: `Followed the "${skill.name}" skill${skill.custom ? ' (yours)' : ''}.`, status: 'done', ms: 0 }
    : null;

  // Web search: at most one per turn, never for a Continue. Research
  // (research.ts): several planned searches through the search API, within
  // the person's daily allowance; past it, one search like any other turn.
  const pathRows = pathTo(rows, userMsg.id);
  const previousUser = [...pathRows].reverse().find((r) => r.role === 'user' && r.id !== userMsg.id);
  const previousText = previousUser ? typedText(previousUser.content) : null;
  const researchWanted = body.research === true && !continuing && settings.search && settings.limits.researchPerDay > 0 && searchConfigured(env, settings.limits.searchesPerDay) && latestText.trim().length > 0;
  let researchLimited = false;
  if (researchWanted && !(await takeDaily(env, `research:${sub}`, settings.limits.researchPerDay))) researchLimited = true;
  const research = researchWanted && !researchLimited;
  // Search on Auto and a model that takes tools: the model decides, through the web_search tool
  // (connectors/builtin.ts); other models keep the message's own cues (wantsSearch). The Web
  // connector no longer turns automatic search off; with web_search offered it keeps only read_page.
  const searchToolWanted = !research && !continuing && settings.search && searchMode(body.webSearch) === 'auto' && searchConfigured(env, settings.limits.searchesPerDay) && latestText.trim().length > 0;
  let searchTool = false;
  if (searchToolWanted && candidates.length && supportsToolLoop(candidates[0])) {
    searchTool = true;
    if (mode === 'auto') candidates = candidates.filter(supportsToolLoop);
    connectors = connectors.map((c) => (c.id === WEB_ID ? { ...c, tools: c.tools.filter((t) => t.name !== 'search') } : c)).filter((c) => c.tools.length);
  }
  /** Everything the tool loop offers: the connectors, then the model's own web search. */
  const toolset: ActiveConnector[] = searchTool ? [...connectors, searchToolConnector()] : connectors;
  const doSearch = research || (!continuing && !searchTool && settings.search && wantsSearch(latestText, searchMode(body.webSearch)));
  const query = doSearch ? buildQuery(latestText, previousText) : '';
  const topic = topicOf(latestText);
  let grounding = false;
  if (doSearch && query && !research) {
    // Free Google Search grounding first, while today's allowance lasts.
    const grounded = ladderModels(registry, 'grounded');
    if (mode === 'model') grounding = candidates[0].flags.grounding && (await takeDaily(env, 'grounding', GROUNDING_DAILY_LIMIT));
    else if (grounded.length && (await takeDaily(env, 'grounding', GROUNDING_DAILY_LIMIT))) {
      grounding = true;
      candidates = [...grounded, ...candidates.filter((c) => !grounded.includes(c))];
    }
  }

  const [account, memory, saved, earlierChats] = await Promise.all([accountJob, memoryJob, savedJob, recallJob]);
  const memoryText = memoryBlock(memory, latestText);
  // Learning runs after a new message (not a retry or a Continue) on its turn.
  const learnNow = memory.learn && fresh && shouldLearn(pathRows.filter((r) => r.role === 'user').length, latestText);
  const vars = {
    now: new Date(),
    timezone: safeTimezone(body.timezone),
    locale: safeLocale(body.locale),
    firstName: firstNameOf(account.ok ? account.value?.name : null),
  };
  const personal = mergePersonal(sanitizePersonal(body.personal), saved);
  // The chat's artifacts so far (newest version of each), so a revision keeps its id.
  const artifactsInChat = artifactsInThread(pathRows.filter((r) => r.role === 'assistant'));
  const slow = ladder === 'deep' || mode === 'model' || wanted === 'extended' || wanted === 'max';
  // The search API runs once, and only if a model that cannot search itself answers.
  let apiSearch: Promise<SearchResult> | null = null;
  let searched: { items: Source[]; via: 'grounding' | 'search' | 'research'; queries: string[]; entryPointHtml?: string } | null = null;
  let searchLog: Record<string, unknown> | null = null;
  const sitesOf = (items: Source[]) => [...new Set(items.map((i) => i.site))].slice(0, 4);
  /** The research plan's queries, kept for the progress line while they run. */
  let planned: string[] = [];
  const runApiSearch = (): Promise<SearchResult> => (apiSearch ??= (async () => {
    if (research) {
      send('status', { step: 'planning' });
      const r = await researchWeb(env, {
        question: latestText, previousUser: previousText, ownerCap: settings.limits.searchesPerDay, signal: abort.signal,
        onPlanned: (queries) => { planned = queries; send('status', { step: 'researching', queries, done: 0 }); },
        onSearched: (done, of) => { if (done < of) send('status', { step: 'researching', queries: planned, done }); },
      });
      if (r.sources.length) {
        searched = { items: r.sources, via: 'research', queries: r.queries };
        send('status', { step: 'searched', count: r.sources.length, sites: sitesOf(r.sources) });
        send('sources', { items: r.sources, via: 'research', queries: r.queries });
      } else send('status', { step: 'searched', count: 0, sites: [] });
      searchLog = { via: 'research', ok: r.sources.length > 0, queries: r.queries.length, answered: r.answered, planned: r.planned, count: r.sources.length, ...(r.reason ? { reason: r.reason } : {}) };
      return r.sources.length ? { ok: true, sources: r.sources, cached: false, provider: providerOf(env) } : { ok: false, reason: r.reason ?? 'empty' };
    }
    if (researchLimited) send('status', { step: 'research_limit' });
    send('status', { step: 'searching', query });
    const r = await searchWeb(env, query, topic, Date.now(), settings.limits.searchesPerDay);
    if (r.ok) {
      searched = { items: r.sources, via: 'search', queries: [query] };
      send('status', { step: 'searched', count: r.sources.length, sites: sitesOf(r.sources) });
      send('sources', { items: r.sources, via: 'search' });
    } else send('status', { step: 'searched', count: 0, sites: [] });
    searchLog = { via: 'search', ok: r.ok, ...(r.ok ? { count: r.sources.length, cached: r.cached, provider: r.provider } : { reason: r.reason }) };
    return r;
  })());
  const memo = newMemo();
  /** Set for the second try after a `spent` reply: the model answers at this level instead of `wanted`. */
  let forceLevel: ThinkingLevel | null = null;
  // What the reply reads, said once before the model starts (a real step, not a guess at its thinking).
  const readNames = [...fileRows.values(), ...(project?.files ?? [])].map((a) => a.name).filter(Boolean);
  let saidReading = false;
  const build: RunOptions['build'] = async (spec) => {
    if (!saidReading && readNames.length) {
      saidReading = true;
      send('progress', { step: 'reading', count: readNames.length, names: readNames.slice(0, 3) });
    }
    const ground = grounding && spec.flags.grounding;
    let search: SearchBlock | null = null;
    if (doSearch && query && !ground) {
      const r = await runApiSearch();
      if (r.ok) search = { sources: r.sources };
    }
    // Artifacts go to every model with room for them (instructions/) unless the page turned them off.
    const knowledge = project ? await knowledgeFor(env, spec, project, memo) : null;
    // The nearest level this model has, sent through its own switch (thinking.ts).
    const level = forceLevel ?? resolveLevel(spec, wanted);
    const asked = specAtLevel(spec, level);
    const system = buildSystemPrompt({ spec, vars: { ...vars, modelName: spec.name, providerName: PROVIDER_NAMES[spec.provider], maker: makerOf(spec) }, artifacts: body.artifacts !== false, artifactsInChat, latestText, search, personal, owner: settings.instructions, project: knowledge?.prompt ?? null, memory: memoryText, earlierChats, thinking: level, research, connectors: toolset.map((c) => ({ name: c.name, tools: c.tools.map((t) => t.name) })), skill });
    const messages = withKnowledge(await materialize(env, turns, spec, fileRows, memo), knowledge);
    return {
      model: asked,
      system,
      messages: trimHistory(messages, Math.max(4_000, spec.maxContextChars - system.length)),
      maxOutputTokens: asked.maxOutput,
      // The level's fields are already in `asked.params`.
      reasoning: 'default',
      webSearch: ground,
    };
  };
  const alternativesFor = (failed: ModelSpec): Array<{ id: string; name: string; provider: string }> =>
    registry.filter((spec) => spec.group !== null && spec.id !== failed.id && !isLockedModel(spec) && !isCooling(spec)).slice(0, 2).map(modelInfo);

  const abort = new AbortController();
  const assistantId = continuing?.id ?? crypto.randomUUID();
  const titleCandidates = ladderModels(registry, 'title');

  // Pass-through (passthrough.ts): our own events, then the provider's bytes
  // untouched, then our closing events, all on one native stream so the bytes
  // in the middle cost no CPU here.
  const pipe = makePipe(() => gone());
  const out = pipe.writable;
  let writer: WritableStreamDefaultWriter<Uint8Array> | null = out.getWriter();
  let chain: Promise<void> = Promise.resolve();
  let open = true;
  /** Frames sent while the provider's bytes flow wait for the end. */
  let held: Uint8Array[] | null = null;
  const gone = (): void => { open = false; abort.abort(); };
  const write = (bytes: Uint8Array): void => {
    const w = writer;
    if (!w || !open) return;
    chain = chain.then(() => w.write(bytes)).catch(gone);
  };
  const send = (event: string, data: unknown): void => {
    if (!open) return;
    const frame = sseFrame(event, data);
    if (held) held.push(frame);
    else write(frame);
  };

  /**
   * Hand the provider's bytes to the page: our frames wait while they flow
   * and follow them. `broke`: the pipe failed (the network, or a page that
   * went away; `open` then says which).
   */
  const handOver = async (live: ReadableStream<Uint8Array>): Promise<{ broke: boolean }> => {
    await chain;
    held = [];
    writer?.releaseLock();
    writer = null;
    let broke = false;
    if (open) {
      try {
        await live.pipeTo(out, { preventClose: true, preventAbort: true });
      } catch {
        broke = true;
      }
    } else void live.cancel().catch(() => undefined);
    // A page that went away (Stop) cancels the pipe: stop the model too.
    try { writer = out.getWriter(); } catch { gone(); }
    const later = held;
    held = null;
    write(enc.encode('\n\n'));
    for (const f of later) write(f);
    await chain;
    return { broke };
  };

  const pump = async (): Promise<void> => {
    const started = Date.now();
    let model = candidates[0];
    let text = '';
    let thinking = '';
    let thinkMs: number | null = null;
    let usage: { input: number; output: number } | null = null;
    let stop: StopReason = 'end';
    let markers: Marker[] = [];
    /** The reply's text is whole on this side, so this request saves it (the page keeps what it saw otherwise). */
    let complete = false;
    /** The reply ended but was too large to read again here: the page saves it (`saved: false`). */
    let tooBig = false;
    /** The connector tool calls this reply made (the tool path). */
    let toolCalls: ToolCallRecord[] = skillCall ? [skillCall] : [];
    const metaOf = (m: ModelSpec) => ({
      conversationId: conversation.id, userMessageId: userMsg.id, assistantMessageId: assistantId, model: modelInfo(m), wire: ADAPTERS[m.provider].wire,
      thinking: { choice: thinkingChoice, level: wanted, used: resolveLevel(m, wanted) },
      ...(mode === 'auto' ? { route: { task: TASK_NAMES[task.kind], complexity: task.complexity } } : {}),
      ...(continuing ? { continued: true } : {}),
      ...(research ? { research: true } : {}),
      ...(connectors.length ? { connectors: connectors.map((c) => c.id) } : {}),
    });
    send('meta', metaOf(model));
    if (connectorsNote) send('note', { message: connectorsNote });
    if (skillCall) send('tool', skillCall);
    // A new conversation gets a generated title, written in parallel with the reply.
    let titleJob: Promise<void> | null = null;
    if (isNew) {
      send('title', { title: conversation.title });
      titleJob = generateTitle(env, titleCandidates, textOf(userMsg.content)).then(async (title) => {
        if (!title || title === conversation.title) return;
        send('title', { title });
        // The new conversation's row may still be on its way.
        if (await userSaved) await updateConversation(env, sub, conversation.id, { title });
      }).catch(() => undefined);
    }
    if (grounding) send('status', { step: 'searching', query });
    const failed = (err: ProviderError, spec: ModelSpec | null, partial: boolean): void => {
      stop = 'error';
      const exhausted = mode === 'auto' && !partial && spec === null;
      send('error', {
        code: errorCode(err, exhausted),
        message: exhausted ? 'VinaX AI is busy right now. Try again in a moment.' : humanReason(err, spec),
        retryable: true,
        ...(mode === 'model' && !partial ? { alternatives: alternativesFor(model) } : {}),
      });
    };
    /** Once: a reply whose whole room went on thinking (`spent`) is asked for again at Fast, with the thinking shown so far kept. */
    let secondTry = false;
    try {
      if (toolset.length) {
        // The tool path (connectors/toolLoop.ts): rounds of ask, call, ask again, each streamed to the
        // page as the provider's own bytes (handOver), the tool events between them. A model that fails
        // before any text reached the page is replaced by the next (Auto); otherwise the failure is reported.
        /** The model's own web searches this reply: results numbered across them, one source list. */
        const found: Source[] = [];
        const foundQueries: string[] = [];
        let searches = 0;
        const runSearchTool = async (args: Record<string, unknown>): Promise<ToolOutcome> => {
          const q_ = (typeof args.query === 'string' ? args.query : '').replace(/\s+/g, ' ').trim().slice(0, QUERY_MAX);
          if (!q_) return { text: 'Say what to search for.', error: true };
          if (++searches > SEARCH_TOOL_CALLS) return { text: 'No more searches in this reply: answer from the results you have.', error: true };
          // The person's own searches today, on top of the shared allowance.
          if (!(await takePersonSearch(env, sub, settings.limits.toolSearchesPerDay))) {
            searchLog = { via: 'tool', ok: false, searches, reason: 'person_limit' };
            return { text: PERSON_SEARCHES_SPENT, error: true };
          }
          send('status', { step: 'searching', query: q_ });
          const r = await searchWeb(env, q_, topicOf(q_), Date.now(), settings.limits.searchesPerDay);
          searchLog = { via: 'tool', ok: r.ok, searches, ...(r.ok ? { count: found.length + r.sources.length, cached: r.cached, provider: r.provider } : { reason: r.reason }) };
          if (!r.ok) {
            send('status', { step: 'searched', count: 0, sites: [] });
            return { text: r.reason === 'daily_limit' ? 'Today’s web search allowance is used up. Answer from what you know and say it may be out of date.' : 'The search did not answer. Answer from what you know and say it may be out of date.', error: true };
          }
          const items = r.sources.map((src, i) => ({ ...src, n: found.length + i + 1 }));
          found.push(...items);
          foundQueries.push(q_);
          searched = { items: [...found], via: 'search', queries: [...foundQueries] };
          send('status', { step: 'searched', count: items.length, sites: sitesOf(items) });
          send('sources', { items: found, via: 'search', queries: foundQueries });
          return { text: searchToolText(items) };
        };
        const clients = new Map<string, Promise<McpClient | null>>();
        const run = async (connectorId: string, tool: string, args: Record<string, unknown>): Promise<ToolOutcome> => {
          if (connectorId === SEARCH_TOOL_ID) return runSearchTool(args);
          if (BUILTIN_IDS.includes(connectorId)) return runBuiltinTool(env, connectorId, tool, args, { ownerCap: settings.limits.searchesPerDay, account: sub, perPerson: settings.limits.toolSearchesPerDay });
          const c = connectors.find((x) => x.id === connectorId);
          if (!c?.url) return { text: 'Unknown connector.', error: true };
          let client = clients.get(connectorId);
          if (!client) {
            client = authHeaders(env, c.auth ?? null).then((headers) => (headers ? new McpClient({ url: c.url!, headers }) : null));
            clients.set(connectorId, client);
          }
          const mcp = await client;
          if (!mcp) return { text: 'The connector’s key could not be read.', error: true };
          try {
            const r = await mcp.callTool(tool, args);
            return { text: r.text, error: r.isError };
          } catch (e) {
            return { text: mcpErrorText(e, c.name), error: true };
          }
        };
        const order = mode === 'model' ? candidates.slice(0, 1) : orderByRest(candidates);
        let lastErr: ProviderError | null = null;
        let lastSpec: ModelSpec | null = null;
        for (const spec of order) {
          if (abort.signal.aborted) break;
          const req = await build(spec);
          if (spec.id !== model.id) {
            model = spec;
            send('meta', metaOf(model));
          }
          const t0 = Date.now();
          /** What the page has read of this model's answer so far. */
          let shown = '';
          try {
            const result = await runToolLoop({
              env,
              request: { model: req.model, system: req.system, messages: req.messages, maxOutputTokens: req.maxOutputTokens, temperature: req.temperature },
              connectors: toolset,
              run,
              signal: abort.signal,
              handOver: async (live) => !(await handOver(live)).broke && open,
              budgetMs: slow ? REPLY_BUDGET_SLOW_MS : REPLY_BUDGET_MS,
              // Auto moves on from a model slow to start, as on the plain path.
              firstByteMs: mode === 'auto' ? firstEventMsFor(slow, null) : undefined,
              onEvent: (ev) => {
                if (ev.type === 'thinking') send('thinking', { delta: ev.delta });
                else if (ev.type === 'text') send('text', { delta: ev.delta });
                else if (ev.type === 'shown') shown += ev.text;
                else if (ev.type === 'tool') send('tool', ev.call);
                else send('action', ev.action);
              },
            });
            text = result.text;
            thinking = result.thinking;
            usage = result.usage;
            toolCalls = [...(skillCall ? [skillCall] : []), ...result.calls];
            stop = result.stop === 'length' ? 'length' : 'end';
            if (thinking) thinkMs = Math.round((Date.now() - t0) * 0.5);
            if (!result.streamed) for (let i = 0; i < text.length; i += 600) send('text', { delta: text.slice(i, i + 600) });
            // Too large to read again here: the page saves what it showed (`saved: false`).
            if (result.tooBig) tooBig = true;
            else complete = true;
            lastErr = null;
            break;
          } catch (e) {
            if (abort.signal.aborted) break;
            const err = e instanceof ProviderError ? e : new ProviderError('upstream');
            noteFailure(spec, err);
            lastErr = err;
            lastSpec = spec;
            // Words already on the page: the reply is this model's, so the failure is reported, not passed on.
            if (shown.trim()) {
              text = shown;
              failed(err, spec, true);
              lastErr = null;
              break;
            }
            if (mode === 'model') break;
          }
        }
        if (lastErr && !abort.signal.aborted) failed(lastErr, mode === 'auto' ? null : lastSpec, false);
      } else for (;;) {
      const started_ = await openModel(env, {
        candidates, picked: mode === 'model', build, signal: abort.signal,
        firstEventMs: firstEventMsFor(slow, mode === 'model' ? candidates[0] ?? null : null),
        budgetMs: slow ? REPLY_BUDGET_SLOW_MS : REPLY_BUDGET_MS,
      });
      if (!started_.ok) {
        if (!abort.signal.aborted) failed(started_.error, mode === 'auto' ? null : started_.spec, false);
      } else {
        const opened = started_.opened;
        if (opened.spec.id !== model.id) {
          model = opened.spec;
          send('meta', metaOf(model));
        }
        // Hand the provider's bytes over; frames from now on wait for the end.
        const { broke } = await handOver(opened.live);
        if (!open) opened.abort();
        let raw: string | null = null;
        try { raw = await opened.whole(); } catch { raw = null; }
        opened.finish();
        if (raw === null) {
          // The reply broke off (time budget, network, Stop): the page keeps what it saw.
          if (!abort.signal.aborted) failed(broke ? new ProviderError('network') : new ProviderError('timeout'), model, true);
        } else if (raw.length > PARSE_MAX_CHARS) {
          // Too big to read again within the CPU allowance: the page saves what it showed.
          stop = tailStop(raw);
          tooBig = true;
        } else {
          const parsed = await collect(ADAPTERS[model.provider].parse(textBody(raw)));
          for (const ev of parsed.events) {
            if (ev.type === 'thinking') thinking += ev.delta;
            else if (ev.type === 'text') text += ev.delta;
            else if (ev.type === 'usage') usage = { input: ev.input, output: ev.output };
            else if (ev.type === 'end') stop = ev.reason === 'length' ? 'length' : 'end';
            else if (ev.type === 'sources') {
              // Grounding: the sources arrive with the end of the answer.
              markers = placeMarkers(text, ev.supports ?? []);
              searched = { items: ev.items, via: 'grounding', queries: ev.queries, ...(ev.entryPointHtml ? { entryPointHtml: ev.entryPointHtml } : {}) };
              searchLog = { via: 'grounding', count: ev.items.length };
              send('status', { step: 'searched', count: ev.items.length, sites: sitesOf(ev.items) });
              send('sources', { ...searched, markers });
            }
          }
          if (parsed.error?.kind === 'spent' && !secondTry && !text.trim() && open && !abort.signal.aborted && resolveLevel(model, 'fast') === 'fast') {
            // Thinking took the whole reply: once more, at Fast, on the same stream (the page keeps the thinking it saw).
            secondTry = true;
            forceLevel = 'fast';
            thinking = '';
            send('note', { message: `${model.name} used its whole reply on thinking. Asking again with Fast thinking…` });
            console.log(JSON.stringify({ route: 'ai-chat', event: 'thinking_overrun', model: model.id }));
            continue;
          }
          if (parsed.error) {
            noteFailure(model, parsed.error);
            failed(parsed.error, model, text.trim().length > 0);
          }
          complete = true;
          // Time spent reasoning, shared out by length (the bytes passed by without a clock).
          if (thinking) thinkMs = Math.round((Date.now() - opened.firstAt) * (thinking.length / Math.max(1, thinking.length + text.length)));
        }
      }
      break;
      }
    } catch {
      stop = 'error';
      send('error', { code: 'model_unavailable', message: 'VinaX AI couldn’t answer just now.', retryable: true });
    }
    if (abort.signal.aborted) stop = 'aborted';
    // Give the title a moment to arrive in this stream; it is saved whenever it comes.
    if (titleJob && open) await Promise.race([titleJob, new Promise((r) => setTimeout(r, TITLE_WAIT_MS))]);
    // The question was saved while the model answered; without it the reply has nowhere to hang.
    const userOk = await userSaved;
    if (!userOk && stop !== 'error' && !abort.signal.aborted) {
      stop = 'error';
      send('error', { code: 'model_unavailable', message: 'VinaX AI couldn’t save this chat just now. Try again.', retryable: true });
    }
    const savedReply = userOk && complete && !abort.signal.aborted && text.trim().length > 0;
    send('done', { stopReason: stop, saved: savedReply || (!!continuing && !tooBig), ...(usage ? { usage } : {}) });
    await chain;
    if (open) {
      open = false;
      try { await writer?.close(); } catch { /* the reader is gone */ }
    }

    // Save the reply and move the active leaf (a broken-off or stopped one is kept by the page: POST /api/ai/keep).
    const finalText = markers.length ? applyMarkers(text, markers) : text;
    if (continuing) {
      // Continue: the new text joins the reply it continues.
      if (savedReply) {
        const joined = textOf(continuing.content) + text;
        const found = artifactsOf(joined);
        const before = Array.isArray(continuing.tools) ? (continuing.tools as ToolCallRecord[]) : [];
        const added = toolCalls.filter((c) => !before.some((b) => b?.id === c.id));
        await updateMessage(env, conversation.id, continuing.id, {
          content: [{ type: 'text', text: joined }],
          artifacts: found.length ? found : null,
          ...(added.length ? { tools: [...before, ...added] } : {}),
          thinking: [continuing.thinking, thinking].filter(Boolean).join('\n\n') || null,
          model_id: model.id, provider: model.provider, stop_reason: stop, usage,
        });
      }
    } else if (savedReply) {
      const reply = {
        content: [{ type: 'text' as const, text: finalText }], thinking: thinking || null, thinking_ms: thinkMs,
        sources: searched,
        tools: toolCalls.length ? toolCalls : null,
        artifacts: (() => { const found = artifactsOf(finalText); return found.length ? found : null; })(),
        model_id: model.id, provider: model.provider, stop_reason: stop, usage,
      };
      const put = await insertMessage(env, { id: assistantId, conversation_id: conversation.id, parent_id: userMsg.id, role: 'assistant', ...reply });
      // 23505: the page kept a part of it while it was frozen or closing (keep.ts); the whole reply takes its place.
      if (!put.ok && put.code === '23505') await replaceKeptPart(env, conversation.id, assistantId, reply);
    }
    // Nothing to move when the question (or a new chat's row) never got in.
    if (userOk) {
      await updateConversation(env, sub, conversation.id, {
        updated_at: new Date().toISOString(),
        active_leaf_id: savedReply || continuing ? assistantId : userMsg.id,
        model_pref: mode === 'model' ? model.id : 'auto',
      });
    }
    if (titleJob) await titleJob;
    console.log(JSON.stringify({ route: 'ai-chat', continued: !!continuing, research, secondTry, search: searchLog, tools: toolCalls.length || undefined, connectors: connectors.length || undefined, searchTool: searchTool || undefined, model: model.id, provider: model.provider, ladder, thinking: resolveLevel(model, wanted), task: task.kind, complexity: task.complexity, ms: Date.now() - started, status: stop, input: usage?.input ?? null, output: usage?.output ?? null }));
    // Memory: learn from this turn once the reply is saved (this whole job runs under waitUntil).
    if (learnNow && savedReply && (stop === 'end' || stop === 'length')) {
      const path = [...pathRows.map((r) => ({ role: r.role, text: typedText(r.content) })), { role: 'assistant' as const, text: finalText }];
      await learnFromChat(env, { accountId: sub, conversationId: conversation.id, candidates: learnCandidates(registry), items: memory.items, path });
    }
  };

  const job = pump().catch(() => undefined);
  if (ctx.waitUntil) ctx.waitUntil(job);
  return new Response(pipe.readable, { status: 200, headers: SSE_HEADERS });
};
