/**
 * Entry of the Node build (server/dist/vinax-api.mjs, made by build.mjs):
 * the same API as the Cloudflare Worker, on one server, with no daily
 * request limit. README.md (Operations), "Running the API on a server".
 *
 *   node vinax-api.mjs        reads ./.env (or VINAX_ENV_FILE)
 *
 * With VINAX_WORKERS=2 or more this file runs once as the load balancer and
 * once per server process (balancer.ts).
 */
import cluster from 'node:cluster';
import { resolve } from 'node:path';
import worker from '../worker/index';
import { buildEnv, createApp, SHARED_NAMES, sharedBindings, startCron, type WorkerLike } from './app';
import { backUp } from './backup';
import { onChanged, remoteBindings, startBalancer, tellOthers } from './balancer';
import { serverCache } from './cache';
import { readEnvFile, serverSettings } from './env';
import { localSqlite } from './localSqlite';
import { createLivePages } from './livePages';
import { sqliteQueue } from './queue';
import { createSite } from './site';
import { robotsTxt } from '../worker/functions/_lib/robots';
import { runQueued } from '../worker/functions/_lib/queue';
import { readSettings, resetSettingsMemo } from '../worker/functions/_lib/settings';
import { useLocalSqlite } from '../worker/functions/_lib/shards/sqlite';

declare const __VINAX_VARS__: Record<string, string>;
declare const __VINAX_BUILD__: string;

const envPath = resolve(process.env.VINAX_ENV_FILE ?? '.env');
const fileEnv = readEnvFile(envPath);
const settings = serverSettings(fileEnv, process.env);

// [vars] from wrangler.toml, then the env file over them. Only the server's
// own settings come from the process environment; the rest of it (PATH,
// HOME, …) never reaches the handlers.
const values: Record<string, string> = { ...__VINAX_VARS__, ...fileEnv };
const dataDir = resolve(settings.dataDir);

process.on('unhandledRejection', (e) => console.error('[unhandledRejection]', e));
process.on('uncaughtException', (e) => console.error('[uncaughtException]', e));

function serve(): void {
  const env = buildEnv(values, dataDir, cluster.isWorker ? remoteBindings(SHARED_NAMES) : sharedBindings(dataDir));
  // The first process (or the only one) also runs the jobs and the queue.
  const number = Number(process.env.VINAX_WORKER ?? 0);
  const leads = number === 0;
  const cache = serverCache(values.REDIS_URL);
  env.CACHE = cache;
  const queue = sqliteQueue(resolve(dataDir, 'queue.sqlite'), (kind, payload) => runQueued(env, kind, payload));
  env.QUEUE = queue;
  if (leads) queue.start();
  env.TELL_OTHERS = tellOthers;
  onChanged('settings', resetSettingsMemo);
  const files = localSqlite(dataDir);
  useLocalSqlite(files);
  // The server-backup job (worker/functions/_lib/jobs.ts) runs this; without a database there is nowhere to copy to.
  if (values.SUPABASE_URL && values.SUPABASE_SERVICE_ROLE_KEY) env.BACKUP = () => backUp({ dataDir, url: values.SUPABASE_URL, key: values.SUPABASE_SERVICE_ROLE_KEY, build: __VINAX_BUILD__ });
  // Always the server's own files, and 503 without a build: ASSETS_HOST names this very server.
  const pages = createLivePages({ dataDir });
  env.SITE = createSite(settings.siteDir ? resolve(settings.siteDir) : resolve(dataDir, 'no-website'), Date.now, {
    pages,
    robots: async () => {
      const r = await readSettings(env);
      return r.ok ? robotsTxt(r.rows.find((x) => x.key === 'robots')?.value ?? null) : null;
    },
  });
  const app = createApp({ worker: worker as unknown as WorkerLike, env, protocol: settings.protocol, logRequests: settings.logRequests, build: __VINAX_BUILD__, health: () => ({ 'x-vinax-cache': cache.kind(), 'x-vinax-server': `${number + 1}/${settings.workers}` }) });
  const stopCron = settings.cron && leads ? startCron(worker as unknown as WorkerLike, env, app.ctx) : () => undefined;

  app.server.listen(settings.port, settings.host, () => {
    const missing = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'].filter((k) => !values[k]);
    console.log(
      `vinax-api ${__VINAX_BUILD__}${cluster.isWorker ? ` (server ${number + 1} of ${settings.workers})` : ''} on http://${settings.host}:${settings.port}` +
        ` (env file ${envPath}${Object.keys(fileEnv).length ? '' : ': not found or empty'};` +
        ` cron ${settings.cron && leads ? 'on' : 'off'}; website ${settings.siteDir || 'not set'})`,
    );
    if (missing.length) console.warn(`[warn] not set: ${missing.join(', ')}; database routes answer "not configured"`);
  });

  let stopping = false;
  const stop = (signal: string): void => {
    if (stopping) return;
    stopping = true;
    console.log(`${signal}: stopping`);
    stopCron();
    app.server.close();
    app.server.closeIdleConnections();
    // Give open replies and waitUntil work up to 10 s, then go.
    const hard = setTimeout(() => process.exit(0), 10_000);
    hard.unref();
    void app.drain(9_000).then(async () => {
      app.server.closeAllConnections();
      await Promise.race([queue.close(), new Promise((r) => setTimeout(r, 500))]);
      cache.close();
      files.close();
      pages.close();
      process.exit(0);
    });
  };
  process.on('SIGTERM', () => stop('SIGTERM'));
  process.on('SIGINT', () => stop('SIGINT'));
}

// One process holds what must not exist twice; the servers ask it (balancer.ts).
if (cluster.isPrimary && settings.workers > 1) startBalancer({ workers: settings.workers, shared: sharedBindings(dataDir) });
else serve();
