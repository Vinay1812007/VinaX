-- =============================================================================
-- VinaX database · the "blobs" shards (SQLite: Turso / libSQL, or D1 via VinaX-DB)
--
-- account_backups and shared_playlists, hashed by key over the shards that
-- SHARD_MAP's blobs group lists. The same file goes on every blobs shard:
--
--   turso db shell <db> < backend/supabase/shards/blobs.sqlite.sql
--   (D1)  npx wrangler d1 execute vinax-db --remote --file backend/supabase/shards/blobs.sqlite.sql
--
-- Mirrors the Postgres tables in schema.sql, the SQLite way: jsonb is TEXT
-- holding JSON, boolean is 0/1, timestamptz is ISO-8601 UTC text. There is no
-- accounts table here, so no foreign key: deleting an account deletes these
-- rows from the Worker (db.ts cascadeAccounts). Keep the columns in step with
-- SQLITE_TABLES in backend/worker/functions/_lib/shards/sqlite.ts.
-- Idempotent.
-- =============================================================================

CREATE TABLE IF NOT EXISTS account_backups (
  account_id  TEXT PRIMARY KEY,
  payload     TEXT NOT NULL CHECK (json_valid(payload) AND json_type(payload) = 'object'),
  version     INTEGER NOT NULL DEFAULT 1,
  bytes       INTEGER NOT NULL DEFAULT 0,
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS shared_playlists (
  id           TEXT PRIMARY KEY,
  owner_id     TEXT NOT NULL,
  name         TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  description  TEXT,
  songs        TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(songs) AND json_type(songs) = 'array'),
  public       INTEGER NOT NULL DEFAULT 0,
  collab_token TEXT,
  version      INTEGER NOT NULL DEFAULT 1,
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS shared_playlists_owner_idx ON shared_playlists (owner_id, updated_at DESC);
