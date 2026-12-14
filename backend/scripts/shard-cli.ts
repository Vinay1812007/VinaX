/**
 * Runs on the API server (shards-setup.sh sends it there, bundled): copies a
 * group to its new database and compares both sides, with the server's own
 * code and settings. Prints counts only. Exit code 0 only when both match.
 *
 *   node - <copy|check> <blobs|ai> <env file>
 */
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { moveGroup, sameOnBothSides, verifyGroup, isGroup, copyRefusal } from '../worker/functions/_lib/shards/backfill';

const [what, group, file] = process.argv.slice(-3);
const env = parseEnv(readFileSync(file, 'utf8')) as Record<string, string>;

async function main(): Promise<number> {
  if (!isGroup(group) || (what !== 'copy' && what !== 'check')) throw new Error('say copy or check, then blobs or ai');
  const refusal = copyRefusal(env, group);
  if (refusal) throw new Error(refusal);
  const r = what === 'copy' ? await moveGroup(env, group, (l) => console.log(l)) : await verifyGroup(env, group).then((tables) => ({ tables, match: tables.every(sameOnBothSides), error: undefined }));
  for (const t of r.tables) console.log(`${sameOnBothSides(t) ? 'same  ' : 'DIFFER'}  ${t.table}: Supabase ${t.old ?? '?'}, new ${t.new ?? '?'}${t.differ?.length ? ` (${t.differ.length} with another version)` : ''}`);
  if (r.error) console.error(r.error);
  return r.match ? 0 : 1;
}
main().then((code) => process.exit(code), (e: unknown) => { console.error(e instanceof Error ? e.message : String(e)); process.exit(1); });
