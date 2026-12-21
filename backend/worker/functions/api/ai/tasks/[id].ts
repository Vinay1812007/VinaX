/**
 * VinaX AI — one of the listener's scheduled tasks.
 *
 *   PATCH  /api/ai/tasks/:id { title?, prompt?, schedule?, enabled? } → 200 { task }
 *          (enabled false pauses, true resumes; a new schedule or a resume works out the next run again,
 *          from now but never sooner than TASK_LIMITS.minGapMinutes after the last run)
 *   DELETE /api/ai/tasks/:id → 200 { ok: true }
 *   → 400 bad_request | bad_title | bad_prompt | bad_schedule · 401 signed_out · 404 not_found · 429 · 503 unavailable | ai_disabled
 */
import { CORS, json } from '../../../_lib/authShared';
import { readJsonCapped } from '../../../_lib/body';
import { cleanSchedule, deleteTask, earliestRun, getTask, nextRunAt, publicTask, updateTask, type TaskRow } from '../../../_lib/ai/tasks';
import { isUuid } from '../../../_lib/ai/store';
import type { AiEnv } from '../../../_lib/ai/types';
import { readTaskFields, taskGate } from '../tasks';

interface Ctx { request: Request; env: AiEnv; params?: { id?: string } }

export const onRequestOptions = async (): Promise<Response> => new Response(null, { status: 204, headers: { ...CORS, 'access-control-allow-methods': 'PATCH, DELETE, OPTIONS' } });

export const onRequestPatch = async (ctx: Ctx): Promise<Response> => {
  const g = await taskGate(ctx, true);
  if (g instanceof Response) return g;
  const id = ctx.params?.id;
  if (!isUuid(id)) return json({ error: 'not_found' }, 404);
  const read = await readJsonCapped<Record<string, unknown> | null>(ctx.request, 16_000);
  if (!read.ok || !read.value || typeof read.value !== 'object' || Array.isArray(read.value)) return json({ error: 'bad_request' }, 400);
  const fields = readTaskFields(read.value, true);
  if ('error' in fields) return json({ error: fields.error }, 400);
  if (!Object.keys(fields).length) return json({ error: 'bad_request' }, 400);
  const current = await getTask(ctx.env, g.sub, id);
  if (!current.ok) return json({ error: 'unavailable' }, 503);
  if (!current.value) return json({ error: 'not_found' }, 404);
  const patch: Partial<TaskRow> = { ...fields };
  const enabled = fields.enabled ?? current.value.enabled;
  if (fields.schedule || (fields.enabled === true && !current.value.enabled)) {
    const schedule = fields.schedule ?? cleanSchedule(current.value.schedule);
    // An edit cannot make a task run again straight after it ran.
    const next = schedule ? nextRunAt(schedule, earliestRun(current.value.last_run_at)) : null;
    // A one-off whose time has passed (or falls inside the gap) cannot be resumed or kept on.
    if (next === null && enabled) return json({ error: 'bad_schedule' }, 400);
    patch.next_run_at = next === null ? null : new Date(next).toISOString();
  }
  const saved = await updateTask(ctx.env, g.sub, id, patch);
  if (!saved.ok) return json({ error: 'unavailable' }, 503);
  return json({ task: publicTask(saved.rows[0] ?? { ...current.value, ...patch }) });
};

export const onRequestDelete = async (ctx: Ctx): Promise<Response> => {
  const g = await taskGate(ctx, true);
  if (g instanceof Response) return g;
  const id = ctx.params?.id;
  if (!isUuid(id)) return json({ error: 'not_found' }, 404);
  const gone = await deleteTask(ctx.env, g.sub, id);
  if (!gone.ok) return json({ error: 'unavailable' }, 503);
  if (!gone.rows.length) return json({ error: 'not_found' }, 404);
  return json({ ok: true });
};
