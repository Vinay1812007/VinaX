import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { promisify } from 'node:util';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { backUp, BUCKET, type Manifest } from './backup';

let dir = '';
const files = new Map<string, Uint8Array>();
let broken: RegExp | null = null;
/** The storage service, as much of it as a backup uses. */
const store = (async (input: string | URL | Request, init: RequestInit = {}) => {
  const path = new URL(String(input)).pathname.replace('/storage/v1', '');
  const method = init.method ?? 'GET';
  const at = path.replace(`/object/${BUCKET}/`, '');
  if (broken?.test(path)) return new Response('no', { status: 500 });
  if (path === `/bucket/${BUCKET}`) return new Response('{}', { status: files.size ? 200 : 404 });
  if (path === '/bucket') return new Response('{}');
  if (path === `/object/list/${BUCKET}`) {
    const { prefix } = JSON.parse(String(init.body)) as { prefix: string };
    const rows = prefix ? [...files].filter(([k]) => k.startsWith(`${prefix}/`)).map(([k, v]) => ({ name: k.slice(prefix.length + 1), metadata: { size: v.length } })) : [...new Set([...files.keys()].map((k) => k.split('/')[0]))].map((name) => ({ name }));
    return Response.json(rows);
  }
  if (method === 'DELETE') { for (const p of (JSON.parse(String(init.body)) as { prefixes: string[] }).prefixes) files.delete(p); return new Response('[]'); }
  if (method === 'POST') { files.set(at, typeof init.body === 'string' ? new TextEncoder().encode(init.body) : new Uint8Array(init.body as Uint8Array)); return new Response('{}'); }
  return files.has(at) ? new Response(files.get(at) as unknown as BodyInit) : new Response('', { status: 404 });
}) as typeof fetch;
const copies = () => [...new Set([...files.keys()].map((k) => k.split('/')[0]))].sort();
const run = (hour: number, over = {}) => backUp({ dataDir: dir, url: 'https://db.test', key: 'k', fetch: store, now: () => Date.UTC(2026, 11, 29, hour), partBytes: 4096, ...over });

beforeEach(async () => {
  files.clear();
  broken = null;
  dir = await mkdtemp(join(tmpdir(), 'vx-backup-'));
  const d = new DatabaseSync(join(dir, 'archive.db'));
  d.exec('PRAGMA journal_mode = WAL; CREATE TABLE t (id INTEGER PRIMARY KEY, x TEXT)');
  const put = d.prepare('INSERT INTO t (x) VALUES (?)');
  for (let i = 0; i < 4000; i += 1) put.run(crypto.randomUUID().repeat(4));
  d.close();
  await writeFile(join(dir, 'kv-areas.json'), '{"a":{"v":"1"}}');
  await writeFile(join(dir, 'pages.txt'), 'not copied');
});
afterEach(() => rm(dir, { recursive: true, force: true }));

describe('the daily copy of the server’s files', () => {
  it('stores each database and small store in parts, and leaves nothing behind on the server', async () => {
    const r = await run(1);
    const m = JSON.parse(new TextDecoder().decode(files.get('2026-12-29T01-00-00Z/manifest.json'))) as Manifest;
    expect(m.files.map((f) => f.name)).toEqual(['archive.db', 'kv-areas.json']);
    expect(m.files[0].parts).toBeGreaterThan(1);
    expect(r).toMatchObject({ files: 2, copies: 1 });
    expect((await readdir(dir)).filter((n) => n.startsWith('backup-'))).toEqual([]);
  });

  it('keeps the newest three, and removes what an earlier run left half done', async () => {
    files.set('2026-12-28T00-00-00Z/archive.db.gz.000', new Uint8Array(5));
    for (const h of [1, 2, 3, 4]) await run(h);
    expect(copies()).toEqual(['2026-12-29T02-00-00Z', '2026-12-29T03-00-00Z', '2026-12-29T04-00-00Z']);
  });

  it('fails out loud, and keeps the last whole copy, when a part is refused or it would not fit', async () => {
    await run(1);
    broken = /02-00-00Z.*001$/;
    await expect(run(2)).rejects.toThrow(/storage POST/);
    broken = null;
    const one = [...files.values()].reduce((n, b) => n + b.length, 0);
    await expect(run(3, { totalMax: one * 1.5 })).rejects.toThrow(/too large/);
    expect(copies()).toEqual(['2026-12-29T01-00-00Z']);
  });

  it('comes back exactly as it was with the restore script', async () => {
    await run(1);
    const server = createServer(async (req, res) => {
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      const r = await store(`http://x${req.url}`, { method: req.method, ...(chunks.length ? { body: Buffer.concat(chunks).toString() } : {}) });
      res.writeHead(r.status).end(Buffer.from(await r.arrayBuffer()));
    });
    await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
    const env = { ...process.env, SUPABASE_URL: `http://127.0.0.1:${(server.address() as { port: number }).port}`, SUPABASE_SERVICE_ROLE_KEY: 'k' };
    const out = join(dir, 'back');
    const script = join(import.meta.dirname, '../scripts/backup-restore.mjs');
    try {
      expect((await promisify(execFile)(process.execPath, [script], { env })).stdout).toContain('2026-12-29T01-00-00Z  archive.db');
      await promisify(execFile)(process.execPath, [script, '2026-12-29T01-00-00Z', out], { env });
    } finally {
      server.close();
    }
    const d = new DatabaseSync(join(out, 'archive.db'));
    expect(d.prepare('SELECT count(*) AS n FROM t').get()).toEqual({ n: 4000 });
    d.close();
    expect(await readFile(join(out, 'kv-areas.json'), 'utf8')).toBe('{"a":{"v":"1"}}');
  });
});
