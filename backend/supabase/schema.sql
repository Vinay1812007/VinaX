-- =============================================================================
-- VinaX database · schema version 33
--
-- The whole database in one file. Open the Supabase dashboard, SQL Editor,
-- paste this file, Run. Every statement is idempotent, so re-running it is
-- safe and never deletes data (reset.sql is the file that wipes). The one
-- exception is version 25, which drops the retired song reactions.
--
-- Who talks to it: only the Cloudflare Worker (backend/worker), with the
-- service-role key. Row-level security is on and FORCED on every table and no
-- policy exists, so the public anon key can read and write nothing. The app
-- and the owner console never hold a database key.
--
-- What is NOT here: precise locations, the listener's library. Geo is
-- Cloudflare's edge country / region / city. The one place an IP address is
-- kept is sign_ins (version 12): each Google sign-in, for 90 days, so the
-- owner and the listener can tell a sign-in that was not theirs.
--
-- Layout
--   1. extensions and meta        2. listeners and accounts
--   3. usage events               4. feedback and blocked content
--   5. Listen Together rooms      6. push devices and notifications
--   7. settings and experiments   8. audit log, uptime, job runs
--  8b. console admins, error status (version 10)
--   9. VinaX AI conversations
--  10. views
--  11. functions (stats_*, room_*, housekeeping; Trending and Search
--      Insights: version 11)
--  (2b. sign-in history, version 12, sits after accounts; version 13 adds
--  the device system and browser to listeners, and listening time;
--  version 14 adds Top listeners, At risk, the listening heat map and
--  retention by sign-in week; version 15 adds the owner's notes and tags
--  and the profile extras)
--  version 16 adds phone model, system version and how the app runs, and
--  time in the app)
--  version 17 adds weekly_summary for the owner's Monday email;
--  version 18 adds outreach and the outreach_* functions for the automatic
--  notifications: weekly recap, win-back, new releases;
--  version 19 adds song_reactions and song_reaction_counts / stats_reactions;
--  version 20 adds account_passwords and email_codes, section 2c, for email
--  and password sign-in;
--  version 21 stops creating the personal engine's tables and functions
--  (section 9b, versions 7–9): VinaX Music has no AI any more. schema.sql
--  never deletes data, so remove-personal.sql drops what an older version
--  made, run once by hand);
--  version 22 makes Listen Together a jam: rooms gain `jam` (guests may
--  control playback, who the host is, who was removed) and `controls`
--  (guests' play, pause, skip, add and remove), and room_control adds one;
--  room_members gain `app` and `sync`, the version a member's app runs, so a
--  room can say whose app is too old to keep in step);
--  version 23 lets friends join a jam: profiles gain `share_jam` ("Let
--  people I follow join my room") and `jam_code`, the room the listener
--  hosts, which references rooms and goes with the room; room_sweep also
--  clears a code whose room has been idle 15 minutes)
--  version 24 adds ai_feedback, section 9: the listeners' thumbs up and down
--  on VinaX AI replies, and ai_feedback_stats for the console's per-model
--  score; and, in section 11, stats_song_problems (songs that fail to play
--  or have no lyrics) and stats_experiment (A/B test results per version
--  from the recommendation events' exposure maps)
--  version 33 adds, in section 9, ai_settings (VinaX AI preferences and
--  reply styles that follow the account), ai_tasks and ai_tasks_due
--  (scheduled tasks), ai_memory_prefs.reference_chats ("Reference past
--  chats", off by default) and ai_chat_recall (snippets of earlier chats);
--  version 32 stores more in activity_days, when a day is rolled up: each
--  device's listening seconds, plays per language and its top artists, and
--  its last event. The console's Users pages (admin_users, the filters, Top
--  listeners, At risk) and the outreach lists (weekly recap, new releases)
--  add those up instead of reading every event again: on the free database
--  they took 20 to 70 seconds and the console said "the database did not
--  answer". Days rolled before 32 are filled by activity_backfill() (at the
--  end of this file and hourly). Windows of days count whole India days;
--  version 31 keeps only the last days of usage events raw: older days move
--  to events_old (section 3), about a fifth of the size, after their raw rows
--  are copied to the archive on Cloudflare D1. The functions read both through the
--  view events_all. No number changes, but for windows longer than the raw
--  days, whose first hour may be counted whole or not at all;
--  version 30 makes the console's reads follow the window they ask for: the
--  Dashboard (activity_by_day) read every row of events to count two days,
--  and listening time (_listen_spans, app_time) read every row for one
--  person or one day, because Postgres could not see the bounds. stats_geo
--  and stats_engagement count from small groups instead of sorting every
--  event several times, and the two slow outreach_* lists read through the
--  device index. No number changes. db_size() tells the Dashboard how big the
--  database is and whether it only accepts reads. Nothing new is stored;
--  version 29 adds ai_skills (section 9): a listener's own VinaX AI skills,
--  instructions VinaX AI follows when a request calls for them;
--  version 28 adds activity_days (section 3): one row per device per India
--  day, rolled up hourly by activity_rollup(); the Dashboard's tiles and
--  timeline read it instead of two months of raw events (that scan took 8
--  to 18 seconds on the free database and the console showed "Could not
--  load"). The 7, 14, 30 and 60-day tiles now count whole India days
--  ending today; today, yesterday, 24 and 48 hours stay exact. events is
--  vacuumed after 2% new rows instead of 20%;
--  version 27 adds ai_connectors and ai_messages.tools (VinaX AI connectors);
--  version 26 makes weekly_summary light enough to answer: it reads two
--  weeks of listening (not 38 days) and no longer runs the 120-day At risk
--  scan inside (the Worker asks stats_at_risk separately, and tolerates a
--  slow answer); the job had failed every hour since Monday on a timeout;
--  version 25 drops song_reactions, song_reaction_counts and stats_reactions
--  (end of section 6b): song reactions left the app in 2.0, so their rows
--  go too (/api/reactions still answers old apps without the database);
--  12. security
-- =============================================================================

-- ----------------------------------------------------------------- 1. meta --
create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;

create table if not exists meta (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now()
);
comment on table meta is 'Database facts the Worker reads: schema version, applied-at time.';

-- ---------------------------------------------------- 2. listeners, accounts --

-- One row per device that opted in to usage sharing (or claimed a handle).
-- `id` is the server-derived device id (never the client's raw install uuid).
create table if not exists listeners (
  id            text primary key,
  display_name  text,
  handle        text,
  platform      text not null default 'web',          -- web | android | ios
  app_version   text,
  country       text,                                   -- ISO-2 from the edge
  region        text,
  city          text,
  now_playing   jsonb,                                  -- { id, title, artist, image, language }
  is_playing    boolean not null default false,
  first_seen    timestamptz not null default now(),
  last_seen     timestamptz not null default now(),
  constraint listeners_handle_shape check (handle is null or handle ~ '^[a-z0-9_]{3,20}$'),
  constraint listeners_now_playing_shape check (now_playing is null or jsonb_typeof(now_playing) = 'object')
);
create unique index if not exists listeners_handle_key on listeners (lower(handle)) where handle is not null;
create index if not exists listeners_last_seen_idx on listeners (last_seen desc);
create index if not exists listeners_platform_idx on listeners (platform, last_seen desc);
create index if not exists listeners_name_trgm on listeners using gin (display_name extensions.gin_trgm_ops);
create index if not exists listeners_handle_trgm on listeners using gin (handle extensions.gin_trgm_ops);
comment on table listeners is 'Anonymous devices: latest state only (name, handle, platform, coarse geo, what is playing).';

-- One row per Google sign-in. `id` is Google's stable subject id.
create table if not exists accounts (
  id              text primary key,
  email           text,
  email_verified  boolean not null default false,
  name            text,
  picture         text,
  listener_id     text references listeners (id) on delete set null,
  platform        text,
  app_version     text,
  country         text,
  region          text,
  city            text,
  created_at      timestamptz not null default now(),
  last_seen       timestamptz not null default now()
);
create index if not exists accounts_last_seen_idx on accounts (last_seen desc);
create index if not exists accounts_listener_idx on accounts (listener_id) where listener_id is not null;
create index if not exists accounts_email_trgm on accounts using gin (email extensions.gin_trgm_ops);
create index if not exists accounts_name_trgm on accounts using gin (name extensions.gin_trgm_ops);
comment on table accounts is 'Signed-in listeners (Google). Deleting the row deletes the synced backup with it.';

-- V2 1.0.1 — every device a signed-in listener uses carries its account, so
-- the console lists the PERSON once (accounts.listener_id is only the latest
-- device). Set at sign-in and on session checks; filled here from the links
-- that already exist.
alter table listeners add column if not exists account_id text references accounts (id) on delete set null;
create index if not exists listeners_account_idx on listeners (account_id) where account_id is not null;
update listeners l set account_id = a.id
  from accounts a
  where a.listener_id = l.id and l.account_id is null;

-- Version 13 — the device's system and browser, read by the Worker from the
-- user agent of every usage report, so the console can tell the Android app
-- from Android in a browser, an iPhone, a Mac, a Windows PC… (iPad Safari
-- usually says it is a Mac, so iPads mostly count as Mac web.)
alter table listeners add column if not exists os text;        -- android | ios | ipados | macos | windows | chromeos | linux
alter table listeners add column if not exists browser text;   -- Chrome | Safari | Edge | Firefox | Samsung Internet | Opera

-- Version 16 — device detail, read by the Worker from the same user agent
-- (the Android app's WebView names the phone model; Chrome's reduced agent
-- and iPhones do not), and how the listener runs VinaX: the Android / iOS
-- app, a web app added to the home screen, or a browser tab (sent by the app).
alter table listeners add column if not exists os_version text;    -- "14", "17.4"
alter table listeners add column if not exists device_model text;  -- "SM-S918B", "RMX3741"
alter table listeners add column if not exists device_brand text;  -- Samsung | Vivo | Xiaomi | Apple | …
alter table listeners add column if not exists display_mode text;  -- app | installed | tab

-- ---------------------------------------------- 2b. sign-in history (v12) --
-- One row per Google sign-in to the app, written by POST /api/auth/google:
-- when, the connection's IP address, the browser / system from the user
-- agent, the app, the edge's geo, and whether this was the account's first
-- sign-in or a device it had not used before. The housekeeping job deletes
-- rows older than 90 days; deleting the account deletes its rows.
create table if not exists sign_ins (
  id           bigint generated always as identity primary key,
  account_id   text not null references accounts (id) on delete cascade,
  at           timestamptz not null default now(),
  ip           text,
  browser      text,
  platform     text,
  app_version  text,
  country      text,
  region       text,
  city         text,
  new_device   boolean not null default false,
  signup       boolean not null default false
);
create index if not exists sign_ins_account_idx on sign_ins (account_id, at desc);
create index if not exists sign_ins_at_idx on sign_ins (at);
comment on table sign_ins is 'Google sign-ins to the app with IP address, browser and edge geo. Kept 90 days (housekeeping); cascades with the account.';
-- …and the twins already listed: a device nobody linked that carries an
-- account's name, in the same place, and first reported within 15 minutes of
-- that account's first sign-in is that account's browser (the sign-in came
-- before its first usage report). Only when exactly one account fits.
update listeners l set account_id = a.id
  from accounts a
  where l.account_id is null
    and not exists (select 1 from accounts x where x.listener_id = l.id)
    and l.display_name is not null and a.name is not null
    and lower(btrim(l.display_name)) = lower(btrim(a.name))
    and coalesce(l.city, '') = coalesce(a.city, '')
    and abs(extract(epoch from (l.first_seen - a.created_at))) < 900
    and (select count(*) from accounts b
         where lower(btrim(b.name)) = lower(btrim(l.display_name))
           and coalesce(b.city, '') = coalesce(l.city, '')
           and abs(extract(epoch from (l.first_seen - b.created_at))) < 900) = 1;

-- ------------------------------------ 2c. passwords and email codes (v20) --
-- A listener may sign in with an email and a password as well as Google: a
-- Google account can set a password in Settings, and a new listener can sign
-- up with an email address (proved by a 6-digit code). Email-only accounts
-- get an id of `em` + 24 hex characters; Google accounts keep Google's id.
-- The hash lives in its own table so no `select *` on accounts can carry it.
-- bcrypt runs here (pgcrypto), not in the Worker, whose CPU budget is tiny.
create extension if not exists pgcrypto with schema extensions;

create table if not exists account_passwords (
  account_id  text primary key references accounts (id) on delete cascade,
  hash        text not null,
  set_at      timestamptz not null default now()
);
comment on table account_passwords is 'bcrypt hashes for email + password sign-in, one per account. Written and checked only by account_set_password / account_check_password.';

-- One pending code per email address: sign-up, or a forgotten password. The
-- Worker stores a keyed SHA-256 of the code, never the code; five wrong
-- tries or fifteen minutes and it is gone.
create table if not exists email_codes (
  email       text primary key,
  code_hash   text not null,
  tries       integer not null default 0,
  sent_at     timestamptz not null default now(),
  expires_at  timestamptz not null,
  constraint email_codes_email_shape check (email = lower(email))
);
comment on table email_codes is 'Pending 6-digit email codes (sign-up and password reset), hashed. Expired rows are deleted by housekeeping.';

-- Set (or replace) an account's password. False when the account is gone.
create or replace function account_set_password(p_account text, p_password text) returns boolean
language plpgsql set search_path = public, pg_temp as $$
begin
  if p_password is null or octet_length(p_password) < 8 or octet_length(p_password) > 72 then
    raise exception 'bad_password' using errcode = '22023';
  end if;
  if not exists (select 1 from accounts where id = p_account) then return false; end if;
  insert into account_passwords (account_id, hash, set_at)
    values (p_account, extensions.crypt(p_password, extensions.gen_salt('bf', 10)), now())
    on conflict (account_id) do update set hash = excluded.hash, set_at = excluded.set_at;
  return true;
end $$;

-- The account an email + password belongs to, or null. With p_account set,
-- checks that account's password instead (changing it in Settings).
create or replace function account_check_password(p_email text default null, p_password text default null, p_account text default null) returns text
language sql stable set search_path = public, pg_temp as $$
  select a.id
  from accounts a join account_passwords p on p.account_id = a.id
  where (case when p_account is not null then a.id = p_account else lower(btrim(a.email)) = lower(btrim(p_email)) end)
    and p_password is not null
    and p.hash = extensions.crypt(p_password, p.hash)
  order by p.set_at desc
  limit 1;
$$;

-- Does this account have a password? (Settings shows "Set" or "Change".)
create or replace function account_has_password(p_account text) returns boolean
language sql stable set search_path = public, pg_temp as $$
  select exists (select 1 from account_passwords where account_id = p_account);
$$;

-- The signed-in listener's synced copy of their library and settings — the
-- app's own backup-file JSON. `version` rises by one on every write; a write
-- that names an older version is refused so two devices merge, not overwrite.
create table if not exists account_backups (
  account_id  text primary key references accounts (id) on delete cascade,
  payload     jsonb not null,
  version     bigint not null default 1,
  bytes       integer not null default 0,
  updated_at  timestamptz not null default now(),
  constraint account_backups_payload_shape check (jsonb_typeof(payload) = 'object')
);

-- 15.0 — the social layer, all opt-in and all keyed by the account.
--
-- A public profile: what the listener chose to show (a handle, a line, the
-- artists and songs they play most, what is playing now). `summary` is the
-- app's own digest, written by the device with sync; nothing is derived
-- server-side. `public` false keeps it to the listener and their followers.
create table if not exists profiles (
  account_id  text primary key references accounts (id) on delete cascade,
  handle      text not null,
  public      boolean not null default false,
  bio         text,
  summary     jsonb not null default '{}'::jsonb,       -- { topArtists: [{name, plays}], recentLikes: [song…], topLanguages: [{id, pct}] }
  now_playing jsonb,                                    -- { id, title, artist, image } when the listener shares it
  share_now   boolean not null default false,
  share_jam   boolean not null default false,          -- v23: "Let people I follow join my room"
  updated_at  timestamptz not null default now(),
  constraint profiles_handle_shape check (handle ~ '^[a-z0-9_]{3,20}$'),
  constraint profiles_bio_len check (bio is null or char_length(bio) <= 160),
  constraint profiles_summary_shape check (jsonb_typeof(summary) = 'object')
);
create unique index if not exists profiles_handle_key on profiles (lower(handle));
alter table profiles add column if not exists share_jam boolean not null default false;

-- Who follows whom. One direction per row; no approval step (profiles are
-- public or not, and a private profile shows only to followers it follows back).
create table if not exists follows (
  follower_id text not null references accounts (id) on delete cascade,
  followee_id text not null references accounts (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (follower_id, followee_id),
  constraint follows_not_self check (follower_id <> followee_id)
);
create index if not exists follows_followee_idx on follows (followee_id);

-- A playlist that left the device: a public page (`public`), collaborators
-- through `collab_token` (a secret in the invite link), one owner. `songs`
-- carries the app's own song records (≤ 500) so a public page needs no
-- catalogue call. `version` rises by one on every write, like a backup.
create table if not exists shared_playlists (
  id           text primary key,                        -- 12 url-safe chars
  owner_id     text not null references accounts (id) on delete cascade,
  name         text not null,
  description  text,
  songs        jsonb not null default '[]'::jsonb,
  public       boolean not null default false,
  collab_token text,
  version      bigint not null default 1,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint shared_playlists_name_len check (char_length(name) between 1 and 80),
  constraint shared_playlists_songs_shape check (jsonb_typeof(songs) = 'array')
);
create index if not exists shared_playlists_owner_idx on shared_playlists (owner_id, updated_at desc);

-- ------------------------------------------------------------- 3. events --

-- Append-only usage log, written only after the listener opted in.
-- kind: open | heartbeat | play | pause | complete | skip | favorite | search |
--       share | register | error | lyric-miss | rec_served | rec_outcome | …
create table if not exists events (
  id           bigint generated always as identity primary key,
  at           timestamptz not null default now(),
  listener_id  text,
  kind         text not null,
  song_id      text,
  song_title   text,
  song_artist  text,
  song_image   text,
  language     text,
  platform     text,
  app_version  text,
  country      text,
  region       text,
  city         text,
  error_kind   text,
  message      text,
  meta         jsonb,
  verified     boolean not null default false,          -- the device proved its signed id
  constraint events_meta_shape check (meta is null or (jsonb_typeof(meta) = 'object' and octet_length(meta::text) <= 2048))
);
create index if not exists events_at_idx on events (at desc);
create index if not exists events_kind_at_idx on events (kind, at desc);
create index if not exists events_listener_at_idx on events (listener_id, at desc);
create index if not exists events_song_idx on events (song_id) where kind = 'play';
comment on table events is 'Consented usage events. Purged by housekeeping after settings.retention.eventsDays (default 180).';
-- Version 28: events only grows, and Postgres vacuums an insert-only table
-- after 20% new rows; until then index-only scans go back to the table for
-- every unmarked row (on 2026-12-04, 100k rows and a 10-second Dashboard).
alter table events set (autovacuum_vacuum_insert_scale_factor = 0.02, autovacuum_analyze_scale_factor = 0.02);

-- Version 28 — one row per device per India-time day: how many events,
-- plays, searches, heartbeats and errors it sent. activity_rollup() writes a
-- day once it is two days old (events always carry the server's clock, so a
-- finished day never changes); activity_rolled lists the days it finished.
-- listener_id '' holds events sent without a device (some error reports).
create table if not exists activity_days (
  day          date not null,
  listener_id  text not null,
  events       int  not null default 0,
  plays        int  not null default 0,
  searches     int  not null default 0,
  heartbeats   int  not null default 0,
  errors       int  not null default 0,
  primary key (day, listener_id)
);
create index if not exists activity_days_listener_idx on activity_days (listener_id, day);
-- v32: what the console's people pages add up, filled when the day is rolled
-- (activity_detail_fill). langs: plays per language ("unknown" when the song
-- has none); artists: plays of the device's ten most played artists that day;
-- detailed: false until filled (days rolled before 32, see activity_backfill).
alter table activity_days add column if not exists listen_s int not null default 0;
alter table activity_days add column if not exists langs    jsonb not null default '{}'::jsonb;
alter table activity_days add column if not exists artists  jsonb not null default '{}'::jsonb;
alter table activity_days add column if not exists last_at  timestamptz;
alter table activity_days add column if not exists detailed boolean not null default false;
comment on table activity_days is 'Per device, per India day: event counts rolled up from events (v28). Removed with the device and with purged usage.';
create table if not exists activity_rolled (
  day        date primary key,
  rolled_at  timestamptz not null default now()
);
comment on table activity_rolled is 'India days activity_rollup() has finished (v28).';

-- Version 31 — the compact history. `events` holds only the last days
-- (8, fewer when the database is nearly full: _lib/eventArchive.ts); each older India day is moved
-- here by events_compact(), once its raw rows are safe in the archive
-- (Cloudflare D1, _lib/eventArchive.ts). What repeats in every event — the
-- device, the song, the platform and place — is kept once in a small table
-- and named by number, so a row takes about a fifth of the room. Every event keeps its
-- own row except the four presence kinds (heartbeat, presence, open, pause):
-- those are one row per device, hour, kind and place, `n` saying how many
-- (`at` and `id` are the last one's, the song is dropped). listen_ms and app_ms are the
-- listening time and time in the app each row stands for, worked out from
-- the raw rows before they go (the rules of _listen_spans and app_time).
-- Read both through the view events_all.
create table if not exists event_devices (
  id           integer generated always as identity primary key,
  listener_id  text not null unique
);
create table if not exists event_songs (
  id           integer generated always as identity primary key,
  hash         uuid not null unique,               -- md5 of the five columns below
  song_id      text,
  song_title   text,
  song_artist  text,
  song_image   text,
  language     text
);
create table if not exists event_places (
  id           integer generated always as identity primary key,
  hash         uuid not null unique,
  platform     text,
  app_version  text,
  country      text,
  region       text,
  city         text
);
create table if not exists events_old (
  at          timestamptz not null,
  id          bigint not null,
  device      integer references event_devices (id) on delete cascade,
  song        integer references event_songs (id),
  place       integer references event_places (id),
  n           integer not null default 1,
  listen_ms   integer,                             -- play and heartbeat rows only
  app_ms      integer,                             -- play, heartbeat, pause, open, presence
  verified    boolean not null default false,
  kind        text not null,
  error_kind  text,
  message     text,
  meta        jsonb
);
create index if not exists events_old_at_idx on events_old (at);
create index if not exists events_old_device_at_idx on events_old (device, at);
alter table events_old set (autovacuum_vacuum_insert_scale_factor = 0.05, autovacuum_analyze_scale_factor = 0.05);
comment on table events_old is 'Usage events older than the days events keeps, compact (v31). Purged with events after settings.retention.eventsDays.';
comment on table event_devices is 'The devices events_old names by number (v31). Removed with the device.';
comment on table event_songs is 'The songs events_old names by number (v31).';
comment on table event_places is 'The platform, app version and place events_old names by number (v31).';

-- ------------------------------------------- 4. feedback, blocked content --

create table if not exists feedback (
  id           bigint generated always as identity primary key,
  at           timestamptz not null default now(),
  listener_id  text,
  name         text,
  kind         text not null default 'other',            -- bug | idea | content | other
  message      text not null,
  platform     text,
  app_version  text,
  country      text,
  city         text,
  status       text not null default 'new',              -- new | read | resolved
  note         text,                                     -- the owner's note
  resolved_at  timestamptz,
  constraint feedback_status_shape check (status in ('new', 'read', 'resolved'))
);
create index if not exists feedback_status_at_idx on feedback (status, at desc);

create table if not exists blocked_content (
  id          bigint generated always as identity primary key,
  kind        text not null,                             -- song | album | artist | keyword
  value       text not null,                             -- song id, artist name, keyword
  label       text,                                      -- what the owner sees (a song title)
  reason      text,
  created_at  timestamptz not null default now(),
  constraint blocked_content_kind_shape check (kind in ('song', 'album', 'artist', 'keyword'))
);
create unique index if not exists blocked_content_key on blocked_content (kind, lower(value));

-- ------------------------------------------------------ 5. Listen Together --

create table if not exists rooms (
  code        text primary key,                          -- 6 chars, the join credential
  host_token  text not null,                             -- host secret, never returned twice
  host_name   text,
  current     jsonb,                                     -- the song playing
  queue       jsonb not null default '[]'::jsonb,        -- host's next songs (≤ 12)
  requests    jsonb not null default '[]'::jsonb,        -- guests' requests (≤ 20)
  position    double precision not null default 0,
  playing     boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  messages    jsonb not null default '[]'::jsonb,        -- 15.0: a short chat (≤ 40 lines: {by, text, at})
  skip_votes  jsonb not null default '[]'::jsonb,        -- 15.0: member ids voting to skip the current song
  jam         jsonb not null default '{}'::jsonb,        -- v22: {guestControl, host (handle), removed (member ids)}
  controls    jsonb not null default '[]'::jsonb         -- v22: guests' commands for the host (≤ 20, newest)
);
create index if not exists rooms_updated_idx on rooms (updated_at desc);
-- A database made before 15.0 gains the two columns in place.
alter table rooms add column if not exists messages jsonb not null default '[]'::jsonb;
alter table rooms add column if not exists skip_votes jsonb not null default '[]'::jsonb;
-- Version 22: the jam settings and the guests' commands.
alter table rooms add column if not exists jam jsonb not null default '{}'::jsonb;
alter table rooms add column if not exists controls jsonb not null default '[]'::jsonb;

create table if not exists room_members (
  room_code    text not null references rooms (code) on delete cascade,
  member_id    text not null,
  name         text,
  last_seen    timestamptz not null default now(),
  reaction     text,
  reacted_at   timestamptz,
  app          text,                                     -- v22: the member's app version ("1.14.0")
  sync         smallint,                                 -- v22: its Listen Together sync protocol (none: older than 1.14)
  primary key (room_code, member_id)
);
create index if not exists room_members_seen_idx on room_members (room_code, last_seen desc);
alter table room_members add column if not exists app text;
alter table room_members add column if not exists sync smallint;

-- Version 23: the room a listener hosts, while they let people they follow
-- join it (profiles.share_jam). Only the Worker reads it, and hands it only to
-- mutual followers while the room is live. It goes with the room: `end`, the
-- sweep, or a deleted room clear it, so a code given out again later never
-- leads friends to a stranger's room.
alter table profiles add column if not exists jam_code text references rooms (code) on delete set null;
create index if not exists profiles_jam_code_idx on profiles (jam_code) where jam_code is not null;

-- ------------------------------------------- 6. push devices, notifications --

-- Every device that can receive a push, on either channel.
--   web: `target` is the browser push endpoint, p256dh/auth are its keys
--   fcm: `target` is the Android registration token
create table if not exists push_devices (
  id              bigint generated always as identity primary key,
  channel         text not null,                          -- web | fcm
  target          text not null,
  p256dh          text,
  auth            text,
  platform        text,
  lang            text,
  country         text,
  region          text,
  city            text,
  tz_offset       integer,                                -- minutes east of UTC (quiet hours)
  active          boolean not null default true,
  last_pushed_at  timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint push_devices_channel_shape check (channel in ('web', 'fcm')),
  constraint push_devices_web_keys check (channel <> 'web' or (p256dh is not null and auth is not null))
);
create unique index if not exists push_devices_target_key on push_devices (target);
create index if not exists push_devices_active_idx on push_devices (channel, active, updated_at desc);
create index if not exists push_devices_geo_idx on push_devices (country, region, city) where active;

-- Everything the owner (or a job) sent, with its delivery receipt.
create table if not exists notifications (
  id            bigint generated always as identity primary key,
  at            timestamptz not null default now(),
  kind          text not null default 'announcement',    -- announcement | song | system
  title         text not null,
  body          text not null,
  link          text not null default '/',
  audience      jsonb not null default '{}'::jsonb,      -- the filter used
  web_total     integer not null default 0,
  web_sent      integer not null default 0,
  web_gone      integer not null default 0,
  fcm_total     integer not null default 0,
  fcm_sent      integer not null default 0,
  failures      jsonb,                                   -- { "403": 2, "error": 1 }
  dedupe_key    text,
  sent_by       text not null default 'owner',
  retracted_at  timestamptz
);
create unique index if not exists notifications_dedupe_key on notifications (dedupe_key) where dedupe_key is not null;
create index if not exists notifications_at_idx on notifications (at desc);

-- ------------------------------ 6b. automatic notifications (version 18) --

-- One row per person per automatic push the Worker sent (the weekly recap,
-- the win-back nudge, new releases from their artists): what it said, the
-- notifications row it was part of (one per run and kind, so taps are
-- counted there) and a dedupe key that is the cap (one recap a week, one
-- win-back a week, one release push a day). The housekeeping job keeps 180
-- days; deleting the account deletes its rows.
create table if not exists outreach (
  id               bigint generated always as identity primary key,
  account_id       text not null references accounts (id) on delete cascade,
  kind             text not null,                        -- recap | winback | release
  sent_at          timestamptz not null default now(),
  notification_id  bigint references notifications (id) on delete set null,
  dedupe_key       text,                                 -- recap:<sunday>:<account> · winback:<account>:<day> · release:<account>:<day>
  title            text,
  body             text,
  link             text,
  facts            jsonb,                                -- { seconds, topArtist, topSong, songIds }
  devices          integer not null default 0,
  sent             integer not null default 0,
  constraint outreach_kind_shape check (kind in ('recap', 'winback', 'release')),
  constraint outreach_facts_shape check (facts is null or jsonb_typeof(facts) = 'object')
);
create unique index if not exists outreach_dedupe_key on outreach (dedupe_key) where dedupe_key is not null;
create index if not exists outreach_account_idx on outreach (account_id, kind, sent_at desc);
create index if not exists outreach_kind_at_idx on outreach (kind, sent_at desc);
comment on table outreach is 'Automatic pushes per person (weekly recap, win-back, new releases). Kept 180 days; cascades with the account.';

-- Version 25 — song reactions are gone (they left the app in 2.0; version 19
-- added them). Drop the two functions and the table, with their rows. Old
-- apps still call /api/reactions, which answers without the database.
do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('song_reaction_counts', 'stats_reactions')
  loop
    execute format('drop function if exists %s', r.sig);
  end loop;
end $$;
drop table if exists song_reactions;

-- --------------------------------------------- 7. settings, experiments --

-- Published settings: one key, one JSON value. Read by the public config
-- routes (cached), written only from the owner console.
create table if not exists settings (
  key         text primary key,
  value       jsonb not null,
  updated_at  timestamptz not null default now(),
  updated_by  text not null default 'owner'
);

create table if not exists settings_history (
  id          bigint generated always as identity primary key,
  key         text not null,
  value       jsonb,                                     -- null = the key was cleared
  at          timestamptz not null default now(),
  by          text not null default 'owner'
);
create index if not exists settings_history_key_idx on settings_history (key, at desc);

create table if not exists experiments (
  key         text primary key,
  name        text,
  variants    jsonb not null default '[]'::jsonb,        -- [{ name, pct }]
  active      boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint experiments_key_shape check (key ~ '^[a-z0-9-]{1,40}$')
);

-- ------------------------------------------- 8. audit, uptime, job runs --

create table if not exists audit_log (
  id          bigint generated always as identity primary key,
  at          timestamptz not null default now(),
  actor       text not null default 'owner',
  action      text not null,
  target      text,
  summary     text not null,
  before      jsonb,
  after       jsonb,
  request_id  text
);
create index if not exists audit_log_at_idx on audit_log (at desc);
create index if not exists audit_log_action_idx on audit_log (action, at desc);

create table if not exists uptime_days (
  component  text not null,
  day        date not null,
  up         integer not null default 0,
  total      integer not null default 0,
  primary key (component, day)
);

create table if not exists uptime_latest (
  component   text primary key,
  ok          boolean not null,
  latency_ms  integer,
  checked_at  timestamptz not null default now()
);

create table if not exists job_runs (
  id           bigint generated always as identity primary key,
  job          text not null,
  started_at   timestamptz not null default now(),
  finished_at  timestamptz,
  ok           boolean,
  summary      jsonb
);
create index if not exists job_runs_job_idx on job_runs (job, started_at desc);

-- ------------------------------------------- 8b. the console (version 10) --

-- Who may open the owner console. Admins sign in with Google; only an email
-- on this list gets in. owner: everything (database upkeep, admins);
-- editor: App Settings, notifications, feedback, blocking, A/B tests;
-- viewer: reads everything, changes nothing. The Worker checks the role on
-- every write. The owner password (ADMIN_LOGIN_PASSWORD) stays as an owner
-- recovery key so a fresh console can invite its first admin.
create table if not exists admins (
  email         text primary key,
  name          text,
  picture       text,
  role          text not null default 'viewer',
  invited_by    text,
  created_at    timestamptz not null default now(),
  last_sign_in  timestamptz,
  constraint admins_role_shape check (role in ('owner', 'editor', 'viewer')),
  constraint admins_email_shape check (email = lower(email) and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')
);
comment on table admins is 'Console admins (Google email → role). Only these emails can sign in to the console.';

-- What the owner decided about one kind of app error (grouped by a
-- fingerprint of its kind and normalised message): new | investigating | fixed | ignored.
create table if not exists error_status (
  fingerprint  text primary key,
  status       text not null default 'new',
  note         text,
  updated_at   timestamptz not null default now(),
  updated_by   text,
  constraint error_status_shape check (status in ('new', 'investigating', 'fixed', 'ignored'))
);

-- A device that can receive pushes belongs to the Google account signed in
-- on it (set when the device registers with a session). The console only
-- sends to signed-in people.
alter table push_devices add column if not exists account_id text references accounts (id) on delete set null;
create index if not exists push_devices_account_idx on push_devices (account_id) where account_id is not null;

-- Notifications can be drafts or scheduled for later; a scheduled one is
-- sent by the cron job when its time comes. `opened` counts taps.
alter table notifications add column if not exists status text not null default 'sent';         -- draft | scheduled | sending | sent | cancelled
alter table notifications add column if not exists scheduled_for timestamptz;
alter table notifications add column if not exists image text;
alter table notifications add column if not exists opened integer not null default 0;
alter table notifications add column if not exists created_by text;
create index if not exists notifications_due_idx on notifications (scheduled_for) where status = 'scheduled';

-- Who blocked a song, album, artist or keyword.
alter table blocked_content add column if not exists blocked_by text;
alter table blocked_content drop constraint if exists blocked_content_kind_shape;
alter table blocked_content add constraint blocked_content_kind_shape check (kind in ('song', 'album', 'artist', 'keyword'));

-- A/B tests: a description, a lifecycle, who is included, and the winner.
alter table experiments add column if not exists description text;
alter table experiments add column if not exists status text not null default 'draft';           -- draft | running | paused | finished
alter table experiments add column if not exists audience jsonb not null default '{}'::jsonb;    -- { platform, minVersion, percent }
alter table experiments add column if not exists started_at timestamptz;
alter table experiments add column if not exists ended_at timestamptz;
alter table experiments add column if not exists winner text;

-- The owner can block a signed-in user (they cannot sign in again) and sign
-- one device out (its session stops working on that device).
alter table accounts add column if not exists blocked_at timestamptz;
alter table listeners add column if not exists signed_out_at timestamptz;

-- The public Storage bucket for pictures the owner uploads in the console
-- (banners, notification images). Public on purpose: the app shows them.
-- Supabase only; a plain Postgres has no storage schema.
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
      values ('console-media', 'console-media', true, 2097152, array['image/png', 'image/jpeg', 'image/webp'])
      on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
  end if;
end $$;

-- --------------------------------------- 8c. owner notes and tags (v15) --
-- The console's private note and tags about one signed-in person (tester,
-- friend, VIP, or the owner's own words). Never shown in the app; deleting
-- the account deletes its row.
create table if not exists owner_notes (
  account_id  text primary key references accounts (id) on delete cascade,
  tags        text[] not null default '{}',
  note        text,
  updated_at  timestamptz not null default now(),
  updated_by  text,
  constraint owner_notes_tags_shape check (cardinality(tags) <= 12),
  constraint owner_notes_note_len check (note is null or char_length(note) <= 2000)
);
create index if not exists owner_notes_tags_idx on owner_notes using gin (tags);
comment on table owner_notes is 'Console-only notes and tags about a signed-in person. Cascades with the account.';

-- --------------------------------------------- 9. VinaX AI conversations --

-- One chat with VinaX AI. Deleting a chat hides it at once (deleted_at); the
-- hourly housekeeping removes it, with its messages, a day later. Deleting
-- the account removes every chat. active_leaf_id is the message the listener
-- last viewed, so a reload opens that branch.
create table if not exists ai_conversations (
  id              uuid primary key,
  account_id      text not null references accounts (id) on delete cascade,
  title           text,
  starred         boolean not null default false,
  model_pref      text,
  active_leaf_id  uuid,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  deleted_at      timestamptz
);
create index if not exists ai_conversations_account_idx on ai_conversations (account_id, updated_at desc);
create index if not exists ai_conversations_deleted_idx on ai_conversations (deleted_at) where deleted_at is not null;

-- The messages form a tree: an edit or a retry adds a sibling under the same
-- parent, so earlier versions stay. content is the message parts
-- ([{ type: 'text', text } | { type: 'attachment', id }]).
create table if not exists ai_messages (
  id               uuid primary key,
  conversation_id  uuid not null references ai_conversations (id) on delete cascade,
  parent_id        uuid references ai_messages (id) on delete cascade,
  role             text not null,
  content          jsonb not null,
  thinking         text,
  thinking_ms      integer,
  sources          jsonb,
  artifacts        jsonb,
  model_id         text,
  provider         text,
  stop_reason      text,
  usage            jsonb,
  created_at       timestamptz not null default now(),
  constraint ai_messages_role_check check (role in ('user', 'assistant'))
);
create index if not exists ai_messages_conversation_idx on ai_messages (conversation_id, created_at);
create index if not exists ai_messages_parent_idx on ai_messages (parent_id) where parent_id is not null;

-- Files added to a chat. The bytes live in the private Storage bucket
-- ai-attachments at storage_path; the Worker serves them after an ownership
-- check. extracted_text is a PDF's text for models that cannot read PDFs.
create table if not exists ai_attachments (
  id               uuid primary key,
  account_id       text not null references accounts (id) on delete cascade,
  conversation_id  uuid references ai_conversations (id) on delete cascade,
  name             text not null,
  mime             text not null,
  size             integer not null,
  storage_path     text not null,
  extracted_text   text,
  pages            integer,
  created_at       timestamptz not null default now()
);
create index if not exists ai_attachments_account_idx on ai_attachments (account_id, created_at desc);
create index if not exists ai_attachments_conversation_idx on ai_attachments (conversation_id);

-- Version 6: what kind of file it is, and the Gemini Files API copy of a PDF
-- (Google keeps it 48 hours; the Worker re-uploads after that).
alter table ai_attachments add column if not exists kind text check (kind in ('image', 'pdf', 'text'));
alter table ai_attachments add column if not exists gemini_uri text;
alter table ai_attachments add column if not exists gemini_expires_at timestamptz;
create index if not exists ai_attachments_loose_idx on ai_attachments (created_at) where conversation_id is null;

-- The private Storage bucket the files live in (Supabase only; a plain
-- Postgres, such as the Schema workflow's, has no storage schema). Private:
-- the Worker reads it with the service-role key, nobody else can.
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
      values ('ai-attachments', 'ai-attachments', false, 52428800,
              array['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'application/pdf', 'text/plain'])
      on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
  end if;
end $$;

-- Search one account's chats by title and message text, newest first.
-- p_query is plain text: the LIKE wildcards in it are escaped here.
create or replace function ai_conversation_search(p_account text, p_query text, p_before timestamptz default null, p_limit integer default 30)
returns setof ai_conversations
language sql stable set search_path = public, pg_temp as $$
  with pat as (
    select '%' || replace(replace(replace(coalesce(p_query, ''), '\', '\\'), '%', '\%'), '_', '\_') || '%' as p
  )
  select c.*
  from ai_conversations c, pat
  where c.account_id = p_account
    and c.deleted_at is null
    and (p_before is null or c.updated_at < p_before)
    and (c.title ilike pat.p
         or exists (
           select 1
           from ai_messages m,
                jsonb_array_elements(case when jsonb_typeof(m.content) = 'array' then m.content else '[]'::jsonb end) e
           where m.conversation_id = c.id and e ->> 'text' ilike pat.p))
  order by c.updated_at desc
  limit greatest(1, least(coalesce(p_limit, 30), 100));
$$;

-- The artifacts gallery (GET /api/ai/artifacts): one row per artifact id per
-- chat, from the newest reply that has it, with how many versions the chat
-- holds. Metadata only, never the content. Deleted chats are left out.
-- p_kind is an artifact type or null; p_query matches titles (the LIKE
-- wildcards in it are escaped here). Paging is by (created_at, key), newest
-- first, where key is '<conversation id>/<artifact id>'.
create or replace function ai_artifact_list(p_account text, p_kind text default null, p_query text default null,
                                            p_before timestamptz default null, p_before_key text default null, p_limit integer default 30)
returns table (conversation_id uuid, conversation_title text, artifact_id text, message_id uuid, kind text, title text,
               language text, incomplete boolean, versions integer, created_at timestamptz, key text)
language sql stable set search_path = public, pg_temp as $$
  with pat as (
    select '%' || replace(replace(replace(coalesce(p_query, ''), '\', '\\'), '%', '\%'), '_', '\_') || '%' as p
  ),
  found as (
    select m.conversation_id as cid, c.title as ctitle, m.id as mid, m.created_at as at, e.value as a, e.ord
    from ai_conversations c
    join ai_messages m on m.conversation_id = c.id
    cross join lateral jsonb_array_elements(case when jsonb_typeof(m.artifacts) = 'array' then m.artifacts else '[]'::jsonb end) with ordinality e(value, ord)
    where c.account_id = p_account and c.deleted_at is null and m.artifacts is not null
  ),
  latest as (
    select distinct on (f.cid, f.a ->> 'id')
      f.cid, f.ctitle, f.a ->> 'id' as aid, f.mid, f.a ->> 'type' as akind, f.a ->> 'title' as atitle, f.a ->> 'language' as alang,
      coalesce((f.a ->> 'incomplete')::boolean, false) as aincomplete,
      (count(*) over (partition by f.cid, f.a ->> 'id'))::integer as n, f.at,
      f.cid::text || '/' || (f.a ->> 'id') as k
    from found f
    where coalesce(f.a ->> 'id', '') <> ''
    order by f.cid, f.a ->> 'id', f.at desc, f.ord desc
  )
  select l.cid, l.ctitle, l.aid, l.mid, l.akind, l.atitle, l.alang, l.aincomplete, l.n, l.at, l.k
  from latest l, pat
  where (p_kind is null or l.akind = p_kind)
    and (coalesce(p_query, '') = '' or l.atitle ilike pat.p)
    and (p_before is null or (l.at, l.k) < (p_before, coalesce(p_before_key, '')))
  order by l.at desc, l.k desc
  limit greatest(1, least(coalesce(p_limit, 30), 100));
$$;

-- Global daily allowances for VinaX AI's paid or capped calls: 'search' (the
-- search API, SEARCH_DAILY_LIMIT) and 'grounding' (Google Search grounding,
-- kept under the free tier). One row per UTC day and kind.
create table if not exists ai_daily_usage (
  day    date not null,
  kind   text not null,
  count  integer not null default 0,
  primary key (day, kind)
);

-- Take one from today's allowance of `kind`: true when taken, false when
-- today's `p_limit` is already used (or the limit is 0). Atomic, so every
-- Worker isolate shares one count.
create or replace function ai_take_daily(p_kind text, p_limit integer)
returns boolean
language plpgsql set search_path = public, pg_temp as $$
declare n integer;
begin
  if p_limit is null or p_limit <= 0 then
    return false;
  end if;
  insert into ai_daily_usage as u (day, kind, count)
    values ((now() at time zone 'utc')::date, p_kind, 1)
    on conflict (day, kind) do update set count = u.count + 1 where u.count < p_limit
    returning u.count into n;
  return n is not null;
end
$$;

-- Version 8: a shared VinaX AI chat. A snapshot of one chat's active branch,
-- taken when its owner made the link or last updated it: the text of each
-- turn (artifacts are inside it), files as names only (never their contents),
-- the web sources; no reasoning. Anyone with the id (128 random bits) can read
-- it through the Worker. One link per chat; stopping sharing deletes the row,
-- and so does deleting the chat (the Worker at once, the purge's cascade
-- too) or the account.
create table if not exists ai_shares (
  id               text primary key,
  account_id       text not null references accounts (id) on delete cascade,
  conversation_id  uuid not null references ai_conversations (id) on delete cascade,
  title            text not null,
  messages         jsonb not null,
  message_count    integer not null,
  bytes            integer not null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint ai_shares_id_shape check (id ~ '^[A-Za-z0-9_-]{22}$'),
  constraint ai_shares_title_len check (char_length(title) between 1 and 120),
  constraint ai_shares_messages_shape check (jsonb_typeof(messages) = 'array'),
  constraint ai_shares_size check (bytes between 0 and 1000000)
);
create unique index if not exists ai_shares_conversation_key on ai_shares (conversation_id);
create index if not exists ai_shares_account_idx on ai_shares (account_id, updated_at desc);

-- Version 9: VinaX AI projects. A named workspace with instructions every chat
-- in it follows and files (project knowledge) every chat in it can read. A
-- knowledge file is an ai_attachments row with project_id set and no
-- conversation. Deleting a project removes its files (the Worker removes the
-- stored bytes first); its chats either go with it (the Worker hides them, the
-- hourly purge removes them) or stay as ordinary chats (project_id set null).
-- Deleting the account removes every project.
create table if not exists ai_projects (
  id            uuid primary key,
  account_id    text not null references accounts (id) on delete cascade,
  name          text not null,
  description   text,
  instructions  text,
  starred       boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint ai_projects_name_len check (char_length(name) between 1 and 60),
  constraint ai_projects_description_len check (description is null or char_length(description) <= 300),
  constraint ai_projects_instructions_len check (instructions is null or char_length(instructions) <= 8000)
);
create index if not exists ai_projects_account_idx on ai_projects (account_id, updated_at desc);
alter table ai_conversations add column if not exists project_id uuid references ai_projects (id) on delete set null;
create index if not exists ai_conversations_project_idx on ai_conversations (project_id, updated_at desc) where project_id is not null;
alter table ai_attachments add column if not exists project_id uuid references ai_projects (id) on delete cascade;
create index if not exists ai_attachments_project_idx on ai_attachments (project_id, created_at) where project_id is not null;

-- One account's chats with every message (all branches), newest chat first,
-- and its projects (instructions, and knowledge files by name): the file
-- GET /api/ai/export hands the listener. Deleted chats are left out. Defined
-- after ai_projects, which it reads.
create or replace function ai_export(p_account text)
returns jsonb
language sql stable set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'format', 'vinax-ai-chats',
    'version', 1,
    'exportedAt', now(),
    'conversations', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id, 'title', c.title, 'starred', c.starred, 'projectId', c.project_id,
        'createdAt', c.created_at, 'updatedAt', c.updated_at, 'activeLeafId', c.active_leaf_id,
        'messages', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', m.id, 'parentId', m.parent_id, 'role', m.role, 'content', m.content, 'thinking', m.thinking,
            'model', m.model_id, 'stopReason', m.stop_reason, 'createdAt', m.created_at) order by m.created_at)
          from ai_messages m where m.conversation_id = c.id), '[]'::jsonb)
      ) order by c.updated_at desc)
      from ai_conversations c
      where c.account_id = p_account and c.deleted_at is null), '[]'::jsonb),
    'projects', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'name', p.name, 'description', p.description, 'instructions', p.instructions, 'starred', p.starred,
        'createdAt', p.created_at, 'updatedAt', p.updated_at,
        'files', coalesce((
          select jsonb_agg(jsonb_build_object('name', a.name, 'kind', a.kind, 'size', a.size) order by a.created_at)
          from ai_attachments a where a.project_id = p.id), '[]'::jsonb)
      ) order by p.updated_at desc)
      from ai_projects p
      where p.account_id = p_account), '[]'::jsonb));
