/**
 * Work that must still happen when the first try fails: it waits in the
 * server's background queue (binding QUEUE, server/queue.ts, a file on disk, so
 * a restart loses nothing) and is tried again, later and later apart.
 *
 *   email   an account email the email service did not take
 *   event   a usage event the database did not take
 *
 * Without the binding (a Worker, tests) nothing is queued, as before.
 * Scheduled pushes and friend alerts have their own tables (scheduledPush.ts,
 * friendAlerts.ts).
 */
import { db, type DbEnv, type DbFail } from './db';
import { isTransient, sendEmail, type Email, type EmailEnv } from './email';

export type QueueKind = 'email' | 'event';
export interface JobQueue { add(kind: QueueKind, payload: unknown): void }

/**
 * A database failure after which the write certainly did not happen, so doing
 * it again cannot count a play twice. A deadline is not one: the row may be in.
 */
export const neverWritten = (r: DbFail): boolean => r.error === 'unavailable' && r.detail !== 'timeout' && (r.code === 'circuit_open' || r.status === 503);

/** One queued piece of work. True = finished (or hopeless); false = try again later. */
export async function runQueued(env: DbEnv & EmailEnv, kind: string, payload: unknown): Promise<boolean> {
  if (kind === 'email') {
    const r = await sendEmail(env, payload as Email);
    return r.ok || !isTransient(r);
  }
  if (kind === 'event') {
    const r = await db.insert(env, 'events', payload as Record<string, unknown>);
    return r.ok || !neverWritten(r);
  }
  console.warn(`[queue] unknown work "${kind}" dropped`);
  return true;
}
