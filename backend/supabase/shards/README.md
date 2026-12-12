# Database shards: more free databases, one app

VinaX's tables are spread over several free databases so no single free plan runs out. The app doesn't know which database holds a table. Every query still goes through `db.ts`, and `SHARD_MAP` sends it to the right one.

| Group | Tables | Where | Why it can move |
|---|---|---|---|
| **core** | accounts, listeners, events, stats, rooms, settings… | Supabase (unchanged), plus Storage and Realtime | ~50 SQL functions join these tables, so they stay together |
| **ai** | the 11 `ai_*` tables and their 5 functions | **Neon** (Postgres), one database | nothing outside the group joins them |
| **blobs** | `account_backups`, `shared_playlists` | **Turso** and **D1**, each row on the shard its key hashes to | read and written by key only; the biggest tables by bytes |

Code: `backend/worker/functions/_lib/shards/` (`config.ts` for the map, `route.ts` for hashing and fan-out, `sqlite.ts` for PostgREST-on-SQLite, `backfill.ts` for moving data). Tests: `backend/worker/__tests__/shards.test.ts`.

## 1. Create the databases

**Neon (ai)**
1. Create a project and copy its connection string (`NEON_DATABASE_URL`).
2. Apply the schema: `psql "$NEON_DATABASE_URL" -v ON_ERROR_STOP=1 -f backend/supabase/shards/ai.sql`. The file is generated from `schema.sql`; after a schema change run `node backend/supabase/shards/build-ai.mjs`. A test fails when it is stale.
3. The app talks to it over PostgREST, the same setup the Aiven move used (`DB_REST_URL`). Run a PostgREST container on the Oracle VM:
   ```bash
   # once, on Neon: the role PostgREST logs in as
   psql "$NEON_DATABASE_URL" -c "create role authenticator login noinherit password '<pw>'; grant service_role to authenticator;"
   docker run -d --name neon-rest --restart unless-stopped -p 127.0.0.1:3001:3000 \
     -e PGRST_DB_URI='postgres://authenticator:<pw>@<neon-host>/neondb?sslmode=require' \
     -e PGRST_DB_SCHEMAS=public -e PGRST_DB_ANON_ROLE=anon \
     -e PGRST_JWT_SECRET='<32+ random chars>' postgrest/postgrest
   ```
   Then expose it through the API server's reverse proxy, for example `https://neon-rest.vinaxmusic.online`. The Cloudflare fallback Worker needs to reach it too.
4. Mint the key, a JWT with `role: service_role` signed with that secret:
   ```bash
   node -e 'const c=require("crypto"),b=o=>Buffer.from(JSON.stringify(o)).toString("base64url"),h=b({alg:"HS256",typ:"JWT"}),p=b({role:"service_role"});console.log(h+"."+p+"."+c.createHmac("sha256",process.argv[1]).update(h+"."+p).digest("base64url"))' '<the secret>'
   ```
   (Neon also has a "Data API" that speaks PostgREST. It works here only if it accepts a server-side key like this one; otherwise use the container.)

**Turso (blobs)**
`turso db create vinax-blobs`, then `turso db show vinax-blobs --url` and `turso db tokens create vinax-blobs`.
Apply the schema: `turso db shell vinax-blobs < backend/supabase/shards/blobs.sqlite.sql`.

**D1 through VinaX-DB (blobs)**
In the VinaX-DB repo, deploy the Worker (it has `POST /rest/v1/query` for this). Then:
`npx wrangler d1 execute vinax-db --remote --file <VinaX>/backend/supabase/shards/blobs.sqlite.sql`.
In the VinaX-DB dashboard → API settings, generate a **service_role** key for VinaX.
Every D1 call is one request to that Worker, and the free plan allows 100k a day. If blobs traffic gets near that, give Turso more slots (step 2).

## 2. The map

Set `SHARD_MAP` on the API server (`.env`) and as a secret on the fallback Worker. Keep the keys out of the JSON with `$NAME`:

```json
{"shards":{
   "neon": {"kind":"postgrest","url":"https://neon-rest.vinaxmusic.online","key":"$NEON_REST_KEY"},
   "turso":{"kind":"libsql",   "url":"libsql://vinax-blobs-<org>.turso.io", "key":"$TURSO_TOKEN"},
   "d1":   {"kind":"d1",       "url":"https://vinax-db-api.<you>.workers.dev","key":"$VINAX_DB_KEY"}},
 "groups":{
   "ai":   {"shards":["neon"],        "read":"old","dualWrite":true},
   "blobs":{"shards":["turso","d1"],  "read":"old","dualWrite":true}}}
```

- `read`: `"old"` means Supabase answers reads. `"new"` means the group's shards answer.
- `dualWrite`: every insert, update and delete goes to both sides. The reading side's answer is returned, and a failure on the other side is logged (`db.dualWrite`).
- A shard listed twice takes two hash slots, for example `["turso","turso","d1"]` puts about ⅔ of rows on Turso. **Don't change the slots of a group that reads "new"**: rows would be looked for on the wrong shard. Moving to a new slot list means copying again (step 3).
- A broken map fails closed. The ai and blobs tables answer `db_not_configured` and core keeps working. The console's env check lists `SHARD_MAP`.

## 3. Move a group (ai first, then blobs)

1. Create the schema on the new side (step 1).
2. Set the group to `read: "old", dualWrite: true` and restart the API. From now on every write lands on both sides.
3. Copy what was there before: `ADMIN_TOKEN=<owner password> backend/scripts/shard-move.sh ai`. It copies page by page, verifies the row counts, and for blobs compares every key's version, re-copying any that differ. It can be run again safely.
4. When the counts match, set `read: "new"` (keep `dualWrite: true`). Supabase still gets every write, so switching back to `"old"` is safe. Watch the app for a few days.
5. Set `dualWrite: false`. From here Supabase's copy goes stale, so don't set `read: "old"` again without repeating step 2 onwards.
6. A week later, free the space on Supabase: `truncate ai_messages, ai_conversations, …;` (or `truncate account_backups, shared_playlists;`). **Truncate, don't drop**: a few core functions (`user_profile`, `listener_profile`, `table_counts`, `delete_listener`) still name these tables. `db.ts` fills in the moved parts from the shards.

## What changes, and what doesn't

- Deleting an account (`DELETE accounts`, or `delete_listener`) deletes the account's rows on Neon, Turso and D1 itself (`cascadeAccounts` in `db.ts`). There's no foreign key across databases.
- The console's database page shows the moved tables with counts from their shards and a `shard` field.
- `ai_take_daily` (the daily AI allowance counter) isn't dual-written, so on the day the ai group switches to `"new"` the count starts again from zero.
- SQLite shards have no foreign key to `accounts`. A backup written for an account that was deleted at that same moment isn't refused; the next account delete removes it.
- Supabase Storage (`console-media`, `ai-attachments`) and Realtime (Listen Together) stay on Supabase.
