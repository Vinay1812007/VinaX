/**
 * VinaX AI — scheduled tasks on the server (backend api/ai/tasks.ts):
 * list, create, pause/resume/edit, delete.
 */
import { currentAccount } from '@/services/auth/google';
import { AI_BASE, AiError } from '../../engine/api';

export type TaskKind = 'daily' | 'weekly' | 'once';

export interface TaskSchedule {
  kind: TaskKind;
  /** HH:MM, in `tz`. */
  time: string;
  /** 0 = Sunday. */
  weekday?: number;
  /** YYYY-MM-DD. */
  date?: string;
  tz: string;
}

export interface AiTask {
  id: string;
  title: string;
  prompt: string;
  schedule: TaskSchedule;
  enabled: boolean;
  nextRunAt: string | null;
  lastRunAt: string | null;
  lastStatus: string | null;
  conversationId: string | null;
  createdAt: string;
}

export interface TasksList {
  /** The owner has scheduled tasks on. */
  enabled: boolean;
  max: number;
  items: AiTask[];
}

export const TASKS_KEY = ['vinaxai', 'tasks'] as const;

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const h: Record<string, string> = { accept: 'application/json' };
  if (init.body) h['content-type'] = 'application/json';
  const account = currentAccount();
  if (account) h.authorization = `Bearer ${account.session}`;
  const res = await fetch(`${AI_BASE}${path}`, { ...init, headers: h });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new AiError(res.status, typeof body.error === 'string' ? body.error : `http_${res.status}`);
  return body as T;
}

export const listTasks = (): Promise<TasksList> => call('/tasks');
export const addTask = (t: { title: string; prompt: string; schedule: TaskSchedule }): Promise<{ task: AiTask }> => call('/tasks', { method: 'POST', body: JSON.stringify(t) });
export const patchTask = (id: string, patch: Partial<Pick<AiTask, 'title' | 'prompt' | 'schedule' | 'enabled'>>): Promise<{ task: AiTask }> =>
  call(`/tasks/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(patch) });
export const deleteTask = (id: string): Promise<{ ok: true }> => call(`/tasks/${encodeURIComponent(id)}`, { method: 'DELETE' });

/** This device's time zone, which a new task runs in. */
export function deviceZone(): string {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; }
}