$$;

-- Version 9: VinaX AI memory. Short notes about the listener (at most 50 of
-- at most 200 characters, enforced by the Worker), learned from their chats
-- or added by them in VinaX AI's settings, and put into the system prompt of
-- each new reply. One row per note, so each can be deleted on its own and
-- learning only inserts and deletes rows (no read-modify-write of a list).
-- A note keeps the chat it came from until that chat is purged. The
-- listener's two switches live in ai_memory_prefs (no row = both on); an
-- incognito chat never reads or writes memory. Everything goes with the
-- account.
create table if not exists ai_memories (
  id               uuid primary key,
  account_id       text not null references accounts (id) on delete cascade,
  text             text not null,
  origin           text not null default 'chat',
  conversation_id  uuid references ai_conversations (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint ai_memories_text_len check (char_length(text) between 1 and 200),
  constraint ai_memories_origin check (origin in ('chat', 'user'))
);
create index if not exists ai_memories_account_idx on ai_memories (account_id, created_at);
create index if not exists ai_memories_conversation_idx on ai_memories (conversation_id) where conversation_id is not null;

create table if not exists ai_memory_prefs (
  account_id  text primary key references accounts (id) on delete cascade,
  use_memory  boolean not null default true,
  learn       boolean not null default true,
  updated_at  timestamptz not null default now()
);

alter table ai_conversations add column if not exists incognito boolean not null default false;

-- Version 24: thumbs up and down on VinaX AI replies (POST /api/ai/feedback).
-- One rating per reply per account, changeable; a thumbs down may carry a
-- reason and a short note. model_id and provider are the reply's own, copied
-- by the Worker, so the console can score each model (ai_feedback_stats).
-- No link to ai_messages: a rating outlives its chat (the purge clears
-- conversation_id) so the score keeps counting; it goes with the account.
create table if not exists ai_feedback (
  message_id       uuid not null,
  account_id       text not null references accounts (id) on delete cascade,
  conversation_id  uuid references ai_conversations (id) on delete set null,
  model_id         text,
  provider         text,
  rating           text not null,
  reason           text,
  note             text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  primary key (message_id, account_id),
  constraint ai_feedback_rating check (rating in ('up', 'down')),
  constraint ai_feedback_reason check (reason is null or reason in ('wrong', 'not_helpful', 'too_slow', 'other')),
  constraint ai_feedback_note_len check (note is null or char_length(note) <= 300)
);
create index if not exists ai_feedback_model_idx on ai_feedback (updated_at, model_id);
create index if not exists ai_feedback_conversation_idx on ai_feedback (conversation_id) where conversation_id is not null;
create index if not exists ai_feedback_account_idx on ai_feedback (account_id);

-- Version 27: VinaX AI connectors (Claude-style). A connector is a set of
-- tools a reply may call: two are built into the Worker (VinaX Music, the
-- Web); these rows are the ones a listener adds, each a remote MCP server
-- (Model Context Protocol, Streamable HTTP) with an optional key. The key is
-- sealed by the Worker (AES-GCM under its session secret) before it is
-- written; the plain value never reaches the database. tools is the server's
-- tool list as last read, refreshed every few hours. Everything goes with the
-- account. ai_messages.tools keeps the tool calls a reply made.
create table if not exists ai_connectors (
  id           uuid primary key,
  account_id   text not null references accounts (id) on delete cascade,
  name         text not null,
  url          text not null,
  auth         jsonb,
  enabled      boolean not null default true,
  tools        jsonb,
  tools_at     timestamptz,
  last_error   text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint ai_connectors_name_len check (char_length(name) between 1 and 60),
  constraint ai_connectors_url_len check (char_length(url) between 8 and 500),
  constraint ai_connectors_url_https check (url like 'https://%')
);
create index if not exists ai_connectors_account_idx on ai_connectors (account_id, created_at);
alter table ai_connectors enable row level security;
alter table ai_connectors force row level security;
comment on table ai_connectors is 'A listener''s own VinaX AI connectors: remote MCP servers with a sealed key and a cached tool list. Cascades with the account.';
alter table ai_messages add column if not exists tools jsonb;

-- Version 29: a listener's own VinaX AI skills (Settings → Capabilities →
-- Skills): a name, a one-line description, trigger words (comma-separated)
-- and the instructions VinaX AI follows when the page picks the skill for a
-- reply. The skills that come with VinaX live in the Worker, not here.
create table if not exists ai_skills (
  id            uuid primary key,
  account_id    text not null references accounts (id) on delete cascade,
  name          text not null,
  description   text not null,
  triggers      text not null default '',
  instructions  text not null,
  enabled       boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint ai_skills_name_len check (char_length(name) between 1 and 64),
  constraint ai_skills_description_len check (char_length(description) between 1 and 300),
  constraint ai_skills_triggers_len check (char_length(triggers) <= 500),
  constraint ai_skills_instructions_len check (char_length(instructions) between 1 and 20000)
);
create index if not exists ai_skills_account_idx on ai_skills (account_id, created_at);
alter table ai_skills enable row level security;
alter table ai_skills force row level security;
comment on table ai_skills is 'A listener''s own VinaX AI skills (v29): instructions used for a reply when picked. Cascades with the account.';

