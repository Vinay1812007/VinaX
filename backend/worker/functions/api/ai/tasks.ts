/**
 * VinaX AI — scheduled tasks (_lib/ai/tasks.ts, schema 33 `ai_tasks`).
 *
 *   GET  /api/ai/tasks
 *        → 200 { enabled, max, items: [{ id, title, prompt, schedule, enabled, nextRunAt, lastRunAt, lastStatus, conversationId, createdAt }] }
 *          `enabled` false: the owner has tasks off (the list still shows, nothing runs)
 *   POST /api/ai/tasks { title, prompt, schedule: { kind: daily|weekly|once, time: "HH:MM", weekday?, date?, tz }, conversationId? }
 *        → 201 { task }
 *        → 400 bad_request | bad_title | bad_prompt | bad_schedule (a one-off in the past) · 403 tasks_off · 409 too_many { max }
 *          (the count is checked again after the insert, so two requests at once cannot pass it together)
 *   Both: 401 signed_out · 429 rate_limited · 503 unavailable | ai_disabled
 */
import { bearer, readSession } from '../../_lib/googleAuth';
import { CORS, json } from '../../_lib/authShared';
import { readJsonCapped } from '../../_lib/body';
import { rateLimitAsync } from '../../_lib/ratelimit';
import { db, dbConfigured } from '../../_lib/db';
import { aiOpenFor, aiSettings, type AiSettings } from '../../_lib/ai/config';
import { cleanPrompt, cleanSchedule, cleanTitle, deleteTask, listTasks, nextRunAt, publicTask, type TaskRow, type TaskSchedule } from '../../_lib/ai/tasks';
import { isUuid } from '../../_lib/ai/store';
import type { AiEnv } from '../../_lib/ai/types';

interface Ctx { request: Request; env: AiEnv }

export const onRequestOptions = async (): Promise<Response> => new Response(null, { status: 204, headers: { ...CORS, 'access-control-allow-methods': 'GET, POST, OPTIONS' } });

/** The signed-in account with VinaX AI open to it, and the owner's settings; or the refusal. */
export async function taskGate(ctx: Ctx, write: boolean): Promise<{ sub: string; settings: AiSettings } | Response> {
  const limited = await rateLimitAsync(ctx.request, write ? 'ai-tasks-write' : 'ai-tasks', write ? { capacity: 20, refillPerMinute: 20 } : { capacity: 30, refillPerMinute: 30 }, ctx.env);
  if (limited) return limited;
  const sub = await readSession(ctx.env, bearer(ctx.request));
  if (!sub) return json({ error: 'signed_out' }, 401);
  if (!dbConfigured(ctx.env)) return json({ error: 'unavailable' }, 503);
  const settings = await aiSettings(ctx.env);
  if (!aiOpenFor(settings, sub)) return json({ error: 'ai_disabled' }, 503);
  return { sub, settings };
}

/** A task's fields from a request body; `partial` leaves out what was not sent. */
export function readTaskFields(v: Record<string, unknown>, partial: boolean): { title?: string; prompt?: string; schedule?: TaskSchedule; enabled?: boolean } | { error: string } {
  const out: { title?: string; prompt?: string; schedule?: TaskSchedule; enabled?: boolean } = {};
  if (!partial || 'title' in v) { const t = cleanTitle(v.title); if (!t) return { error: 'bad_title' }; out.title = t; }
  if (!partial || 'prompt' in v) { const p = cleanPrompt(v.prompt); if (!p) return { error: 'bad_prompt' }; out.prompt = p; }
  if (!partial || 'schedule' in v) { const s = cleanSchedule(v.schedule); if (!s) return { error: 'bad_schedule' }; out.schedule = s; }
  if ('enabled' in v) { if (typeof v.enabled !== 'boolean') return { error: 'bad_request' }; out.enabled = v.enabled; }
  return out;
}

export const onRequestGet = async (ctx: Ctx): Promise<Response> => {
  const g = await taskGate(ctx, false);
  if (g instanceof Response) return g;
  const rows = await listTasks(ctx.env, g.sub);
  if (!rows.ok) return json({ error: 'unavailable' }, 503);
  return json({ enabled: g.settings.tasks.enabled, max: g.settings.tasks.maxPerAccount, items: rows.rows.map(publicTask) });
};

export const onRequestPost = async (ctx: Ctx): Promise<Response> => {
  const g = await taskGate(ctx, true);
  if (g instanceof Response) return g;
  if (!g.settings.tasks.enabled) return json({ error: 'tasks_off' }, 403);
  const read = await readJsonCapped<Record<string, unknown> | null>(ctx.request, 16_000);
  if (!read.ok || !read.value || typeof read.value !== 'object' || Array.isArray(read.value)) return json({ error: 'bad_request' }, 400);
  const fields = readTaskFields(read.value, false);
  if ('error' in fields) return json({ error: fields.error }, 400);
  const conversationId = read.value.conversationId;
  if (conversationId != null && !isUuid(conversationId)) return json({ error: 'bad_request' }, 400);
  const next = nextRunAt(fields.schedule!, Date.now());
  if (next === null) return json({ error: 'bad_schedule' }, 400);
  const have = await listTasks(ctx.env, g.sub);
  if (!have.ok) return json({ error: 'unavailable' }, 503);
  const max = g.settings.tasks.maxPerAccount;
  if (have.rows.length >= max) return json({ error: 'too_many', max }, 409);
  const now = new Date().toISOString();
  const row: TaskRow = {
    id: crypto.randomUUID(), account_id: g.sub, conversation_id: isUuid(conversationId) ? conversationId : null, title: fields.title!, prompt: fields.prompt!,
    schedule: fields.schedule!, enabled: true, next_run_at: new Date(next).toISOString(), last_run_at: null, last_status: null, created_at: now, updated_at: now,
  };
  const made = await db.insert<TaskRow>(ctx.env, 'ai_tasks', row, { returning: true });
  if (!made.ok) return made.code === '23503' ? json({ error: 'signed_out' }, 401) : json({ error: 'unavailable' }, 503);
  // Two requests at once could both pass the check above: count again with this one in, and take it back when over.
  const after = await listTasks(ctx.env, g.sub);
  if (!after.ok || after.rows.length > max) {
    await deleteTask(ctx.env, g.sub, row.id);
    return after.ok ? json({ error: 'too_many', max }, 409) : json({ error: 'unavailable' }, 503);
  }
  return json({ task: publicTask(made.rows[0] ?? row) }, 201);
};
