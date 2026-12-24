/**
 * SQLite databases kept on this server (SHARD_MAP kind "sqlite"), in the data
 * folder: the event archive since 2026-12-24, on Cloudflare D1 before.
 *
 * A file that is not there is an error, never a new empty database: the
 * archive job deletes a day from Supabase once the archive holds it, so an
 * archive that lost its file must stop the job, not start over. A new file is
 * made by hand from supabase/shards/*.sqlite.sql (README, "Databases").
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { LocalSqlite } from '../worker/functions/_lib/shards/sqlite';

export function localSqlite(dataDir: string): LocalSqlite & { close(): void } {
  const open = new Map<string, DatabaseSync>();
  const database = (file: string): DatabaseSync => {
    const path = join(dataDir, file);
    if (!existsSync(path)) {
      open.get(file)?.close();
      open.delete(file);
      throw new Error(`no database file ${file} on this server`);
    }
    let d = open.get(file);
    if (!d) {
      d = new DatabaseSync(path);
      // FULL: a day leaves Supabase right after this file says it has it.
      d.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA busy_timeout = 5000');
      open.set(file, d);
    }
    return d;
  };
  return {
    run(file, stmts) {
      const d = database(file);
      d.exec('BEGIN IMMEDIATE');
      try {
        const results = stmts.map((s) => {
          const st = d.prepare(s.sql);
          const args = s.args.map((a) => (typeof a === 'boolean' ? (a ? 1 : 0) : a ?? null)) as Array<string | number | null>;
          if (st.columns().length) return { rows: st.all(...args) as Record<string, unknown>[], changes: 0 };
          return { rows: [], changes: Number(st.run(...args).changes) };
        });
        d.exec('COMMIT');
        return results;
      } catch (e) {
        if (d.isTransaction) d.exec('ROLLBACK');
        throw e;
      }
    },
    bytes(file) {
      const r = database(file).prepare('SELECT page_count * page_size AS bytes FROM pragma_page_count(), pragma_page_size()').get() as { bytes: number };
      return Number(r.bytes);
    },
    close() {
      for (const d of open.values()) d.close();
      open.clear();
    },
  };
}
