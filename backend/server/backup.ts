/**
 * A copy of the files that exist only on this server, kept somewhere else:
 * the activity archive (every *.db in the data folder) and the small stores
 * (kv-*.json). Room photos are not copied: they are promised to be gone when
 * their room ends. The website and the pages it made are built again from the
 * repository and the catalogue.
 *
 * Where: a private bucket (`server-backups`) beside the main database, another
 * company's machines than this server's. One folder per copy:
 *
 *   2026-12-29T20-30-05Z/archive.db.gz.000 …001   a database as it stood at one moment, packed, in parts
 *   2026-12-29T20-30-05Z/manifest.json            written last: a folder without it is not a copy
 *
 * The newest KEEP copies stay, fewer when they would pass TOTAL_MAX (the free
 * plan holds 1 GB). A copy is only counted once every part is stored; anything
 * that goes wrong throws, and the job that ran it (server-backup) fails, which
 * Smart Alerts reports. backend/scripts/backup-restore.mjs brings one back.
 */
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdtemp, readdir, rm, stat, statfs } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { createGzip } from 'node:zlib';

export const BUCKET = 'server-backups';
const KEEP = 3;
const PART_BYTES = 16 * 1024 * 1024;
const TOTAL_MAX = 800 * 1024 * 1024;
const STAMP = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z$/;

export interface Manifest { at: string; build: string; files: Array<{ name: string; bytes: number; sha256: string; packed: number; parts: number }> }
export interface BackupOptions { dataDir: string; url: string; key: string; build?: string; now?: () => number; fetch?: typeof fetch; partBytes?: number; totalMax?: number }

export function storage(o: Pick<BackupOptions, 'url' | 'key' | 'fetch'>) {
  const base = `${o.url.trim().replace(/\/+$/, '')}/storage/v1`;
  const send = o.fetch ?? fetch;
  const call = async (method: string, path: string, body?: BodyInit, type = 'application/json'): Promise<Response> => {
    const res = await send(`${base}${path}`, { method, headers: { apikey: o.key.trim(), authorization: `Bearer ${o.key.trim()}`, ...(body !== undefined ? { 'content-type': type } : {}) }, body, signal: AbortSignal.timeout(120_000) });
    if (!res.ok) throw new Error(`storage ${method} ${path.split('?')[0].slice(0, 60)}: ${res.status} ${(await res.text().catch(() => '')).slice(0, 120)}`);
    return res;
  };
  const list = async (prefix: string): Promise<Array<{ name: string; bytes: number }>> => {
    const rows = (await (await call('POST', `/object/list/${BUCKET}`, JSON.stringify({ prefix, limit: 1000 }))).json()) as Array<{ name: string; metadata?: { size?: number } | null }>;
    return rows.map((r) => ({ name: r.name, bytes: Number(r.metadata?.size) || 0 }));
  };
  return {
    /** The private bucket, made the first time. */
    async bucket(): Promise<void> {
      await call('GET', `/bucket/${BUCKET}`).catch(() => call('POST', '/bucket', JSON.stringify({ id: BUCKET, name: BUCKET, public: false })));
    },
    put: (path: string, bytes: Uint8Array | string) => call('POST', `/object/${BUCKET}/${path}`, bytes as BodyInit, typeof bytes === 'string' ? 'application/json' : 'application/octet-stream'),
    get: (path: string) => call('GET', `/object/${BUCKET}/${path}`),
    /** Every copy, oldest first, with its size and whether it is whole. */
    async copies(): Promise<Array<{ name: string; bytes: number; whole: boolean; files: string[] }>> {
      const out = [];
      for (const { name } of (await list('')).filter((x) => STAMP.test(x.name)).sort((a, b) => a.name.localeCompare(b.name))) {
        const files = await list(name);
        out.push({ name, bytes: files.reduce((n, f) => n + f.bytes, 0), whole: files.some((f) => f.name === 'manifest.json'), files: files.map((f) => `${name}/${f.name}`) });
      }
      return out;
    },
    async remove(files: string[]): Promise<void> {
      if (files.length) await call('DELETE', `/object/${BUCKET}`, JSON.stringify({ prefixes: files }));
    },
  };
}

