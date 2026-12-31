/**
 * The VinaX API as a plain Node server: worker/index.ts's `fetch` and
 * `scheduled` handlers, unchanged, behind node:http. main.ts wires the real
 * Worker and settings; the tests wire fakes.
 */
import { createServer, type IncomingMessage, type Server } from 'node:http';
import { join } from 'node:path';
import { RATE_LIMIT_TIERS } from '../worker/functions/_lib/ratelimit';
import { fileKv, fixedWindowLimiter } from './bindings';
import { corsAdditions, preflight } from './cors';
import { sendWebResponse, toWebRequest } from './http';
import { fileRoomPhotos } from './roomPhotos';
import type { Bindings } from './balancer';

export interface ExecCtx {
  waitUntil(promise: Promise<unknown>): void;
}

export interface WorkerLike {
  fetch(request: Request, env: Record<string, unknown>, ctx: ExecCtx): Response | Promise<Response>;
  scheduled?(event: { scheduledTime: number }, env: Record<string, unknown>, ctx: ExecCtx): void | Promise<void>;
}

/** The ADMIN_AUTH_FAILS binding's numbers (wrangler.toml). */
const ADMIN_AUTH_FAILS = { limit: 15, period: 60 };

/** The bindings there must be exactly one of: with several server processes the balancer holds them (balancer.ts). */
export const SHARED_NAMES = ['HANDOFF', 'AREAS', 'ADMIN_AUTH_FAILS', ...RATE_LIMIT_TIERS.map((t) => t.binding)];
export function sharedBindings(dataDir: string): Bindings {
  return {
    HANDOFF: fileKv(join(dataDir, 'kv-handoff.json')),
    AREAS: fileKv(join(dataDir, 'kv-areas.json')),
    ADMIN_AUTH_FAILS: fixedWindowLimiter(ADMIN_AUTH_FAILS.limit, ADMIN_AUTH_FAILS.period),
    ...Object.fromEntries(RATE_LIMIT_TIERS.map((t) => [t.binding, fixedWindowLimiter(t.limit, 60)])),
  };
}

/** The Worker's env on Node: the plain values, then a stand-in for each binding. */
export function buildEnv(values: Record<string, string>, dataDir: string, shared: Bindings = sharedBindings(dataDir)): Record<string, unknown> {
  const env: Record<string, unknown> = { ...values, ...shared };
  env.ROOM_PHOTOS = fileRoomPhotos(join(dataDir, 'rooms'));
  env.REPORT_PHOTOS = fileRoomPhotos(join(dataDir, 'reported'), Date.now, 200 * 1024 * 1024, 7 * 86_400_000);
  return env;
}

export interface App {
  server: Server;
  ctx: ExecCtx;
  /** Wait for waitUntil work (at most `ms`), for a clean stop. */
  drain(ms: number): Promise<void>;
}

/**
 * A page asked for over plain http (Cloudflare says so in x-forwarded-proto):
 * its https address, as Cloudflare Pages answered. Reads only: a redirected
 * POST would lose its body.
 */
function secureAddress(req: IncomingMessage): string | null {
  if (req.method !== 'GET' && req.method !== 'HEAD') return null;
  if (String(req.headers['x-forwarded-proto'] ?? '').toLowerCase() !== 'http') return null;
  const host = req.headers.host ?? '';
  const path = req.url ?? '/';
  return /^[a-z0-9.-]+(:\d+)?$/i.test(host) && path.startsWith('/') ? `https://${host}${path}` : null;
}

export function createApp(opts: {
  worker: WorkerLike;
  env: Record<string, unknown>;
  protocol: 'http' | 'https';
  logRequests?: boolean;
  /** Named on /__health, so a deploy can see which code is live. */
  build?: string;
  /** More facts for /__health's headers. */
  health?: () => Record<string, string>;
}): App {
  const pending = new Set<Promise<unknown>>();
  const ctx: ExecCtx = {
    waitUntil(promise) {
      const p = Promise.resolve(promise)
        .catch((e) => console.error('[waitUntil]', e))
        .finally(() => pending.delete(p));
      pending.add(p);
    },
  };

  const server = createServer(async (req, res) => {
    const started = Date.now();
    if (req.url === '/__health') {
      res.writeHead(200, { 'content-type': 'text/plain', 'cache-control': 'no-store', ...(opts.build ? { 'x-vinax-build': opts.build } : {}), ...opts.health?.() });
      res.end('ok');
      return;
    }
    const secure = opts.protocol === 'https' ? secureAddress(req) : null;
    if (secure) {
      res.writeHead(301, { location: secure });
      res.end();
      return;
    }
    const abort = new AbortController();
    res.on('close', () => {
      if (!res.writableFinished) abort.abort();
    });
    let response: Response;
    let origin: string | null = null;
    try {
      const request = toWebRequest(req, { protocol: opts.protocol, signal: abort.signal });
      origin = request.headers.get('origin');
      // The app calls the API host cross-origin (server/cors.ts).
      response = preflight(request) ?? (await opts.worker.fetch(request, opts.env, ctx));
    } catch (e) {
      console.error(`[error] ${req.method} ${req.url}`, e);
      response = new Response('Internal Server Error', { status: 500, headers: { 'content-type': 'text/plain', 'cache-control': 'no-store' } });
    }
    try {
      await sendWebResponse(res, response, (req.method ?? 'GET').toUpperCase(), corsAdditions(origin, response.headers));
    } catch (e) {
      console.error(`[error] sending ${req.method} ${req.url}`, e);
      if (!res.headersSent) {
        res.writeHead(500);
        res.end();
      } else res.destroy();
    }
    if (opts.logRequests) console.log(`${req.method} ${req.url} ${response.status} ${Date.now() - started}ms`);
  });
  // No request timeout of its own: Cloudflare's limits sit in front.
  server.requestTimeout = 0;
  server.headersTimeout = 60_000;
  server.keepAliveTimeout = 65_000;

  return {
    server,
    ctx,
    async drain(ms) {
      if (!pending.size) return;
      await Promise.race([Promise.allSettled([...pending]), new Promise((r) => setTimeout(r, ms))]);
    },
  };
}

const FIVE_MIN = 5 * 60_000;

/**
 * The Cron Trigger ("*\/5 * * * *"): fire `scheduled` on every 5-minute
 * boundary, with that boundary as scheduledTime, as Cloudflare does.
 * Answers a stop function.
 */
export function startCron(worker: WorkerLike, env: Record<string, unknown>, ctx: ExecCtx, now: () => number = Date.now): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  const schedule = (): void => {
    if (stopped) return;
    const t = now();
    const next = Math.floor(t / FIVE_MIN) * FIVE_MIN + FIVE_MIN;
    timer = setTimeout(() => {
      try {
        const r = worker.scheduled?.({ scheduledTime: next }, env, ctx);
        if (r) ctx.waitUntil(r);
      } catch (e) {
        console.error('[cron]', e);
      }
      schedule();
    }, next - t);
  };
  schedule();
  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
  };
}
