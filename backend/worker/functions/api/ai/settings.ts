/**
 * VinaX AI — the person's settings that follow the account (_lib/ai/userSettings.ts, schema 33).
 *
 *   GET /api/ai/settings
 *       → 200 { preferences, style, customStyles: [{ id, name, text }], builtinStyles, limits }
 *         (no row yet = empty preferences, style 'normal', no custom styles)
 *   PUT /api/ai/settings { preferences?, style?, customStyles? }
 *       each field sent replaces the stored one; style is a built-in style id
 *       ('normal' or null = none) or the id of a custom style; a custom style
 *       sent without an id gets one → 200 { the same shape as GET }
 *   → 400 bad_request | bad_style · 401 signed_out · 413 too_long | too_many
 *     · 429 rate_limited · 503 unavailable
 */
import { bearer, readSession } from '../../_lib/googleAuth';
import { CORS, json } from '../../_lib/authShared';
import { readJsonCapped } from '../../_lib/body';
import { rateLimitAsync } from '../../_lib/ratelimit';
import { dbConfigured } from '../../_lib/db';
import { REPLY_STYLES } from '../../_lib/ai/instructions';
import { applySettingsPatch, readUserSettings, SETTINGS_LIMITS, writeUserSettings, type UserSettings } from '../../_lib/ai/userSettings';
import type { AiEnv } from '../../_lib/ai/types';

interface Ctx { request: Request; env: AiEnv }

export const onRequestOptions = async (): Promise<Response> => new Response(null, { status: 204, headers: { ...CORS, 'access-control-allow-methods': 'GET, PUT, OPTIONS' } });

async function gate(ctx: Ctx, write: boolean): Promise<string | Response> {
  const limited = await rateLimitAsync(ctx.request, write ? 'ai-settings-write' : 'ai-settings', write ? { capacity: 20, refillPerMinute: 20 } : { capacity: 30, refillPerMinute: 30 }, ctx.env);
  if (limited) return limited;
  const sub = await readSession(ctx.env, bearer(ctx.request));
  if (!sub) return json({ error: 'signed_out' }, 401);
  if (!dbConfigured(ctx.env)) return json({ error: 'unavailable' }, 503);
  return sub;
}

const answer = (s: UserSettings): Response => json({
  preferences: s.preferences,
  style: s.style,
  customStyles: s.customStyles,
  builtinStyles: REPLY_STYLES,
  limits: SETTINGS_LIMITS,
});

export const onRequestGet = async (ctx: Ctx): Promise<Response> => {
  const sub = await gate(ctx, false);
  if (sub instanceof Response) return sub;
  const r = await readUserSettings(ctx.env, sub);
  if (!r.ok) return json({ error: 'unavailable' }, 503);
  return answer(r.value);
};

export const onRequestPut = async (ctx: Ctx): Promise<Response> => {
  const sub = await gate(ctx, true);
  if (sub instanceof Response) return sub;
  const read = await readJsonCapped<Record<string, unknown> | null>(ctx.request, 96_000);
  if (!read.ok) return json({ error: read.reason === 'too_large' ? 'too_long' : 'bad_request' }, read.reason === 'too_large' ? 413 : 400);
  const body = read.value;
  if (!body || typeof body !== 'object' || Array.isArray(body) || !('preferences' in body || 'style' in body || 'customStyles' in body)) return json({ error: 'bad_request' }, 400);
  const now = await readUserSettings(ctx.env, sub);
  if (!now.ok) return json({ error: 'unavailable' }, 503);
  const next = applySettingsPatch(now.value, body);
  if (!next.ok) return json({ error: next.error }, next.error === 'too_long' || next.error === 'too_many' ? 413 : 400);
  const w = await writeUserSettings(ctx.env, sub, next.value);
  // 23503: the account row is gone (deleted elsewhere), so the session no longer stands.
  if (!w.ok) return w.code === '23503' ? json({ error: 'signed_out' }, 401) : json({ error: 'unavailable' }, 503);
  return answer(next.value);
};