-- Version 33: VinaX AI settings that follow the account (Settings →
-- Personalization): the person's preferences (free text, at most 4000
-- characters), the reply style they picked (a built-in style id, or the id of
-- one of their own styles) and their own styles (at most 20 of
-- { id, name ≤ 40, text ≤ 1500 }, checked by the Worker). One row per
-- account, no row = nothing set. Goes with the account.
create table if not exists ai_settings (
  account_id     text primary key references accounts (id) on delete cascade,
  preferences    text,
  style          text,
  custom_styles  jsonb not null default '[]'::jsonb,
  updated_at     timestamptz not null default now(),
  constraint ai_settings_preferences_len check (preferences is null or char_length(preferences) <= 4000),
  constraint ai_settings_style_len check (style is null or char_length(style) between 1 and 64),
  constraint ai_settings_custom_styles_shape check (
    case when jsonb_typeof(custom_styles) = 'array' then jsonb_array_length(custom_styles) <= 20 and octet_length(custom_styles::text) <= 80000 else false end)
);

-- Version 33: VinaX AI scheduled tasks. A prompt the Worker runs for the
-- person on a schedule ({ kind: 'daily' | 'weekly' | 'once', time: 'HH:MM',
-- weekday?: 0–6, date?: 'YYYY-MM-DD', tz }), writing the reply into
-- conversation_id (a new chat when that is null or the chat was deleted).
-- next_run_at is worked out by the Worker after each run; ai_tasks_due hands
-- it the tasks whose time has come. Goes with the account.
create table if not exists ai_tasks (
  id               uuid primary key default gen_random_uuid(),
  account_id       text not null references accounts (id) on delete cascade,
  conversation_id  uuid references ai_conversations (id) on delete set null,
  title            text not null,
  prompt           text not null,
  schedule         jsonb not null,
  enabled          boolean not null default true,
  next_run_at      timestamptz,
  last_run_at      timestamptz,
  last_status      text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint ai_tasks_title_len check (char_length(title) between 1 and 80),
  constraint ai_tasks_prompt_len check (char_length(prompt) between 1 and 2000),
  constraint ai_tasks_schedule_shape check (
    jsonb_typeof(schedule) = 'object'
    and coalesce(schedule ->> 'kind', '') in ('daily', 'weekly', 'once')
    and coalesce(schedule ->> 'time', '') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  constraint ai_tasks_status_len check (last_status is null or char_length(last_status) <= 200)
);
create index if not exists ai_tasks_due_idx on ai_tasks (enabled, next_run_at);
create index if not exists ai_tasks_account_idx on ai_tasks (account_id, created_at);

-- The enabled tasks whose next run is at or before p_now, the longest
-- waiting first, at most p_limit (1–100).
create or replace function ai_tasks_due(p_now timestamptz, p_limit integer default 20)
returns setof ai_tasks
language sql stable set search_path = public, pg_temp as $$
  select t.*
  from ai_tasks t
  where t.enabled
    and t.next_run_at is not null
    and t.next_run_at <= coalesce(p_now, now())
  order by t.next_run_at
  limit greatest(1, least(coalesce(p_limit, 20), 100));
$$;

-- Version 33: "Reference past chats" (Settings → Memory). Off by default:
-- when on, a message that refers to an earlier chat ("last time", "we talked
-- about") gets short snippets of the matching chats (ai_chat_recall).
alter table ai_memory_prefs add column if not exists reference_chats boolean not null default false;

-- The person's earlier chats that best match p_query (the Worker sends a few
-- plain words): one row per chat, the message that matches the most words
-- (then the newest), with about 320 characters around the first match.
-- Deleted and incognito chats are left out. At most p_limit (1–10) rows.
create or replace function ai_chat_recall(p_account text, p_query text, p_limit integer default 5)
returns table (conversation_id uuid, title text, snippet text, created_at timestamptz)
language sql stable set search_path = public, pg_temp as $$
  with words as (
    select distinct lower(w) as w
    from regexp_split_to_table(coalesce(p_query, ''), '\s+') as w
    where char_length(w) between 3 and 40
    limit 8
  ),
  hits as (
    select c.id as cid, c.title as ctitle, m.created_at as at, t.body, s.score, s.pos
    from ai_conversations c
    join ai_messages m on m.conversation_id = c.id
    cross join lateral jsonb_array_elements(case when jsonb_typeof(m.content) = 'array' then m.content else '[]'::jsonb end) e
    cross join lateral (select e ->> 'text' as body) t
    cross join lateral (
      select count(*)::integer as score, min(position(wd.w in lower(t.body))) as pos
      from words wd
      where position(wd.w in lower(t.body)) > 0
    ) s
    where c.account_id = p_account
      and c.deleted_at is null
      and c.incognito is not true
      and t.body is not null
      and s.score > 0
  ),
  best as (
    select distinct on (h.cid) h.cid, h.ctitle, h.at, h.body, h.score, h.pos
    from hits h
    order by h.cid, h.score desc, h.at desc
  )
  select b.cid, b.ctitle, substr(b.body, greatest(1, b.pos - 120), 320), b.at
  from best b
  order by b.score desc, b.at desc
  limit greatest(1, least(coalesce(p_limit, 5), 10));
$$;

-- Each model's thumbs in the last p_days days (1–365): [{ model, up, down,
-- reasons: { wrong, not_helpful, too_slow, other } }], most rated first.
create or replace function ai_feedback_stats(p_days integer default 30)
returns jsonb
language sql stable set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'model', t.model_id, 'up', t.up, 'down', t.down,
           'reasons', jsonb_build_object('wrong', t.wrong, 'not_helpful', t.not_helpful, 'too_slow', t.too_slow, 'other', t.other))
         order by t.up + t.down desc, t.model_id), '[]'::jsonb)
  from (
    select model_id,
           count(*) filter (where rating = 'up') as up,
           count(*) filter (where rating = 'down') as down,
           count(*) filter (where reason = 'wrong') as wrong,
           count(*) filter (where reason = 'not_helpful') as not_helpful,
           count(*) filter (where reason = 'too_slow') as too_slow,
           count(*) filter (where reason = 'other') as other
    from ai_feedback
    where model_id is not null
      and updated_at >= now() - make_interval(days => greatest(1, least(coalesce(p_days, 30), 365)))
    group by model_id
  ) t;
$$;

-- ------------------------------------------------------------- 10. views --

-- Everyone the console lists, ONE ROW PER PERSON: a signed-in listener is one
-- row however many devices they use (the most recent device's platform,
-- place and what is playing, the earliest first-seen, the latest last-seen,
-- and how many devices); a device nobody signed in on is a row of its own.
-- V2 1.0.1 — it used to be one row per device, so a listener who signed in
-- on a new browser was listed twice ("Device only" + "Signed in").
-- (`devices` is a new LAST column, so the view is replaced in place; so are
-- version 13's `os` and `browser`.)
create or replace view directory as
  with dev as (
    select l.*, coalesce(l.account_id, (select a.id from accounts a where a.listener_id = l.id limit 1)) as acct
    from listeners l
  ),
  mine as (
    select d.*,
           row_number() over (partition by d.acct order by d.last_seen desc) as rn,
           count(*) over (partition by d.acct) as n,
           min(d.first_seen) over (partition by d.acct) as first_any,
           max(d.last_seen) over (partition by d.acct) as last_any
    from dev d
    where d.acct is not null
  )
  select d.id as listener_id, null::text as account_id, d.display_name as name, d.handle as handle,
         null::text as email, null::text as picture, d.platform as platform, d.app_version as app_version,
         d.country as country, d.region as region, d.city as city, d.now_playing as now_playing, d.is_playing as is_playing,
         d.first_seen as first_seen, d.last_seen as last_seen, 1::bigint as devices,
         d.os as os, d.browser as browser
  from dev d
  where d.acct is null
  union all
  select m.id, a.id, coalesce(a.name, m.display_name), m.handle, a.email, a.picture,
         m.platform, m.app_version, m.country, m.region, m.city, m.now_playing, m.is_playing,
         least(m.first_any, a.created_at), greatest(m.last_any, a.last_seen), m.n,
         m.os, m.browser
  from mine m
  join accounts a on a.id = m.acct
  where m.rn = 1
  union all
  select null, a.id, a.name, null, a.email, a.picture,
         coalesce(a.platform, 'web'), a.app_version,
         a.country, a.region, a.city,
         null, false, a.created_at, a.last_seen, 0::bigint,
         null::text, null::text
  from accounts a
  where not exists (select 1 from dev d where d.acct = a.id);

-- Version 31 — every usage event, recent and compact, in the shape of
-- `events` plus `n` (how many events the row stands for: 1 but for collapsed
-- presence rows), listen_ms and app_ms (null on recent rows: there the time
-- is worked out from the next event). Count presence kinds with sum(n).
create or replace view events_all as
  select e.id, e.at, e.listener_id, e.kind, e.song_id, e.song_title, e.song_artist, e.song_image, e.language,
         e.platform, e.app_version, e.country, e.region, e.city, e.error_kind, e.message, e.meta, e.verified,
         1 as n, null::integer as listen_ms, null::integer as app_ms
  from events e
  union all
  select o.id, o.at, d.listener_id, o.kind, s.song_id, s.song_title, s.song_artist, s.song_image, s.language,
         p.platform, p.app_version, p.country, p.region, p.city, o.error_kind, o.message, o.meta, o.verified,
         o.n, o.listen_ms, o.app_ms
  from events_old o
  left join event_devices d on d.id = o.device
  left join event_songs s on s.id = o.song
  left join event_places p on p.id = o.place;

-- --------------------------------------------------------- 11. functions --

-- Everything below is `security invoker`: the Worker's service role runs it,
-- the public roles cannot execute it (see section 12).

-- Window helper: 1..365 days.
create or replace function _days(p int) returns int
language sql immutable as $$ select least(greatest(coalesce(p, 7), 1), 365) $$;

-- Version 10 — the console counts PEOPLE signed in with Google, never
-- anonymous devices. A device counts when it belongs to an account (its
-- account_id, or the account's latest device). Anonymous rows stay in the
-- database; they are only left out of these answers. App errors are the
-- exception: every report counts, because a bug is a bug.
create or replace function signed_devices() returns table (listener_id text, account_id text)
language sql stable set search_path = public, pg_temp as $$
  select l.id, coalesce(l.account_id, (select a.id from accounts a where a.listener_id = l.id order by a.last_seen desc limit 1))
  from listeners l
  where l.account_id is not null or exists (select 1 from accounts a where a.listener_id = l.id);
$$;

-- The calendar day in India, where the console's days start.
create or replace function _ist_today() returns date
language sql stable as $$ select (now() at time zone 'Asia/Kolkata')::date $$;

-- Version 28 — roll finished India days of events into activity_days.
-- Days from the oldest event (at most p_max_days back) up to the day before
-- yesterday; each day once. Hourly from housekeeping, and at the end of this
-- file. A second caller while one is running simply returns 0.
create or replace function activity_rollup(p_max_days int default 400) returns int
language plpgsql set search_path = public, pg_temp set statement_timeout = '60s' as $$
declare
  v_last  date := _ist_today() - 2;
  v_first date;
  v_day   date;
  n       int := 0;
begin
  if not pg_try_advisory_xact_lock(hashtext('vinax.activity_rollup')) then return 0; end if;
  select (min(e.at) at time zone 'Asia/Kolkata')::date into v_first from events e;
  if v_first is null then return 0; end if;
  v_first := greatest(v_first, v_last - (least(greatest(coalesce(p_max_days, 400), 1), 3650) - 1));
  for v_day in
    select g::date from generate_series(v_first, v_last, interval '1 day') g
    where not exists (select 1 from activity_rolled r where r.day = g::date)
    order by 1
  loop
    delete from activity_days a where a.day = v_day;
    insert into activity_days (day, listener_id, events, plays, searches, heartbeats, errors)
    select v_day, coalesce(e.listener_id, ''), count(*),
           count(*) filter (where e.kind = 'play'), count(*) filter (where e.kind = 'search'),
           count(*) filter (where e.kind = 'heartbeat'), count(*) filter (where e.kind = 'error')
    from events e
    where e.at >= (v_day::timestamp at time zone 'Asia/Kolkata')
      and e.at <  ((v_day + 1)::timestamp at time zone 'Asia/Kolkata')
    group by 2;
    perform activity_detail_fill(v_day); -- v32
    insert into activity_rolled (day) values (v_day) on conflict (day) do nothing;
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- Version 28 — the first day activity_by_day(p_from) counts from raw events:
-- the first day from p_from that is not rolled. Days before the first rolled
-- day are skipped (they held no events when the rollup started; without this
-- a 60-day window that reaches back before the first event read every event).
create or replace function activity_raw_from(p_from date) returns date
language sql stable set search_path = public, pg_temp as $$
  select coalesce((
    select min(g::date)
    from generate_series(greatest(p_from, coalesce((select min(x.day) from activity_rolled x), p_from)), _ist_today(), interval '1 day') g
    where not exists (select 1 from activity_rolled x where x.day = g::date)
  ), _ist_today() + 1);
$$;

-- Version 28 — per device, per India day, from p_from to today: rolled days
-- from activity_days, every later day counted from raw events. Raw starts
-- at the first day that is not rolled, so a missed day is slower, never lost.
-- Version 30: the raw part is read in two pieces. Postgres plans a query
-- before it knows what activity_raw_from() answers, so with that as the only
-- bound it guessed "a third of the table" and read every row of events (on
-- a local copy the size of production, 2026-12-11: 870,000 rows to count the
-- 52,000 of two days, on every Dashboard load, twice). The first piece adds a
-- bound it can see, the last three India days, and so reads the `at` index;
-- the second piece holds any older day the rollup has not finished and does
-- not run at all when there is none (the usual case). Days never straddle
-- the two pieces.
create or replace function activity_by_day(p_from date)
returns table (day date, listener_id text, events int, plays int, searches int, heartbeats int, errors int)
language sql stable set search_path = public, pg_temp as $$
  select a.day, a.listener_id, a.events, a.plays, a.searches, a.heartbeats, a.errors
  from activity_days a
  where a.day >= p_from and a.day < (select activity_raw_from(p_from))
  union all
  select (e.at at time zone 'Asia/Kolkata')::date, coalesce(e.listener_id, ''), count(*)::int,
         (count(*) filter (where e.kind = 'play'))::int, (count(*) filter (where e.kind = 'search'))::int,
         (count(*) filter (where e.kind = 'heartbeat'))::int, (count(*) filter (where e.kind = 'error'))::int
  from events e
  where e.at >= ((select activity_raw_from(p_from))::timestamp at time zone 'Asia/Kolkata')
    and e.at >= ((_ist_today() - 3)::timestamp at time zone 'Asia/Kolkata')
  group by 1, 2
  union all
  select (e.at at time zone 'Asia/Kolkata')::date, coalesce(e.listener_id, ''), count(*)::int,
         (count(*) filter (where e.kind = 'play'))::int, (count(*) filter (where e.kind = 'search'))::int,
         (count(*) filter (where e.kind = 'heartbeat'))::int, (count(*) filter (where e.kind = 'error'))::int
  from events e
  where (select activity_raw_from(p_from)) < _ist_today() - 3
    and e.at >= ((select activity_raw_from(p_from))::timestamp at time zone 'Asia/Kolkata')
    and e.at <  ((_ist_today() - 3)::timestamp at time zone 'Asia/Kolkata')
  group by 1, 2;
$$;

-- Version 32 — one India day per device, the part activity_days did not
-- hold before: listening seconds (listen_time's rule, the last stretch of the
-- day ending at midnight), plays per language, the ten most played artists
-- and the last event. Raw rows (events) and compact rows (events_old) both
-- count, so it works for any day still in either table.
create or replace function _activity_detail(p_day date)
returns table (listener_id text, listen_s int, langs jsonb, artists jsonb, last_at timestamptz)
language sql stable set search_path = public, pg_temp as $$
  with b as (
    select (p_day::timestamp at time zone 'Asia/Kolkata') as t0, ((p_day + 1)::timestamp at time zone 'Asia/Kolkata') as t1
  ),
  ev as (
    select e.listener_id, e.kind, e.at, e.id, e.language, e.song_artist
    from events e
    where e.at >= (select t0 from b) and e.at < (select t1 from b) and e.listener_id is not null
  ),
  od as (
    select d.listener_id, o.kind, o.at, o.n, o.listen_ms, so.language, so.song_artist
    from events_old o
    join event_devices d on d.id = o.device
    left join event_songs so on so.id = o.song
    where o.at >= (select t0 from b) and o.at < (select t1 from b) and d.listener_id is not null
  ),
  spans as (
    select x.listener_id,
           greatest(0, extract(epoch from least(coalesce(x.nxt, least(now(), (select t1 from b))), x.at + interval '6 minutes') - x.at)) as sec
    from (
      select ev.listener_id, ev.kind, ev.at, lead(ev.at) over (partition by ev.listener_id order by ev.at, ev.id) as nxt
      from ev where ev.kind in ('play', 'heartbeat', 'pause', 'open')
    ) x
    where x.kind in ('play', 'heartbeat')
    union all
    select od.listener_id, od.listen_ms / 1000.0 from od where od.listen_ms is not null
  ),
  secs as (select spans.listener_id, round(sum(spans.sec))::int as s from spans group by 1),
  plays as (
    select ev.listener_id, coalesce(nullif(ev.language, ''), 'unknown') as lang, ev.song_artist, 1 as n from ev where ev.kind = 'play'
    union all
    select od.listener_id, coalesce(nullif(od.language, ''), 'unknown'), od.song_artist, od.n from od where od.kind = 'play'
  ),
  la as (
    select t.listener_id, jsonb_object_agg(t.lang, t.c) as langs
    from (select plays.listener_id, plays.lang, sum(plays.n)::int as c from plays group by 1, 2) t
    group by 1
  ),
  ar as (
    select t.listener_id, jsonb_object_agg(t.song_artist, t.c) as artists
    from (
      select y.*, row_number() over (partition by y.listener_id order by y.c desc, y.song_artist) as rn
      from (select plays.listener_id, plays.song_artist, sum(plays.n)::int as c from plays
            where plays.song_artist is not null and plays.song_artist <> '' group by 1, 2) y
    ) t
    where t.rn <= 10
    group by 1
  ),
  seen as (
    select z.listener_id, max(z.at) as last_at
    from (select ev.listener_id, ev.at from ev union all select od.listener_id, od.at from od) z
    group by 1
  )
  select seen.listener_id, coalesce(secs.s, 0), coalesce(la.langs, '{}'::jsonb), coalesce(ar.artists, '{}'::jsonb), seen.last_at
  from seen
  left join secs on secs.listener_id = seen.listener_id
  left join la on la.listener_id = seen.listener_id
  left join ar on ar.listener_id = seen.listener_id;
$$;

-- Version 32 — write _activity_detail into the day's activity_days rows and
-- mark the whole day detailed (rows without a device stay at zero).
create or replace function activity_detail_fill(p_day date) returns int
language plpgsql set search_path = public, pg_temp as $$
declare n int;
begin
  update activity_days a
     set listen_s = d.listen_s, langs = d.langs, artists = d.artists, last_at = d.last_at, detailed = true
    from _activity_detail(p_day) d
   where a.day = p_day and a.listener_id = d.listener_id;
  get diagnostics n = row_count;
  update activity_days set detailed = true where day = p_day and not detailed;
  return n;
end;
$$;

-- Version 32 — days rolled before 32 have no detail yet: fill up to p_days of
-- them per call, newest first (the console's 30 and 90-day windows need those
-- first). At the end of this file for every day, and hourly from housekeeping
-- for anything left. Answers how many days it filled.
create or replace function activity_backfill(p_days int default 3) returns int
language plpgsql set search_path = public, pg_temp set statement_timeout = '60s' as $$
declare v_day date; n int := 0;
begin
  if not pg_try_advisory_xact_lock(hashtext('vinax.activity_rollup')) then return 0; end if;
  for v_day in
    select distinct a.day from activity_days a where not a.detailed
    order by 1 desc limit least(greatest(coalesce(p_days, 3), 1), 400)
  loop
    perform activity_detail_fill(v_day);
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- Version 32 — per device, per India day from p_from to today, everything the
-- people pages add up: rolled days from activity_days, the days not rolled
-- yet (usually yesterday and today) worked out from raw events. Rows without
-- a device are left out.
create or replace function activity_full(p_from date)
returns table (day date, listener_id text, events int, plays int, listen_s int, langs jsonb, artists jsonb, last_at timestamptz)
language plpgsql stable set search_path = public, pg_temp set plan_cache_mode = force_custom_plan as $$
#variable_conflict use_column
declare v_raw date := activity_raw_from(p_from); v_day date;
begin
  return query
    select a.day, a.listener_id, a.events, a.plays, a.listen_s, a.langs, a.artists, a.last_at
    from activity_days a
    where a.day >= p_from and a.day < v_raw and a.listener_id <> '';
  for v_day in select g::date from generate_series(v_raw, _ist_today(), interval '1 day') g loop
    return query
      select v_day, d.listener_id, coalesce(c.events, 0), coalesce(c.plays, 0), d.listen_s, d.langs, d.artists, d.last_at
      from _activity_detail(v_day) d
      left join (
        select e.listener_id, count(*)::int as events, (count(*) filter (where e.kind = 'play'))::int as plays
        from events e
        where e.at >= (v_day::timestamp at time zone 'Asia/Kolkata') and e.at < ((v_day + 1)::timestamp at time zone 'Asia/Kolkata')
          and e.listener_id is not null
        group by 1
      ) c on c.listener_id = d.listener_id;
  end loop;
end;
$$;

-- Dashboard tiles. Old key names (listeners, newListeners24h) are kept and
-- now mean signed-in users too. Version 28: the 7 / 14 / 30 / 60-day tiles
-- count whole India days ending today, from activity_by_day (a few thousand
-- rows); today, yesterday, 24 and 48 hours still come from raw events.
create or replace function stats_overview() returns jsonb
language sql stable set search_path = public, pg_temp as $$
  with s as (select * from signed_devices()),
  t as (select _ist_today() as d, (_ist_today()::timestamp at time zone 'Asia/Kolkata') as t0),
  per as (
    select s.account_id,
           sum(a.plays) filter (where a.day > t.d - 7)                     as plays7,
           sum(a.plays) filter (where a.day <= t.d - 7 and a.day > t.d - 14) as plays_prev7,
           bool_or(a.day > t.d - 7)                                         as w,
           bool_or(a.day <= t.d - 7 and a.day > t.d - 14)                   as w_prev,
           bool_or(a.day > t.d - 30)                                        as m,
           bool_or(a.day <= t.d - 30)                                       as m_prev
    from activity_by_day(_ist_today() - 59) a join s on s.listener_id = a.listener_id, t
    group by s.account_id
  ),
  ev as materialized (
    select e.kind, e.at, s.account_id
    from events e join s on s.listener_id = e.listener_id, t
    where e.at > least(t.t0 - interval '1 day', now() - interval '48 hours')
  ),
  live as (
    select s.account_id, bool_or(l.is_playing) as playing
    from listeners l join s on s.listener_id = l.id
    where l.last_seen > now() - interval '90 seconds'
    group by 1
  )
  select jsonb_build_object(
    'activeNow',         (select count(*) from live),
    'playingNow',        (select count(*) from live where playing),
    'users',             (select count(*) from accounts),
    'listeners',         (select count(*) from accounts),
    'accounts',          (select count(*) from accounts),
    'newListeners24h',   (select count(*) from accounts where created_at > now() - interval '24 hours'),
    'newAccounts7d',     (select count(*) from accounts where created_at > now() - interval '7 days'),
    'newAccountsPrev7d', (select count(*) from accounts where created_at <= now() - interval '7 days' and created_at > now() - interval '14 days'),
    'playsToday',        (select count(*) from ev, t where kind = 'play' and at >= t.t0),
    'playsYesterday',    (select count(*) from ev, t where kind = 'play' and at >= t.t0 - interval '1 day' and at < t.t0),
    'plays24h',          (select count(*) from ev where kind = 'play' and at > now() - interval '24 hours'),
    'plays7d',           (select coalesce(sum(plays7), 0) from per),
    'playsPrev7d',       (select coalesce(sum(plays_prev7), 0) from per),
    'errors24h',         (select count(*) from events where kind = 'error' and at > now() - interval '24 hours'),
    'errorsPrev24h',     (select count(*) from events where kind = 'error' and at <= now() - interval '24 hours' and at > now() - interval '48 hours'),
    'dau',               (select count(distinct account_id) from ev where at > now() - interval '24 hours'),
    'dauPrev',           (select count(distinct account_id) from ev where at <= now() - interval '24 hours' and at > now() - interval '48 hours'),
    'wau',               (select count(*) from per where w),
    'wauPrev',           (select count(*) from per where w_prev),
    'mau',               (select count(*) from per where m),
    'mauPrev',           (select count(*) from per where m_prev),
    'feedbackNew',       (select count(*) from feedback where status = 'new'),
    'pushDevices',       (select count(*) from push_devices where active and account_id is not null),
    'pushPeople',        (select count(distinct account_id) from push_devices where active and account_id is not null),
    'roomsActive',       (select count(*) from rooms where updated_at > now() - interval '15 minutes')
  );
$$;

-- Daily series in India's calendar, every day present (zero-filled).
-- plays, searches and listeners (distinct people) come from signed-in users;
-- errors count every report; newListeners = Google accounts created that day.
create or replace function stats_timeline(p_days int default 14) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  with bounds as (select _ist_today() - (_days(p_days) - 1) as d0),
  days as (
    select generate_series((select d0 from bounds), _ist_today(), '1 day')::date as day
  ),
  s as (select * from signed_devices()),
  act as materialized (select * from activity_by_day((select d0 from bounds))),
  ev as (
    select a.day, sum(a.plays) as plays, sum(a.searches) as searches, sum(a.heartbeats) as heartbeats,
           count(distinct s.account_id) as listeners
    from act a join s on s.listener_id = a.listener_id
    group by 1
  ),
  err as (select a.day, sum(a.errors) as errors from act a group by 1),
  fresh as (
    select (created_at at time zone 'Asia/Kolkata')::date as day, count(*) as new_users
    from accounts
    where created_at >= ((select d0 from bounds)::timestamp at time zone 'Asia/Kolkata')
    group by 1
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'day', to_char(d.day, 'YYYY-MM-DD'),
      'plays', coalesce(ev.plays, 0),
      'listeners', coalesce(ev.listeners, 0),
      'newListeners', coalesce(fresh.new_users, 0),
      'errors', coalesce(err.errors, 0),
      'searches', coalesce(ev.searches, 0),
      'heartbeats', coalesce(ev.heartbeats, 0)
    ) order by d.day), '[]'::jsonb)
  from days d
  left join ev on ev.day = d.day
  left join err on err.day = d.day
  left join fresh on fresh.day = d.day;
