/**
 * VinaX AI — the listener's memory switches, kept with the account because
 * learning runs on the server.
 *
 *   GET /api/ai/memories/prefs → 200 { prefs: { use, learn, referenceChats } }   (no row yet = use and learn on, referenceChats off)
 *   PUT /api/ai/memories/prefs { use?, learn?, referenceChats? } → 200 { prefs }
 *   → 400 bad_request · 401 signed_out · 429 rate_limited · 503 unavailable
 */
import { CORS, json } from '../../../_lib/authShared';
import { readJsonCapped } from '../../../_lib/body';
import { memoryGate, readPrefs, writePrefs } from '../../../_lib/ai/memory';
import type { AiEnv } from '../../../_lib/ai/types';

interface Ctx { request: Request; env: AiEnv }

export const onRequestOptions = async (): Promise<Response> => new Response(null, { status: 204, headers: { ...CORS, 'access-control-allow-methods': 'GET, PUT, OPTIONS' } });

export const onRequestGet = async (ctx: Ctx): Promise<Response> => {
  const sub = await memoryGate(ctx, false);
  if (sub instanceof Response) return sub;
  const r = await readPrefs(ctx.env, sub);
  if (!r.ok) return json({ error: 'unavailable' }, 503);
  return json({ prefs: r.value });
};

export const onRequestPut = async (ctx: Ctx): Promise<Response> => {
  const sub = await memoryGate(ctx, true);
  if (sub instanceof Response) return sub;
  const read = await readJsonCapped<Record<string, unknown> | null>(ctx.request, 1_024);
  if (!read.ok || !read.value || typeof read.value !== 'object' || Array.isArray(read.value)) return json({ error: 'bad_request' }, 400);
  const b = read.value;
  const has = (k: string) => k in b;
  const keys = ['use', 'learn', 'referenceChats'] as const;
  if (!keys.some(has)) return json({ error: 'bad_request' }, 400);
  if (keys.some((k) => has(k) && typeof b[k] !== 'boolean')) return json({ error: 'bad_request' }, 400);
  const now = await readPrefs(ctx.env, sub);
  if (!now.ok) return json({ error: 'unavailable' }, 503);
  const pick = (k: (typeof keys)[number]): boolean => (typeof b[k] === 'boolean' ? (b[k] as boolean) : now.value[k]);
  const prefs = { use: pick('use'), learn: pick('learn'), referenceChats: pick('referenceChats') };
  const w = await writePrefs(ctx.env, sub, prefs, has('referenceChats'));
  if (!w.ok) return w.code === '23503' ? json({ error: 'signed_out' }, 401) : json({ error: 'unavailable' }, 503);
  return json({ prefs });
};
