#!/usr/bin/env node
/**
 * VinaX server · bring back a daily copy of the server's own files
 *
 *   SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… node backup-restore.mjs            list the copies
 *   SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… node backup-restore.mjs <copy> <folder>
 *
 * On the server the two values are in the env file: run it with
 * `sudo -u vinax node --env-file=/etc/vinax-api/env backup-restore.mjs`.
 *
 * Writes the copy's files into <folder> (made if missing; a file already there
 * is never replaced) and checks each against the checksum taken when it was
 * copied. It does not touch the running server: stop it, move the files into
 * its data folder, start it (README, "Operations").
 */
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

const { SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: key } = process.env;
const [copy, folder] = process.argv.slice(2);
if (!url || !key || (copy && !folder)) {
  console.error('usage: node backup-restore.mjs [<copy> <folder>]   (SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set)');
  process.exit(2);
}
const base = `${url.trim().replace(/\/+$/, '')}/storage/v1`;
const headers = { apikey: key.trim(), authorization: `Bearer ${key.trim()}` };
const get = async (path) => {
  const r = await fetch(`${base}/object/server-backups/${path}`, { headers });
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
};
const list = async (prefix) => {
  const r = await fetch(`${base}/object/list/server-backups`, { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify({ prefix, limit: 1000 }) });
  if (!r.ok) throw new Error(`list: ${r.status} ${await r.text()}`);
  return r.json();
};

if (!copy) {
  for (const { name } of (await list('')).sort((a, b) => a.name.localeCompare(b.name))) {
    const m = await get(`${name}/manifest.json`).then((b) => JSON.parse(b), () => null);
    console.log(m ? `${name}  ${m.files.map((f) => `${f.name} (${(f.bytes / 1048576).toFixed(1)} MB)`).join(', ')}` : `${name}  not finished`);
  }
  process.exit(0);
}
const manifest = JSON.parse(await get(`${copy}/manifest.json`));
await mkdir(folder, { recursive: true });
for (const f of manifest.files) {
  const to = join(folder, f.name);
  if (existsSync(to)) throw new Error(`${to} is already there: choose an empty folder`);
  const parts = [];
  for (let i = 0; i < f.parts; i += 1) parts.push(await get(`${copy}/${f.name}.gz.${String(i).padStart(3, '0')}`));
  const bytes = gunzipSync(Buffer.concat(parts));
  if (createHash('sha256').update(bytes).digest('hex') !== f.sha256) throw new Error(`${f.name}: the checksum does not match`);
  await writeFile(to, bytes, { mode: 0o600 });
  console.log(`${to}  ${bytes.length} bytes, checked`);
}