$$;

-- Top songs, artists and languages played by signed-in users, plus what is
-- rising against the previous window. `listeners` = distinct people.
create or replace function stats_music(p_days int default 7, p_limit int default 25) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  with s as (select * from signed_devices()),
  ev as (
    select e.song_id, e.song_title, e.song_artist, e.song_image, e.language, s.account_id, e.at
    from events_all e join s on s.listener_id = e.listener_id
    where e.kind = 'play' and e.at > now() - make_interval(days => _days(p_days))
  ),
  prev as (
    select e.song_title, e.song_artist, count(*) as plays
    from events_all e join s on s.listener_id = e.listener_id
    where e.kind = 'play'
      and e.at <= now() - make_interval(days => _days(p_days))
      and e.at >  now() - make_interval(days => _days(p_days) * 2)
    group by 1, 2
  ),
  songs as (
    select song_id, song_title, song_artist, max(song_image) as image,
           count(*) as plays, count(distinct account_id) as listeners
    from ev where song_title is not null
    group by 1, 2, 3
  )
  select jsonb_build_object(
    'songs', coalesce((select jsonb_agg(t) from (
        select s2.song_id as id, s2.song_title as title, s2.song_artist as artist, s2.image, s2.plays, s2.listeners,
               coalesce(p.plays, 0) as prev_plays
        from songs s2 left join prev p using (song_title, song_artist)
        order by s2.plays desc, s2.listeners desc limit least(p_limit, 200)) t), '[]'::jsonb),
    'artists', coalesce((select jsonb_agg(t) from (
        select song_artist as artist, count(*) as plays, count(distinct account_id) as listeners
        from ev where song_artist is not null group by 1 order by plays desc limit least(p_limit, 200)) t), '[]'::jsonb),
    'languages', coalesce((select jsonb_agg(t) from (
        select coalesce(nullif(language, ''), 'unknown') as language, count(*) as plays, count(distinct account_id) as listeners
        from ev group by 1 order by plays desc limit 40) t), '[]'::jsonb),
    'rising', coalesce((select jsonb_agg(t) from (
        select s2.song_id as id, s2.song_title as title, s2.song_artist as artist, s2.image, s2.plays, coalesce(p.plays, 0) as prev_plays
        from songs s2 left join prev p using (song_title, song_artist)
        where s2.plays > coalesce(p.plays, 0)
        order by (s2.plays - coalesce(p.plays, 0)) desc, s2.plays desc limit 25) t), '[]'::jsonb)
  );
$$;

-- Where signed-in users are (edge geo, never IPs): countries, states, cities.
-- Version 30: one pass makes a row per place and person (a few thousand),
-- and the three lists count from those. Before, every event of the window
-- was sorted three times to count the distinct people (305 MB of temporary
-- files for 90 days on a local copy the size of production). Equal rows now
-- have a fixed order.
-- PL/pgSQL so the query is planned with the window it is asked for.
create or replace function stats_geo(p_days int default 7) returns jsonb
language plpgsql stable set search_path = public, pg_temp set plan_cache_mode = force_custom_plan as $$
begin
  return (
  with s as (select * from signed_devices()),
  ev as (
    select e.country, e.region, e.city, s.account_id, count(*) filter (where e.kind = 'play') as plays
    from events_all e join s on s.listener_id = e.listener_id
    where e.at > now() - make_interval(days => _days(p_days))
    group by 1, 2, 3, 4
  )
  select jsonb_build_object(
    'countries', coalesce((select jsonb_agg(t) from (
        select coalesce(country, 'XX') as country, count(distinct account_id) as listeners,
               sum(plays)::bigint as plays
        from ev group by 1 order by listeners desc, plays desc, 1 limit 60) t), '[]'::jsonb),
    'regions', coalesce((select jsonb_agg(t) from (
        select coalesce(country, 'XX') as country, coalesce(region, 'Unknown') as region,
               count(distinct account_id) as listeners, sum(plays)::bigint as plays
        from ev group by 1, 2 order by listeners desc, plays desc, 1, 2 limit 100) t), '[]'::jsonb),
    'cities', coalesce((select jsonb_agg(t) from (
        select coalesce(country, 'XX') as country, region, coalesce(city, 'Unknown') as city,
               count(distinct account_id) as listeners, sum(plays)::bigint as plays
        from ev group by 1, 2, 3 order by listeners desc, plays desc, 1, 2, 3 limit 150) t), '[]'::jsonb)
  )
  );
end;
$$;

-- Platforms and app versions of signed-in users (one row per person in the
-- directory). `listeners` and `accounts` are kept as aliases of `users`.
create or replace function stats_platforms() returns jsonb
language sql stable set search_path = public, pg_temp as $$
  with p as (
    select coalesce(nullif(platform, ''), 'web') as platform, app_version from directory where account_id is not null
  )
  select jsonb_build_object(
    'platforms', coalesce((select jsonb_agg(t) from (
        select platform, count(*) as users, count(*) as listeners, count(*) as accounts
        from p group by 1 order by 2 desc) t), '[]'::jsonb),
    'versions', coalesce((select jsonb_agg(t) from (
        select platform, coalesce(app_version, 'unknown') as "appVersion", count(*) as users, count(*) as listeners
        from p group by 1, 2 order by users desc limit 60) t), '[]'::jsonb)
  );
$$;

-- Engagement of signed-in users: hour-of-week heat map (IST), event mix,
-- platforms, per-day plays per person, and segments of accounts.
-- Version 30: the window's events are read once and counted into four small
-- sets of groups (kind × person, platform × person, person × day, weekday ×
-- hour); every number below comes from those. Before, each list sorted every
-- event of the window again to count distinct people (278 MB of temporary
-- files for 90 days on a local copy the size of production). Equal rows now
-- have a fixed order.
-- PL/pgSQL so the query is planned with the window it is asked for (a
-- 7-day page reads 7 days through the index, not the whole table).
create or replace function stats_engagement(p_days int default 7) returns jsonb
language plpgsql stable set search_path = public, pg_temp set plan_cache_mode = force_custom_plan as $$
begin
  return (
  with s as (select * from signed_devices()),
  ev as materialized (
    select e.kind, e.n, coalesce(nullif(e.platform, ''), 'web') as platform, s.account_id,
           (e.at at time zone 'Asia/Kolkata')::date as day,
           extract(dow  from (e.at at time zone 'Asia/Kolkata'))::int as d,
           extract(hour from (e.at at time zone 'Asia/Kolkata'))::int as h
    from events_all e join s on s.listener_id = e.listener_id
    where e.at > now() - make_interval(days => _days(p_days))
  ),
  by_kind     as (select kind, account_id, sum(n) as n from ev group by 1, 2),
  by_platform as (select platform, account_id, sum(n) as n from ev group by 1, 2),
  by_day      as (select account_id, day, count(*) filter (where kind = 'play') as plays from ev group by 1, 2),
  hm          as (select d, h, sum(n)::int as n from ev where kind in ('play', 'heartbeat') group by 1, 2),
  grid as (
    select gd.d, gh.h, coalesce(hm.n, 0) as n
    from generate_series(0, 6) gd(d) cross join generate_series(0, 23) gh(h)
    left join hm on hm.d = gd.d and hm.h = gh.h
  ),
  per as (
    select account_id, sum(plays)::bigint as plays, count(*) as days
    from by_day group by 1
  )
  select jsonb_build_object(
    'byKind', coalesce((select jsonb_agg(t) from (
        select kind, sum(n)::bigint as n, count(*) as listeners from by_kind group by 1 order by n desc, 1) t), '[]'::jsonb),
    'byPlatform', coalesce((select jsonb_agg(t) from (
        select platform, sum(n)::bigint as n, count(*) as listeners
        from by_platform group by 1 order by n desc, 1) t), '[]'::jsonb),
    'hourly', jsonb_build_object(
        'cells', (select jsonb_agg(cells order by d) from (select d, jsonb_agg(n order by h) as cells from grid group by d) r),
        'peak', (select jsonb_build_object('day', d, 'hour', h, 'n', n) from hm where n > 0 order by n desc, d, h limit 1)),
    'perUser', jsonb_build_object(
        'people', (select count(*) from per),
        'playsPerPerson', (select round(avg(plays)::numeric, 1) from per),
        'daysPerPerson', (select round(avg(days)::numeric, 1) from per),
        'buckets', jsonb_build_object(
          'light', (select count(*) from per where plays between 1 and 9),
          'regular', (select count(*) from per where plays between 10 and 49),
          'heavy', (select count(*) from per where plays >= 50))),
    'segments', jsonb_build_object(
        'new7d',       (select count(*) from accounts where created_at > now() - interval '7 days'),
        'returning7d', (select count(*) from accounts where last_seen > now() - interval '7 days' and created_at <= now() - interval '7 days'),
        'inactive30d', (select count(*) from accounts where last_seen <= now() - interval '7 days' and last_seen > now() - interval '30 days'),
        'dormant',     (select count(*) from accounts where last_seen <= now() - interval '30 days'),
        'power',       (select count(*) from (
                          select s.account_id from events_all e join s on s.listener_id = e.listener_id
                          where e.kind = 'play' and e.at > now() - interval '30 days' group by 1 having count(*) >= 20) p)),
    'total', (select coalesce(sum(n), 0)::bigint from by_kind)
  )
  );
end;
$$;

-- Weekly cohorts of signed-in users. Version 14: a cohort is the people
-- who first signed in with Google that week (Monday to Sunday, India time).
-- Came back after 1 day = used the app on the next calendar day (India
-- time); after 7 days = on any of days 2–7; after 30 days = on any of days
-- 8–30. Each rate counts only people whose window is already over (d1Of,
-- d7Of, d30Of), so a young cohort is not shown as people who left.
create or replace function stats_retention(p_weeks int default 8) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  with s as (select * from signed_devices()),
  cohorts as (
    select a.id as account_id, (a.created_at at time zone 'Asia/Kolkata')::date as join_day
    from accounts a
    where a.created_at >= ((date_trunc('week', _ist_today()) - make_interval(weeks => least(greatest(coalesce(p_weeks, 8), 1), 26) - 1))::timestamp at time zone 'Asia/Kolkata')
  ),
  seen as (
    select distinct s.account_id, (e.at at time zone 'Asia/Kolkata')::date as day
    from events_all e join s on s.listener_id = e.listener_id
    where s.account_id in (select account_id from cohorts) and e.at > now() - interval '220 days'
  ),
  back as (
    select c.account_id, c.join_day, date_trunc('week', c.join_day)::date as week,
           coalesce(bool_or(d.day = c.join_day + 1), false) as d1,
           coalesce(bool_or(d.day between c.join_day + 2 and c.join_day + 7), false) as d7,
           coalesce(bool_or(d.day between c.join_day + 8 and c.join_day + 30), false) as d30
    from cohorts c left join seen d on d.account_id = c.account_id
    group by 1, 2, 3
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'week', to_char(r.week, 'YYYY-MM-DD'), 'size', r.size,
      'd1', r.d1, 'd7', r.d7, 'd30', r.d30, 'd1Of', r.d1_of, 'd7Of', r.d7_of, 'd30Of', r.d30_of
    ) order by r.week desc), '[]'::jsonb)
  from (
    select week, count(*) as size,
           count(*) filter (where d1 and join_day + 1 < _ist_today()) as d1,
           count(*) filter (where d7 and join_day + 7 < _ist_today()) as d7,
           count(*) filter (where d30 and join_day + 30 < _ist_today()) as d30,
           count(*) filter (where join_day + 1 < _ist_today()) as d1_of,
           count(*) filter (where join_day + 7 < _ist_today()) as d7_of,
           count(*) filter (where join_day + 30 < _ist_today()) as d30_of
    from back group by week
  ) r;
$$;

-- The sign-up journey: of everyone who opened the app in the window, how
-- many played a song, signed in with Google, and came back on another day
-- after signing in. Aggregate numbers only; no device is listed anywhere.
-- Version 30: PL/pgSQL so the query is planned with the window it is asked
-- for (today or 7 days read the `at` index instead of every event).
create or replace function stats_funnel(p_days int default 7) returns jsonb
language plpgsql stable set search_path = public, pg_temp set plan_cache_mode = force_custom_plan as $$
begin
  return (
  with ev as (
    select listener_id, kind, (at at time zone 'Asia/Kolkata')::date as day from events_all
    where at > now() - make_interval(days => _days(p_days)) and listener_id is not null
  ),
  s as (select * from signed_devices()),
  opened as (select distinct listener_id from ev),
  played as (select distinct listener_id from ev where kind in ('play', 'heartbeat', 'complete')),
  signed as (select o.listener_id, s.account_id from opened o join s on s.listener_id = o.listener_id),
  back as (
    select distinct sg.account_id from signed sg join ev e on e.listener_id = sg.listener_id
    group by sg.account_id having count(distinct e.day) >= 2
  )
  select jsonb_build_array(
    jsonb_build_object('id', 'open',   'label', 'Opened the app', 'listeners', (select count(*) from opened)),
    jsonb_build_object('id', 'play',   'label', 'Played a song',  'listeners', (select count(*) from played)),
    jsonb_build_object('id', 'signin', 'label', 'Signed in with Google', 'listeners', (select count(distinct account_id) from signed)),
    jsonb_build_object('id', 'return', 'label', 'Came back another day', 'listeners', (select count(*) from back))
  )
  );
end;
$$;

-- Songs signed-in users skip: skip rate among songs with at least p_min plays.
create or replace function stats_skips(p_days int default 7, p_min int default 5) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  with s as (select * from signed_devices()),
  ev as (
    select e.kind, e.song_id, e.song_title, e.song_artist, e.song_image, e.at
    from events_all e join s on s.listener_id = e.listener_id
    where e.kind in ('play', 'skip') and e.at > now() - make_interval(days => _days(p_days))
      and e.song_id is not null and e.song_id <> ''
  ),
  agg as (
    select song_id,
           (array_agg(coalesce(song_title, '')  order by at desc))[1] as title,
           (array_agg(coalesce(song_artist, '') order by at desc))[1] as artist,
           (array_agg(coalesce(song_image, '')  order by at desc))[1] as image,
           count(*) filter (where kind = 'play') as plays,
           count(*) filter (where kind = 'skip') as skips
    from ev group by 1
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', song_id, 'title', title, 'artist', artist, 'image', image,
      -- A skip whose play fell just before the window can push skips above
      -- plays; a rate is a percentage, so it is capped at 100.
      'plays', plays, 'skips', skips, 'rate', least(100, round(skips::numeric * 100 / plays))::int
    ) order by (skips::numeric / plays) desc, skips desc), '[]'::jsonb)
  from (select * from agg where plays >= greatest(coalesce(p_min, 1), 1) and skips > 0 order by (skips::numeric / plays) desc, skips desc limit 50) r;
$$;

-- An error message with the song names, ids and numbers taken out, so the
-- same problem on 14 songs is one row.
create or replace function _error_shape(p_message text) returns text
language sql immutable as $$
  select left(btrim(regexp_replace(regexp_replace(regexp_replace(coalesce(p_message, ''),
    '"[^"]*"|“[^”]*”|''[^'']*''', '…', 'g'),
    '[[:alnum:]_.:/-]*[0-9][[:alnum:]_.:/-]*', '#', 'g'),
    '[[:space:]]+', ' ', 'g')), 300)
$$;

-- App errors (every report counts). Similar messages are one group with its
-- fingerprint (md5 of kind + shape), how many people hit it, and the owner's
-- status for it from error_status.
create or replace function stats_errors(p_days int default 7, p_limit int default 50) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  with s as (select * from signed_devices()),
  ev as (
    select e.at, coalesce(nullif(e.error_kind, ''), 'error') as error_kind, coalesce(e.message, '') as message,
           _error_shape(e.message) as shape, e.platform, e.app_version, s.account_id
    from events_all e left join s on s.listener_id = e.listener_id
    where e.kind = 'error' and e.at > now() - make_interval(days => _days(p_days))
  ),
  days as (
    select generate_series(_ist_today() - (_days(p_days) - 1), _ist_today(), '1 day')::date as day
  ),
  grp as (
    select md5(error_kind || '|' || shape) as fingerprint, error_kind, shape,
           count(*) as hits, count(distinct account_id) as users, count(distinct message) as variants,
           max(at) as last_seen, min(at) as first_seen,
           (array_agg(message order by at desc))[1] as message,
           (array_agg(distinct message))[1:3] as samples,
           array_agg(distinct coalesce(platform, 'web')) as platforms,
           array_agg(distinct app_version) filter (where app_version is not null) as versions
    from ev group by 1, 2, 3
  )
  select jsonb_build_object(
    'total', (select count(*) from ev),
    'groups', (select count(*) from grp),
    'users', (select count(distinct account_id) from ev),
    'byDay', coalesce((select jsonb_agg(jsonb_build_object('day', to_char(d.day, 'YYYY-MM-DD'), 'hits', coalesce(x.n, 0)) order by d.day)
        from days d left join (select (at at time zone 'Asia/Kolkata')::date as day, count(*) as n from ev group by 1) x on x.day = d.day), '[]'::jsonb),
    'top', coalesce((select jsonb_agg(t) from (
        select g.fingerprint, g.error_kind as "errorKind", g.message, g.shape, g.samples, g.variants,
               g.hits, g.users, g.last_seen as "lastSeen", g.first_seen as "firstSeen", g.platforms, g.versions,
               coalesce(st.status, 'new') as status, st.note
        from grp g left join error_status st on st.fingerprint = g.fingerprint
        order by g.hits desc limit least(coalesce(p_limit, 50), 300)) t), '[]'::jsonb)
  );
