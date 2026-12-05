/**
 * POST /api/internal/ai-run — the Workers AI relay's Worker end (_lib/ai/relay.ts).
 *
 *   headers  x-vinax-relay: t=<ms>,s=<hmac>      signed by the Node API server
 *   body     { model, inputs }                   exactly what env.AI.run takes
 *   → 200    the SSE stream (inputs.stream) or { result }
 *   → 401    bad or old signature; 400 a model the relay does not run;
 *     503    no AI binding here; 502 { error: "<code>: <message>" } when Workers AI fails
 *
 * Only the Node server calls it: nothing in the app does. Each call spends
 * the account's Workers AI neurons exactly as a chat on the Worker would.
 */
import { sessionSecret } from '../../_lib/googleAuth';
import { RELAY_HEADER, RELAY_MAX_BODY, RELAY_MODELS, relayVerify } from '../../_lib/ai/relay';
import type { AiEnv } from '../../_lib/ai/types';

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export const onRequestGet = async (): Promise<Response> => json({ error: 'method_not_allowed' }, 405);

export const onRequestPost = async (ctx: { request: Request; env: AiEnv }): Promise<Response> => {
  const { request, env } = ctx;
  const declared = Number(request.headers.get('content-length') ?? 0);
  if (declared > RELAY_MAX_BODY) return json({ error: 'too_large' }, 413);
  const body = await request.text();
  if (body.length > RELAY_MAX_BODY) return json({ error: 'too_large' }, 413);
  if (!(await relayVerify(sessionSecret(env), request.headers.get(RELAY_HEADER), body))) return json({ error: 'unauthorized' }, 401);
  let parsed: { model?: unknown; inputs?: unknown };
  try {
    parsed = JSON.parse(body) as typeof parsed;
  } catch {
    return json({ error: 'bad_json' }, 400);
  }
  const { model, inputs } = parsed;
  if (typeof model !== 'string' || !RELAY_MODELS.has(model)) return json({ error: '5007: model not offered by the relay' }, 400);
  if (!inputs || typeof inputs !== 'object' || Array.isArray(inputs)) return json({ error: '5006: bad input' }, 400);
  if (!env.AI || typeof env.AI.run !== 'function') return json({ error: 'not_configured' }, 503);
  let out: unknown;
  try {
    out = await env.AI.run(model, inputs as Record<string, unknown>);
  } catch (e) {
    const msg = (e instanceof Error ? e.message : String(e)).slice(0, 300);
    return json({ error: msg }, /\b(4006|3036)\b|rate limit|neurons/i.test(msg) ? 429 : 502);
  }
  if (out instanceof ReadableStream) {
    return new Response(out, { headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-store' } });
  }
  return json({ result: out });
};
