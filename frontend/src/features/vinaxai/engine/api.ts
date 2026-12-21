/**
 * VinaX AI — talking to /api/ai/*. The session token is the signed-in
 * account's; no provider key ever reaches the browser. The chat stream is
 * read with fetch + ReadableStream so it can be stopped (AbortController).
 */
import { currentAccount } from '@/services/auth/google';
import { isNativePlatform } from '@/services/native';
import { tr } from '@/i18n';
import { SseParser, type ChatStreamItem } from './sse';
import { WireReader, wireOf } from './wire';
import type { BuiltinConnector, Connector, ConversationSummary, GalleryArtifact, GalleryItem, MemoryItem, MemoryPrefs, MemoryState, MessageFeedback, ModelsResponse, Project, ProjectDetail, ServerConversation, ServerMessage, SharedChat, ShareSummary, StreamEvent } from './types';
import { setFileLimits } from './files';

const ORIGIN = isNativePlatform() ? 'https://www.vinaxmusic.online' : '';
export const AI_BASE = `${ORIGIN}/api/ai`;

export class AiError extends Error {
  constructor(readonly status: number, readonly code: string, readonly reason?: string) {
    super(code);
  }
}

function headers(json = false): Record<string, string> {
  const h: Record<string, string> = { accept: 'application/json' };
  if (json) h['content-type'] = 'application/json';
  const account = currentAccount();
  if (account) h.authorization = `Bearer ${account.session}`;
  return h;
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${AI_BASE}${path}`, { ...init, headers: headers(!!init.body) });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new AiError(res.status, typeof body.error === 'string' ? body.error : `http_${res.status}`, typeof body.reason === 'string' ? body.reason : undefined);
  return body as T;
}

/** Also applies the owner's file limits it carries (files.ts imports this module too; the call happens later, so the cycle is safe). */
export const getModels = (): Promise<ModelsResponse> => call<ModelsResponse>('/models').then((r) => {
  setFileLimits(r.limits);
  return r;
});
export const getConversation = (id: string): Promise<{ conversation: ServerConversation; messages: ServerMessage[] }> =>
  call(`/conversations/${encodeURIComponent(id)}`);

export const listConversations = (opts: { q?: string; cursor?: string | null } = {}): Promise<{ items: ConversationSummary[]; nextCursor: string | null }> => {
  const p = new URLSearchParams();
  if (opts.q) p.set('q', opts.q);
  if (opts.cursor) p.set('cursor', opts.cursor);
  const qs = p.toString();
  return call(`/conversations${qs ? `?${qs}` : ''}`);
};

export const patchConversation = (id: string, patch: { title?: string; starred?: boolean; activeLeafId?: string; projectId?: string | null }): Promise<{ conversation: ConversationSummary }> =>
  call(`/conversations/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(patch) });

export const deleteConversation = (id: string): Promise<{ ok: true }> => call(`/conversations/${encodeURIComponent(id)}`, { method: 'DELETE' });

/** Delete several chats at once (the Chats page), or every chat (`all`), the way one is deleted. */
export const deleteConversations = (which: { ids: string[] } | { all: true }): Promise<{ ok: true; deleted: number }> =>
  call('/conversations', { method: 'DELETE', body: JSON.stringify(which) });

// ---------- artifacts gallery ----------

export const listArtifacts = (opts: { kind?: GalleryItem['kind'] | null; q?: string; cursor?: string | null } = {}): Promise<{ items: GalleryItem[]; nextCursor: string | null }> => {
  // v=2: csv and slides come as themselves (older pages get them as code).
  const p = new URLSearchParams({ v: '2' });
  if (opts.kind) p.set('kind', opts.kind);
  if (opts.q) p.set('q', opts.q);
  if (opts.cursor) p.set('cursor', opts.cursor);
  return call(`/artifacts?${p.toString()}`);
};

/** One artifact with every version's content. */
export const getArtifact = (conversationId: string, artifactId: string): Promise<{ artifact: GalleryArtifact }> =>
  call(`/artifacts/${encodeURIComponent(conversationId)}/${encodeURIComponent(artifactId)}?v=2`);

// ---------- projects ----------

