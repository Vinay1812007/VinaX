/**
 * The load balancer: with VINAX_WORKERS=2 or more, this process answers no
 * requests itself. It hands each new connection to the next of its server
 * processes in turn (node:cluster, round robin), starts a new one when one
 * dies, and holds what they must agree on:
 *
 *   - the rate limiters, so a limit stays one limit however many processes;
 *   - the small file stores (HANDOFF, AREAS), so one process writes each file.
 *
 * The processes reach those by message (remoteBindings) with the same calls,
 * so nothing in worker/functions knows the difference. The first process also
 * runs the scheduled jobs and the background queue (main.ts).
 */
import cluster, { type Worker } from 'node:cluster';

/** Name → object with async methods (server/app.ts sharedBindings). */
export type Bindings = Record<string, object>;

interface Ask { ask: number; name: string; method: string; args: unknown[] }
interface Answer { answer: number; value?: unknown; error?: string }
interface Tell { changed: string }

/** Only these calls cross over. */
const METHODS: ReadonlySet<string> = new Set(['get', 'put', 'delete', 'limit']);
const ANSWER_MS = 3_000;
/** A process that dies this soon after its start was never well. */
const SHORT_LIFE_MS = 5_000;

const isAsk = (m: unknown): m is Ask => typeof (m as Ask | null)?.ask === 'number';
const isAnswer = (m: unknown): m is Answer => typeof (m as Answer | null)?.answer === 'number';
const isTell = (m: unknown): m is Tell => typeof (m as Tell | null)?.changed === 'string';

/** Do one call for a server process. Exported for the tests. */
export async function answerFor(shared: Bindings, m: Ask): Promise<Answer> {
  try {
    const target = Object.keys(shared).includes(m.name) ? (shared[m.name] as Record<string, unknown>) : null;
    const fn = METHODS.has(m.method) ? target?.[m.method] : undefined;
    if (typeof fn !== 'function') throw new Error(`no ${m.name}.${m.method}`);
    return { answer: m.ask, value: await fn.apply(target, m.args) };
  } catch (e) {
    return { answer: m.ask, error: e instanceof Error ? e.message : String(e) };
  }
}

/** Run the balancer. `workers` server processes, each told its number in VINAX_WORKER. */
export function startBalancer(o: { workers: number; shared: Bindings }): void {
  let stopping = false;
  let shortLives = 0;
  // Windows leaves the choice to the system by default; everywhere it is one after the other.
  cluster.schedulingPolicy = cluster.SCHED_RR;

  const start = (index: number): void => {
    const born = Date.now();
    const w = cluster.fork({ VINAX_WORKER: String(index) });
    w.on('message', (m: unknown) => {
      if (isAsk(m)) void answerFor(o.shared, m).then((a) => { if (w.isConnected()) w.send(a); });
      else if (isTell(m)) for (const other of Object.values(cluster.workers ?? {})) if (other && other !== w && other.isConnected()) other.send(m);
    });
    w.on('exit', (code, signal) => {
      if (stopping) {
        if (!Object.keys(cluster.workers ?? {}).length) process.exit(0);
        return;
      }
      shortLives = Date.now() - born < SHORT_LIFE_MS ? shortLives + 1 : 0;
      console.error(`[balancer] server ${index} stopped (${signal ?? code})`);
      // Code that cannot start: stop altogether, so systemd and the deploy see it.
      if (shortLives >= o.workers * 3) {
        console.error('[balancer] the server does not stay up; giving up');
        process.exit(1);
      }
      setTimeout(() => { if (!stopping) start(index); }, 500);
    });
  };
  for (let i = 0; i < o.workers; i += 1) start(i);

  const stop = (signal: 'SIGTERM' | 'SIGINT'): void => {
    if (stopping) return;
    stopping = true;
    const left = Object.values(cluster.workers ?? {}).filter((w): w is Worker => !!w);
    if (!left.length) process.exit(0);
    for (const w of left) w.process.kill(signal);
    // The servers finish their open replies within 10 s (main.ts).
    setTimeout(() => process.exit(0), 12_000).unref();
  };
  process.on('SIGTERM', () => stop('SIGTERM'));
  process.on('SIGINT', () => stop('SIGINT'));
}

type Channel = Pick<NodeJS.Process, 'on'> & { send?(m: unknown): unknown };

/** In a server process: the balancer's bindings, called by message. */
export function remoteBindings(names: string[], channel: Channel = process as unknown as Channel): Bindings {
  let last = 0;
  const open = new Map<number, { resolve(v: unknown): void; reject(e: Error): void; timer: ReturnType<typeof setTimeout> }>();
  channel.on('message', (m: unknown) => {
    if (!isAnswer(m)) return;
    const w = open.get(m.answer);
    if (!w) return;
    open.delete(m.answer);
    clearTimeout(w.timer);
    if (m.error !== undefined) w.reject(new Error(m.error));
    else w.resolve(m.value);
  });
  const ask = (name: string, method: string, args: unknown[]): Promise<unknown> =>
    new Promise((resolve, reject) => {
      const id = (last += 1);
      const timer = setTimeout(() => {
        open.delete(id);
        reject(new Error(`the balancer did not answer ${name}.${method}`));
      }, ANSWER_MS);
      open.set(id, { resolve, reject, timer });
      channel.send?.({ ask: id, name, method, args } satisfies Ask);
    });
  return Object.fromEntries(names.map((name) => [name, Object.fromEntries([...METHODS].map((method) => [method, (...args: unknown[]) => ask(name, method, args)]))]));
}

/** Something every process remembers has changed (the published settings): the others forget their copy. */
export function tellOthers(what: string): void {
  if (cluster.isWorker && process.connected) process.send?.({ changed: what } satisfies Tell);
}

export function onChanged(what: string, forget: () => void): void {
  process.on('message', (m: unknown) => {
    if (isTell(m) && m.changed === what) forget();
  });
}
