/**
 * The photos people send in a Listen Together room, as files in the server's
 * data folder: `rooms/<code>/<id>.jpg`. They live exactly as long as the room:
 * ending it deletes its folder at once, and the sweep (housekeeping, hourly,
 * and every start) deletes the folder of any room that no longer exists and
 * any photo older than a day. Nothing else keeps a copy: no database, no
 * backup, no cache (the answers say no-store). The one exception is a photo
 * somebody reported: a second store like this one (`reported/`) keeps its copy
 * until an admin has closed the report, at most 7 days.
 */
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { RoomPhotos } from '../worker/functions/_lib/roomPhotos';

const CODE = /^[A-Z0-9]{4,8}$/;
const ID = /^[0-9a-f]{24}$/;
const MAX_AGE_MS = 24 * 3_600_000;
/** All rooms together: a small server's disk is never filled by pictures. */
const MAX_TOTAL_BYTES = 500 * 1024 * 1024;

export function fileRoomPhotos(dir: string, now: () => number = Date.now, maxTotal = MAX_TOTAL_BYTES, maxAge = MAX_AGE_MS): RoomPhotos {
  const folder = (code: string): string => join(dir, code);
  let total: number | null = null;
  const list = (path: string): Promise<string[]> => readdir(path).catch(() => []);
  const measure = async (): Promise<number> => {
    let sum = 0;
    for (const code of await list(dir)) for (const f of await list(folder(code))) sum += (await stat(join(folder(code), f)).catch(() => null))?.size ?? 0;
    return sum;
  };
  return {
    async put(code, id, bytes) {
      if (!CODE.test(code) || !ID.test(id)) return false;
      total ??= await measure();
      if (total + bytes.byteLength > maxTotal) return false;
      await mkdir(folder(code), { recursive: true });
      await writeFile(join(folder(code), `${id}.jpg`), bytes, { mode: 0o600 });
      total += bytes.byteLength;
      return true;
    },
    async get(code, id) {
      if (!CODE.test(code) || !ID.test(id)) return null;
      return readFile(join(folder(code), `${id}.jpg`)).then((b) => new Uint8Array(b), () => null);
    },
    async remove(code, id) {
      if (!CODE.test(code) || !ID.test(id)) return;
      await rm(join(folder(code), `${id}.jpg`), { force: true });
      total = null;
    },
    async end(code) {
      if (!CODE.test(code)) return;
      await rm(folder(code), { recursive: true, force: true });
      total = null;
    },
    async codes() {
      return (await list(dir)).filter((c) => CODE.test(c));
    },
    async sweep(live) {
      let gone = 0;
      for (const code of await list(dir)) {
        if (!CODE.test(code)) continue;
        if (!live.has(code)) {
          gone += (await list(folder(code))).length;
          await rm(folder(code), { recursive: true, force: true });
          continue;
        }
        for (const f of await list(folder(code))) {
          const s = await stat(join(folder(code), f)).catch(() => null);
          if (s && now() - s.mtimeMs > maxAge) {
            await rm(join(folder(code), f), { force: true });
            gone += 1;
          }
        }
      }
      total = null;
      return gone;
    },
  };
}