export const PROJECTS_KEY = ['vinaxai', 'projects'] as const;
export const PROJECT_LIMITS = { name: 60, description: 300, instructions: 8_000, files: 20, chars: 200_000 } as const;

export const listProjects = (): Promise<{ items: Project[] }> => call('/projects');
export const createProject = (p: { name: string; description?: string | null; instructions?: string | null }): Promise<{ project: Project }> =>
  call('/projects', { method: 'POST', body: JSON.stringify(p) });
export const getProject = (id: string): Promise<ProjectDetail> => call(`/projects/${encodeURIComponent(id)}`);
export const patchProject = (id: string, patch: { name?: string; description?: string | null; instructions?: string | null; starred?: boolean }): Promise<{ project: Project }> =>
  call(`/projects/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(patch) });
/** `chats`: keep them as ordinary chats, or delete them with the project. */
export const deleteProject = (id: string, chats: 'keep' | 'delete'): Promise<{ ok: true; chats: number }> =>
  call(`/projects/${encodeURIComponent(id)}?chats=${chats}`, { method: 'DELETE' });

/** What a failed project request means for the listener. */
export function projectNotice(code: string): string {
  switch (code) {
    case 'too_many_projects': return tr('You have the most projects you can have. Delete one to make another.');
    case 'too_many_files': return tr('A project holds {n} files at most. Remove one to add another.', { n: PROJECT_LIMITS.files });
    case 'knowledge_full': return tr('That file would make the project’s files too long. Remove a file or add a shorter one.');
    case 'not_found': return tr('This project isn’t available.');
    case 'rate_limited': return tr('Too many changes at once. Wait a minute and try again.');
    case 'signed_out': return tr('You’ve been signed out. Sign in again to keep going.');
    case 'bad_request':
    case 'too_large': return tr('That couldn’t be saved. Check the lengths and try again.');
    case 'network': return tr('You’re offline. Check your connection and try again.');
    default: return tr('Something went wrong. Try again.');
  }
}

// ---------- shared links ----------

export const listShares = (conversationId?: string): Promise<{ items: ShareSummary[] }> =>
  call(`/shares${conversationId ? `?conversation=${encodeURIComponent(conversationId)}` : ''}`);

/** Make the chat's link, or take its snapshot again (the link stays the same). */
export const shareConversation = (conversationId: string): Promise<{ share: ShareSummary }> =>
  call('/shares', { method: 'POST', body: JSON.stringify({ conversationId }) });

export const stopSharing = (id: string): Promise<{ ok: true }> => call(`/shares/${encodeURIComponent(id)}`, { method: 'DELETE' });

/** A shared chat; works signed out. */
export const getSharedChat = (id: string): Promise<{ share: SharedChat }> => call(`/shares/${encodeURIComponent(id)}`);

/** A new chat of the reader's own, made from the shared one. */
export const continueSharedChat = (id: string): Promise<{ conversationId: string }> => call(`/shares/${encodeURIComponent(id)}/continue`, { method: 'POST' });

/** The address a shared chat is read at. */
export const shareUrl = (id: string): string => `${ORIGIN || window.location.origin}/vinaxai/share/${id}`;

/** What a failed share request means for the listener. */
export function shareNotice(code: string): string {
  switch (code) {
    case 'too_large': return tr('This chat is too long to share. Share a shorter chat instead.');
    case 'empty': return tr('There’s nothing in this chat to share yet.');
    case 'not_found': return tr('This chat isn’t available.');
    case 'rate_limited': return tr('Too many changes at once. Wait a minute and try again.');
    case 'signed_out': return tr('You’ve been signed out. Sign in again to share.');
    case 'network': return tr('You’re offline. Check your connection and try again.');
    default: return tr('Something went wrong. Try again.');
  }
}

// ---------- memory ----------

/** The listener's memory; a partial answer reads as on and empty. */
export async function getMemory(): Promise<MemoryState> {
  const r = await call<Partial<MemoryState>>('/memories');
  return {
    enabled: r.enabled !== false,
    prefs: { use: r.prefs?.use !== false, learn: r.prefs?.learn !== false, referenceChats: r.prefs?.referenceChats === true },
    items: Array.isArray(r.items) ? r.items : [],
    max: typeof r.max === 'number' ? r.max : 50,
  };
}

export const addMemory = (text: string): Promise<{ item: MemoryItem }> => call('/memories', { method: 'POST', body: JSON.stringify({ text }) });

/** Import notes, one per line (Memory → Import): the ones kept, and how many were skipped (repeats, secrets, past the limit). */
export const importMemories = (texts: string[]): Promise<{ items: MemoryItem[]; added: number; skipped: number }> =>
  call('/memories', { method: 'POST', body: JSON.stringify({ texts }) });

export const deleteMemory = (id: string): Promise<{ ok: true }> => call(`/memories/${encodeURIComponent(id)}`, { method: 'DELETE' });

/** Forget everything. */
export const forgetAllMemory = (): Promise<{ ok: true; removed: number }> => call('/memories', { method: 'DELETE' });

export const setMemoryPrefs = (patch: Partial<MemoryPrefs>): Promise<{ prefs: MemoryPrefs }> => call('/memories/prefs', { method: 'PUT', body: JSON.stringify(patch) });

/** What a failed memory request means for the listener. */
export function memoryNotice(code: string): string {
  switch (code) {
    case 'sensitive': return tr('Memory doesn’t keep passwords, numbers or contact details.');
    case 'full': return tr('Memory is full. Delete one to add another.');
    case 'memory_off': return tr('Memory is off for everyone right now.');
    case 'rate_limited': return tr('Too many changes at once. Wait a minute and try again.');
    case 'signed_out': return tr('You’ve been signed out. Sign in again to change this.');
    case 'not_found': return tr('That memory is already gone.');
    default: return tr('Something went wrong. Try again.');
  }
}

// ---------- settings that follow the account (schema 33) ----------

export const AI_SETTINGS_KEY = ['vinaxai', 'settings'] as const;

export interface CustomStyle { id: string; name: string; text: string }
export interface AiSettings {
  preferences: string;
  /** A built-in style id ('normal' = none) or a custom style's id. */
  style: string;
  customStyles: CustomStyle[];
  builtinStyles?: string[];
  limits?: { preferences: number; styles: number; styleName: number; styleText: number };
}
export const AI_SETTINGS_LIMITS = { preferences: 4_000, styles: 20, styleName: 40, styleText: 1_500 } as const;

/** The saved preferences and styles; a partial answer reads as nothing set. */
export async function getAiSettings(): Promise<AiSettings> {
  const r = await call<Partial<AiSettings>>('/settings');
  return {
    preferences: typeof r.preferences === 'string' ? r.preferences : '',
    style: typeof r.style === 'string' ? r.style : 'normal',
    customStyles: Array.isArray(r.customStyles) ? r.customStyles.filter((c) => c && typeof c.id === 'string' && typeof c.name === 'string' && typeof c.text === 'string') : [],
    builtinStyles: Array.isArray(r.builtinStyles) ? r.builtinStyles : undefined,
    limits: r.limits,
  };
}

/** Save some of them (each field sent replaces the saved one); the answer is all of them. */
export const saveAiSettings = (patch: { preferences?: string; style?: string; customStyles?: Array<{ id?: string; name: string; text: string }> }): Promise<AiSettings> =>
  call<AiSettings>('/settings', { method: 'PUT', body: JSON.stringify(patch) });

/** What a failed settings request means for the listener. */
export function settingsNotice(code: string): string {
  switch (code) {
    case 'too_long': return tr('That’s too long to save. Make it shorter.');
    case 'too_many': return tr('You have 20 styles, the most there can be. Delete one to add another.');
    case 'bad_style': return tr('Give the style a name and a description.');
    case 'rate_limited': return tr('Too many changes at once. Wait a minute and try again.');
    case 'signed_out': return tr('You’ve been signed out. Sign in again to change this.');
    default: return tr('That couldn’t be saved. Try again.');
  }
}

/** Every chat as one JSON file (GET /api/ai/export). */
export async function fetchExport(): Promise<Blob> {
  const res = await fetch(`${AI_BASE}/export`, { headers: headers() });
  if (!res.ok) throw new AiError(res.status, `http_${res.status}`);
  return res.blob();
}

export interface ChatRequestBody {
  conversationId: string | null;
  parentMessageId?: string | 'root';
  continueFrom?: string;
  content: Array<{ type: 'text'; text: string } | { type: 'attachment'; id: string }>;
  mode: 'auto' | 'model';
  model?: string;
  /** Thinking: Auto or a level (the Worker's thinking.ts). */
  thinking?: 'auto' | 'fast' | 'standard' | 'extended' | 'max';
  webSearch?: 'auto' | 'on' | 'off';
  /** Research: several planned searches, then a cited report (the composer's Research switch). */
  research?: boolean;
  artifacts?: boolean;
  timezone?: string;
  locale?: string;
  /**
   * VinaX AI settings → Personalisation; used for this reply only. The
   * account's saved preferences and style apply on the server; a style picked
   * for this chat in the + menu comes as `style` (built-in) or `customStyle`
   * (one of the account's own) with `styleSet: true`.
   */
  personal?: ChatPersonal;
  /** A new chat starts in this project. */
  projectId?: string;
  /** An incognito chat: no memory is read or written. */
  incognito?: boolean;
  /** The connectors this reply may call (built-in ids and the listener's own). */
  connectors?: string[];
  /** The skill this reply uses (skills.ts picks it): a built-in id or one of the listener's. */
  skill?: string;
  /** The built-in skills the listener switched off. */
  skillsOff?: string[];
}

// ---------- skills ----------

export const SKILLS_KEY = ['vinaxai', 'skills'] as const;
/** Every chat list (the sidebar's recent chats, the Chats page, search) sits under this key. */
export const CONVERSATIONS_KEY = ['vinaxai', 'conversations'] as const;
/** The artifacts gallery's lists and items (engine/gallery.ts); here so the chat can refresh them without loading the gallery. */
export const GALLERY_KEY = ['vinaxai', 'artifacts'] as const;

/** The Personalisation block a chat request carries. */
export interface ChatPersonal {
  name?: string; about?: string; instructions?: string; language?: string;
  style?: string; customStyle?: { name: string; text: string }; styleSet?: boolean;
}

export interface BuiltinSkillInfo { id: string; name: string; description: string; triggers: string[] }
export interface Skill { id: string; name: string; description: string; triggers: string[]; instructions: string; enabled: boolean; createdAt: string; updatedAt: string }
export interface SkillsList {
  max: number;
  limits: { name: number; description: number; instructions: number };
  builtin: BuiltinSkillInfo[];
  items: Skill[];
}
export interface SkillFields { name: string; description: string; instructions: string; triggers?: string }

export const listSkills = (): Promise<SkillsList> => call('/skills');
export const addSkill = (s: SkillFields): Promise<{ skill: Skill }> => call('/skills', { method: 'POST', body: JSON.stringify(s) });
export const patchSkill = (id: string, patch: Partial<SkillFields> & { enabled?: boolean }): Promise<{ skill: Skill }> =>
  call(`/skills/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(patch) });