$$;

-- Version 24 — Songs With Problems (console): the songs that most often fail
-- to play, and the songs most often opened with no lyrics, in the last
-- p_days days (1..365). Every device counts, like App Errors. Only playback
-- errors the app sent with their song count (older apps sent none); `failed` counts the reports where
-- no source was left to try (the song did not play at all), `errors` every
-- report (a retry that then worked included). `people` is signed-in users
-- plus devices nobody signed in on; `blocked` says the song is already on
-- the blocklist. p_limit (1..200) rows per list.
create or replace function stats_song_problems(p_days int default 7, p_limit int default 50) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  with s as (select * from signed_devices()),
  ev as (
    select e.kind, e.at, e.song_id, e.song_title, e.song_artist, e.song_image, coalesce(e.message, '') as message,
           coalesce(s.account_id, e.listener_id) as person
    from events_all e left join s on s.listener_id = e.listener_id
    where e.kind in ('error', 'lyric-miss') and e.at > now() - make_interval(days => _days(p_days))
      and e.song_id is not null and e.song_id <> ''
      and (e.kind = 'lyric-miss' or e.error_kind = 'playback')
  ),
  agg as (
    select kind, song_id,
           (array_agg(coalesce(song_title, '')  order by at desc))[1] as title,
           (array_agg(coalesce(song_artist, '') order by at desc))[1] as artist,
           (array_agg(coalesce(song_image, '')  order by at desc))[1] as image,
           count(*) as n,
           count(*) filter (where message like '%no sources left%') as failed,
           count(distinct person) as people,
           max(at) as last_seen
    from ev group by 1, 2
  ),
  lim as (select least(greatest(coalesce(p_limit, 50), 1), 200) as n)
  select jsonb_build_object(
    'playbackErrors', (select count(*) from ev where kind = 'error'),
    'failedPlays',    (select count(*) from ev where kind = 'error' and message like '%no sources left%'),
    'songsFailing',   (select count(*) from agg where kind = 'error'),
    'lyricMisses',    (select count(*) from ev where kind = 'lyric-miss'),
    'songsNoLyrics',  (select count(*) from agg where kind = 'lyric-miss'),
    'playback', coalesce((select jsonb_agg(jsonb_build_object(
        'id', a.song_id, 'title', a.title, 'artist', a.artist, 'image', a.image,
        'errors', a.n, 'failed', a.failed, 'people', a.people, 'lastSeen', a.last_seen,
        'blocked', exists (select 1 from blocked_content b where b.kind = 'song' and lower(b.value) = lower(a.song_id))
      ) order by a.failed desc, a.n desc, a.people desc, a.song_id)
      from (select * from agg where kind = 'error' order by failed desc, n desc, people desc, song_id limit (select n from lim)) a), '[]'::jsonb),
    'lyrics', coalesce((select jsonb_agg(jsonb_build_object(
        'id', a.song_id, 'title', a.title, 'artist', a.artist, 'image', a.image,
        'misses', a.n, 'people', a.people, 'lastSeen', a.last_seen,
        'blocked', exists (select 1 from blocked_content b where b.kind = 'song' and lower(b.value) = lower(a.song_id))
      ) order by a.n desc, a.people desc, a.song_id)
      from (select * from agg where kind = 'lyric-miss' order by n desc, people desc, song_id limit (select n from lim)) a), '[]'::jsonb)
  );
$$;

-- Version 24 — A/B test results (console): each version of the test `p_key`
-- side by side, from the recommendation events of the last p_days days
-- (1..365). Only rec_served and rec_outcome carry an exposure map
-- (meta.exp = { test key: version }), so only recommendation tests have
-- results; a test the app logs no exposure for answers no versions.
--   people          people exposed: signed-in users, plus devices nobody signed in on
--   served          automatic continuations queued for them
--   outcomes        automatic songs that played and ended (complete, skip,
--                   early_skip or partial, by the app's own thresholds)
--   completeRate, skipRate, earlySkipRate, likedRate   % of outcomes (one decimal)
--   playsPerPerson  outcomes / people
--   returnOf, returned, returnRate   of the people first exposed over 7 days
--                   ago, how many used the app again on a later India day
--                   within 7 days of that first exposure
--   enough          the version reached minPeople people and minOutcomes outcomes
-- `enough` at the top is true when at least two versions each have enough.
create or replace function stats_experiment(p_key text, p_days int default 30) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  with s as (select * from signed_devices()),
  k as (select left(btrim(coalesce(p_key, '')), 40) as key, 30 as min_people, 100 as min_outcomes),
  ev as (
    select e.kind, e.at, e.listener_id, coalesce(s.account_id, e.listener_id) as person,
           left(e.meta -> 'exp' ->> (select key from k), 24) as arm,
           e.meta ->> 'outcome' as outcome,
           (e.meta ->> 'liked') = 'true' as liked
    from events_all e left join s on s.listener_id = e.listener_id
    where e.kind in ('rec_served', 'rec_outcome') and e.at > now() - make_interval(days => _days(p_days))
      and (select key from k) <> ''
      and jsonb_typeof(e.meta -> 'exp') = 'object'
      and coalesce(e.meta -> 'exp' ->> (select key from k), '') <> ''
  ),
  firsts as (
    select arm, person, min(at) as first_at from ev where kind = 'rec_served' group by 1, 2
  ),
  -- v31: every exposed person's devices, then one read of their activity
  -- (a look-up per person would join the whole history each time).
  dev as (
    select f.person, s2.listener_id from firsts f join s s2 on s2.account_id = f.person
    union
    select f.person, f.person from firsts f
  ),
  act as materialized (
    select e2.listener_id, e2.at from events_all e2
    where e2.listener_id = any (array(select listener_id from dev)) and e2.at > (select min(first_at) from firsts)
  ),
  back as materialized (
    select distinct f.arm, f.person
    from act e2 join dev d on d.listener_id = e2.listener_id join firsts f on f.person = d.person
    where e2.at > f.first_at and e2.at <= f.first_at + interval '7 days'
      and (e2.at at time zone 'Asia/Kolkata')::date > (f.first_at at time zone 'Asia/Kolkata')::date
  ),
  ret as materialized (
    select f.arm, f.person,
           f.first_at <= now() - interval '7 days' as eligible,
           b.person is not null as returned
    from firsts f left join back b on b.arm = f.arm and b.person = f.person
  ),
  arms as (
    select a.arm,
           (select count(*) from firsts f where f.arm = a.arm) as people,
           count(*) filter (where a.kind = 'rec_served') as served,
           count(*) filter (where a.kind = 'rec_outcome') as outcomes,
           count(*) filter (where a.kind = 'rec_outcome' and a.outcome = 'complete') as complete,
           count(*) filter (where a.kind = 'rec_outcome' and a.outcome = 'skip') as skip,
           count(*) filter (where a.kind = 'rec_outcome' and a.outcome = 'early_skip') as early_skip,
           count(*) filter (where a.kind = 'rec_outcome' and a.outcome = 'partial') as partial,
           count(*) filter (where a.kind = 'rec_outcome' and a.liked) as liked,
           (select count(*) from ret r where r.arm = a.arm and r.eligible) as return_of,
           (select count(*) from ret r where r.arm = a.arm and r.eligible and r.returned) as returned
    from ev a group by a.arm
  ),
  res as (
    select a.*, (a.people >= (select min_people from k) and a.outcomes >= (select min_outcomes from k)) as enough
    from arms a
  )
  select jsonb_build_object(
    'key', (select key from k),
    'days', _days(p_days),
    'minPeople', (select min_people from k),
    'minOutcomes', (select min_outcomes from k),
    'enough', (select count(*) from res where enough) >= 2,
    'variants', coalesce((select jsonb_agg(jsonb_build_object(
        'variant', o.arm, 'people', o.people, 'served', o.served, 'outcomes', o.outcomes,
        'complete', o.complete, 'skip', o.skip, 'earlySkip', o.early_skip, 'partial', o.partial, 'liked', o.liked,
        'completeRate',  case when o.outcomes > 0 then round(o.complete::numeric * 100 / o.outcomes, 1) end,
        'skipRate',      case when o.outcomes > 0 then round(o.skip::numeric * 100 / o.outcomes, 1) end,
        'earlySkipRate', case when o.outcomes > 0 then round(o.early_skip::numeric * 100 / o.outcomes, 1) end,
        'likedRate',     case when o.outcomes > 0 then round(o.liked::numeric * 100 / o.outcomes, 1) end,
        'playsPerPerson', case when o.people > 0 then round(o.outcomes::numeric / o.people, 1) end,
        'returnOf', o.return_of, 'returned', o.returned,
        'returnRate', case when o.return_of > 0 then round(o.returned::numeric * 100 / o.return_of, 1) end,
        'enough', o.enough
      ) order by o.arm) from res o), '[]'::jsonb)
  );
$$;

-- Version 11 — Trending (console): songs, artists and languages played by
-- signed-in users in this window against the window of the same length just
-- before it. The window starts at midnight India time `p_days - 1` days ago
-- (1..90) and runs to now; the one before it is exactly as long and ends where
-- it starts. Ranks are positions by plays (1 = most played) in each window;
-- prev_rank is null when a song had no plays before (a new entry). `daily`
-- has one count per India calendar day of the window, oldest first.
create or replace function stats_trending(p_days int default 7, p_limit int default 50) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  with b as (
    select least(greatest(coalesce(p_days, 7), 1), 90) as days,
           least(greatest(coalesce(p_limit, 50), 1), 100) as lim,
           ((_ist_today() - (least(greatest(coalesce(p_days, 7), 1), 90) - 1))::timestamp at time zone 'Asia/Kolkata') as t0
  ),
  w as (select days, lim, t0, t0 - (now() - t0) as tp from b),
  days as (
    select generate_series(_ist_today() - ((select days from w) - 1), _ist_today(), '1 day')::date as day
  ),
  s as (select * from signed_devices()),
  ev as (
    select coalesce(nullif(e.song_id, ''), lower(e.song_title) || '|' || lower(coalesce(e.song_artist, ''))) as key,
           e.song_id, e.song_title, e.song_artist, e.song_image, e.language, s.account_id, e.at,
           e.at >= (select t0 from w) as cur
    from events_all e join s on s.listener_id = e.listener_id
    where e.kind = 'play' and e.at >= (select tp from w)
  ),
  songs as (
    select key,
           (array_agg(song_id order by at desc) filter (where song_id is not null and song_id <> ''))[1] as id,
           (array_agg(song_title order by at desc))[1] as title,
           (array_agg(song_artist order by at desc) filter (where song_artist is not null and song_artist <> ''))[1] as artist,
           (array_agg(song_image order by at desc) filter (where song_image is not null and song_image <> ''))[1] as image,
           count(*) filter (where cur) as plays,
           count(*) filter (where not cur) as prev_plays,
           count(distinct account_id) filter (where cur) as listeners
    from ev where song_title is not null and song_title <> ''
    group by 1
  ),
  song_rank as (
    select key, row_number() over (order by plays desc, listeners desc, key) as rank from songs where plays > 0
  ),
  song_prev as (
    select key, row_number() over (order by prev_plays desc, key) as prev_rank from songs where prev_plays > 0
  ),
  top as (
    select s2.*, r.rank, p.prev_rank
    from songs s2 join song_rank r using (key) left join song_prev p using (key)
    where r.rank <= (select lim from w)
  ),
  per_day as (
    select key, (at at time zone 'Asia/Kolkata')::date as day, count(*) as n
    from ev where cur and key in (select key from top)
    group by 1, 2
  ),
  artists as (
    select song_artist as artist,
           count(*) filter (where cur) as plays,
           count(*) filter (where not cur) as prev_plays,
           count(distinct account_id) filter (where cur) as listeners
    from ev where song_artist is not null and song_artist <> ''
    group by 1
  ),
  artist_rank as (
    select artist, row_number() over (order by plays desc, listeners desc, artist) as rank from artists where plays > 0
  ),
  artist_prev as (
    select artist, row_number() over (order by prev_plays desc, artist) as prev_rank from artists where prev_plays > 0
  ),
  langs as (
    select coalesce(nullif(language, ''), 'unknown') as language,
           count(*) filter (where cur) as plays,
           count(*) filter (where not cur) as prev_plays,
           count(distinct account_id) filter (where cur) as listeners
    from ev group by 1
  )
  select jsonb_build_object(
    'days', (select days from w),
    'totals', jsonb_build_object(
      'plays',          (select count(*) from ev where cur),
      'prev_plays',     (select count(*) from ev where not cur),
      'listeners',      (select count(distinct account_id) from ev where cur),
      'prev_listeners', (select count(distinct account_id) from ev where not cur),
      'songs',          (select count(*) from songs where plays > 0),
      'new_songs',      (select count(*) from songs where plays > 0 and prev_plays = 0)),
    'songs', coalesce((select jsonb_agg(jsonb_build_object(
        'id', t.id, 'title', t.title, 'artist', t.artist, 'image', t.image,
        'plays', t.plays, 'prev_plays', t.prev_plays, 'listeners', t.listeners,
        'rank', t.rank, 'prev_rank', t.prev_rank,
        'daily', (select jsonb_agg(coalesce(pd.n, 0) order by d.day) from days d left join per_day pd on pd.key = t.key and pd.day = d.day)
      ) order by t.rank) from top t), '[]'::jsonb),
    'artists', coalesce((select jsonb_agg(jsonb_build_object(
        'artist', a.artist, 'plays', a.plays, 'prev_plays', a.prev_plays, 'listeners', a.listeners,
        'rank', r.rank, 'prev_rank', p.prev_rank) order by r.rank)
      from artists a join artist_rank r using (artist) left join artist_prev p using (artist)
      where r.rank <= (select lim from w)), '[]'::jsonb),
    'languages', coalesce((select jsonb_agg(jsonb_build_object(
        'language', l.language, 'plays', l.plays, 'prev_plays', l.prev_plays, 'listeners', l.listeners) order by l.plays desc, l.language)
      from langs l where l.plays > 0 or l.prev_plays > 0), '[]'::jsonb)
  );
$$;

-- Version 11 — Search Insights (console): what signed-in users search for.
-- A search event's message is '<song results>|<query>' (the app writes the
-- query lower-cased and trimmed, 2–80 characters); 0 results means the search
-- found nothing. Rows that do not have that shape are left out. Same windows
-- as stats_trending; `daily` covers the window, every day present.
create or replace function stats_searches(p_days int default 7, p_limit int default 50) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  with b as (
    select least(greatest(coalesce(p_days, 7), 1), 90) as days,
           least(greatest(coalesce(p_limit, 50), 1), 200) as lim,
           ((_ist_today() - (least(greatest(coalesce(p_days, 7), 1), 90) - 1))::timestamp at time zone 'Asia/Kolkata') as t0
  ),
  w as (select days, lim, t0, t0 - (now() - t0) as tp from b),
  days as (
    select generate_series(_ist_today() - ((select days from w) - 1), _ist_today(), '1 day')::date as day
  ),
  s as (select * from signed_devices()),
  raw as (
    select e.at, s.account_id, e.at >= (select t0 from w) as cur,
           split_part(e.message, '|', 1) as n_text,
           regexp_replace(lower(btrim(substr(e.message, strpos(e.message, '|') + 1))), '\s+', ' ', 'g') as query
    from events_all e join s on s.listener_id = e.listener_id
    where e.kind = 'search' and e.at >= (select tp from w) and strpos(e.message, '|') > 1
  ),
  ev as (
    select at, account_id, cur, query,
           case when n_text ~ '^[0-9]{1,6}$' then n_text::int end as results
    from raw
    where length(query) between 2 and 80
  ),
  ok as (select * from ev where results is not null),
  q as (
    select query,
           count(*) filter (where cur) as searches,
           count(*) filter (where not cur) as prev_searches,
           count(distinct account_id) filter (where cur) as people,
           count(*) filter (where cur and results = 0) as zero,
           count(distinct account_id) filter (where cur and results = 0) as zero_people,
           max(at) filter (where cur and results = 0) as last_zero_at,
           max(at) filter (where cur) as last_at
    from ok group by 1
  )
  select jsonb_build_object(
    'days', (select days from w),
    'totals', jsonb_build_object(
      'searches',      (select count(*) from ok where cur),
      'people',        (select count(distinct account_id) from ok where cur),
      'zero',          (select count(*) from ok where cur and results = 0),
      'queries',       (select count(*) from q where searches > 0),
      'prev_searches', (select count(*) from ok where not cur),
      'prev_people',   (select count(distinct account_id) from ok where not cur),
      'prev_zero',     (select count(*) from ok where not cur and results = 0)),
    'top', coalesce((select jsonb_agg(t) from (
        select query, searches, people, zero, prev_searches, last_at
        from q where searches > 0
        order by searches desc, people desc, query limit (select lim from w)) t), '[]'::jsonb),
    'zero', coalesce((select jsonb_agg(t) from (
        select query, zero as searches, zero_people as people, searches - zero as found, last_zero_at as last_at
        from q where zero > 0
        order by zero desc, zero_people desc, last_zero_at desc, query limit (select lim from w)) t), '[]'::jsonb),
    'rising', coalesce((select jsonb_agg(t) from (
        select query, searches, prev_searches, people
        from q where searches >= 2 and searches > prev_searches
        order by (searches - prev_searches) desc, searches desc, query limit 25) t), '[]'::jsonb),
    'daily', coalesce((select jsonb_agg(jsonb_build_object(
        'day', to_char(d.day, 'YYYY-MM-DD'), 'searches', coalesce(x.searches, 0), 'zero', coalesce(x.zero, 0)) order by d.day)
      from days d left join (
        select (at at time zone 'Asia/Kolkata')::date as day, count(*) as searches, count(*) filter (where results = 0) as zero
        from ok where cur group by 1) x on x.day = d.day), '[]'::jsonb)
  );
$$;

-- One listener in full: the row, the account, the backup facts, counts, tastes, recent events.
create or replace function listener_profile(p_listener text default null, p_account text default null) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  with l as (
    select * from listeners
    where id = coalesce(p_listener, (select listener_id from accounts where id = p_account))
    limit 1
  ),
  a as (
    select * from accounts
    where id = p_account
       or (p_account is null and (listener_id = p_listener or id = (select account_id from listeners where id = p_listener)))
    limit 1
  ),
  ev as (
    select * from events_all where listener_id = (select id from l) order by at desc limit 300
  )
  select jsonb_build_object(
    'listener', (select to_jsonb(l) from l),
    'account', (select to_jsonb(a) - 'listener_id' from a),
    'backup', (select jsonb_build_object('version', version, 'bytes', bytes, 'updatedAt', updated_at)
               from account_backups where account_id = (select id from a)),
    'stats', jsonb_build_object(
      'events', (select coalesce(sum(n), 0) from events_all where listener_id = (select id from l)),
      'plays',  (select count(*) from events_all where listener_id = (select id from l) and kind = 'play'),
      'plays30d', (select count(*) from events_all where listener_id = (select id from l) and kind = 'play' and at > now() - interval '30 days'),
      'activeDays30d', (select count(distinct at::date) from events_all where listener_id = (select id from l) and at > now() - interval '30 days'),
      'errors', (select count(*) from events_all where listener_id = (select id from l) and kind = 'error'),
      'firstEvent', (select min(at) from events_all where listener_id = (select id from l)),
      'lastEvent',  (select max(at) from events_all where listener_id = (select id from l))),
    'topSongs', coalesce((select jsonb_agg(t) from (
        select song_title as title, song_artist as artist, max(song_image) as image, count(*) as plays
        from events_all where listener_id = (select id from l) and kind = 'play' and song_title is not null
        group by 1, 2 order by plays desc limit 12) t), '[]'::jsonb),
    'languages', coalesce((select jsonb_agg(t) from (
        select coalesce(nullif(language, ''), 'unknown') as language, count(*) as plays
        from events_all where listener_id = (select id from l) and kind = 'play' group by 1 order by plays desc limit 10) t), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(to_jsonb(ev) - 'n' - 'listen_ms' - 'app_ms' order by ev.at desc) from ev), '[]'::jsonb)
  );
$$;

-- Remove one listener everywhere (events, memberships, device row, account and
-- its backup when asked). Returns what was deleted.
create or replace function delete_listener(p_listener text default null, p_account text default null) returns jsonb
language plpgsql set search_path = public, pg_temp as $$
declare
  v_listener text := coalesce(p_listener, (select listener_id from accounts where id = p_account));
  v_account  text := coalesce(p_account, (select account_id from listeners where id = p_listener), (select id from accounts where listener_id = p_listener limit 1));
  n_events bigint := 0; n_members bigint := 0; n_feedback bigint := 0; n_listener bigint := 0; n_account bigint := 0;
  n_ai_feedback bigint := 0;
begin
  if v_listener is not null then
    delete from events where listener_id = v_listener; get diagnostics n_events = row_count;
    with gone as (delete from events_old o using event_devices d where d.id = o.device and d.listener_id = v_listener returning o.n as w) -- v31
      select n_events + coalesce(sum(gone.w), 0) into n_events from gone;
    delete from event_devices where listener_id = v_listener;
    delete from activity_days where listener_id = v_listener; -- v28
    delete from room_members where member_id = v_listener; get diagnostics n_members = row_count;
    update feedback set listener_id = null where listener_id = v_listener; get diagnostics n_feedback = row_count;
  end if;
  if v_account is not null then
    delete from ai_feedback where account_id = v_account; get diagnostics n_ai_feedback = row_count; -- v24
    delete from accounts where id = v_account; get diagnostics n_account = row_count;
  end if;
  if v_listener is not null then
    delete from listeners where id = v_listener; get diagnostics n_listener = row_count;
  end if;
  return jsonb_build_object('listener', n_listener, 'account', n_account, 'events', n_events,
                            'memberships', n_members, 'feedbackDetached', n_feedback, 'aiFeedback', n_ai_feedback);
end;
$$;

-- Version 13 — which kind of device a person uses, as one key the console
-- shows and filters by: the apps (android-app, ios-app), or a browser on a
-- system (android-web, ios-web, ipados-web, macos-web, windows-web,
-- linux-web, chromeos-web), or other-web when the system is not known yet.
create or replace function _device_key(p_platform text, p_os text) returns text
language sql immutable as $$
  select case
    when coalesce(nullif(p_platform, ''), 'web') = 'android' then 'android-app'
    when p_platform = 'ios' then 'ios-app'
    when p_os in ('android', 'ios', 'ipados', 'macos', 'windows', 'linux', 'chromeos') then p_os || '-web'
    else 'other-web'
  end
$$;

-- ------------------------------------------ device detail, time in app (v16) --