/** A database as it stands at one moment, in a process of its own: copying a large one would hold up every request here. */
async function snapshot(from: string, to: string): Promise<void> {
  const script = "const{DatabaseSync}=require('node:sqlite');const d=new DatabaseSync(process.argv[1],{readOnly:true});d.exec('PRAGMA busy_timeout=20000');d.prepare('VACUUM INTO ?').run(process.argv[2]);d.close()";
  await promisify(execFile)(process.execPath, ['--no-warnings', '-e', script, from, to], { timeout: 15 * 60_000 });
}

export async function backUp(o: BackupOptions): Promise<Record<string, unknown>> {
  const store = storage(o);
  const totalMax = o.totalMax ?? TOTAL_MAX;
  const names = (await readdir(o.dataDir)).filter((n) => /^[\w.-]+\.db$/.test(n) || /^kv-[\w-]+\.json$/.test(n)).sort();
  if (!names.length) throw new Error('nothing to copy: the data folder has no files');
  let largest = 0;
  for (const n of names) largest = Math.max(largest, (await stat(join(o.dataDir, n))).size);
  const disk = await statfs(o.dataDir);
  if (disk.bavail * disk.bsize < largest * 1.2) throw new Error('not enough free space on the server to copy its largest file');

  await store.bucket();
  let copies = await store.copies();
  // What an earlier run left half done.
  for (const c of copies.filter((x) => !x.whole)) await store.remove(c.files);
  copies = copies.filter((x) => x.whole);
  const stored = (): number => copies.reduce((n, c) => n + c.bytes, 0);
  const dropOldest = async (): Promise<void> => { const c = copies.shift(); if (c) await store.remove(c.files); };

  const stamp = new Date((o.now ?? Date.now)()).toISOString().replace(/\.\d+Z$/, 'Z').replace(/:/g, '-');
  const manifest: Manifest = { at: stamp, build: o.build ?? '', files: [] };
  const sent: string[] = [];
  const partBytes = o.partBytes ?? PART_BYTES;
  let total = 0;
  const work = await mkdtemp(join(o.dataDir, 'backup-'));
  try {
    for (const name of names) {
      let path = join(o.dataDir, name);
      if (name.endsWith('.db')) {
        path = join(work, name);
        await snapshot(join(o.dataDir, name), path);
      }
      const hash = createHash('sha256');
      let bytes = 0, packed = 0, parts = 0, held: Buffer[] = [], size = 0;
      const flush = async (): Promise<void> => {
        const part = Buffer.concat(held);
        held = [];
        size = 0;
        total += part.length;
        // Room is made from the oldest copy, but the newest one stays until this one is whole.
        while (copies.length > 1 && stored() + total > totalMax) await dropOldest();
        if (stored() + total > totalMax) throw new Error(`the copy is too large for the storage (${Math.round(total / 1_048_576)} MB so far beside ${Math.round(stored() / 1_048_576)} MB)`);
        const at = `${stamp}/${name}.gz.${String(parts).padStart(3, '0')}`;
        sent.push(at);
        await store.put(at, part);
        packed += part.length;
        parts += 1;
      };
      const file = createReadStream(path);
      file.on('data', (d) => { hash.update(d); bytes += d.length; });
      const zipped = file.pipe(createGzip({ level: 6 }));
      file.on('error', (e) => zipped.destroy(e));
      for await (const d of zipped) {
        held.push(d as Buffer);
        size += (d as Buffer).length;
        if (size >= partBytes) await flush();
      }
      if (size || !parts) await flush();
      manifest.files.push({ name, bytes, sha256: hash.digest('hex'), packed, parts });
      if (path.startsWith(work)) await rm(path, { force: true });
    }
    await store.put(`${stamp}/manifest.json`, JSON.stringify(manifest));
  } catch (e) {
    await store.remove(sent).catch(() => undefined);
    throw e;
  } finally {
    await rm(work, { recursive: true, force: true });
  }
  while (copies.length >= KEEP) await dropOldest();
  return { copy: stamp, files: manifest.files.length, bytes: manifest.files.reduce((n, f) => n + f.bytes, 0), storedBytes: total, copies: copies.length + 1 };
}