export const deleteSkill = (id: string): Promise<{ ok: true }> => call(`/skills/${encodeURIComponent(id)}`, { method: 'DELETE' });
/** Add from GitHub: the SKILL.md text behind a GitHub link or an install command (nothing is saved). */
export const importSkill = (source: string): Promise<{ text: string; url: string }> => call('/skills/import', { method: 'POST', body: JSON.stringify({ source }) });

/** What a failed skill request means for the listener. */
export function skillNotice(code: string): string {
  switch (code) {
    case 'bad_name': return tr('Give the skill a name.');
    case 'bad_description': return tr('Add a one-line description. It tells VinaX AI when to use the skill.');
    case 'bad_instructions': return tr('Add the instructions VinaX AI should follow.');
    case 'duplicate': return tr('You already have a skill with that name.');
    case 'too_many': return tr('You have the most skills you can add. Remove one to add another.');
    case 'not_found': return tr('That skill is already gone.');
    case 'bad_source': return tr('Paste a link to a skill’s SKILL.md file or its folder.');
    case 'skill_not_found': return tr('No SKILL.md was found there. Check the link.');
    case 'too_large': return tr('That skill is too large to add (64 KB at most).');
    case 'unreachable': return tr('That site didn’t answer. Try again in a moment.');
    case 'rate_limited': return tr('Too many changes at once. Wait a minute and try again.');
    case 'signed_out': return tr('You’ve been signed out. Sign in again to change this.');
    default: return tr('Something went wrong. Try again.');
  }
}

