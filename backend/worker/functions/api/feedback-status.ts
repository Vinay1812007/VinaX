/**
 * POST /api/feedback-status { deviceId?, signed_device_id? }
 *   → 200 { reports: [{ id, at, kind, message, status, reply, resolvedAt }] }
 *   → 503 not_configured        no database on this Worker
 *
 * 1.35.7 — "My reports" in Ideas & bugs: the messages THIS device sent, newest
 * first, so a listener can see whether the team has received, seen or done
 * what they asked. Only what the listener wrote comes back (without the
 * device details the app appended), the status, and the team's replies (the
 * console writes each one into the note as "Replied by notification
 * <date>: <text>"). The rest of the owner's note stays private.
 *
 * A device with no install id or signed id gets an empty list: a freshly
 * minted id has sent nothing. POST (the ids travel in the body, like every
 * other listener route); it only reads, so it is not under /api/feedback and
 * read-only mode does not refuse it.
 */
import { db, dbConfigured, q, type DbEnv } from '../_lib/db';
import { asObject, jsonResponse } from '../_lib/edge';
import { resolveIdentity, type IdentityEnv } from '../_lib/identity';
import { methodNotAllowed, rateLimitAsync } from '../_lib/ratelimit';

type Env = DbEnv & IdentityEnv;

const CORS: Record<string, string> = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'POST, OPTIONS',
  'access-control-allow-headers': 'content-type',
  'cache-control': 'no-store',
};

const LIMIT = 30;
const REPLY_RE = /^Replied by notification (\d{4}-\d{2}-\d{2}): (.+)$/;

interface Row { id: number; at: string; kind: string; message: string; status: string; note: string | null; resolved_at: string | null }

export interface Report { id: number; at: string; kind: string; message: string; status: 'new' | 'read' | 'resolved'; reply: { at: string; text: string } | null; resolvedAt: string | null }

/** The listener's own words: the " [Mac · Chrome · …]" details the app appends are dropped. */
export function ownWords(message: string): string {
  return message.replace(/\s*\[[^\]]*\]\s*$/, '').trim().slice(0, 600);
}

/** The newest team reply in the owner's note, or null. Other note lines are private. */
export function latestReply(note: string | null): { at: string; text: string } | null {
  if (!note) return null;
  let found: { at: string; text: string } | null = null;
  for (const line of note.split('\n')) {
    const m = REPLY_RE.exec(line.trim());
    if (m) found = { at: m[1], text: m[2].slice(0, 300) };
  }
  return found;
}

export const onRequestOptions = async (): Promise<Response> => new Response(null, { status: 204, headers: CORS });

export const onRequestGet = async (): Promise<Response> => methodNotAllowed();

export const onRequestPost = async (context: { request: Request; env: Env }): Promise<Response> => {
  const { request, env } = context;
  const limited = await rateLimitAsync(request, 'feedback-status', { capacity: 10, refillPerMinute: 6 }, env);
  if (limited) return limited;
  if (!dbConfigured(env)) return jsonResponse({ error: 'not_configured' }, 503, CORS);

  const body = asObject(await request.json().catch(() => null)) ?? {};
  // A report carries the id the app named when it sent it: the install id's
  // derived id (what sendFeedback sends) or a signed id.
  const ids = new Set<string>();
  if (typeof body.deviceId === 'string') {
    const a = await resolveIdentity(env, { deviceId: body.deviceId });
    if (a && a.source === 'install') ids.add(a.id);
  }
  if (typeof body.signed_device_id === 'string') {
    const b = await resolveIdentity(env, { signed_device_id: body.signed_device_id });
    if (b && b.source === 'signed') ids.add(b.id);
  }
  if (!ids.size) return jsonResponse({ reports: [] }, 200, CORS);

  const r = await db.select<Row>(env, 'feedback', q().in('listener_id', [...ids]).select('id,at,kind,message,status,note,resolved_at').order('at', 'desc').limit(LIMIT));
  if (!r.ok) return jsonResponse({ error: 'unavailable' }, 503, CORS);
  const reports: Report[] = r.rows.map((row) => ({
    id: row.id,
    at: row.at,
    kind: row.kind,
    message: ownWords(row.message),
    status: row.status === 'read' || row.status === 'resolved' ? row.status : 'new',
    reply: latestReply(row.note),
    resolvedAt: row.resolved_at,
  }));
  return jsonResponse({ reports }, 200, CORS);
};
