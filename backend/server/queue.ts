/**
 * The background queue (binding QUEUE; what goes in it: worker/functions/
 * _lib/queue.ts). One SQLite file in the data folder, so work survives a
 * restart, and every server process may add to it while one of them does it.
 *
 * Work is taken with a lease: if the process dies in the middle, it is free
 * again after LEASE_MS. A failed try waits 30 s, then twice as long each time
 * up to an hour; after MAX_TRIES (about 17 hours) it is given up and logged.
 *
 * The file is `queue.sqlite`, not `*.db`: it can hold email addresses for a
 * few hours, and the daily copy (backup.ts) takes only *.db files.
 */
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { JobQueue } from '../worker/functions/_lib/queue';

const EVERY_MS = 5_000;
const LEASE_MS = 2 * 60_000;
const BATCH = 10;
const MAX_TRIES = 24;
/** A long outage never fills the disk. */
const MAX_WAITING = 50_000;

/** Wait before try number `tries` + 1. */
export const waitAfter = (tries: number): number => Math.min(30_000 * 2 ** (tries - 1), 3_600_000);

export interface ServerQueue extends JobQueue {
  waiting(): number;
  /** Do everything that is due now; answers how much was finished. */
  runDue(): Promise<number>;
  /** Look for due work every few seconds (one process only). */
  start(): void;
  /** Wait for the work in hand, then close the file. */
  close(): Promise<void>;
}

/** `run` answers true when the work is finished, false (or throws) to have it tried again. */
export function sqliteQueue(path: string, run: (kind: string, payload: unknown) => Promise<boolean>, now: () => number = Date.now): ServerQueue {
  mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA busy_timeout = 3000; PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA secure_delete = ON;
    CREATE TABLE IF NOT EXISTS work (
      id INTEGER PRIMARY KEY, kind TEXT NOT NULL, payload TEXT NOT NULL,
      tries INTEGER NOT NULL DEFAULT 0, due INTEGER NOT NULL, added INTEGER NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS work_due ON work (due);`);
  const count = db.prepare('SELECT count(*) AS n FROM work');
  const insert = db.prepare('INSERT INTO work (kind, payload, due, added) VALUES (?, ?, ?, ?)');
  // Taking work moves its due time past the lease, so nobody else takes it meanwhile.
  const take = db.prepare('UPDATE work SET tries = tries + 1, due = ? WHERE id IN (SELECT id FROM work WHERE due <= ? ORDER BY due LIMIT ?) RETURNING id, kind, payload, tries');
  const done = db.prepare('DELETE FROM work WHERE id = ?');
  const again = db.prepare('UPDATE work SET due = ? WHERE id = ?');
  const waiting = (): number => Number((count.get() as { n: number }).n);

  let timer: ReturnType<typeof setInterval> | undefined;
  let running: Promise<number> | null = null;
  let closing = false;

  const attempt = async (w: { id: number; kind: string; payload: string; tries: number }): Promise<boolean> => {
    let ok = false;
    try {
      ok = await run(w.kind, JSON.parse(w.payload));
    } catch (e) {
      console.warn(`[queue] ${w.kind}: ${e instanceof Error ? e.message : String(e)}`);
    }
    if (ok || w.tries >= MAX_TRIES) {
      if (!ok) console.error(`[queue] ${w.kind} given up after ${w.tries} tries`);
      done.run(w.id);
    } else again.run(now() + waitAfter(w.tries), w.id);
    return ok;
  };
  const drain = async (): Promise<number> => {
    let finished = 0;
    while (!closing) {
      const work = take.all(now() + LEASE_MS, now(), BATCH) as Array<{ id: number; kind: string; payload: string; tries: number }>;
      if (!work.length) break;
      finished += (await Promise.all(work.map(attempt))).filter(Boolean).length;
    }
    return finished;
  };
  const runDue = (): Promise<number> => (running ??= drain().finally(() => { running = null; }));

  return {
    add(kind, payload) {
      try {
        if (waiting() >= MAX_WAITING) throw new Error('the queue is full');
        // The first try has just failed, so the next one waits too.
        insert.run(kind, JSON.stringify(payload), now() + waitAfter(1), now());
      } catch (e) {
        console.error(`[queue] ${kind} not kept: ${e instanceof Error ? e.message : String(e)}`);
      }
    },
    waiting,
    runDue,
    start() {
      timer ??= setInterval(() => void runDue().catch((e) => console.error('[queue]', e)), EVERY_MS);
    },
    async close() {
      closing = true;
      clearInterval(timer);
      await running?.catch(() => undefined);
      db.close();
    },
  };
}