-- Version 16 — time in the app: listening plus time VinaX is on screen with
-- nothing playing. The app sends a `presence` about once a minute while it is
-- visible and idle (from the app version after 1.11.1; older versions only
-- send open / pause, so their idle time is mostly missing). Each play or
-- heartbeat counts until the device's next one of these events, at most 6
-- minutes (as listen_time); each open, pause or presence at most 3 minutes
-- (a longer gap means the app was closed). Seconds per device per India-time
-- day, from p_since (all time when null), for p_listeners (all when null).
-- Version 30: PL/pgSQL, planned with the values it is called with. As an SQL
-- function the "is null or" tests hid the device list and the start time
-- from Postgres, so one person's profile read every row of events.
create or replace function app_time(p_listeners text[] default null, p_since timestamptz default null)
returns table (listener_id text, day date, seconds bigint)
language plpgsql stable set search_path = public, pg_temp set plan_cache_mode = force_custom_plan as $$
#variable_conflict use_column
begin
  return query
  select x.listener_id, (x.at at time zone 'Asia/Kolkata')::date as day,
         sum(greatest(0, extract(epoch from least(coalesce(x.nxt, now()),
             x.at + case when x.kind in ('play', 'heartbeat') then interval '6 minutes' else interval '3 minutes' end) - x.at)))::bigint as seconds
  from (
    select e.listener_id, e.kind, e.at, lead(e.at) over (partition by e.listener_id order by e.at, e.id) as nxt
    from events e
    where e.kind in ('play', 'heartbeat', 'pause', 'open', 'presence')
      and e.listener_id is not null
      and (p_listeners is null or e.listener_id = any (p_listeners))
      and (p_since is null or e.at > p_since)
  ) x
  group by 1, 2
  union all
  -- v31: older days, worked out before their raw rows were collapsed. A day
  -- is wholly in one part or the other, so no (device, day) comes twice.
  select d.listener_id, (o.at at time zone 'Asia/Kolkata')::date, round(sum(o.app_ms) / 1000.0)::bigint
  from events_old o join event_devices d on d.id = o.device
  where o.app_ms is not null
    and (p_listeners is null or d.listener_id = any (p_listeners))
    and (p_since is null or o.at > p_since)
  group by 1, 2;
end;
$$;

-- Time in the app per signed-in person, for a page of the console's lists
-- (All Users, Top listeners): seconds since p_since and today (India time).
create or replace function account_app_time(p_accounts text[], p_since timestamptz default null)
returns table (account_id text, seconds bigint, today bigint)
language sql stable set search_path = public, pg_temp as $$
  with s as (select * from signed_devices() d where d.account_id = any (coalesce(p_accounts, '{}'::text[])))
  select s.account_id, sum(t.seconds)::bigint, coalesce(sum(t.seconds) filter (where t.day = _ist_today()), 0)::bigint
  from app_time(coalesce((select array_agg(listener_id) from s), array[]::text[]), p_since) t
  join s on s.listener_id = t.listener_id
  group by 1
$$;

-- One person's device detail and time in the app, beside user_profile: per
-- device the system version, phone model and maker and how it runs; time in
-- the app today, 7 / 30 days, all time, and per day for the last 14 days.
create or replace function profile_app_time(p_account text) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  with d as (
    select l.* from listeners l
    where l.account_id = p_account or l.id = (select listener_id from accounts where id = p_account)
  ),
  -- No device row: no time (a null list would mean every listener's time).
  t as (select x.day, sum(x.seconds)::bigint as seconds
        from app_time(coalesce((select array_agg(id) from d), array[]::text[]), null) x group by 1)
  select jsonb_build_object(
    'devices', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'osVersion', d.os_version, 'model', d.device_model,
                 'brand', d.device_brand, 'display', d.display_mode) order by d.last_seen desc) from d), '[]'::jsonb),
    'today', coalesce((select seconds from t where day = _ist_today()), 0),
    'days7', coalesce((select sum(seconds) from t where day > _ist_today() - 7), 0),
    'days30', coalesce((select sum(seconds) from t where day > _ist_today() - 30), 0),
    'all', coalesce((select sum(seconds) from t), 0),
    'byDay', (select jsonb_agg(jsonb_build_object('day', g.day, 'seconds', coalesce(t.seconds, 0)) order by g.day)
              from (select (_ist_today() - i) as day from generate_series(0, 13) i) g
              left join t on t.day = g.day))
$$;

-- The console's Phones & Browsers page: the devices of signed-in people seen
-- in the last p_days, by how they run VinaX, maker, phone model, Android and
-- iOS version, system and browser. Devices that have not reported since the
-- schema-16 update count as "not known yet".
create or replace function device_breakdown(p_days int default 90) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  with d as (
    select l.* from listeners l
    join signed_devices() s on s.listener_id = l.id
    where l.last_seen > now() - make_interval(days => _days(p_days))
  )
  select jsonb_build_object(
    'days', _days(p_days),
    'devices', (select count(*) from d),
    'display', coalesce((select jsonb_object_agg(k, n) from (
        select coalesce(display_mode, case when coalesce(nullif(platform, ''), 'web') <> 'web' then 'app' else 'unknown' end) as k, count(*) as n
        from d group by 1) x), '{}'::jsonb),
    'brands', coalesce((select jsonb_agg(x) from (
        select device_brand as brand, count(*) as devices from d
        where device_brand is not null group by 1 order by devices desc, brand limit 12) x), '[]'::jsonb),
    'models', coalesce((select jsonb_agg(x) from (
        select device_model as model, max(device_brand) as brand, count(*) as devices from d
        where device_model is not null group by 1 order by devices desc, model limit 15) x), '[]'::jsonb),
    'android', coalesce((select jsonb_agg(x) from (
        select os_version as version, count(*) as devices from d
        where os = 'android' and os_version is not null group by 1 order by devices desc, version limit 12) x), '[]'::jsonb),
    'ios', coalesce((select jsonb_agg(x) from (
        select os_version as version, count(*) as devices from d
        where os in ('ios', 'ipados') and os_version is not null group by 1 order by devices desc, version limit 12) x), '[]'::jsonb),
    'browsers', coalesce((select jsonb_agg(x) from (
        select browser, count(*) as devices from d
        where browser is not null group by 1 order by devices desc, browser limit 10) x), '[]'::jsonb),
    'androidKnown', (select count(*) from d where os = 'android' and os_version is not null),
    'androidAll', (select count(*) from d where os = 'android' or platform = 'android'),
    'modelKnown', (select count(*) from d where device_model is not null)
  )
$$;

-- Locked like every other function: only the Worker's service role runs them.
revoke all on function app_time(text[], timestamptz) from public, anon, authenticated;
revoke all on function account_app_time(text[], timestamptz) from public, anon, authenticated;
revoke all on function profile_app_time(text) from public, anon, authenticated;
revoke all on function device_breakdown(int) from public, anon, authenticated;
grant execute on function app_time(text[], timestamptz) to service_role;
grant execute on function account_app_time(text[], timestamptz) to service_role;
grant execute on function profile_app_time(text) to service_role;
grant execute on function device_breakdown(int) to service_role;

-- Version 13 — listening time, estimated from the usage events the app
-- already sends: a heartbeat every 25 s while music plays, a play when a song
-- counts, a pause, and an open when the app starts or comes back. Each play
-- or heartbeat counts the time until the device's next one of those four
-- events, at most 6 minutes (a phone in the background can send fewer
-- heartbeats; a gap longer than that means the music had stopped). Seconds
-- per device per day (India time), from p_since (all time when null), for
-- p_listeners (every device when null).
-- Version 14 — the stretches listen_time() adds up: one row per play or
-- heartbeat, when it started and the seconds it counts (the rule above).
-- The console's heat map, Top listeners and At risk read these directly.
-- Version 30: PL/pgSQL, planned with the values it is called with (see
-- app_time): "today" and one person's devices no longer read every event.
create or replace function _listen_spans(p_listeners text[] default null, p_since timestamptz default null)
returns table (listener_id text, at timestamptz, seconds numeric)
language plpgsql stable set search_path = public, pg_temp set plan_cache_mode = force_custom_plan as $$
#variable_conflict use_column
begin
  return query
  select x.listener_id, x.at,
         greatest(0, extract(epoch from least(coalesce(x.nxt, now()), x.at + interval '6 minutes') - x.at))::numeric
  from (
    select e.listener_id, e.kind, e.at, lead(e.at) over (partition by e.listener_id order by e.at, e.id) as nxt
    from events e
    where e.kind in ('play', 'heartbeat', 'pause', 'open')
      and e.listener_id is not null
      and (p_listeners is null or e.listener_id = any (p_listeners))
      and (p_since is null or e.at > p_since)
  ) x
  where x.kind in ('play', 'heartbeat')
  union all
  -- v31: older days, worked out before their raw rows were collapsed.
  select d.listener_id, o.at, (o.listen_ms / 1000.0)::numeric
  from events_old o join event_devices d on d.id = o.device
  where o.listen_ms is not null
    and (p_listeners is null or d.listener_id = any (p_listeners))
    and (p_since is null or o.at > p_since);
end;
$$;

create or replace function listen_time(p_listeners text[] default null, p_since timestamptz default null)
returns table (listener_id text, day date, seconds bigint)
language sql stable set search_path = public, pg_temp as $$
  select t.listener_id, (t.at at time zone 'Asia/Kolkata')::date as day, sum(t.seconds)::bigint as seconds
  from _listen_spans(p_listeners, p_since) t
  group by 1, 2
$$;

-- Version 14 — where a console window starts: 1 day means today since
-- midnight India time, otherwise the last p_days days.
create or replace function _window_start(p_days int) returns timestamptz
language sql stable set search_path = public, pg_temp as $$
  select case when coalesce(p_days, 7) <= 1 then (_ist_today()::timestamp at time zone 'Asia/Kolkata')
              else now() - make_interval(days => _days(p_days)) end
$$;

-- Version 14 — Top listeners: signed-in people ranked by listening time in
-- the window (today, 7 or 30 days…), with plays, active days, their most
-- played artist and their newest device and place.
create or replace function stats_top_listeners(p_days int default 7, p_limit int default 100) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  with s as (select * from signed_devices()),
  w as (select _window_start(p_days) as t),
  -- v32: whole India days from the daily rows (today alone for 1 day).
  af as materialized (
    select s.account_id, f.day, f.plays, f.listen_s, f.artists
    from activity_full(case when coalesce(p_days, 7) <= 1 then _ist_today() else _ist_today() - (_days(p_days) - 1) end) f
    join s on s.listener_id = f.listener_id
  ),
  per as (
    select account_id, sum(listen_s)::bigint as seconds, count(distinct day) filter (where listen_s > 0) as days
    from af group by 1 having sum(listen_s) > 0
  ),
  plays as (select account_id, sum(plays) as plays from af where account_id in (select account_id from per) group by 1),
  art as (
    select distinct on (account_id) account_id, song_artist from (
      select af.account_id, j.key as song_artist, sum(j.value::int) as n
      from af, jsonb_each_text(af.artists) j where af.account_id in (select account_id from per) group by 1, 2) x
    order by account_id, n desc, song_artist
  ),
  ranked as (select per.*, row_number() over (order by per.seconds desc, per.account_id) as rn from per)
  select jsonb_build_object(
    'since', (select t from w),
    'people', (select count(*) from per),
    'total', (select coalesce(sum(seconds), 0) from per),
    'rows', coalesce((select jsonb_agg(jsonb_build_object(
        'id', a.id, 'name', a.name, 'email', a.email, 'picture', a.picture,
        'seconds', r.seconds, 'days', r.days, 'plays', coalesce(p.plays, 0), 'topArtist', art.song_artist,
        'platform', coalesce(nullif(d.platform, ''), 'web'), 'os', d.os, 'browser', d.browser, 'device', _device_key(d.platform, d.os),
        'appVersion', d.app_version, 'country', d.country, 'region', d.region, 'city', d.city, 'lastSeen', d.last_seen
      ) order by r.rn)
      from ranked r
      join accounts a on a.id = r.account_id
      left join directory d on d.account_id = r.account_id
      left join plays p on p.account_id = r.account_id
      left join art on art.account_id = r.account_id
      where r.rn <= least(greatest(coalesce(p_limit, 100), 1), 500)), '[]'::jsonb)
  );
$$;

-- Version 14 — At risk: signed-in people who used to listen a lot and have
-- gone quiet. Quiet = nothing from any of their devices for p_quiet_days
-- (7) days, but something in the last 90. "A lot" = in the 30 days before
-- their last visit they listened for at least 2 hours OR used the app on at
-- least 5 different days. Most listening first.
create or replace function stats_at_risk(p_quiet_days int default 7, p_limit int default 200) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  with s as (select * from signed_devices()),
  -- v32: the daily rows of the last 120 days (last_at: each device's last event that day).
  ev as materialized (
    select s.account_id, f.day, f.plays, f.listen_s, f.artists, f.last_at
    from activity_full(_ist_today() - 120) f join s on s.listener_id = f.listener_id
    where f.last_at is not null
  ),
  last as (select account_id, max(last_at) as last_at from ev group by 1),
  quiet as (
    select * from last
    where last_at < now() - make_interval(days => least(greatest(coalesce(p_quiet_days, 7), 1), 60))
      and last_at > now() - interval '90 days'
  ),
  before as (
    select ev.* from ev join quiet q on q.account_id = ev.account_id
    where ev.day >= ((q.last_at - interval '30 days') at time zone 'Asia/Kolkata')::date
  ),
  secs as (select account_id, sum(listen_s)::bigint as seconds from before group by 1),
  act as (select account_id, count(distinct day) as days, sum(plays) as plays from before group by 1),
  art as (
    select distinct on (account_id) account_id, song_artist from (
      select before.account_id, j.key as song_artist, sum(j.value::int) as n
      from before, jsonb_each_text(before.artists) j group by 1, 2) x
    order by account_id, n desc, song_artist
  ),
  risk as (
    select q.account_id, q.last_at, coalesce(sc.seconds, 0) as seconds, coalesce(ac.days, 0) as days, coalesce(ac.plays, 0) as plays,
           row_number() over (order by coalesce(sc.seconds, 0) desc, coalesce(ac.days, 0) desc, q.account_id) as rn
    from quiet q
    left join secs sc on sc.account_id = q.account_id
    left join act ac on ac.account_id = q.account_id
    where coalesce(sc.seconds, 0) >= 7200 or coalesce(ac.days, 0) >= 5
  )
  select jsonb_build_object(
    'rule', jsonb_build_object('quietDays', least(greatest(coalesce(p_quiet_days, 7), 1), 60), 'minSeconds', 7200, 'minDays', 5, 'lookbackDays', 30),
    'total', (select count(*) from risk),
    'rows', coalesce((select jsonb_agg(jsonb_build_object(
        'id', a.id, 'name', a.name, 'email', a.email, 'picture', a.picture,
        'lastActive', r.last_at, 'seconds', r.seconds, 'days', r.days, 'plays', r.plays, 'topArtist', art.song_artist,
        'platform', coalesce(nullif(d.platform, ''), 'web'), 'os', d.os, 'browser', d.browser, 'device', _device_key(d.platform, d.os),
        'appVersion', d.app_version, 'country', d.country, 'region', d.region, 'city', d.city
      ) order by r.rn)
      from risk r
      join accounts a on a.id = r.account_id
      left join directory d on d.account_id = r.account_id
      left join art on art.account_id = r.account_id
      where r.rn <= least(greatest(coalesce(p_limit, 200), 1), 500)), '[]'::jsonb)
  );
$$;

-- Version 14 — listening time of signed-in people in the window: the
-- weekday × hour heat map (India time, seconds), the busiest hour, each
-- hour of the day, each day, per-person averages and how many people
-- listened lightly / regularly / heavily.
create or replace function stats_listening(p_days int default 7) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  with s as (select * from signed_devices()),
  w as (select _window_start(p_days) as t),
  sp as (
    select s.account_id, t.at at time zone 'Asia/Kolkata' as local, t.seconds
    from _listen_spans(null, (select t from w)) t join s on s.listener_id = t.listener_id
  ),
  hm as (
    select extract(dow from local)::int as d, extract(hour from local)::int as h, sum(seconds)::bigint as sec
    from sp group by 1, 2
  ),
  grid as (
    select gd.d, gh.h, coalesce(hm.sec, 0) as sec
    from generate_series(0, 6) gd(d) cross join generate_series(0, 23) gh(h)
    left join hm on hm.d = gd.d and hm.h = gh.h
  ),
  per as (
    select account_id, sum(seconds) as sec, count(distinct local::date) as days
    from sp group by 1 having sum(seconds) > 0
  ),
  daily as (select local::date as day, sum(seconds)::bigint as sec, count(distinct account_id) as people from sp group by 1),
  days as (
    select g::date as day from generate_series(((select t from w) at time zone 'Asia/Kolkata')::date, _ist_today(), interval '1 day') g
  )
  select jsonb_build_object(
    'since', (select t from w),
    'total', (select coalesce(sum(sec), 0)::bigint from per),
    'people', (select count(*) from per),
    'perPerson', (select round(avg(sec))::bigint from per),
    'perPersonDay', (select case when sum(days) > 0 then round(sum(sec) / sum(days))::bigint end from per),
    'hourly', jsonb_build_object(
      'cells', (select jsonb_agg(cells order by d) from (select d, jsonb_agg(sec order by h) as cells from grid group by d) r),
      'byHour', (select jsonb_agg(sec order by h) from (select h, sum(sec)::bigint as sec from grid group by h) r),
      'peak', (select jsonb_build_object('day', d, 'hour', h, 'seconds', sec) from hm where sec > 0 order by sec desc, d, h limit 1)),
    'timeline', coalesce((select jsonb_agg(jsonb_build_object('day', to_char(days.day, 'YYYY-MM-DD'), 'seconds', coalesce(daily.sec, 0), 'people', coalesce(daily.people, 0)) order by days.day)
                 from days left join daily on daily.day = days.day), '[]'::jsonb),
    'buckets', jsonb_build_object(
      'light', (select count(*) from per where sec < 1800),
      'regular', (select count(*) from per where sec >= 1800 and sec < 18000),
      'heavy', (select count(*) from per where sec >= 18000))
  );
$$;

-- Version 10 — the console's Users page: signed-in people only, filtered and
-- sorted on the server, one page at a time, with the counts the page shows.
-- p_sort: last_active | joined | plays | listening (v13) | name.
create or replace function admin_users(
  p_q text default null, p_platform text default null, p_active_days int default null,
  p_joined_days int default null, p_joined_from timestamptz default null, p_joined_to timestamptz default null,
  p_country text default null, p_region text default null, p_city text default null,
  p_version text default null, p_language text default null, p_ids text[] default null,
  p_sort text default 'last_active', p_limit int default 50, p_offset int default 0) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  with s as (select * from signed_devices()),
  -- v32: everything per person comes from the daily rows (activity_full), a
  -- few thousand of them, instead of every event since the first day.
  af as materialized (
    select s.account_id, f.day, f.plays, f.listen_s, f.langs
    from activity_full((select coalesce(min(a.day), _ist_today()) from activity_days a)) f
    join s on s.listener_id = f.listener_id
  ),
  plays as (select af.account_id, sum(af.plays) as plays from af group by 1),
  -- Version 13: listening time over the last 30 days (seconds), per person (v32: 30 whole India days).
  listen as (
    select af.account_id,
           sum(af.listen_s) filter (where af.day > _ist_today() - 30) as listen30d,
           sum(af.listen_s) filter (where af.day = _ist_today()) as listen_today
    from af group by 1
  ),
  lang as (
    select distinct on (account_id) account_id, language from (
      select af.account_id, j.key as language, sum(j.value::int) as n
      from af, jsonb_each_text(af.langs) j
      where af.day > _ist_today() - 90 group by 1, 2) x
    order by account_id, n desc, language
  ),
  f as (
    select d.account_id as id, a.name, a.email, a.picture,
           coalesce(nullif(d.platform, ''), 'web') as platform, d.app_version, d.country, d.region, d.city,
           d.now_playing, d.is_playing, a.created_at as joined, d.last_seen, d.devices,
           coalesce(p.plays, 0) as plays, lg.language, a.blocked_at,
           d.os, d.browser, _device_key(d.platform, d.os) as device,
           coalesce(ls.listen30d, 0) as listen30d, coalesce(ls.listen_today, 0) as listen_today
    from directory d
    join accounts a on a.id = d.account_id
    left join plays p on p.account_id = d.account_id
    left join listen ls on ls.account_id = d.account_id
    left join lang lg on lg.account_id = d.account_id
    where d.account_id is not null
      and (p_ids is null or d.account_id = any (p_ids))
      and (coalesce(p_q, '') = '' or strpos(lower(coalesce(a.name, '')), lower(p_q)) > 0 or strpos(lower(coalesce(a.email, '')), lower(p_q)) > 0)
      -- a platform (android | web | ios) or, since version 13, a device key (android-app, macos-web…)
      and (p_platform is null or coalesce(nullif(d.platform, ''), 'web') = p_platform or _device_key(d.platform, d.os) = p_platform
           -- "Android (app or web)": the app, or Android in a browser
           or (p_platform = 'android' and _device_key(d.platform, d.os) = 'android-web'))
      and (p_active_days is null or d.last_seen > now() - make_interval(days => p_active_days))
      and (p_joined_days is null or a.created_at > now() - make_interval(days => p_joined_days))
      and (p_joined_from is null or a.created_at >= p_joined_from)
      and (p_joined_to is null or a.created_at < p_joined_to)
      and (p_country is null or d.country = p_country)
      and (p_region is null or d.region = p_region)
      and (p_city is null or d.city = p_city)
      and (p_version is null or d.app_version = p_version)
      and (p_language is null or lg.language = p_language)
  ),
  ranked as (
    select f.*, row_number() over (order by
      case when p_sort = 'joined' then f.joined end desc nulls last,
      case when p_sort = 'plays' then f.plays end desc nulls last,
      case when p_sort = 'listening' then f.listen30d end desc nulls last,
      case when p_sort = 'name' then lower(coalesce(f.name, f.email, '')) end asc nulls last,
      f.last_seen desc, f.id) as rn
    from f
  ),
  everyone as (select coalesce(nullif(platform, ''), 'web') as platform, _device_key(platform, os) as device, last_seen from directory where account_id is not null)
  select jsonb_build_object(
    'total', (select count(*) from f),
    'rows', coalesce((select jsonb_agg(to_jsonb(r) - 'rn' order by r.rn) from (
        select * from ranked where rn > greatest(coalesce(p_offset, 0), 0)
        order by rn limit least(greatest(coalesce(p_limit, 50), 1), 200)) r), '[]'::jsonb),
    'counts', jsonb_build_object(
      'users', (select count(*) from accounts),
      'new7d', (select count(*) from accounts where created_at > now() - interval '7 days'),
      'activeToday', (select count(*) from everyone where last_seen >= (_ist_today()::timestamp at time zone 'Asia/Kolkata')),
      'byPlatform', jsonb_build_object(
        'android', (select count(*) from everyone where platform = 'android'),
        'web', (select count(*) from everyone where platform = 'web'),
        'ios', (select count(*) from everyone where platform = 'ios')),
      -- Version 13: people per device key (newest device), and today's listening.
      'byDevice', coalesce((select jsonb_object_agg(device, n) from (select device, count(*) as n from everyone group by 1) t), '{}'::jsonb),
      'listenToday', coalesce((select sum(listen_today) from listen), 0),
      'listenersToday', (select count(*) from listen where listen_today > 0))
  );
$$;

-- The choices the Users filters offer: places, app versions and languages
-- that signed-in users actually have.
create or replace function admin_user_filters() returns jsonb
language sql stable set search_path = public, pg_temp as $$
  with d as (select * from directory where account_id is not null),
  s as (select * from signed_devices())
  select jsonb_build_object(
    'places', coalesce((select jsonb_agg(t) from (
        select country, region, city, count(*) as users from d
        where country is not null group by 1, 2, 3 order by users desc limit 500) t), '[]'::jsonb),
    'versions', coalesce((select jsonb_agg(t) from (
        select coalesce(nullif(platform, ''), 'web') as platform, app_version as version, count(*) as users
        from d where app_version is not null group by 1, 2 order by 1, users desc) t), '[]'::jsonb),
    -- v32: from the daily rows' plays per language, not 90 days of events.
    'languages', coalesce((select jsonb_agg(t) from (
        select j.key as language, count(distinct s.account_id) as users
        from activity_full(_ist_today() - 89) f join s on s.listener_id = f.listener_id, jsonb_each_text(f.langs) j
        group by 1 order by users desc limit 40) t), '[]'::jsonb)
  );
$$;

-- One signed-in person in full, across every device they use: the account,
-- each device (platform, version, place, last seen), counts, top songs,
-- artists and languages, listening history, feedback they sent and recent
-- activity. Device ids are returned only so a device can be signed out.
create or replace function user_profile(p_account text) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  with a as (select * from accounts where id = p_account),
  d as (
    select l.* from listeners l
    where l.account_id = p_account or l.id = (select listener_id from a)
  ),
  ev as (select e.* from events_all e where e.listener_id in (select id from d)),
  -- Version 13: listening time per India-time day, all devices together.
  lt as (select t.day, sum(t.seconds)::bigint as seconds
         from listen_time(coalesce((select array_agg(id) from d), array[]::text[]), null) t group by 1)
  select case when not exists (select 1 from a) then null else jsonb_build_object(
    'account', (select jsonb_build_object('id', id, 'email', email, 'name', name, 'picture', picture,
                  'platform', platform, 'appVersion', app_version, 'country', country, 'region', region, 'city', city,
                  'createdAt', created_at, 'lastSeen', last_seen, 'blockedAt', blocked_at) from a),
    'devices', coalesce((select jsonb_agg(jsonb_build_object(
                  'id', d.id, 'platform', coalesce(nullif(d.platform, ''), 'web'), 'appVersion', d.app_version,
                  'country', d.country, 'region', d.region, 'city', d.city,
                  'firstSeen', d.first_seen, 'lastSeen', d.last_seen, 'signedOutAt', d.signed_out_at,
                  'os', d.os, 'browser', d.browser, 'device', _device_key(d.platform, d.os),
                  'nowPlaying', d.now_playing, 'isPlaying', d.is_playing) order by d.last_seen desc) from d), '[]'::jsonb),
    'backup', (select jsonb_build_object('version', version, 'bytes', bytes, 'updatedAt', updated_at)
               from account_backups where account_id = p_account),
    'stats', jsonb_build_object(
      'plays',         (select count(*) from ev where kind = 'play'),
      'plays30d',      (select count(*) from ev where kind = 'play' and at > now() - interval '30 days'),
      'activeDays30d', (select count(distinct (at at time zone 'Asia/Kolkata')::date) from ev where at > now() - interval '30 days'),
      'favorites',     (select count(*) from ev where kind = 'favorite'),
      'searches',      (select count(*) from ev where kind = 'search'),
      'errors',        (select count(*) from ev where kind = 'error'),
      'firstEvent',    (select min(at) from ev),
      'lastEvent',     (select max(at) from ev),
      'listenToday',   coalesce((select seconds from lt where day = _ist_today()), 0),
      'listen7d',      coalesce((select sum(seconds) from lt where day > _ist_today() - 7), 0),
      'listen30d',     coalesce((select sum(seconds) from lt where day > _ist_today() - 30), 0),
      'listenAll',     coalesce((select sum(seconds) from lt), 0),
      'listenDays30d', (select count(*) from lt where day > _ist_today() - 30 and seconds > 0),
      'avgPerActiveDay30d', coalesce((select round(avg(seconds)) from lt where day > _ist_today() - 30 and seconds > 0), 0)),
    'listenByDay', (select jsonb_agg(jsonb_build_object('day', g.day, 'seconds', coalesce(lt.seconds, 0)) order by g.day)
                    from (select (_ist_today() - i) as day from generate_series(0, 13) i) g
                    left join lt on lt.day = g.day),
    'topSongs', coalesce((select jsonb_agg(t) from (
        select song_title as title, song_artist as artist, max(song_image) as image, count(*) as plays
        from ev where kind = 'play' and song_title is not null
        group by 1, 2 order by plays desc limit 12) t), '[]'::jsonb),
    'topArtists', coalesce((select jsonb_agg(t) from (
        select song_artist as artist, count(*) as plays
        from ev where kind = 'play' and song_artist is not null
        group by 1 order by plays desc limit 10) t), '[]'::jsonb),
    'languages', coalesce((select jsonb_agg(t) from (
        select coalesce(nullif(language, ''), 'unknown') as language, count(*) as plays
        from ev where kind = 'play' group by 1 order by plays desc limit 10) t), '[]'::jsonb),
    'history', coalesce((select jsonb_agg(t) from (
        select at, song_id as "songId", song_title as title, song_artist as artist, song_image as image, language, platform
        from ev where kind = 'play' order by at desc limit 200) t), '[]'::jsonb),
    'feedback', coalesce((select jsonb_agg(t) from (
        select id, at, kind, message, status, platform, app_version as "appVersion"
        from feedback where listener_id in (select id from d) order by at desc limit 50) t), '[]'::jsonb),
    'activity', coalesce((select jsonb_agg(t) from (
        select at, kind, song_title as title, song_artist as artist, error_kind as "errorKind", message, platform, app_version as "appVersion", city
        from ev order by at desc limit 200) t), '[]'::jsonb)
  ) end;
$$;

-- Data & Privacy: delete one kind of data older than p_keep_days.
--   plays: usage events (everything but errors) · errors: app error reports
--   feedback: feedback messages · notifications: sent / cancelled notifications
create or replace function purge_kind(p_kind text, p_keep_days int) returns bigint
language plpgsql set search_path = public, pg_temp as $$
declare n bigint := 0; v_cut timestamptz := now() - make_interval(days => greatest(coalesce(p_keep_days, 180), 7));
begin
  if p_kind = 'plays' then
    delete from events where kind <> 'error' and at < v_cut; get diagnostics n = row_count;
    with gone as (delete from events_old where kind <> 'error' and at < v_cut returning events_old.n as w) -- v31
      select n + coalesce(sum(gone.w), 0) into n from gone;
    -- v28: the daily counts go with them; a day's error count stays.
    delete from activity_days where day < (v_cut at time zone 'Asia/Kolkata')::date and errors = 0;
    update activity_days set events = errors, plays = 0, searches = 0, heartbeats = 0,
                             listen_s = 0, langs = '{}'::jsonb, artists = '{}'::jsonb -- v32
      where day < (v_cut at time zone 'Asia/Kolkata')::date and events <> errors;
  elsif p_kind = 'errors' then
    delete from events where kind = 'error' and at < v_cut; get diagnostics n = row_count;
    with gone as (delete from events_old where kind = 'error' and at < v_cut returning events_old.n as w) -- v31
      select n + coalesce(sum(gone.w), 0) into n from gone;
    update activity_days set events = events - errors, errors = 0 where day < (v_cut at time zone 'Asia/Kolkata')::date and errors > 0; -- v28
    delete from activity_days where day < (v_cut at time zone 'Asia/Kolkata')::date and events = 0;
  elsif p_kind = 'feedback' then
    delete from feedback where at < v_cut; get diagnostics n = row_count;
  elsif p_kind = 'notifications' then
    delete from notifications where at < v_cut and status in ('sent', 'cancelled'); get diagnostics n = row_count;
  else
    raise exception 'purge_kind: unknown kind %', p_kind using errcode = '22023';
  end if;
  return n;
end;
$$;

-- Version 15 — the extras on a person's profile: when in the day they
-- listen (24 India-time hours, last 30 days, from _listen_spans: the
-- listen_time rule), the songs they skip most (`skip` events: the app sends one
-- when a song is skipped early), the songs they come back to on the most
-- different days, and their latest searches (the app sends
-- "<results>|<query>"). The owner's note and tags come from owner_notes.
create or replace function profile_extras(p_account text) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  with d as (
    select l.id from listeners l
    where l.account_id = p_account or l.id = (select listener_id from accounts where id = p_account)
  ),
  ev as (select e.* from events_all e where e.listener_id in (select id from d)),
  spans as (
    select t.at, t.seconds
    from _listen_spans(coalesce((select array_agg(id) from d), array[]::text[]), now() - interval '30 days') t
  )
  select case when not exists (select 1 from accounts where id = p_account) then null else jsonb_build_object(
    'hours', (select jsonb_agg(jsonb_build_object('hour', h, 'seconds', coalesce(t.seconds, 0)) order by h)
              from generate_series(0, 23) h
              left join (select extract(hour from at at time zone 'Asia/Kolkata')::int as hour, sum(seconds)::bigint as seconds
                         from spans group by 1) t on t.hour = h),
    'skips', (select count(*) from ev where kind = 'skip'),
    'topSkipped', coalesce((select jsonb_agg(t) from (
        select song_title as title, song_artist as artist, max(song_image) as image, count(*) as skips, max(at) as "lastAt"
        from ev where kind = 'skip' and song_title is not null
        group by 1, 2 order by skips desc, "lastAt" desc limit 10) t), '[]'::jsonb),
    'topReplayed', coalesce((select jsonb_agg(t) from (
        select song_title as title, song_artist as artist, max(song_image) as image,
               count(distinct (at at time zone 'Asia/Kolkata')::date) as days, count(*) as plays, max(at) as "lastAt"
        from ev where kind = 'play' and song_title is not null
        group by 1, 2 having count(distinct (at at time zone 'Asia/Kolkata')::date) >= 2
        order by days desc, plays desc limit 10) t), '[]'::jsonb),
    'searches', coalesce((select jsonb_agg(t order by t.at desc) from (
        select at,
               case when message ~ '^[0-9]{1,9}[|]' then split_part(message, '|', 1)::int end as results,
               case when message ~ '^[0-9]{1,9}[|]' then substr(message, strpos(message, '|') + 1) else message end as query,
               platform
        from ev where kind = 'search' and message is not null
        order by at desc limit 100) t), '[]'::jsonb),
    'notes', (select jsonb_build_object('tags', to_jsonb(tags), 'note', note, 'updatedAt', updated_at, 'updatedBy', updated_by)
              from owner_notes where account_id = p_account)
  ) end;
$$;

-- Every tag the owner has used, with how many people carry it (the Tag filter).
create or replace function owner_tags() returns jsonb
language sql stable set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(t order by t.users desc, t.tag), '[]'::jsonb) from (
    select tag, count(*) as users from owner_notes, unnest(tags) tag group by 1) t;