// ---------- connectors ----------

export const CONNECTORS_KEY = ['vinaxai', 'connectors'] as const;

export interface ConnectorsList {
  enabled: boolean;
  custom: boolean;
  max: number;
  builtin: BuiltinConnector[];
  items: Connector[];
}

export const listConnectors = (): Promise<ConnectorsList> => call('/connectors');

/** Add a remote MCP server; the Worker connects to it first and keeps its tools. */
export const addConnector = (c: { name?: string; url: string; auth?: { token: string } | { header: string; value: string } }): Promise<{ connector: Connector }> =>
  call('/connectors', { method: 'POST', body: JSON.stringify(c) });

export const patchConnector = (id: string, patch: { name?: string; enabled?: boolean; url?: string; auth?: { token: string } | { header: string; value: string } | null }): Promise<{ connector: Connector }> =>
  call(`/connectors/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(patch) });

/** Read the server's tool list again. */
export const refreshConnector = (id: string): Promise<{ connector: Connector }> =>
  call(`/connectors/${encodeURIComponent(id)}`, { method: 'POST', body: JSON.stringify({ action: 'refresh' }) });

export const deleteConnector = (id: string): Promise<{ ok: true }> => call(`/connectors/${encodeURIComponent(id)}`, { method: 'DELETE' });

/** What a failed connector request means for the listener. */
export function connectorNotice(code: string, reason?: string): string {
  switch (code) {
    case 'bad_url': return tr('Use a public https address, like https://example.com/mcp.');
    case 'bad_auth': return tr('That key couldn’t be saved. Check it and try again.');
    case 'cannot_connect': return reason === 'refused' ? tr('The server refused the key. Check it and try again.') : reason === 'timeout' ? tr('The server didn’t answer in time.') : reason === 'protocol' ? tr('That address doesn’t answer like an MCP server.') : tr('Couldn’t reach that server. Check the address and try again.');
    case 'too_many': return tr('You have the most connectors you can add. Remove one to add another.');
    case 'duplicate': return tr('That server is already one of your connectors.');
    case 'connectors_off': return tr('Adding connectors is off right now.');
    case 'not_found': return tr('That connector is already gone.');
    case 'rate_limited': return tr('Too many changes at once. Wait a minute and try again.');
    case 'signed_out': return tr('You’ve been signed out. Sign in again to change this.');
    default: return tr('Something went wrong. Try again.');
  }
}

// ---------- voice (phase 6) ----------

/** A dictation clip becomes text (never sent as a message by itself). */
export async function transcribeClip(clip: Blob, signal?: AbortSignal): Promise<string> {
  const type = (clip.type || 'audio/webm').split(';')[0];
  let res: Response;
  try {
    res = await fetch(`${AI_BASE}/transcribe`, { method: 'POST', headers: { ...headers(), 'content-type': type }, body: clip, signal });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new AiError(0, 'network');
  }
  const body = (await res.json().catch(() => ({}))) as { text?: unknown; error?: unknown };
  if (!res.ok) throw new AiError(res.status, typeof body.error === 'string' ? body.error : `http_${res.status}`);
  return typeof body.text === 'string' ? body.text : '';
}

/** Start Read aloud: the response streams speech frames (see speechStream.ts). */
export async function speakText(text: string, voices: { voice?: string; liveVoice?: string }, signal: AbortSignal): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(`${AI_BASE}/speak`, { method: 'POST', headers: headers(true), body: JSON.stringify({ text, ...voices }), signal });
  } catch (e) {
    if (signal.aborted) throw e;
    throw new AiError(0, 'network');
  }
  if (!res.ok || !res.body) {
    const err = (await res.json().catch(() => ({}))) as { error?: unknown };
    throw new AiError(res.status, typeof err.error === 'string' ? err.error : `http_${res.status}`);
  }
  return res;
}

export interface LiveTokenReply {
  token: string;
  url: string;
  setup: Record<string, unknown> & { model: string };
  model: { id: string; name: string };
  /** The setup carries the web search tool. */
  search?: boolean;
  /** The setup carries the speed settings (quick end of turn, quick thinking). */
  tuned?: boolean;
  /** The setup carries the music tools (live/musicTools.ts runs them). */
  music?: boolean;
  expiresAt: string;
}

export interface LiveTokenOptions {
  thinking: boolean;
  skip: string[];
  voice?: string;
  model?: string;
  search?: boolean;
  /** What was said earlier in this call (a reconnect). */
  recap?: Array<{ role: 'user' | 'assistant'; text: string }>;
  /** The typed chat Live voice was opened from. */
  context?: Array<{ role: 'user' | 'assistant'; text: string }>;
  /** 'auto' or a language code the replies are held to. */
  language?: string;
  /** Without the speed settings (the model refused them). */
  lean?: boolean;
  /** Music control: Gemini may play, pause and skip in VinaX's player. */
  music?: boolean;
  personal?: { name?: string; about?: string; instructions?: string; style?: string; language?: string };
  conversationId?: string | null;
  incognito?: boolean;
}

export const liveToken = (opts: LiveTokenOptions): Promise<LiveTokenReply> =>
  call('/live-token', { method: 'POST', body: JSON.stringify({ ...opts, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, locale: navigator.language }) });

export const saveLiveTranscript = (body: { conversationId: string | null; parentMessageId?: string; model: string; turns: Array<{ role: 'user' | 'assistant'; text: string }> }): Promise<{ conversationId: string; messageIds: string[] }> =>
  call('/live-transcript', { method: 'POST', body: JSON.stringify(body) });

/** What a failed voice request means for the listener. */
export function voiceNotice(code: string): string {
  switch (code) {
    case 'voice_busy': return tr('Voice is busy. Try again in a minute.');
    case 'language_unavailable': return tr('This language can’t be read aloud yet.');
    case 'rate_limited': return tr('Too many voice requests. Wait a minute and try again.');
    case 'too_large': return tr('That recording is too long. Keep it under two minutes.');
    case 'unsupported_type': return tr('That recording couldn’t be read. Try again.');
    case 'network': return tr('You’re offline. Check your connection and try again.');
    case 'signed_out':
    case 'ai_disabled':
    case 'ai_not_configured': return noticeFor(code);
    default: return tr('Voice isn’t available right now. Try again later.');
  }
}

// ---------- Create image ----------

export interface ImageRequestBody {
  prompt: string;
  conversationId: string | null;
  parentMessageId?: string | 'root';
  projectId?: string;
  incognito?: boolean;
}

/** One picture from a prompt (POST /api/ai/images); the turn comes back saved, in the conversation's shapes. */
export async function createImageTurn(body: ImageRequestBody, signal?: AbortSignal): Promise<{ conversation: ServerConversation; userMessage: ServerMessage; assistantMessage: ServerMessage }> {
  let res: Response;
  try {
    res = await fetch(`${AI_BASE}/images`, { method: 'POST', headers: headers(true), body: JSON.stringify(body), signal });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new AiError(0, 'network');
  }
  const out = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new AiError(res.status, typeof out.error === 'string' ? out.error : `http_${res.status}`);
  // A body cut short (or read after Stop) is not a saved turn.
  const turn = out as { conversation?: ServerConversation; userMessage?: ServerMessage; assistantMessage?: ServerMessage };
  if (!turn.conversation?.id || !Array.isArray(turn.userMessage?.content) || !Array.isArray(turn.assistantMessage?.content)) throw new AiError(res.status, 'image_failed');
  return turn as { conversation: ServerConversation; userMessage: ServerMessage; assistantMessage: ServerMessage };
}

/** What a failed Create image means for the listener. */
export function imageNotice(code: string, perDay?: number): string {
  switch (code) {
    case 'empty_prompt': return 'Describe the image you want first.';
    case 'prompt_too_long': return 'That description is too long. Keep it under 1,000 characters.';
    case 'prompt_refused':
    case 'image_refused': return 'VinaX AI can’t make that image. Try describing something else.';
    case 'image_daily_limit': return perDay ? `You’ve made today’s ${perDay} images. Try again tomorrow.` : 'You’ve made all your images for today. Try again tomorrow.';
    case 'images_busy': return 'Image making is used up for today. Try again tomorrow.';
    case 'images_off': return 'Creating images is switched off right now.';
    case 'image_failed': return 'The image didn’t come out. Try again.';
    case 'rate_limited': return 'That’s a lot of images at once. Wait a minute, then try again.';
    case 'too_many_files': return 'This chat is full of files. Start a new chat to make more images.';
    default: return noticeFor(code);
  }
}

/** What a failed request means for the listener (never a raw error). */
export function noticeFor(code: string): string {
  switch (code) {
    case 'ai_disabled': return tr('VinaX AI is switched off for now. Your music keeps playing.');
    case 'ai_not_configured': return tr('VinaX AI isn’t available right now.');
    case 'signed_out': return tr('You’ve been signed out. Sign in again to keep chatting.');
    case 'rate_limited': return tr('Too many messages at once. Wait a minute and try again.');
    case 'daily_limit': return tr('You’ve used today’s messages. They reset tomorrow.');
    case 'too_large':
    case 'too_long': return tr('That message is too long to send.');
    case 'conversation_full': return tr('This chat is full. Start a new one to keep going.');
    case 'not_found': return tr('This chat isn’t available.');
    case 'model_locked': return tr('That model isn’t available on your account. Pick another, or use Auto.');
    case 'network': return tr('You’re offline. Check your connection and try again.');
    default: return tr('Something went wrong. Try again.');
  }
}

/**
 * POST /api/ai/chat and hand each stream event to `onEvent`. Resolves when
 * the stream ends; rejects with AiError when the request is refused before
 * the stream starts, or with the abort when the listener stops.
 */
export async function streamChat(body: ChatRequestBody, onEvent: (ev: StreamEvent) => void, signal: AbortSignal): Promise<void> {
  let res: Response;
  try {
    res = await fetch(`${AI_BASE}/chat`, { method: 'POST', headers: { ...headers(true), accept: 'text/event-stream' }, body: JSON.stringify(body), signal });
  } catch (e) {
    if (signal.aborted) throw e;
    throw new AiError(0, 'network');
  }
  if (!res.ok || !res.body) {
    const err = (await res.json().catch(() => ({}))) as { error?: unknown };
    throw new AiError(res.status, typeof err.error === 'string' ? err.error : `http_${res.status}`);
  }
  const parser = new SseParser();
  // The provider's own lines arrive between the Worker's events (wire.ts).
  let wire = new WireReader('openai');
  let inRaw = false;
  const handle = (items: ChatStreamItem[]): void => {
    for (const ev of items) {
      if (ev.event === 'raw') {
        inRaw = true;
        for (const d of wire.push(ev.data)) onEvent(d);
        continue;
      }
      if (inRaw) {
        inRaw = false;
        for (const d of wire.end()) onEvent(d);
      }
      if (ev.event === 'meta') wire = new WireReader(wireOf(ev.data.wire));
      onEvent(ev);
    }
  };
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    handle(parser.push(value));
  }
  handle(parser.end());
  if (inRaw) for (const d of wire.end()) onEvent(d);
}

/** What the page saw of a reply that did not end on its own (POST /api/ai/keep). */
export interface KeepBody {
  conversationId: string;
  userMessageId: string;
  assistantMessageId: string;
  text: string;
  thinking?: string;
  model?: string;
  /** end / length: the reply ended, but the Worker could not save it (too large to read again). */
  stopReason: 'aborted' | 'error' | 'end' | 'length';
  /** A Continue: `text` is the whole reply, the part already saved plus what followed. */
  continued?: boolean;
}

export function keepReply(body: KeepBody): Promise<{ ok: boolean; saved: boolean }> {
  return call<{ ok: boolean; saved: boolean }>('/keep', { method: 'POST', body: JSON.stringify(body) });
}

/** Thumbs up or down on a saved reply, or null to take it back (POST /api/ai/feedback). */
export function sendFeedback(body: { conversationId: string; messageId: string; rating: 'up' | 'down' | null; reason?: string; note?: string }): Promise<{ ok: true; feedback: MessageFeedback | null }> {
  return call<{ ok: true; feedback: MessageFeedback | null }>('/feedback', { method: 'POST', body: JSON.stringify(body) });
}
