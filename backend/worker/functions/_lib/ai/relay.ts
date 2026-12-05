/**
 * VinaX AI — the Workers AI relay (2026-12-05).
 *
 * The Node API server on the VM (api.vinaxmusic.online, what the app calls)
 * has no `AI` binding, so the Cloudflare models and Create image were
 * "not available" there. When the server has no CF_AI_TOKEN of its own, its
 * `env.AI` is `aiRelay`: each `run(model, inputs)` is sent to the Worker
 * (www.vinaxmusic.online), which has the binding, at POST /api/internal/ai-run.
 *
 * Both sides already hold the same session secret (`sessionSecret`: sign-in
 * tokens are made on one host and read on the other), so a request is signed
 * with an HMAC-SHA256 of its timestamp and body under a key derived from that
 * secret. The Worker refuses a request older than a minute, a bad signature,
 * and any model that is not a Cloudflare chat model in models.ts or the image
 * model. Streams pass through untouched; errors keep Cloudflare's code
 * ("4006: …") so adapters/workersAi.ts `workersAiError` reads them as before.
 *
 * Uses only WebCrypto and fetch, so it runs on Workers and on Node alike.
 */
import { MODELS } from './models';
import { IMAGE_MODEL } from './images';

export const RELAY_PATH = '/api/internal/ai-run';
export const RELAY_HEADER = 'x-vinax-relay';
/** How old a signed request may be (either way, for clock drift). */
export const RELAY_SKEW_MS = 60_000;
/** Largest request body: a 60,000-character thread plus the system prompt, as JSON. */
export const RELAY_MAX_BODY = 600_000;

const enc = new TextEncoder();

async function relayKey(secret: string): Promise<CryptoKey> {
  // A key of its own, so the relay never signs with the raw session secret.
  const base = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const derived = await crypto.subtle.sign('HMAC', base, enc.encode('vinax-ai-relay-v1'));
  return crypto.subtle.importKey('raw', derived, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
}

const hex = (buf: ArrayBuffer): string => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

/** The header value for a body sent at `now`: "t=<ms>,s=<hex>". */
export async function relaySign(secret: string, body: string, now = Date.now()): Promise<string> {
  const sig = await crypto.subtle.sign('HMAC', await relayKey(secret), enc.encode(`${now}.${body}`));
  return `t=${now},s=${hex(sig)}`;
}

/** Whether `header` signs `body` with `secret`, within RELAY_SKEW_MS of `now`. */
export async function relayVerify(secret: string | null | undefined, header: string | null, body: string, now = Date.now()): Promise<boolean> {
  if (!secret || !header) return false;
  const m = /^t=(\d{10,16}),s=([0-9a-f]{64})$/.exec(header.trim());
  if (!m) return false;
  const t = Number(m[1]);
  if (!Number.isFinite(t) || Math.abs(now - t) > RELAY_SKEW_MS) return false;
  const expected = (await relaySign(secret, body, t)).slice(-64);
  // Constant time over equal-length hex strings.
  let diff = 0;
  for (let i = 0; i < 64; i++) diff |= expected.charCodeAt(i) ^ m[2].charCodeAt(i);
  return diff === 0;
}

/** The Workers AI models the relay will run: the Cloudflare chat models and the image model. */
export const RELAY_MODELS: ReadonlySet<string> = new Set([...MODELS.filter((spec) => spec.provider === 'cloudflare').map((spec) => spec.upstream), IMAGE_MODEL]);

export interface AiRunner {
  run(model: string, inputs: Record<string, unknown>): Promise<unknown>;
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/**
 * `env.AI` for a server without the binding: runs through the Worker at
 * `base` (no trailing slash). Answers the same shapes as the binding: the SSE
 * body for `stream: true`, otherwise the JSON result (FLUX: `{ image }`).
 */
export function aiRelay(base: string, secret: string, fetchImpl: FetchLike = fetch): AiRunner {
  const url = base.replace(/\/+$/, '') + RELAY_PATH;
  return {
    async run(model, inputs) {
      const body = JSON.stringify({ model, inputs });
      let res: Response;
      try {
        res = await fetchImpl(url, {
          method: 'POST',
          headers: { 'content-type': 'application/json', [RELAY_HEADER]: await relaySign(secret, body) },
          body,
        });
      } catch (e) {
        // The backend's TS lib predates Error's `cause` option, so it is set on the error instead.
        const err = new Error(`Workers AI relay unreachable: ${e instanceof Error ? e.message : String(e)}`) as Error & { cause?: unknown };
        err.cause = e;
        throw err;
      }
      const type = res.headers.get('content-type') ?? '';
      if (!res.ok) {
        const j = (await res.json().catch(() => null)) as { error?: unknown } | null;
        const msg = typeof j?.error === 'string' ? j.error : `HTTP ${res.status}`;
        // A 429 without Cloudflare's own code is the relay being rate limited.
        throw new Error(`Workers AI ${res.status === 429 && !/\b(4006|3036)\b/.test(msg) ? `3036: ${msg}` : msg}`);
      }
      if (inputs.stream === true && type.includes('text/event-stream')) return res.body;
      const j = (await res.json()) as { result?: unknown };
      return j.result;
    },
  };
}