$$;

-- One tap on a notification (counted from the app; ids are not secret, so
-- the count is a guide, not an audit).
create or replace function notification_opened(p_id bigint) returns void
language sql set search_path = public, pg_temp as $$
  update notifications set opened = opened + 1 where id = p_id and status = 'sent';
$$;

-- Listen Together: a guest's song request, appended atomically (no lost
-- writes when two guests ask at once), de-duplicated against the queue and
-- the existing requests, capped at the newest 20. Returns false when the room
-- does not exist.
create or replace function room_request(p_code text, p_song jsonb, p_by text) returns boolean
language plpgsql set search_path = public, pg_temp as $$
declare
  v_queue jsonb; v_requests jsonb; v_id text := coalesce(p_song ->> 'id', '');
begin
  select queue, requests into v_queue, v_requests from rooms where code = p_code for update;
  if not found then return false; end if;
  if v_id <> '' and (
       exists (select 1 from jsonb_array_elements(v_queue) e where e -> 'song' ->> 'id' = v_id)
    or exists (select 1 from jsonb_array_elements(v_requests) e where e -> 'song' ->> 'id' = v_id)) then
    return true;
  end if;
  v_requests := v_requests || jsonb_build_array(jsonb_build_object('song', p_song, 'by', nullif(p_by, ''), 'at', now()));
  if jsonb_array_length(v_requests) > 20 then
    v_requests := (select coalesce(jsonb_agg(e order by i), '[]'::jsonb)
                   from (select e, i from jsonb_array_elements(v_requests) with ordinality t(e, i) order by i desc limit 20) s);
  end if;
  update rooms set requests = v_requests where code = p_code;
  return true;
end;
$$;

-- Listen Together (version 22): a guest's command for the host (play, pause,
-- next, prev, add, remove), appended atomically so two guests at once never
-- lose one; the newest 20 are kept and anything older than two minutes goes.
-- The host's app reads them and acts; the Worker checked who sent it.
-- Returns false when the room does not exist.
create or replace function room_control(p_code text, p_cmd jsonb) returns boolean
language plpgsql set search_path = public, pg_temp as $$
declare
  v_controls jsonb;
begin
  select controls into v_controls from rooms where code = p_code for update;
  if not found then return false; end if;
  v_controls := (select coalesce(jsonb_agg(e order by i), '[]'::jsonb)
                 from jsonb_array_elements(coalesce(v_controls, '[]'::jsonb)) with ordinality t(e, i)
                 where (e ->> 'at')::timestamptz > now() - interval '2 minutes');
  v_controls := v_controls || jsonb_build_array(p_cmd || jsonb_build_object('at', now()));
  if jsonb_array_length(v_controls) > 20 then
    v_controls := (select coalesce(jsonb_agg(e order by i), '[]'::jsonb)
                   from (select e, i from jsonb_array_elements(v_controls) with ordinality t(e, i) order by i desc limit 20) s);
  end if;
  update rooms set controls = v_controls where code = p_code;
  return true;
end;
$$;

-- Rooms nobody touched for six hours, members not seen for a day.
create or replace function room_sweep() returns jsonb
language plpgsql set search_path = public, pg_temp as $$
declare n_rooms bigint; n_members bigint; n_jams bigint;
begin
  delete from rooms where updated_at < now() - interval '6 hours'; get diagnostics n_rooms = row_count;
  delete from room_members where last_seen < now() - interval '1 day'; get diagnostics n_members = row_count;
  -- v23: a join code whose room has been idle for 15 minutes is gone too
  -- (the Worker already hides it after 3; deleted rooms clear it themselves).
  update profiles p set jam_code = null
  where p.jam_code is not null
    and not exists (select 1 from rooms r where r.code = p.jam_code and r.updated_at > now() - interval '15 minutes');
  get diagnostics n_jams = row_count;
  return jsonb_build_object('rooms', n_rooms, 'members', n_members, 'jams', n_jams);
end;
$$;

-- Usage events older than p_keep_days go; the latest-state rows stay.
create or replace function purge_events(p_keep_days int default 180) returns bigint
language plpgsql set search_path = public, pg_temp as $$
declare n bigint;
begin
  delete from events where at < now() - make_interval(days => least(greatest(coalesce(p_keep_days, 180), 1), 3650));
  get diagnostics n = row_count;
  with gone as (delete from events_old where at < now() - make_interval(days => least(greatest(coalesce(p_keep_days, 180), 1), 3650)) returning events_old.n as w) -- v31
    select n + coalesce(sum(gone.w), 0) into n from gone;
  delete from activity_days where day < ((now() - make_interval(days => least(greatest(coalesce(p_keep_days, 180), 1), 3650))) at time zone 'Asia/Kolkata')::date; -- v28
  return n;
end;
$$;

-- Version 31 — moving finished days out of `events` (_lib/eventArchive.ts,
-- hourly with housekeeping). The job asks events_next_day() which day is
-- due, copies it to the archive with events_archive_page(), and only when
-- the archive holds every row calls events_compact().

-- The oldest India day still in `events`, when it is past the p_keep_days
-- newest days (at least 3) and activity_rollup() has finished it; null when
-- nothing is due. `archive` is how many rows the archive must hold (error
-- reports are not archived: events_old keeps every one).
create or replace function events_next_day(p_keep_days int default 8) returns jsonb
language plpgsql stable set search_path = public, pg_temp set plan_cache_mode = force_custom_plan as $$
declare v_day date; v_from timestamptz; v_to timestamptz;
begin
  select (min(e.at) at time zone 'Asia/Kolkata')::date into v_day from events e;
  if v_day is null or v_day > _ist_today() - greatest(coalesce(p_keep_days, 8), 3)
     or not exists (select 1 from activity_rolled r where r.day = v_day) then
    return null;
  end if;
  v_from := v_day::timestamp at time zone 'Asia/Kolkata';
  v_to := (v_day + 1)::timestamp at time zone 'Asia/Kolkata';
  return (select jsonb_build_object('day', v_day, 'events', count(*), 'archive', count(*) filter (where e.kind <> 'error'))
          from events e where e.at >= v_from and e.at < v_to);
end;
$$;

-- One page of a day for the archive: one row per device (p_after: the last
-- device of the page before), its raw events as compact JSON:
--   songs   [[song id, title, artist, image, language], …]
--   places  [[platform, app version, country, region, city], …]
--   rows    [[event id, ms since the India day began, kind, song #, place #, verified, error kind, message, meta], …]
-- (song # and place # count from 0; song # is null when the event names no song).
create or replace function events_archive_page(p_day date, p_after text default null, p_limit int default 50)
returns table (day date, listener_id text, n int, data jsonb)
language plpgsql stable set search_path = public, pg_temp set plan_cache_mode = force_custom_plan as $$
#variable_conflict use_column
declare
  v_from timestamptz := p_day::timestamp at time zone 'Asia/Kolkata';
  v_to   timestamptz := (p_day + 1)::timestamp at time zone 'Asia/Kolkata';
begin
  return query
  with who as (
    select distinct coalesce(e.listener_id, '') as lid
    from events e
    where e.at >= v_from and e.at < v_to and e.kind <> 'error' and (p_after is null or coalesce(e.listener_id, '') > p_after)
    order by 1 limit least(greatest(coalesce(p_limit, 50), 1), 200)
  ),
  ev as (
    select w.lid, e.id, e.at, e.kind, e.verified, e.error_kind, e.message, e.meta,
           case when coalesce(e.song_id, e.song_title, e.song_artist, e.song_image, e.language) is not null
                then jsonb_build_array(e.song_id, e.song_title, e.song_artist, e.song_image, e.language) end as song,
           jsonb_build_array(e.platform, e.app_version, e.country, e.region, e.city) as place
    from events e join who w on w.lid = coalesce(e.listener_id, '')
    where e.at >= v_from and e.at < v_to and e.kind <> 'error'
  ),
  num as (
    select ev.*, dense_rank() over (partition by lid order by song nulls last) - 1 as s, dense_rank() over (partition by lid order by place) - 1 as p
    from ev
  )
  select p_day, x.lid, count(*)::int,
         jsonb_build_object(
           'songs',  coalesce((select jsonb_agg(t.song order by t.s)  from (select distinct q.s, q.song  from num q where q.lid = x.lid and q.song is not null) t), '[]'::jsonb),
           'places', (select jsonb_agg(t.place order by t.p) from (select distinct q.p, q.place from num q where q.lid = x.lid) t),
           'rows', jsonb_agg(jsonb_build_array(x.id, round(extract(epoch from x.at - v_from) * 1000)::bigint, x.kind,
                     case when x.song is not null then x.s end, x.p, x.verified, x.error_kind, x.message, x.meta) order by x.at, x.id))
  from num x
  group by x.lid
  order by x.lid;
end;
$$;

-- Move one whole India day from `events` to events_old, in one transaction:
-- after it the day is in the compact table only, before it in `events` only.
-- Only the oldest day may move (listening time looks at the next event, and
-- the day after must still be raw), and only with the number of rows the
-- archive confirmed (p_archived, as events_next_day's `archive`): a count
-- that no longer matches moves nothing. Answers how many events moved.
create or replace function events_compact(p_day date, p_archived int) returns jsonb
language plpgsql set search_path = public, pg_temp set plan_cache_mode = force_custom_plan set statement_timeout = '60s' as $$
declare
  v_from timestamptz := p_day::timestamp at time zone 'Asia/Kolkata';
  v_to   timestamptz := (p_day + 1)::timestamp at time zone 'Asia/Kolkata';
  n_arch bigint; n_rows bigint; n_in bigint; n_out bigint;
begin
  if not pg_try_advisory_xact_lock(hashtext('vinax.activity_rollup')) then
    return jsonb_build_object('day', p_day, 'moved', 0, 'reason', 'busy');
  end if;
  if p_day > _ist_today() - 3 then raise exception 'events_compact: % is too recent', p_day using errcode = '22023'; end if;
  if not exists (select 1 from activity_rolled r where r.day = p_day) then
    raise exception 'events_compact: % is not rolled up yet', p_day using errcode = '22023';
  end if;
  if exists (select 1 from events e where e.at < v_from) then
    raise exception 'events_compact: an older day is still in events' using errcode = '22023';
  end if;

  -- The day plus the six minutes after it: the last events' listening time
  -- runs to the next event, which may be past midnight.
  create temporary table _day on commit drop as
    select e.*, e.at < v_to as own,
           case when coalesce(e.song_id, e.song_title, e.song_artist, e.song_image, e.language) is not null
                then md5(jsonb_build_array(e.song_id, e.song_title, e.song_artist, e.song_image, e.language)::text)::uuid end as song_hash,
           md5(jsonb_build_array(e.platform, e.app_version, e.country, e.region, e.city)::text)::uuid as place_hash
    from events e where e.at >= v_from and e.at < v_to + interval '6 minutes';
  select count(*) filter (where kind <> 'error'), count(*) into n_arch, n_rows from _day where own;
  if n_arch is distinct from p_archived::bigint then
    drop table _day;
    return jsonb_build_object('day', p_day, 'moved', 0, 'reason', 'changed', 'archived', p_archived, 'found', n_arch);
  end if;

  insert into event_devices (listener_id) select distinct listener_id from _day where own and listener_id is not null
    on conflict (listener_id) do nothing;
  insert into event_songs (hash, song_id, song_title, song_artist, song_image, language)
    select distinct on (song_hash) song_hash, song_id, song_title, song_artist, song_image, language from _day where own and song_hash is not null
      and kind not in ('heartbeat', 'presence', 'open', 'pause')
    on conflict (hash) do nothing;
  insert into event_places (hash, platform, app_version, country, region, city)
    select distinct on (place_hash) place_hash, platform, app_version, country, region, city from _day where own
    on conflict (hash) do nothing;

  with listen as ( -- as _listen_spans
    select id, round(extract(epoch from least(coalesce(nxt, at + interval '6 minutes'), at + interval '6 minutes') - at) * 1000)::int as ms
    from (select id, kind, at, lead(at) over (partition by listener_id order by at, id) as nxt
          from _day where kind in ('play', 'heartbeat', 'pause', 'open') and listener_id is not null) x
    where kind in ('play', 'heartbeat')
  ),
  app as ( -- as app_time
    select id, round(extract(epoch from least(coalesce(nxt, at + cap), at + cap) - at) * 1000)::int as ms
    from (select id, at, lead(at) over (partition by listener_id order by at, id) as nxt,
                 case when kind in ('play', 'heartbeat') then interval '6 minutes' else interval '3 minutes' end as cap
          from _day where kind in ('play', 'heartbeat', 'pause', 'open', 'presence') and listener_id is not null) x
  ),
  ev as (
    select t.*, d.id as device_no, s.id as song_no, p.id as place_no, l.ms as listen, a.ms as app_time
    from _day t
    left join event_devices d on d.listener_id = t.listener_id
    left join event_songs s on s.hash = t.song_hash
    left join event_places p on p.hash = t.place_hash
    left join listen l on l.id = t.id
    left join app a on a.id = t.id
    where t.own
  ),
  put as (
    insert into events_old (at, id, device, song, place, n, listen_ms, app_ms, verified, kind, error_kind, message, meta)
    select * from (
      select at, id, device_no, song_no, place_no, 1, listen, app_time, verified, kind, error_kind, message, meta
      from ev where kind not in ('heartbeat', 'presence', 'open', 'pause')
      union all
      select max(at), max(id), device_no, null, place_no, count(*)::int, sum(listen)::int, sum(app_time)::int, bool_and(verified), kind, null, null, null
      from ev where kind in ('heartbeat', 'presence', 'open', 'pause')
      group by device_no, place_no, kind, date_trunc('hour', at at time zone 'Asia/Kolkata')
    ) r (at, id, device, song, place, n, listen_ms, app_ms, verified, kind, error_kind, message, meta)
    order by at
    returning n
  )
  select sum(n) into n_in from put;
  delete from events e where e.at >= v_from and e.at < v_to;
  get diagnostics n_out = row_count;
  if n_in is distinct from n_out or n_out <> n_rows then
    raise exception 'events_compact: % rows in, % rows out of %', n_in, n_out, n_rows;
  end if;
  drop table _day;
  return jsonb_build_object('day', p_day, 'moved', n_out);
end;
$$;

-- Clear error reports (the console's App Errors page): recent and older ones.
create or replace function events_clear_errors() returns bigint
language plpgsql set search_path = public, pg_temp as $$
declare n bigint; m bigint;
begin
  delete from events where kind = 'error'; get diagnostics n = row_count;
  delete from events_old where kind = 'error'; get diagnostics m = row_count;
  return n + m;
end;
$$;

-- Push devices that have not checked in for p_days are switched off (a
-- browser or phone that stopped opening the app).
create or replace function retire_push_devices(p_days int default 180) returns bigint
language plpgsql set search_path = public, pg_temp as $$
declare n bigint;
begin
  update push_devices set active = false
  where active and updated_at < now() - make_interval(days => least(greatest(coalesce(p_days, 180), 7), 3650));
  get diagnostics n = row_count;
  return n;
end;
$$;

-- One status-page probe result: today's tally and the latest state.
create or replace function uptime_tick(p_component text, p_ok boolean, p_latency_ms int) returns void
language plpgsql set search_path = public, pg_temp as $$
begin
  insert into uptime_days (component, day, up, total)
    values (p_component, (now() at time zone 'utc')::date, case when p_ok then 1 else 0 end, 1)
    on conflict (component, day) do update
      set up = uptime_days.up + excluded.up, total = uptime_days.total + 1;
  insert into uptime_latest (component, ok, latency_ms, checked_at)
    values (p_component, p_ok, p_latency_ms, now())
    on conflict (component) do update
      set ok = excluded.ok, latency_ms = excluded.latency_ms, checked_at = excluded.checked_at;
end;
$$;

-- The status page in one call: per component, the latest probe and the daily
-- tallies of the window.
create or replace function uptime_report(p_days int default 90) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'component', c.component,
      'ok', l.ok, 'latencyMs', l.latency_ms, 'checkedAt', l.checked_at,
      'uptime', (select round(sum(up)::numeric * 100 / nullif(sum(total), 0), 2) from uptime_days d
                 where d.component = c.component and d.day >= current_date - _days(p_days)),
      'days', coalesce((select jsonb_agg(jsonb_build_object('day', to_char(day, 'YYYY-MM-DD'), 'up', up, 'total', total) order by day)
                        from uptime_days d where d.component = c.component and d.day >= current_date - _days(p_days)), '[]'::jsonb)
    )), '[]'::jsonb)
  from (select distinct component from uptime_latest union select distinct component from uptime_days) c
  left join uptime_latest l on l.component = c.component;
$$;

-- Table sizes for the Database page (row counts are the planner's estimate).
create or replace function table_stats() returns jsonb
language sql stable set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'name', c.relname,
      'rows', greatest(c.reltuples, 0)::bigint,
      'bytes', pg_total_relation_size(c.oid)
    ) order by c.relname), '[]'::jsonb)
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r';
$$;

