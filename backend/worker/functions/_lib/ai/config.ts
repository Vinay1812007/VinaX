/**
 * VinaX AI — the owner's switches, from the `vinax-ai` setting (written in
 * the console's Settings page):
 *
 *   { enabled: false,             // the kill switch; missing = off
 *     testers: ["<account id>"],  // may use VinaX AI while it is off
 *     search: true,               // web search (phase 3)
 *     instructions: "…",          // the owner's instructions for every model (≤ 4,000 chars)
 *     limits: { messagesPerMinute, imagesPerMessage, filesPerMessage, filesPerChat,
 *               pdfMB, pdfPages, textMB, researchPerDay, toolSearchesPerDay,
 *               searchesPerDay },   // see LIMIT_RANGES
 *     models: { "<model id>": { enabled, order } },
 *     dailyLimit: 25,             // messages per person per day (UTC); missing = no limit
 *     images: { enabled, perDay },  // Create image (images.ts): off unless enabled; perDay per person (default 10)
 *     connectors: { enabled, custom, maxPerAccount, music, web },  // connectors/: all on unless switched off
 *     tasks: { enabled, maxPerAccount, perDay, perAccountPerDay } }  // scheduled tasks (tasks.ts): off unless
 *                                                  // enabled; at most 3 a person; perDay = runs a day for everyone
 *                                                  // together (default 100); perAccountPerDay = one person's runs a day (default 5)
 *
 * Values are sanitised here, so a bad value can never break the chat. An
 * old `discover` key (model discovery, removed 2026-11-17) is ignored: a
 * model joins only by its id in models.ts APPROVED_MODELS.
 */
import { setting } from '../settings';
import type { DbEnv } from '../db';
import { applyOverrides, isApproved, MODELS, PAUSED_MODELS } from './models';
import { openRouterListed, type ListOptions } from './openRouterList';
import { sanitizeImages, type ImageSettings } from './images';
import { sanitizeConnectorSettings, type ConnectorSettings } from './connectors';
import type { AiEnv, ModelSpec } from './types';

export interface AiSettings {
  enabled: boolean;
  testers: string[];
  search: boolean;
  models: Record<string, unknown>;
  /** Messages one person may send a day; null = unlimited. */
  dailyLimit: number | null;
  /** The owner's instructions, added to every reply's system prompt ('' = none). */
  instructions: string;
  limits: AiLimits;
  /** Paused models whose latest daily check passed (modelCheck.ts): in the model menu again, never in a ladder. */
  revived: string[];
  /** Create image (images.ts): off unless the owner switches it on; a daily cap per person. */
  images: ImageSettings;
  /** Connectors (connectors/): the built-in ones and whether listeners may add their own MCP servers. */
  connectors: ConnectorSettings;
  /** Scheduled tasks (tasks.ts): off unless the owner switches them on. */
  tasks: TaskSettings;
}

/** The owner's limits for VinaX AI; each is clamped to its range, and a missing or bad value is the default. */
export interface AiLimits {
  messagesPerMinute: number;
  imagesPerMessage: number;
  filesPerMessage: number;
  filesPerChat: number;
  pdfMB: number;
  pdfPages: number;
  textMB: number;
  /** Research (research.ts) runs per person per day; each runs up to four searches. 0 = Research off. */
  researchPerDay: number;
  /** Searches the model runs itself (the web_search tool, the Web connector's search) per person per day; 0 = none. */
  toolSearchesPerDay: number;
  /** null = the Worker's SEARCH_DAILY_LIMIT (else 100); 0 = the search API off. */
  searchesPerDay: number | null;
}

/** [min, max, default]. messagesPerMinute stops at 30: each account also has a fixed 30-a-minute cap (RATE_LIMIT_30). */
export const LIMIT_RANGES = Object.freeze({
  messagesPerMinute: [1, 30, 20],
  imagesPerMessage: [1, 20, 10],
  filesPerMessage: [1, 20, 20],
  filesPerChat: [1, 100, 50],
  pdfMB: [1, 50, 30],
  pdfPages: [1, 1_000, 500],
  textMB: [1, 5, 2],
  researchPerDay: [0, 100, 10],
  toolSearchesPerDay: [0, 500, 30],
} as const);
export const MAX_SEARCHES_PER_DAY = 2_000;
export const MAX_OWNER_INSTRUCTIONS = 4_000;
export const DEFAULT_LIMITS: AiLimits = Object.freeze({
  ...(Object.fromEntries(Object.entries(LIMIT_RANGES).map(([k, r]) => [k, r[2]])) as Omit<AiLimits, 'searchesPerDay'>),
  searchesPerDay: null,
});

export function sanitizeLimits(raw: unknown): AiLimits {
  const v = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const out = { ...DEFAULT_LIMITS };
  for (const [key, [min, max]] of Object.entries(LIMIT_RANGES) as Array<[keyof typeof LIMIT_RANGES, readonly [number, number, number]]>) {
    const n = Number(v[key]);
    if (v[key] != null && v[key] !== '' && Number.isFinite(n)) out[key] = Math.min(max, Math.max(min, Math.round(n)));
  }
  const s = v.searchesPerDay;
  if (s != null && s !== '' && Number.isFinite(Number(s))) out.searchesPerDay = Math.min(MAX_SEARCHES_PER_DAY, Math.max(0, Math.round(Number(s))));
  return out;
}

/** The owner's instructions, as plain text: control characters out, trimmed and capped. */
function cleanInstructions(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  return raw.replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, MAX_OWNER_INSTRUCTIONS);
}

