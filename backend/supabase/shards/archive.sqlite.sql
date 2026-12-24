-- =============================================================================
-- VinaX database · the "archive" shard (SQLite: a file on the server; Cloudflare D1 until 2026-12-24)
--
-- The raw usage events older than the recent days `events` keeps on Supabase
-- (RAW_DAYS in _lib/eventArchive.ts). One row per India day and device, split into
-- parts when a device sent very much; `data` is what events_archive_page() in
-- schema.sql makes (songs, places and rows, described there; songs and places
-- are in part 0). Error reports are not here. listener_id '-' holds events
-- sent without a device. Rows go after settings.retention.eventsDays, and
-- when the person's data is deleted.
--
--   README, "Three databases" › By hand, has the command that makes the file
--
-- Keep the columns in step with SQLITE_TABLES in
-- backend/worker/functions/_lib/shards/sqlite.ts. Idempotent.
-- =============================================================================

CREATE TABLE IF NOT EXISTS event_archive (
  day          TEXT NOT NULL,
  listener_id  TEXT NOT NULL,
  part         INTEGER NOT NULL DEFAULT 0,
  n            INTEGER NOT NULL,
  data         TEXT NOT NULL CHECK (json_valid(data)),
  PRIMARY KEY (day, listener_id, part)
);
CREATE INDEX IF NOT EXISTS event_archive_listener_idx ON event_archive (listener_id);