-- Version 30 — how much room the database takes, for the Dashboard's "nearly
-- full" notice: `bytes` is the whole database (tables, indexes, the catalog),
-- the figure a hosting plan's size allowance is measured against. `readOnly`
-- is true when the database refuses writes by default, which is what a host
-- does to a database over its allowance: reads still answer, nothing new is
-- saved. Both are instant (no table is read).
create or replace function db_size() returns jsonb
language sql stable set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'bytes', pg_database_size(current_database()),
    'readOnly', coalesce(current_setting('default_transaction_read_only', true), 'off') = 'on'
  );
$$;

-- Exact counts for the small tables (cheap) and the estimate for the big ones.
create or replace function table_counts() returns jsonb
language sql stable set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'listeners', (select count(*) from listeners),
    'accounts', (select count(*) from accounts),
    'account_backups', (select count(*) from account_backups),
    'profiles', (select count(*) from profiles),
    'follows', (select count(*) from follows),
    'shared_playlists', (select count(*) from shared_playlists),
    'feedback', (select count(*) from feedback),
    'blocked_content', (select count(*) from blocked_content),
    'rooms', (select count(*) from rooms),
    'room_members', (select count(*) from room_members),
    'push_devices', (select count(*) from push_devices),
    'notifications', (select count(*) from notifications),
    'settings', (select count(*) from settings),
    'experiments', (select count(*) from experiments),
    'audit_log', (select count(*) from audit_log),
    'admins', (select count(*) from admins),
    'error_status', (select count(*) from error_status),
    'job_runs', (select count(*) from job_runs),
    'ai_conversations', (select count(*) from ai_conversations),
    'ai_messages', (select count(*) from ai_messages),
    'ai_shares', (select count(*) from ai_shares),
    'ai_projects', (select count(*) from ai_projects),
    'ai_memories', (select count(*) from ai_memories),
    'ai_feedback', (select count(*) from ai_feedback),
    'ai_connectors', (select count(*) from ai_connectors),
    'ai_skills', (select count(*) from ai_skills),
    'ai_settings', (select count(*) from ai_settings),
    'ai_tasks', (select count(*) from ai_tasks),
    'events', (select greatest(reltuples, 0)::bigint from pg_class where oid = 'public.events'::regclass)
  );
$$;

-- Version 17 — the owner's weekly summary email (Monday morning): the last
-- seven whole days in India time (Monday to Sunday when sent on a Monday)
-- next to the seven before. p_to is the first day AFTER the week (default
-- today). Signed-in people only, like the rest of the console; app errors
-- count every report. `atRisk` is the At Risk page's own count (stats_at_risk,
-- version 14: quiet 7+ days after 2 h or 5 active days in the 30 days before),
-- as of now, whatever week p_to names.
create or replace function weekly_summary(p_to date default null) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  with b as (
    select coalesce(p_to, _ist_today()) as d_to,
           (coalesce(p_to, _ist_today()) - 7)::timestamp at time zone 'Asia/Kolkata' as t_from,
           coalesce(p_to, _ist_today())::timestamp at time zone 'Asia/Kolkata' as t_to,
           (coalesce(p_to, _ist_today()) - 14)::timestamp at time zone 'Asia/Kolkata' as t_prev
  ),
  s as (select * from signed_devices()),
  ev as (
    select e.kind, e.at, e.song_title, e.song_artist, s.account_id, (e.at >= b.t_from) as cur
    from events_all e join s on s.listener_id = e.listener_id, b
    where e.at >= b.t_prev and e.at < b.t_to
  ),
  lt as (
    select s.account_id, t.day, t.seconds
    from listen_time(null, (select (d_to - 15)::timestamp at time zone 'Asia/Kolkata' from b)) t
    join s on s.listener_id = t.listener_id
  )
  select jsonb_build_object(
    'from', (select d_to - 7 from b),
    'to', (select d_to - 1 from b),
    'newUsers', (select count(*) from accounts, b where created_at >= b.t_from and created_at < b.t_to),
    'newUsersPrev', (select count(*) from accounts, b where created_at >= b.t_prev and created_at < b.t_from),
    'totalUsers', (select count(*) from accounts, b where created_at < b.t_to),
    'activeUsers', (select count(distinct account_id) from ev where cur),
    'activeUsersPrev', (select count(distinct account_id) from ev where not cur),
    'plays', (select count(*) from ev where cur and kind = 'play'),
    'playsPrev', (select count(*) from ev where not cur and kind = 'play'),
    'listenSeconds', (select coalesce(sum(seconds), 0) from lt, b where day >= b.d_to - 7 and day < b.d_to),
    'listenSecondsPrev', (select coalesce(sum(seconds), 0) from lt, b where day >= b.d_to - 14 and day < b.d_to - 7),
    'topSongs', coalesce((select jsonb_agg(t) from (
        select song_title as title, song_artist as artist, count(*) as plays, count(distinct account_id) as people
        from ev where cur and kind = 'play' and song_title is not null
        group by 1, 2 order by plays desc, people desc limit 5) t), '[]'::jsonb),
    'topArtists', coalesce((select jsonb_agg(t) from (
        select song_artist as artist, count(*) as plays, count(distinct account_id) as people
        from ev where cur and kind = 'play' and song_artist is not null
        group by 1 order by plays desc, people desc limit 5) t), '[]'::jsonb),
    -- Version 26: At risk is read by the Worker on its own (stats_at_risk), not here.
    'atRisk', null,
    'errors', (select count(*) from events_all, b where kind = 'error' and at >= b.t_from and at < b.t_to),
    'errorsPrev', (select count(*) from events_all, b where kind = 'error' and at >= b.t_prev and at < b.t_from),
    'feedback', (select count(*) from feedback, b where at >= b.t_from and at < b.t_to)
  );
$$;

-- Version 18 — automatic notifications (_lib/outreach.ts, the `outreach` job):
-- who can get one, who is due which kind, and what the console shows.

-- The people an automatic push can reach: signed in, not blocked, with an
-- active push device linked to the account. tz_offset is the newest device's
-- (minutes east of UTC), so the Worker can send at THEIR evening.
create or replace function _outreach_people() returns table (account_id text, tz_offset int)
language sql stable set search_path = public, pg_temp as $$
  select a.id, (select p.tz_offset from push_devices p where p.account_id = a.id and p.active order by p.updated_at desc limit 1)
  from accounts a
  where a.blocked_at is null
    and exists (select 1 from push_devices p where p.account_id = a.id and p.active)
$$;

-- Weekly recap candidates: each reachable person's listening since p_since
-- across their devices (listen_time's rule), with their top artist and most
-- played song in it; only people at or over p_min_seconds. p_accounts limits
-- it to some people (the console's preview).
create or replace function outreach_recap(p_since timestamptz, p_min_seconds int default 1800, p_accounts text[] default null) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  with ppl as (select * from _outreach_people() where p_accounts is null or account_id = any (p_accounts)),
  s as (select sd.listener_id, sd.account_id from signed_devices() sd join ppl on ppl.account_id = sd.account_id),
  -- v32: listening time from the daily rows (whole India days from p_since's day).
  secs as (
    select s.account_id, sum(f.listen_s)::bigint as seconds
    from activity_full((p_since at time zone 'Asia/Kolkata')::date) f join s on s.listener_id = f.listener_id
    group by 1 having sum(f.listen_s) >= greatest(coalesce(p_min_seconds, 0), 0)
  ),
  -- The plays (for the top song) only of the people who made the cut, read
  -- once by their list of devices (see outreach_winback).
  pl as materialized (
    select s.account_id, e.song_id, e.song_title, e.song_artist, e.at
    from events_all e join s on s.listener_id = e.listener_id
    where e.listener_id = any (array(select s2.listener_id from s s2 where s2.account_id in (select account_id from secs)))
      and e.kind = 'play' and e.at >= p_since
  ),
  art as (
    select distinct on (account_id) account_id, song_artist from (
      select account_id, song_artist, count(*) as n from pl where song_artist is not null and song_artist <> '' group by 1, 2) x
    order by account_id, n desc, song_artist
  ),
  song as (
    select distinct on (account_id) account_id, song_id, song_title, song_artist from (
      select account_id, song_id, song_title, song_artist, count(*) as n from pl where song_title is not null group by 1, 2, 3, 4) x
    order by account_id, n desc, song_title
  ),
  cnt as (select account_id, count(*) as plays, count(distinct (at at time zone 'Asia/Kolkata')::date) as days from pl group by 1)
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', a.id, 'name', a.name, 'email', a.email, 'tzOffset', ppl.tz_offset,
      'seconds', sc.seconds, 'plays', coalesce(c.plays, 0), 'days', coalesce(c.days, 0),
      'topArtist', art.song_artist, 'topSong', song.song_title, 'topSongId', song.song_id, 'topSongArtist', song.song_artist
    ) order by sc.seconds desc), '[]'::jsonb)
  from secs sc
  join ppl on ppl.account_id = sc.account_id
  join accounts a on a.id = sc.account_id
  left join art on art.account_id = sc.account_id
  left join song on song.account_id = sc.account_id
  left join cnt c on c.account_id = sc.account_id
$$;

-- Win-back candidates: reachable people whose last activity (any event from
-- any device, or a session check) was p_quiet_days or more ago but inside the
-- 30 days before that, with the top artist of their last 90 active days, when
-- the last win-back went to them, and how many went unanswered in a row (sent
-- after their last activity). Most recently quiet first.
-- Version 30: the last activity is one look-up per device in the (device,
-- time) index, and the plays are read only for the people who turn out to be
-- quiet. Before, 130 days of every reachable person's events were read (the
-- hourly job this runs in took 30 seconds and more on the free database).
create or replace function outreach_winback(p_quiet_days int default 7, p_limit int default 300, p_accounts text[] default null) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  with ppl as (select * from _outreach_people() where p_accounts is null or account_id = any (p_accounts)),
  s as (select sd.listener_id, sd.account_id from signed_devices() sd join ppl on ppl.account_id = sd.account_id),
  seen as (
    -- v31: one look-up in each table's (device, time) index; asking events_all
    -- here would join the whole history once per device.
    select s.account_id, greatest(
             (select max(e.at) from events e where e.listener_id = s.listener_id and e.at > now() - interval '130 days'),
             (select max(o.at) from events_old o where o.device = (select d.id from event_devices d where d.listener_id = s.listener_id)
                                                   and o.at > now() - interval '130 days')) as at
    from s
  ),
  last as (
    select ppl.account_id, greatest(coalesce(max(seen.at), a.last_seen), a.last_seen) as last_at
    from ppl join accounts a on a.id = ppl.account_id left join seen on seen.account_id = ppl.account_id
    group by ppl.account_id, a.last_seen
  ),
  quiet as (
    select * from last
    where last_at < now() - make_interval(days => least(greatest(coalesce(p_quiet_days, 7), 1), 60))
      and last_at > now() - make_interval(days => least(greatest(coalesce(p_quiet_days, 7), 1), 60) + 30)
    order by last_at desc
    limit least(greatest(coalesce(p_limit, 300), 1), 1000)
  ),
  -- v31: the quiet people's plays, read once by their list of devices.
  -- `materialized` matters here and in `art`: Postgres expects one quiet
  -- person, finds a hundred, and would read the history again for each (a
  -- local copy of production: 97 seconds instead of a fifth of one).
  heard as materialized (
    select e.listener_id, e.song_artist, e.at from events_all e
    where e.listener_id = any (array(select s3.listener_id from s s3 join quiet q3 on q3.account_id = s3.account_id))
      and e.kind = 'play' and e.song_artist is not null and e.song_artist <> ''
      and e.at > now() - interval '130 days'
  ),
  art as materialized (
    select distinct on (account_id) account_id, song_artist from (
      select q.account_id, e.song_artist, count(*) as n
      from quiet q join s on s.account_id = q.account_id
      join heard e on e.listener_id = s.listener_id
      where e.at > q.last_at - interval '90 days'
      group by 1, 2) x
    order by account_id, n desc, song_artist
  ),
  wb as (
    select o.account_id, max(o.sent_at) as last_sent, count(*) filter (where o.sent_at > q.last_at) as unanswered
    from outreach o join quiet q on q.account_id = o.account_id
    where o.kind = 'winback' group by 1
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', a.id, 'name', a.name, 'email', a.email, 'tzOffset', ppl.tz_offset,
      'lastActive', q.last_at, 'topArtist', art.song_artist,
      'lastWinbackAt', wb.last_sent, 'unanswered', coalesce(wb.unanswered, 0)
    ) order by q.last_at desc), '[]'::jsonb)
  from quiet q
  join ppl on ppl.account_id = q.account_id
  join accounts a on a.id = q.account_id
  left join art on art.account_id = q.account_id
  left join wb on wb.account_id = q.account_id
$$;

-- New-release candidates: reachable people who played something in the last
-- 30 days, their top three artists and the languages they play (90 days),
-- the songs already sent to them as new releases (no song goes twice) and
-- when the last release push went to them.
create or replace function outreach_release_people(p_limit int default 500, p_accounts text[] default null) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  with ppl as (select * from _outreach_people() where p_accounts is null or account_id = any (p_accounts)),
  s as (select sd.listener_id, sd.account_id from signed_devices() sd join ppl on ppl.account_id = sd.account_id),
  -- v32: 90 days of the daily rows instead of 90 days of every play.
  pl as materialized (
    select s.account_id, f.day, f.plays, f.langs, f.artists, f.last_at
    from activity_full(_ist_today() - 89) f join s on s.listener_id = f.listener_id
    where f.plays > 0
  ),
  active as (
    select account_id from pl where day > _ist_today() - 30
    group by 1 order by max(last_at) desc nulls last limit least(greatest(coalesce(p_limit, 500), 1), 2000)
  ),
  art as (
    select account_id, song_artist, row_number() over (partition by account_id order by n desc, song_artist) as rn from (
      select pl.account_id, j.key as song_artist, sum(j.value::int) as n from pl, jsonb_each_text(pl.artists) j group by 1, 2) x
  ),
  lang as (
    select account_id, language, row_number() over (partition by account_id order by n desc, language) as rn from (
      select pl.account_id, lower(j.key) as language, sum(j.value::int) as n
      from pl, jsonb_each_text(pl.langs) j where j.key <> 'unknown' group by 1, 2) x
  ),
  sent as (
    select o.account_id, array_agg(distinct sid) as ids
    from outreach o, jsonb_array_elements_text(coalesce(o.facts -> 'songIds', '[]'::jsonb)) sid
    where o.kind = 'release' and o.sent_at > now() - interval '90 days' group by 1
  ),
  -- Version 30: each person's top three, made once. They used to be worked
  -- out again for every person in the answer (the whole 90 days each time).
  art3 as (select account_id, jsonb_agg(song_artist order by rn) as top from art where rn <= 3 group by 1),
  lang3 as (select account_id, jsonb_agg(language order by rn) as top from lang where rn <= 3 group by 1)
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', a.id, 'name', a.name, 'tzOffset', ppl.tz_offset,
      'artists', coalesce(art3.top, '[]'::jsonb),
      'languages', coalesce(lang3.top, '[]'::jsonb),
      'sentSongs', coalesce(to_jsonb(st.ids), '[]'::jsonb),
      'lastReleaseAt', (select max(o.sent_at) from outreach o where o.account_id = ac.account_id and o.kind = 'release')
    )), '[]'::jsonb)
  from active ac
  join ppl on ppl.account_id = ac.account_id
  join accounts a on a.id = ac.account_id
  left join sent st on st.account_id = ac.account_id
  left join art3 on art3.account_id = ac.account_id
  left join lang3 on lang3.account_id = ac.account_id
$$;

-- The console's Automatic Notifications page: the last p_days of automatic
-- sends per kind (people, delivered, taps), each run, who got the newest run
-- of each kind, and a per-day series.
create or replace function outreach_summary(p_days int default 14) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  with o as (select * from outreach where sent_at > now() - make_interval(days => least(greatest(coalesce(p_days, 14), 1), 90))),
  runs as (
    select o.kind, o.notification_id, min(o.sent_at) as at, count(*) as people, sum(o.sent) as sent, sum(o.devices) as devices,
           coalesce(max(n.opened), 0) as opened
    from o left join notifications n on n.id = o.notification_id
    group by o.kind, o.notification_id
  ),
  latest as (select distinct on (kind) kind, notification_id, at from runs order by kind, at desc)
  select jsonb_build_object(
    'days', least(greatest(coalesce(p_days, 14), 1), 90),
    'kinds', coalesce((select jsonb_object_agg(k.kind, jsonb_build_object(
        'runs', (select count(*) from runs r where r.kind = k.kind),
        'people', (select count(*) from o where o.kind = k.kind),
        'sent', (select coalesce(sum(o.sent), 0) from o where o.kind = k.kind),
        'opened', (select coalesce(sum(r.opened), 0) from runs r where r.kind = k.kind),
        'lastAt', (select max(o.sent_at) from o where o.kind = k.kind)))
      from (values ('recap'), ('winback'), ('release')) k(kind)), '{}'::jsonb),
    'runs', coalesce((select jsonb_agg(jsonb_build_object(
        'kind', r.kind, 'notificationId', r.notification_id, 'at', r.at, 'people', r.people, 'sent', r.sent, 'devices', r.devices, 'opened', r.opened
      ) order by r.at desc) from runs r), '[]'::jsonb),
    'latest', coalesce((select jsonb_agg(jsonb_build_object(
        'kind', o.kind, 'at', o.sent_at, 'id', a.id, 'name', a.name, 'email', a.email, 'picture', a.picture,
        'title', o.title, 'body', o.body, 'link', o.link, 'sent', o.sent, 'devices', o.devices, 'facts', o.facts
      ) order by o.sent_at desc)
      from o
      join latest l on l.kind = o.kind and l.notification_id is not distinct from o.notification_id
      join accounts a on a.id = o.account_id), '[]'::jsonb),
    'byDay', coalesce((select jsonb_agg(jsonb_build_object('day', x.d, 'recap', x.r, 'winback', x.w, 'release', x.rl) order by x.d) from (
        select (sent_at at time zone 'Asia/Kolkata')::date as d,
               count(*) filter (where kind = 'recap') as r, count(*) filter (where kind = 'winback') as w, count(*) filter (where kind = 'release') as rl
        from o group by 1) x), '[]'::jsonb)
  )
$$;

-- --------------------------------------------------------- 12. security --

do $$
declare t text;
begin
  foreach t in array array[
    'meta', 'listeners', 'accounts', 'sign_ins', 'account_backups', 'profiles', 'follows', 'shared_playlists',
    'events', 'feedback',
    'blocked_content', 'rooms', 'room_members', 'push_devices', 'notifications',
    'settings', 'settings_history', 'experiments', 'audit_log', 'uptime_days', 'uptime_latest', 'job_runs',
    'admins', 'error_status',
    'ai_conversations', 'ai_messages', 'ai_attachments', 'ai_daily_usage', 'ai_shares', 'ai_projects', 'ai_memories', 'ai_memory_prefs',
    'ai_feedback', 'ai_connectors',
    'owner_notes', 'outreach', 'account_passwords', 'email_codes', 'activity_days', 'activity_rolled', 'ai_skills',
    'ai_settings', 'ai_tasks',
    'events_old', 'event_devices', 'event_songs', 'event_places']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on table public.%I from anon, authenticated', t);
  end loop;
end $$;

revoke all on directory from anon, authenticated;
revoke all on events_all from anon, authenticated;

do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('_days', 'signed_devices', '_ist_today', '_error_shape', 'admin_users', 'admin_user_filters', 'user_profile', 'purge_kind', 'notification_opened', 'stats_overview', 'stats_timeline', 'stats_music', 'stats_geo', 'stats_platforms',
                        'stats_engagement', 'stats_retention', '_device_key', 'listen_time', '_listen_spans', '_window_start', 'stats_top_listeners', 'stats_at_risk', 'stats_listening', 'stats_funnel', 'stats_skips', 'stats_errors', 'stats_trending', 'stats_searches',
                        'stats_song_problems', 'stats_experiment',
                        'listener_profile', 'delete_listener', 'room_request', 'room_control', 'room_sweep',
                        'purge_events', 'retire_push_devices', 'uptime_tick', 'uptime_report', 'table_stats', 'table_counts', 'db_size',
                        'ai_conversation_search', 'ai_artifact_list', 'ai_export', 'ai_take_daily', 'ai_feedback_stats',
                        'ai_tasks_due', 'ai_chat_recall',
                        'profile_extras', 'owner_tags',
                        '_outreach_people', 'outreach_recap', 'outreach_winback', 'outreach_release_people', 'outreach_summary',
                        'account_set_password', 'account_check_password', 'account_has_password',
                        'activity_rollup', 'activity_by_day', 'activity_raw_from', 'weekly_summary',
                        'events_next_day', 'events_archive_page', 'events_compact', 'events_clear_errors')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', r.sig);
    execute format('grant execute on function %s to service_role', r.sig);
  end loop;
end $$;

-- Anything created later in this schema starts locked too.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated;

-- v28: fill activity_days for every finished day (the first run rolls the
-- whole history; later runs find nothing to do).
select activity_rollup() as activity_days_rolled;
-- v32: the detail of every day rolled before 32 (one pass over the history;
-- the hourly job finishes anything a slow apply leaves).
set statement_timeout = 0;
select activity_backfill(400) as activity_days_detailed;
reset statement_timeout;

-- ------------------------------------------------------------- version --
insert into meta (key, value, updated_at)
  values ('schema', jsonb_build_object('version', 33, 'appliedAt', now()), now())
  on conflict (key) do update set value = jsonb_build_object('version', 33, 'appliedAt', now()), updated_at = now();

select 'VinaX schema version 33 applied' as done, (select count(*) from pg_tables where schemaname = 'public') as tables;