/** Scheduled tasks (tasks.ts): `vinax-ai.tasks`. */
export interface TaskSettings {
  /** Scheduled tasks at all (off unless the owner switches them on). */
  enabled: boolean;
  /** Tasks one person may keep (at most 3). */
  maxPerAccount: number;
  /** Task runs a day for everyone together; 0 = none run. */
  perDay: number;
  /** One person's task runs a day (edits and new tasks cannot make one run all day); 0 = none run. */
  perAccountPerDay: number;
}

export const TASK_LIMITS = Object.freeze({
  maxPerAccount: 3, perDayMax: 2_000, perDayDefault: 100, perAccountPerDayMax: 50, perAccountPerDayDefault: 5, title: 80, prompt: 2_000,
  /** A task never runs again sooner than this after its last run (an edit or resume moves the next run past it). */
  minGapMinutes: 30,
});
export const DEFAULT_TASK_SETTINGS: TaskSettings = Object.freeze({ enabled: false, maxPerAccount: TASK_LIMITS.maxPerAccount, perDay: TASK_LIMITS.perDayDefault, perAccountPerDay: TASK_LIMITS.perAccountPerDayDefault });

export function sanitizeTaskSettings(raw: unknown): TaskSettings {
  const v = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const max = Number(v.maxPerAccount);
  const day = Number(v.perDay);
  const mine = Number(v.perAccountPerDay);
  return {
    enabled: v.enabled === true,
    maxPerAccount: v.maxPerAccount != null && Number.isFinite(max) ? Math.min(TASK_LIMITS.maxPerAccount, Math.max(0, Math.round(max))) : DEFAULT_TASK_SETTINGS.maxPerAccount,
    perDay: v.perDay != null && Number.isFinite(day) ? Math.min(TASK_LIMITS.perDayMax, Math.max(0, Math.round(day))) : DEFAULT_TASK_SETTINGS.perDay,
    perAccountPerDay: v.perAccountPerDay != null && v.perAccountPerDay !== '' && Number.isFinite(mine) ? Math.min(TASK_LIMITS.perAccountPerDayMax, Math.max(0, Math.round(mine))) : DEFAULT_TASK_SETTINGS.perAccountPerDay,
  };
}

export const AI_SETTING_KEY = 'vinax-ai';
/** Written by the daily check of the paused models (modelCheck.ts). */
export const MODEL_CHECK_KEY = 'ai-model-check';

/** How long a passed check keeps a paused model in the menu: a check that stopped running never keeps one there. */
export const REVIVED_FOR_MS = 48 * 60 * 60_000;

/** The paused models the latest `ai-model-check` passed, within the last two days. */
export function revivedFrom(raw: unknown, now = Date.now()): string[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
  return Object.entries(raw as Record<string, unknown>).filter(([id, v]) => {
    if (!PAUSED_MODELS.has(id) || !v || typeof v !== 'object') return false;
    const c = v as { ok?: unknown; at?: unknown };
    const at = typeof c.at === 'string' ? Date.parse(c.at) : NaN;
    return c.ok === true && Number.isFinite(at) && now - at < REVIVED_FOR_MS && at <= now + 60_000;
  }).map(([id]) => id);
}

export function sanitizeAiSettings(raw: unknown, check: unknown = null, now = Date.now()): AiSettings {
  const v = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const testers = Array.isArray(v.testers) ? v.testers.filter((t): t is string => typeof t === 'string' && t.length > 0 && t.length < 100).slice(0, 50) : [];
  const models = v.models && typeof v.models === 'object' && !Array.isArray(v.models) ? (v.models as Record<string, unknown>) : {};
  const lim = typeof v.dailyLimit === 'number' && Number.isFinite(v.dailyLimit) && v.dailyLimit >= 1 ? Math.min(10_000, Math.floor(v.dailyLimit)) : null;
  return { enabled: v.enabled === true, testers, search: v.search !== false, models, instructions: cleanInstructions(v.instructions), limits: sanitizeLimits(v.limits), dailyLimit: lim, revived: revivedFrom(check, now), images: sanitizeImages(v.images), connectors: sanitizeConnectorSettings(v.connectors), tasks: sanitizeTaskSettings(v.tasks) };
}

export async function aiSettings(env: DbEnv): Promise<AiSettings> {
  const [raw, check] = await Promise.all([setting(env, AI_SETTING_KEY), setting(env, MODEL_CHECK_KEY)]);
  return sanitizeAiSettings(raw, check);
}

/** May this account use VinaX AI now? */
export const aiOpenFor = (s: AiSettings, accountId: string | null): boolean => s.enabled || (!!accountId && s.testers.includes(accountId));

/** The curated registry after the owner's model overrides (Auto's ladders and the backstage tasks); approved models only. */
export const registryFor = (s: AiSettings): ModelSpec[] => applyOverrides(MODELS.filter((spec) => offeredId(s, spec.id)), s.models);

/** Approved, or paused but answering again (the daily check). */
const offeredId = (s: AiSettings, id: string): boolean => isApproved(id) || s.revived.includes(id);

/**
 * The picker's registry: the curated models after the owner's switches, the
 * approved ones only (models.ts `APPROVED_MODELS`). OpenRouter's free models
 * come and go: one its current list no longer has is left out without a
 * word (the list is read in the background, so this never waits for it; an
 * unknown list keeps them all).
 */
export async function pickerRegistryFor(env: AiEnv, s: AiSettings, o: ListOptions = {}): Promise<ModelSpec[]> {
  const listed = await openRouterListed(env, o);
  const offered = (spec: ModelSpec): boolean => offeredId(s, spec.id) && (spec.provider !== 'openrouter' || !listed || listed.has(spec.upstream));
  return applyOverrides(MODELS.filter(offered), s.models);
}
