-- =============================================================================
-- VinaX database · CHECK
--
-- Proves a database that has schema.sql applied really works: seeds a few
-- rows, calls every function the Worker calls and asserts on the answers,
-- then rolls everything back. It writes nothing that outlives the run.
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f check.sql
--
-- CI runs it on a fresh Postgres (.github/workflows/schema.yml). It is safe
-- against a real project too (the seed ids all start with `check_` and the
-- transaction rolls back), but the workflow only runs it on the scratch
-- database, so the production database is never touched by a test.
-- =============================================================================

begin;

-- ------------------------------------------------------------------ seed --
insert into listeners (id, display_name, handle, platform, app_version, country, region, city, first_seen, last_seen) values
  ('check_l1', 'Asha', 'check_asha', 'web',     '14.0.1', 'IN', 'TG', 'Hyderabad', now() - interval '20 days', now()),
  ('check_l2', 'Ravi', null,         'android', '14.0.0', 'IN', 'KA', 'Bengaluru', now() - interval '2 days',  now() - interval '10 days'),
  ('check_l3', null,   null,         'web',     null,     'US', null, null,        now() - interval '40 days', now() - interval '35 days');

insert into accounts (id, email, name, listener_id, platform, created_at, last_seen) values
  ('check_a1', 'check-a@example.com', 'Asha', 'check_l1', 'web', now() - interval '3 days', now()),
  ('check_a2', 'check-b@example.com', 'Bo',   null,       null,  now(),                    now());

insert into account_backups (account_id, payload, version, bytes) values ('check_a1', '{"v": 1}', 1, 8);
-- 15.0 — the social layer
insert into profiles (account_id, handle, public, bio, summary) values ('check_a1', 'check_asha', true, 'hello', '{"topArtists": [{"name": "A", "plays": 3}]}');
insert into profiles (account_id, handle, public) values ('check_a2', 'check_bo', false);
insert into follows (follower_id, followee_id) values ('check_a2', 'check_a1');
insert into shared_playlists (id, owner_id, name, songs, public, collab_token) values ('check_pl0001', 'check_a1', 'Check list', '[{"id": "check_s1"}]', true, 'tok');

insert into events (at, listener_id, kind, song_id, song_title, song_artist, song_image, language, platform, app_version, country, region, city, error_kind, message, meta)
select now() - (g || ' hours')::interval,
       (array['check_l1', 'check_l2', 'check_l3'])[1 + g % 3],
       (array['play', 'skip', 'error', 'search', 'open', 'register', 'complete', 'favorite', 'share', 'heartbeat'])[1 + g % 10],
       'check_s' || (g % 7), 'Check Song ' || (g % 7), 'Check Artist ' || (g % 3), 'img',
       (array['te', 'hi', 'en'])[1 + g % 3], 'web', '14.0.1', 'IN', 'TG', 'Hyderabad',
       case when g % 10 = 2 then 'TypeError' end, case when g % 10 = 2 then 'boom' end, '{"a": 1}'::jsonb
from generate_series(0, 400) g;

-- version 11: searches as the app writes them ('<song results>|<query>'),
-- two malformed ones, and one from a device without an account
insert into events (at, listener_id, kind, message) values
  (now() - interval '1 hour',  'check_l1', 'search', '0|check nothing here'),
  (now() - interval '2 hours', 'check_l1', 'search', '0|Check  Nothing Here '),
  (now() - interval '3 hours', 'check_l1', 'search', '12|check song'),
  (now() - interval '4 hours', 'check_l1', 'search', 'x|check broken'),
  (now() - interval '5 hours', 'check_l1', 'search', 'no bar at all'),
  (now() - interval '6 hours', 'check_l2', 'search', '0|check anonymous');

insert into feedback (listener_id, name, kind, message) values ('check_l1', 'Asha', 'bug', 'x'), (null, null, 'idea', 'y');
insert into blocked_content (kind, value, label) values ('song', 'check_s1', 'Check Song 1');
insert into rooms (code, host_token, host_name, current, queue) values ('CHECK1', 'tok', 'Asha', '{"id": "check_s1"}', '[{"song": {"id": "check_s2"}}]');
insert into room_members (room_code, member_id, name) values ('CHECK1', 'check_l1', 'Asha');
insert into push_devices (channel, target, p256dh, auth, platform, lang, country, region, city) values
  ('web', 'https://push.example/check/1', 'k', 'a', 'web', 'en', 'IN', 'TG', 'Hyderabad'),
  ('fcm', 'check_token_1', null, null, 'android', 'te', 'IN', 'KA', 'Bengaluru');
insert into notifications (title, body, dedupe_key) values ('hi', 'there', 'check_1');
insert into settings (key, value) values ('check_setting', '{"on": true}');
insert into settings_history (key, value) values ('check_setting', '{"on": true}');
insert into experiments (key, name) values ('check-exp', 'Check');
insert into audit_log (action, summary) values ('check', 'check');
insert into job_runs (job) values ('check');
-- VinaX AI: one chat with a question, an answer and an edited question (a branch)
insert into ai_conversations (id, account_id, title, active_leaf_id) values
  ('00000000-0000-4000-8000-00000000c001', 'check_a1', 'Check chat about ragas', '00000000-0000-4000-8000-00000000c012');
insert into ai_messages (id, conversation_id, parent_id, role, content, created_at) values
  ('00000000-0000-4000-8000-00000000c010', '00000000-0000-4000-8000-00000000c001', null, 'user', '[{"type": "text", "text": "What is a raga?"}]', now() - interval '2 minutes'),
  ('00000000-0000-4000-8000-00000000c011', '00000000-0000-4000-8000-00000000c001', '00000000-0000-4000-8000-00000000c010', 'assistant', '[{"type": "text", "text": "A melodic framework, like Yaman."}]', now() - interval '1 minute'),
  ('00000000-0000-4000-8000-00000000c012', '00000000-0000-4000-8000-00000000c001', null, 'user', '[{"type": "text", "text": "Explain a raga simply"}]', now());
insert into ai_attachments (id, account_id, conversation_id, name, mime, size, kind, storage_path) values
  ('00000000-0000-4000-8000-00000000c020', 'check_a1', '00000000-0000-4000-8000-00000000c001', 'notes.txt', 'text/plain', 12, 'text', 'check_a1/00000000-0000-4000-8000-00000000c001/00000000-0000-4000-8000-00000000c020');
-- VinaX AI: that chat shared by link, and a second chat shared too
insert into ai_conversations (id, account_id, title) values ('00000000-0000-4000-8000-00000000c002', 'check_a1', 'Check chat to delete');
insert into ai_shares (id, account_id, conversation_id, title, messages, message_count, bytes) values
  ('check_share_0000000001', 'check_a1', '00000000-0000-4000-8000-00000000c001', 'Check chat about ragas', '[{"role": "user", "text": "What is a raga?"}]', 1, 42),
  ('check_share_0000000002', 'check_a1', '00000000-0000-4000-8000-00000000c002', 'Check chat to delete', '[]', 0, 2);
-- VinaX AI projects: one project holding the first chat and a knowledge file,
-- and a second project (with a chat and a file) to delete
insert into ai_projects (id, account_id, name, description, instructions) values
  ('00000000-0000-4000-8000-00000000c030', 'check_a1', 'Check project', 'Ragas', 'Answer in short sentences.'),
  ('00000000-0000-4000-8000-00000000c031', 'check_a1', 'Check project to delete', null, null);
update ai_conversations set project_id = '00000000-0000-4000-8000-00000000c030' where id = '00000000-0000-4000-8000-00000000c001';
insert into ai_conversations (id, account_id, title, project_id) values ('00000000-0000-4000-8000-00000000c003', 'check_a1', 'Check chat in a project', '00000000-0000-4000-8000-00000000c031');
insert into ai_attachments (id, account_id, project_id, name, mime, size, kind, storage_path, extracted_text) values
  ('00000000-0000-4000-8000-00000000c032', 'check_a1', '00000000-0000-4000-8000-00000000c030', 'syllabus.md', 'text/markdown', 9, 'text', 'check_a1/project-c030/c032', 'Yaman, Bhairav'),
  ('00000000-0000-4000-8000-00000000c033', 'check_a1', '00000000-0000-4000-8000-00000000c031', 'old.txt', 'text/plain', 3, 'text', 'check_a1/project-c031/c033', 'old');
-- VinaX AI memory: a note learned from the second chat, one the listener added, their switches
insert into ai_memories (id, account_id, text, origin, conversation_id) values
  ('00000000-0000-4000-8000-00000000c030', 'check_a1', 'Is learning Carnatic vocals', 'chat', '00000000-0000-4000-8000-00000000c002'),
  ('00000000-0000-4000-8000-00000000c031', 'check_a1', 'Prefers answers in Telugu', 'user', null);
insert into ai_memory_prefs (account_id, learn) values ('check_a1', false);
update ai_conversations set incognito = true where id = '00000000-0000-4000-8000-00000000c002';

-- ------------------------------------------------------------- functions --
do $$
declare v jsonb; n bigint; b boolean;
begin
  -- constraints the Worker relies on
  begin
    insert into listeners (id, handle) values ('check_bad', 'Not Valid!');
    raise exception 'listeners_handle_shape did not refuse an invalid handle';
  exception when check_violation then null;
  end;
  begin
    insert into listeners (id, handle) values ('check_dup', 'check_asha');
    raise exception 'listeners_handle_key did not refuse a duplicate handle';
  exception when unique_violation then null;
  end;
  begin
    insert into events (kind, meta) values ('rec_served', ('{"big": "' || repeat('x', 3000) || '"}')::jsonb);
    raise exception 'events_meta_shape did not refuse a 3 KB meta';
  exception when check_violation then null;
  end;

  v := stats_overview();
  assert (v ->> 'listeners')::int = (select count(*) from accounts), 'stats_overview.listeners: signed-in people only';
  assert (v ->> 'users')::int >= 2 and (v ->> 'dau')::int >= 1, 'stats_overview.users';
  assert (v ->> 'accounts')::int >= 2, 'stats_overview.accounts';
  assert (v ->> 'plays7d')::int > 0, 'stats_overview.plays7d';
  assert (v ->> 'feedbackNew')::int >= 2, 'stats_overview.feedbackNew';

  v := stats_timeline(14);
  assert jsonb_array_length(v) = 14, 'stats_timeline: 14 days';
  assert (v -> 13 ->> 'day') = to_char(_ist_today(), 'YYYY-MM-DD'), 'stats_timeline: ends today in India';

  -- version 28: rolling finished days into activity_days changes no number
  -- (now() is fixed inside this transaction, so both answers are comparable).
  insert into events (at, listener_id, kind) values
    (now() - interval '4 days', 'check_l1', 'play'), (now() - interval '9 days', 'check_l1', 'play'),
    (now() - interval '20 days', 'check_l1', 'search'), (now() - interval '40 days', 'check_l1', 'heartbeat'),
    (now() - interval '5 days', null, 'error');
  declare before_ov jsonb := stats_overview(); before_tl jsonb := stats_timeline(60);
  begin
    assert activity_rollup() > 0 or exists (select 1 from activity_rolled where day < _ist_today() - 40), 'activity_rollup: rolls the finished days';
    assert activity_rollup() = 0, 'activity_rollup: a day is rolled once';
    assert not exists (select 1 from activity_rolled where day > _ist_today() - 2), 'activity_rollup: leaves yesterday and today raw';
    assert (select sum(plays) from activity_days where listener_id = 'check_l1') >= 2, 'activity_days: plays counted';
    assert (select sum(errors) from activity_days where listener_id = '') >= 1, 'activity_days: errors without a device';
    assert activity_raw_from(_ist_today() - 59) = _ist_today() - 1, format('activity_raw_from: raw from yesterday only, not %s', activity_raw_from(_ist_today() - 59));
    assert stats_overview() = before_ov, format('stats_overview unchanged by the rollup: %s vs %s', stats_overview(), before_ov);
    assert stats_timeline(60) = before_tl, 'stats_timeline unchanged by the rollup';
    -- version 30: activity_by_day reads raw events in two pieces (the last three
    -- India days, and any older day the rollup has not finished). A rollup that
    -- is a week behind must still answer the same rows and the same numbers.
    create temp table check_abd on commit drop as select * from activity_by_day(_ist_today() - 59);
    delete from activity_rolled where day > _ist_today() - 9;
    delete from activity_days where day > _ist_today() - 9;
    assert activity_raw_from(_ist_today() - 59) = _ist_today() - 8, format('activity_raw_from: raw from the first day that is not rolled, not %s', activity_raw_from(_ist_today() - 59));
    assert not exists (select * from check_abd except select * from activity_by_day(_ist_today() - 59))
       and not exists (select * from activity_by_day(_ist_today() - 59) except select * from check_abd), 'activity_by_day: the same rows when the rollup is behind';
    assert (select count(*) from activity_by_day(_ist_today() - 59)) = (select count(*) from check_abd), 'activity_by_day: no day counted twice';
    assert stats_overview() = before_ov, 'stats_overview unchanged when the rollup is behind';
    assert stats_timeline(60) = before_tl, 'stats_timeline unchanged when the rollup is behind';
    assert activity_rollup() > 0, 'activity_rollup: rolls the days it missed';
    assert activity_raw_from(_ist_today() - 59) = _ist_today() - 1, 'activity_rollup: caught up';
    assert stats_timeline(60) = before_tl, 'stats_timeline unchanged after catching up';
  end;

  -- version 30: the database's size for the Dashboard, and whether it only accepts reads
  v := db_size();
  assert (v ->> 'bytes')::bigint = pg_database_size(current_database()) and (v ->> 'bytes')::bigint > 0, 'db_size: the whole database, in bytes';
  assert jsonb_typeof(v -> 'readOnly') = 'boolean' and (v ->> 'readOnly')::boolean = (current_setting('default_transaction_read_only') = 'on'), 'db_size: readOnly follows default_transaction_read_only';
  set local default_transaction_read_only = on;
  assert (db_size() ->> 'readOnly')::boolean, 'db_size: says when the database only accepts reads';
  set local default_transaction_read_only = off;
  assert not (db_size() ->> 'readOnly')::boolean, 'db_size: and when it accepts writes again';
  assert not has_function_privilege('anon', 'public.db_size()', 'execute'), 'anon cannot call db_size';

  -- version 29: a listener's own skill; bad sizes are refused; it goes with the account
  insert into ai_skills (id, account_id, name, description, triggers, instructions) values
    ('00000000-0000-4000-8000-0000000000a1', 'check_a1', 'Check skill', 'A skill for the check.', 'check, test', 'Say check.');
  begin
    insert into ai_skills (id, account_id, name, description, instructions) values ('00000000-0000-4000-8000-0000000000a2', 'check_a1', '', 'x', 'y');
    raise exception 'ai_skills_name_len did not refuse an empty name';
  exception when check_violation then null;
  end;
  assert (select count(*) from ai_skills where account_id = 'check_a1') = 1, 'ai_skills: one skill';

  -- version 33: VinaX AI settings, scheduled tasks, "Reference past chats" and the recall
  insert into ai_settings (account_id, preferences, style, custom_styles) values
    ('check_a1', 'Short answers.', 'concise', '[{"id": "s1", "name": "Plain", "text": "Plain words."}]');
  begin
    insert into ai_settings (account_id, preferences) values ('check_a2', repeat('x', 4001));
    raise exception 'ai_settings_preferences_len did not refuse 4001 characters';
  exception when check_violation then null;
  end;
  begin
    update ai_settings set custom_styles = '{"not": "a list"}' where account_id = 'check_a1';
    raise exception 'ai_settings_custom_styles_shape did not refuse an object';
  exception when check_violation then null;
  end;
  select reference_chats into b from ai_memory_prefs where account_id = 'check_a1';
  assert not b, 'ai_memory_prefs.reference_chats: off by default';
  insert into ai_tasks (account_id, title, prompt, schedule, next_run_at) values
    ('check_a1', 'Check task due', 'Say hello.', '{"kind": "daily", "time": "08:30", "tz": "Asia/Kolkata"}', now() - interval '1 minute'),
    ('check_a1', 'Check task later', 'Say hello.', '{"kind": "once", "time": "09:00", "date": "2099-01-01", "tz": "Asia/Kolkata"}', now() + interval '1 day');
  insert into ai_tasks (account_id, title, prompt, schedule, enabled, next_run_at) values
    ('check_a1', 'Check task off', 'Say hello.', '{"kind": "weekly", "time": "07:00", "weekday": 1, "tz": "UTC"}', false, now() - interval '1 hour');
  begin
    insert into ai_tasks (account_id, title, prompt, schedule) values ('check_a1', 'Bad', 'x', '{"kind": "hourly", "time": "08:00"}');
    raise exception 'ai_tasks_schedule_shape did not refuse an unknown kind';
  exception when check_violation then null;
  end;
  select count(*) into n from ai_tasks_due(now(), 10) where account_id = 'check_a1';
  assert n = 1 and (select title from ai_tasks_due(now(), 10) where account_id = 'check_a1') = 'Check task due', 'ai_tasks_due: only the enabled task whose time has come';
  select count(*) into n from ai_chat_recall('check_a1', 'raga yaman', 5) where title = 'Check chat about ragas' and snippet ilike '%raga%';
  assert n = 1, 'ai_chat_recall: the matching chat with a snippet';
  select count(*) into n from ai_chat_recall('check_a1', 'zzzz qqqq', 5);
  assert n = 0, 'ai_chat_recall: nothing for words no chat has';
  assert not has_function_privilege('anon', 'public.ai_chat_recall(text, text, integer)', 'execute'), 'anon cannot call ai_chat_recall';

  v := stats_music(7, 25);
  assert jsonb_array_length(v -> 'songs') > 0 and jsonb_array_length(v -> 'artists') > 0 and jsonb_array_length(v -> 'languages') > 0, 'stats_music';

  v := stats_geo(7);
  assert jsonb_array_length(v -> 'countries') > 0 and jsonb_array_length(v -> 'cities') > 0, 'stats_geo';

  v := stats_platforms();
  assert jsonb_array_length(v -> 'platforms') >= 1, 'stats_platforms';
  assert (select sum((e ->> 'users')::int) from jsonb_array_elements(v -> 'platforms') e) = (select count(*) from directory where account_id is not null), 'stats_platforms counts signed-in people only';

  v := stats_engagement(7);
  assert jsonb_array_length(v -> 'hourly' -> 'cells') = 7 and jsonb_array_length(v -> 'hourly' -> 'cells' -> 0) = 24, 'stats_engagement: 7×24 grid';
  assert (v ->> 'total')::int > 0, 'stats_engagement.total';

  v := stats_retention(8);
  assert jsonb_typeof(v) = 'array', 'stats_retention';

  v := stats_funnel(7);
  assert jsonb_array_length(v) = 4 and (v -> 0 ->> 'listeners')::int > 0 and (v -> 2 ->> 'listeners')::int >= 1, 'stats_funnel';

  v := stats_skips(7, 1);
  assert jsonb_array_length(v) > 0 and (v -> 0 ->> 'rate')::int between 0 and 100, 'stats_skips';

  v := stats_errors(7, 50);
  assert (v ->> 'total')::int > 0 and jsonb_array_length(v -> 'top') > 0, 'stats_errors';
  assert (v -> 'top' -> 0 ->> 'status') = 'new' and length(v -> 'top' -> 0 ->> 'fingerprint') = 32, 'stats_errors: grouped with a status';
  assert _error_shape('Download of "Song 12" timed out after 30s') = 'Download of … timed out after #', '_error_shape';

  -- version 11: Trending and Search Insights
  v := stats_trending(7, 10);
  assert jsonb_array_length(v -> 'songs') between 1 and 10, 'stats_trending.songs';
  assert (v -> 'songs' -> 0 ->> 'rank')::int = 1 and jsonb_array_length(v -> 'songs' -> 0 -> 'daily') = 7, 'stats_trending: ranked, one count per day';
  assert (select sum(x::int) from jsonb_array_elements_text(v -> 'songs' -> 0 -> 'daily') x) = (v -> 'songs' -> 0 ->> 'plays')::int, 'stats_trending: the days add up to the plays';
  assert (v -> 'totals' ->> 'plays')::int > 0 and jsonb_array_length(v -> 'artists') > 0 and jsonb_array_length(v -> 'languages') > 0, 'stats_trending: totals, artists, languages';
  assert (v -> 'totals' ->> 'plays')::int = (select count(*) from events e join signed_devices() s using (listener_id) where e.kind = 'play' and e.at >= ((_ist_today() - 6)::timestamp at time zone 'Asia/Kolkata')), 'stats_trending counts signed-in plays in the window';
  v := stats_trending(500, 0);
  assert (v ->> 'days')::int = 90 and jsonb_array_length(v -> 'songs') = 1, 'stats_trending caps days and limit';
  v := stats_searches(7, 50);
  assert (v -> 'totals' ->> 'searches')::int = 3 and (v -> 'totals' ->> 'zero')::int = 2 and (v -> 'totals' ->> 'people')::int = 1, 'stats_searches.totals: signed-in, well-formed searches only';
  assert (v -> 'zero' -> 0 ->> 'query') = 'check nothing here' and (v -> 'zero' -> 0 ->> 'searches')::int = 2 and jsonb_array_length(v -> 'zero') = 1, 'stats_searches.zero: one query, spacing and case folded';
  assert (v -> 'top' -> 0 ->> 'query') = 'check nothing here' and jsonb_array_length(v -> 'top') = 2, 'stats_searches.top';
  assert jsonb_array_length(v -> 'daily') = 7 and (select sum((d ->> 'searches')::int) from jsonb_array_elements(v -> 'daily') d) = 3, 'stats_searches.daily';
  v := stats_searches(0, 1);
  assert (v ->> 'days')::int = 1 and jsonb_array_length(v -> 'top') <= 1 and jsonb_array_length(v -> 'daily') = 1, 'stats_searches caps days and limit';

  -- version 10: the console counts signed-in people only
  select count(*) into n from signed_devices();
  assert n = 1, 'signed_devices: only check_l1 belongs to an account';
  v := admin_users();
  assert (v ->> 'total')::int = 2 and jsonb_array_length(v -> 'rows') = 2, 'admin_users: both accounts, no anonymous device';
  assert (v -> 'counts' ->> 'users')::int = 2, 'admin_users.counts';
  v := admin_users(p_q => 'check-a@');
  assert (v ->> 'total')::int = 1 and (v -> 'rows' -> 0 ->> 'id') = 'check_a1' and (v -> 'rows' -> 0 ->> 'plays')::int > 0, 'admin_users: search by email';
  v := admin_users(p_sort => 'plays', p_limit => 1);
  assert (v -> 'rows' -> 0 ->> 'id') = 'check_a1' and jsonb_array_length(v -> 'rows') = 1, 'admin_users: most plays first, paged';
  v := admin_users(p_offset => 1);
  assert jsonb_array_length(v -> 'rows') = 1, 'admin_users: offset';
  v := admin_user_filters();
  assert jsonb_typeof(v -> 'places') = 'array' and jsonb_array_length(v -> 'languages') >= 1, 'admin_user_filters';
  v := user_profile('check_a1');
  assert jsonb_array_length(v -> 'devices') = 1 and (v -> 'stats' ->> 'plays')::int > 0 and jsonb_array_length(v -> 'history') > 0, 'user_profile';
  assert jsonb_array_length(v -> 'feedback') = 1 and jsonb_array_length(v -> 'topArtists') > 0, 'user_profile: feedback and artists';
  assert user_profile('check_nobody') is null, 'user_profile: unknown account';

  -- version 13: device keys and listening time
  assert _device_key('android', 'android') = 'android-app' and _device_key('ios', null) = 'ios-app', '_device_key: the apps';
  assert _device_key('web', 'macos') = 'macos-web' and _device_key('web', 'ios') = 'ios-web' and _device_key(null, null) = 'other-web' and _device_key('web', 'beos') = 'other-web', '_device_key: browsers';
  -- three heartbeats 25 s apart then a pause = 75 s; a play with nothing after it for an hour = 6 min; an open breaks nothing
  insert into events (at, listener_id, kind) values
    (now() - interval '2 hours',                         'check_lt', 'heartbeat'),
    (now() - interval '2 hours' + interval '25 seconds', 'check_lt', 'heartbeat'),
    (now() - interval '2 hours' + interval '50 seconds', 'check_lt', 'heartbeat'),
    (now() - interval '2 hours' + interval '75 seconds', 'check_lt', 'pause'),
    (now() - interval '2 hours' + interval '80 seconds', 'check_lt', 'search'),
    (now() - interval '3 hours',                         'check_lt', 'play'),
    (now() - interval '50 days',                         'check_lt', 'play');
  assert (select sum(seconds) from listen_time(array['check_lt'], now() - interval '30 days')) = 75 + 360, 'listen_time: heartbeats, pause, 6-minute cap';
  assert (select sum(seconds) from listen_time(array['check_lt'], null)) = 75 + 360 + 360, 'listen_time: all time';
  update listeners set os = 'macos', browser = 'Chrome' where id = 'check_l1';
  v := admin_users(p_platform => 'macos-web');
  assert (v ->> 'total')::int = 1 and (v -> 'rows' -> 0 ->> 'device') = 'macos-web' and (v -> 'rows' -> 0 ->> 'browser') = 'Chrome', 'admin_users: device filter';
  v := admin_users(p_platform => 'web');
  assert (v ->> 'total')::int = 2, 'admin_users: plain platform still filters';
  -- Asha in an Android browser: "Android (app or web)" finds her, "Android app" does not.
  update listeners set os = 'android' where id = 'check_l1';
  assert (admin_users(p_platform => 'android') ->> 'total')::int = 1 and (admin_users(p_platform => 'android-app') ->> 'total')::int = 0, 'admin_users: "Android (app or web)" is the app and Android browsers';
  update listeners set os = 'macos' where id = 'check_l1';
  v := admin_users(p_sort => 'listening');
  assert (v -> 'rows' -> 0 ->> 'id') = 'check_a1' and (v -> 'rows' -> 0 ->> 'listen30d')::int > 0, 'admin_users: most listening first';
  assert (v -> 'counts' -> 'byDevice' ->> 'macos-web')::int = 1 and (v -> 'counts' ->> 'listenToday') is not null, 'admin_users.counts: byDevice, listenToday';
  v := user_profile('check_a1');
  assert (v -> 'stats' ->> 'listen30d')::int > 0 and (v -> 'stats' ->> 'listenAll')::int >= (v -> 'stats' ->> 'listen30d')::int, 'user_profile: listening time';
  assert jsonb_array_length(v -> 'listenByDay') = 14 and (v -> 'devices' -> 0 ->> 'device') = 'macos-web', 'user_profile: 14 days, device key';
  -- version 14: the spans add up to listen_time; Top listeners, At risk, the heat map, retention
  assert (select sum(seconds) from _listen_spans(array['check_lt'], null)) = 75 + 360 + 360, '_listen_spans adds up like listen_time';
  assert (select count(*) from _listen_spans(array[]::text[], null)) = 0, '_listen_spans: an empty list is nobody';
  v := stats_top_listeners(30, 10);
  assert (v -> 'rows' -> 0 ->> 'id') = 'check_a1' and (v -> 'rows' -> 0 ->> 'seconds')::int > 0 and (v -> 'rows' -> 0 ->> 'device') = 'macos-web', 'stats_top_listeners: ranked, with the device';
  assert (v ->> 'people')::int = jsonb_array_length(v -> 'rows') and (v -> 'rows' -> 0 ->> 'topArtist') like 'Check Artist%', 'stats_top_listeners: people and top artist';
  assert (stats_listening(30) ->> 'total')::bigint = (v ->> 'total')::bigint, 'stats_listening and stats_top_listeners agree';
  v := stats_listening(30);
  assert jsonb_array_length(v -> 'hourly' -> 'cells') = 7 and jsonb_array_length(v -> 'hourly' -> 'cells' -> 0) = 24 and jsonb_array_length(v -> 'hourly' -> 'byHour') = 24, 'stats_listening: 7 × 24 grid';
  assert (v -> 'hourly' -> 'peak' ->> 'seconds')::int > 0 and jsonb_array_length(v -> 'timeline') = 31, 'stats_listening: peak and one row per day';
  assert (stats_listening(1) -> 'timeline' -> 0 ->> 'day') = to_char(_ist_today(), 'YYYY-MM-DD'), 'stats_listening: 1 day is today';
  -- a regular who went quiet 8 days ago (6 active days before), and a light one
  insert into accounts (id, email, name, created_at, last_seen) values
    ('check_ar', 'ar@example.com', 'Regular', now() - interval '40 days', now() - interval '8 days'),
    ('check_aq', 'aq@example.com', 'Light',   now() - interval '40 days', now() - interval '8 days');
  insert into listeners (id, platform, account_id, first_seen, last_seen) values
    ('check_lar', 'android', 'check_ar', now() - interval '40 days', now() - interval '8 days'),
    ('check_laq', 'web',     'check_aq', now() - interval '40 days', now() - interval '8 days');
  insert into events (at, listener_id, kind, song_artist)
    select now() - interval '8 days' - (g || ' days')::interval, 'check_lar', 'play', 'Risk Artist' from generate_series(0, 5) g;
  insert into events (at, listener_id, kind, song_artist) values (now() - interval '8 days', 'check_laq', 'play', 'Risk Artist');
  -- v32: the people pages read activity_days, so days that gained rows after
  -- they were rolled are rolled again (in production a rolled day never changes).
  delete from activity_rolled where day > _ist_today() - 20;
  perform activity_rollup();
  v := stats_at_risk(7, 50);
  assert (v ->> 'total')::int = 1 and (v -> 'rows' -> 0 ->> 'id') = 'check_ar' and (v -> 'rows' -> 0 ->> 'days')::int = 6, 'stats_at_risk: the regular, not the light one';
  assert (v -> 'rows' -> 0 ->> 'topArtist') = 'Risk Artist' and (v -> 'rows' -> 0 ->> 'device') = 'android-app' and (v -> 'rule' ->> 'minDays')::int = 5, 'stats_at_risk: artist, device, rule';
  assert (stats_at_risk(9, 50) ->> 'total')::int = 0, 'stats_at_risk: quiet for 9 days is nobody yet';
  -- v32: rolled days carry their detail; activity_backfill fills days rolled before 32
  assert not exists (select 1 from activity_days where not detailed), 'activity_days v32: every rolled day is detailed';
  assert (select sum((artists ->> 'Risk Artist')::int) from activity_days where listener_id = 'check_lar') = 6
     and (select count(*) from activity_days where listener_id = 'check_lar' and last_at is not null and langs ? 'unknown') = 6, 'activity_days v32: artists, languages, last event';
  update activity_days set detailed = false, listen_s = 0, langs = '{}', artists = '{}', last_at = null where listener_id = 'check_lar';
  assert activity_backfill(400) = 6, 'activity_backfill: fills the six days without detail';
  assert not exists (select 1 from activity_days where not detailed), 'activity_backfill: nothing left without detail';
  assert (select sum((artists ->> 'Risk Artist')::int) from activity_days where listener_id = 'check_lar') = 6, 'activity_backfill: the same detail again';
  assert (select count(*) from activity_full(_ist_today() - 1)) >= 0 and (select count(*) from activity_full(_ist_today() - 30) where listener_id = 'check_lar') = 6, 'activity_full: rolled days and the raw ones';
  v := stats_retention(8);
  assert (select bool_and((r ->> 'd1')::int <= (r ->> 'd1Of')::int and (r ->> 'd30')::int <= (r ->> 'd30Of')::int and (r ->> 'd1Of')::int <= (r ->> 'size')::int) from jsonb_array_elements(v) r), 'stats_retention: rates only count finished windows';
  assert (select sum((r ->> 'size')::int) from jsonb_array_elements(v) r) = (select count(*) from accounts where created_at >= ((date_trunc('week', _ist_today()) - interval '7 weeks')::timestamp at time zone 'Asia/Kolkata')), 'stats_retention: cohorts by sign-in week';
  assert (select sum((r ->> 'd1')::int) from jsonb_array_elements(v) r) >= 1, 'stats_retention: Asha came back the next day';
  -- a person with no device has no listening (not everyone's)
  assert (user_profile('check_a2') -> 'stats' ->> 'listenAll')::int = 0, 'user_profile: no devices, no listening';
  delete from events where listener_id in ('check_lar', 'check_laq');
  delete from accounts where id in ('check_ar', 'check_aq');
  -- v15: profile extras, owner notes and tags (locked, cascade with the account)
  insert into events (at, listener_id, kind, song_title, song_artist) values
    (now() - interval '1 day',  'check_l1', 'skip', 'Check Skip', 'Check Artist'),
    (now() - interval '2 days', 'check_l1', 'skip', 'Check Skip', 'Check Artist'),
    (now() - interval '1 day',  'check_l1', 'play', 'Check Again', 'Check Artist'),
    (now() - interval '3 days', 'check_l1', 'play', 'Check Again', 'Check Artist');
  v := profile_extras('check_a1');
  assert jsonb_array_length(v -> 'hours') = 24 and (v -> 'hours' -> 0 ->> 'hour')::int = 0, 'profile_extras: 24 hours';
  assert (v ->> 'skips')::int >= 2 and jsonb_array_length(v -> 'topSkipped') between 1 and 10
     and (select max((x ->> 'skips')::int) from jsonb_array_elements(v -> 'topSkipped') x) = (v -> 'topSkipped' -> 0 ->> 'skips')::int, 'profile_extras: most skipped first';
  assert exists (select 1 from jsonb_array_elements(v -> 'topReplayed') r where r ->> 'title' = 'Check Again' and (r ->> 'days')::int >= 2), 'profile_extras: replayed on different days';
  assert exists (select 1 from jsonb_array_elements(v -> 'searches') x where x ->> 'query' = 'check nothing here' and (x ->> 'results')::int = 0), 'profile_extras: searches with result counts';
  assert exists (select 1 from jsonb_array_elements(v -> 'searches') x where x ->> 'query' = 'no bar at all' and x -> 'results' = 'null'::jsonb), 'profile_extras: a search without a count';
  assert v -> 'notes' = 'null'::jsonb and profile_extras('check_nobody') is null, 'profile_extras: no notes yet, unknown account';
  insert into owner_notes (account_id, tags, note, updated_by) values ('check_a1', array['vip', 'tester'], 'Check note', 'owner@example.com');
  v := profile_extras('check_a1');
  assert (v -> 'notes' ->> 'note') = 'Check note' and (v -> 'notes' -> 'tags') ? 'vip', 'profile_extras: notes and tags';
  assert exists (select 1 from jsonb_array_elements(owner_tags()) t where t ->> 'tag' = 'vip' and (t ->> 'users')::int = 1), 'owner_tags';
  assert (select relforcerowsecurity from pg_class where relname = 'owner_notes'), 'owner_notes: row level security forced';
  assert not has_table_privilege('anon', 'public.owner_notes', 'select'), 'anon cannot read owner notes';
  assert not has_function_privilege('anon', 'public.profile_extras(text)', 'execute'), 'anon cannot call profile_extras';
  begin
    insert into owner_notes (account_id, tags) values ('check_a2', array['a','b','c','d','e','f','g','h','i','j','k','l','m']);
    raise exception 'owner_notes accepted 13 tags';
  exception when check_violation then null;
  end;
  insert into accounts (id, email) values ('check_on', 'on@example.com');
  insert into owner_notes (account_id, tags) values ('check_on', array['friend']);
  delete from accounts where id = 'check_on';
  assert not exists (select 1 from owner_notes where account_id = 'check_on'), 'owner_notes: deleted with the account';

  -- version 16: time in the app, device detail
  -- listening as above (75 s + 6 min), and the pause with nothing after it counts 3 minutes
  assert (select sum(seconds) from app_time(array['check_lt'], now() - interval '30 days')) = 75 + 180 + 360, 'app_time: listening plus a capped pause';
  -- an open, two presences a minute apart, then nothing for an hour = 60 + 60 + 180
  insert into events (at, listener_id, kind) values
    (now() - interval '5 hours',                          'check_at', 'open'),
    (now() - interval '5 hours' + interval '60 seconds',  'check_at', 'presence'),
    (now() - interval '5 hours' + interval '120 seconds', 'check_at', 'presence'),
    (now() - interval '5 hours' + interval '125 seconds', 'check_at', 'search');
  assert (select sum(seconds) from app_time(array['check_at'], null)) = 300, 'app_time: idle on screen, 3-minute cap';
  assert (select sum(seconds) from app_time(array['check_nobody'], null)) is null, 'app_time: no events';
  assert (select seconds from account_app_time(array['check_a1'], null)) > 0, 'account_app_time: a signed-in person';
  assert (select count(*) from account_app_time(array['check_nobody'], null)) = 0 and (select count(*) from account_app_time(null, null)) = 0, 'account_app_time: nobody';
  update listeners set os = 'android', os_version = '14', device_model = 'SM-S918B', device_brand = 'Samsung', display_mode = 'installed' where id = 'check_l1';
  v := profile_app_time('check_a1');
  assert jsonb_array_length(v -> 'byDay') = 14 and (v ->> 'all')::int >= (v ->> 'days30')::int and (v ->> 'days30')::int > 0, 'profile_app_time: totals, 14 days';
  assert (v -> 'devices' -> 0 ->> 'model') = 'SM-S918B' and (v -> 'devices' -> 0 ->> 'display') = 'installed' and (v -> 'devices' -> 0 ->> 'osVersion') = '14', 'profile_app_time: device detail';
  v := profile_app_time('check_nobody');
  assert (v ->> 'all')::int = 0 and (v ->> 'today')::int = 0 and jsonb_array_length(v -> 'devices') = 0, 'profile_app_time: a person with no device has no time (not everyone''s)';
  v := device_breakdown(90);
  assert (v -> 'brands' -> 0 ->> 'brand') = 'Samsung' and (v -> 'display' ->> 'installed')::int = 1 and (v -> 'android' -> 0 ->> 'version') = '14', 'device_breakdown';
  assert (v ->> 'devices')::int >= 1 and (v ->> 'modelKnown')::int = 1, 'device_breakdown: counts';
  -- version 17: the owner's weekly summary (the 7 days before today, and the 7 before those)
  v := weekly_summary();
  assert (v ->> 'to')::date = _ist_today() - 1 and (v ->> 'from')::date = _ist_today() - 7, 'weekly_summary: last seven whole days';
  assert (v ->> 'totalUsers') is not null and jsonb_typeof(v -> 'topSongs') = 'array' and jsonb_typeof(v -> 'topArtists') = 'array', 'weekly_summary: shape';
  -- version 26: atRisk is null here (the Worker reads stats_at_risk on its own).
  assert (v ->> 'listenSeconds') is not null and (v ->> 'errors') is not null, 'weekly_summary: totals';
  v := weekly_summary(_ist_today() + 1);
  assert (v ->> 'activeUsers')::int >= 1 and (v ->> 'plays')::int >= 1 and (v ->> 'listenSeconds')::int > 0, 'weekly_summary: a week that includes today';
  assert jsonb_array_length(v -> 'topSongs') >= 1 and (v ->> 'totalUsers')::int >= 1 and (v ->> 'newUsers')::int >= 1, 'weekly_summary: top songs, users';
  -- version 18: automatic notifications (weekly recap, win-back, new releases)
  insert into push_devices (channel, target, platform, account_id, tz_offset) values ('fcm', 'check_token_a1', 'android', 'check_a1', 330);
  v := outreach_recap(now() - interval '7 days', 0);
  assert exists (select 1 from jsonb_array_elements(v) r where r ->> 'id' = 'check_a1' and (r ->> 'seconds')::int > 0 and r ->> 'topArtist' is not null and r ->> 'topSong' is not null and (r ->> 'tzOffset')::int = 330), 'outreach_recap: a reachable person with their top artist and song';
  assert jsonb_array_length(outreach_recap(now() - interval '7 days', 0, array['check_a2'])) = 0, 'outreach_recap: a person without a push device is not reached';
  assert jsonb_array_length(outreach_recap(now() - interval '7 days', 100000000)) = 0, 'outreach_recap: under the minimum';
  -- quiet for 10 days after playing in the 30 before: a win-back candidate with one nudge unanswered
  insert into accounts (id, email, name, last_seen) values ('check_wb', 'wb@example.com', 'Wb', now() - interval '10 days');
  insert into listeners (id, account_id, platform, last_seen) values ('check_lwb', 'check_wb', 'android', now() - interval '10 days');
  insert into events (at, listener_id, kind, song_artist) values
    (now() - interval '12 days', 'check_lwb', 'play', 'Check Artist 9'),
    (now() - interval '10 days', 'check_lwb', 'play', 'Check Artist 9');
  insert into push_devices (channel, target, platform, account_id) values ('fcm', 'check_token_wb', 'android', 'check_wb');
  insert into outreach (account_id, kind, sent_at, dedupe_key) values ('check_wb', 'winback', now() - interval '2 days', 'winback:check_wb:check');
  v := outreach_winback(7);
  assert exists (select 1 from jsonb_array_elements(v) r where r ->> 'id' = 'check_wb' and r ->> 'topArtist' = 'Check Artist 9' and (r ->> 'unanswered')::int = 1 and r ->> 'lastWinbackAt' is not null), 'outreach_winback: a quiet regular with one unanswered nudge';
  assert not exists (select 1 from jsonb_array_elements(v) r where r ->> 'id' = 'check_a1'), 'outreach_winback: an active person is not a candidate';
  assert jsonb_array_length(outreach_winback(30)) = 0, 'outreach_winback: not quiet long enough';
  insert into outreach (account_id, kind, dedupe_key, facts) values ('check_a1', 'release', 'release:check_a1:check', '{"songIds": ["check_s9"]}');
  v := outreach_release_people(100);
  assert exists (select 1 from jsonb_array_elements(v) r where r ->> 'id' = 'check_a1' and jsonb_array_length(r -> 'artists') between 1 and 3 and jsonb_array_length(r -> 'languages') >= 1 and (r -> 'sentSongs') ? 'check_s9' and r ->> 'lastReleaseAt' is not null), 'outreach_release_people: an active person, their artists and the songs already sent';
  assert not exists (select 1 from jsonb_array_elements(v) r where r ->> 'id' = 'check_a2'), 'outreach_release_people: a person without a push device is not a candidate';
  assert jsonb_array_length(outreach_release_people(100, array['check_a2'])) = 0, 'outreach_release_people: limited to given people';
  insert into notifications (kind, title, body, sent_by) values ('recap', 'Your week in VinaX', 'automatic', 'auto');
  insert into outreach (account_id, kind, notification_id, dedupe_key, title, body, link, facts, devices, sent)
    values ('check_a1', 'recap', (select max(id) from notifications), 'recap:2026-11-08:check_a1', 'Your week in VinaX', '1 h of music', '/stats', '{"seconds": 3600}', 1, 1);
  begin
    insert into outreach (account_id, kind, dedupe_key) values ('check_a1', 'recap', 'recap:2026-11-08:check_a1');
    raise exception 'outreach accepted the same dedupe key twice';
  exception when unique_violation then null;
  end;
  begin
    insert into outreach (account_id, kind) values ('check_a1', 'poke');
    raise exception 'outreach accepted an unknown kind';
  exception when check_violation then null;
  end;
  v := outreach_summary(14);
  assert (v -> 'kinds' -> 'recap' ->> 'people')::int = 1 and (v -> 'kinds' -> 'winback' ->> 'people')::int = 1 and (v -> 'kinds' -> 'release' ->> 'people')::int = 1, 'outreach_summary: people per kind';
  assert (v -> 'kinds' -> 'recap' ->> 'sent')::int = 1 and (v -> 'kinds' -> 'recap' ->> 'runs')::int = 1, 'outreach_summary: sent and runs';
  assert jsonb_array_length(v -> 'runs') = 3 and jsonb_array_length(v -> 'latest') = 3 and jsonb_array_length(v -> 'byDay') >= 1, 'outreach_summary: runs, latest, by day';
  assert exists (select 1 from jsonb_array_elements(v -> 'latest') r where r ->> 'kind' = 'recap' and r ->> 'name' = 'Asha' and r ->> 'link' = '/stats'), 'outreach_summary: the newest recap names the person';
  assert (select relforcerowsecurity from pg_class where relname = 'outreach'), 'outreach: row level security forced';
  assert not has_table_privilege('anon', 'public.outreach', 'select'), 'anon cannot read outreach';
  assert not has_function_privilege('anon', 'public.outreach_summary(integer)', 'execute'), 'anon cannot call outreach_summary';
  assert not has_function_privilege('anon', 'public.outreach_recap(timestamptz, integer, text[])', 'execute'), 'anon cannot call outreach_recap';
  delete from accounts where id = 'check_wb';
  assert not exists (select 1 from outreach where account_id = 'check_wb'), 'outreach: deleted with the account';
  n := purge_kind('errors', 180);
  assert n = 0, 'purge_kind keeps recent errors';
  begin
    perform purge_kind('everything', 1);
    raise exception 'purge_kind accepted an unknown kind';
  exception when invalid_parameter_value then null;
  end;
  update notifications set status = 'sent' where dedupe_key = 'check_1';
  perform notification_opened((select id from notifications where dedupe_key = 'check_1'));
  assert (select opened from notifications where dedupe_key = 'check_1') = 1, 'notification_opened';
  insert into admins (email, role) values ('check-admin@example.com', 'editor');
  begin
    insert into admins (email, role) values ('check-boss@example.com', 'god');
    raise exception 'admins_role_shape accepted an unknown role';
  exception when check_violation then null;
  end;
  begin
    insert into admins (email) values ('Not-Lower@Example.com');
    raise exception 'admins_email_shape accepted a mixed-case email';
  exception when check_violation then null;
  end;
  insert into blocked_content (kind, value, label, blocked_by) values ('album', 'check_al1', 'Check Album', 'check-admin@example.com');

  v := listener_profile('check_l1', null);
  assert (v -> 'listener' ->> 'id') = 'check_l1' and (v -> 'account' ->> 'id') = 'check_a1', 'listener_profile by listener';
  assert (v -> 'backup' ->> 'version')::int = 1, 'listener_profile.backup';
  assert (v -> 'stats' ->> 'plays')::int > 0 and jsonb_array_length(v -> 'events') > 0, 'listener_profile.stats';
  v := listener_profile(null, 'check_a2');
  assert v -> 'listener' = 'null'::jsonb and (v -> 'account' ->> 'id') = 'check_a2', 'listener_profile: account without a device';

  assert room_request('CHECK1', '{"id": "check_s9", "title": "t"}', 'check_l1'), 'room_request: appended';
  assert not room_request('NOPE00', '{"id": "check_s9"}', 'check_l1'), 'room_request: unknown room is false';
  assert room_request('CHECK1', '{"id": "check_s2"}', 'check_l1'), 'room_request: a queued song is a no-op true';
  select jsonb_array_length(requests) into n from rooms where code = 'CHECK1';
  assert n = 1, 'room_request: de-duplicated against the queue';

  -- Version 22: a guest's command for the host, appended atomically.
  assert room_control('CHECK1', '{"id": "check_c1", "cmd": "pause"}'), 'room_control: appended';
  assert not room_control('NOPE00', '{"id": "check_c2", "cmd": "pause"}'), 'room_control: unknown room is false';
  select jsonb_array_length(controls) into n from rooms where code = 'CHECK1';
  assert n = 1, 'room_control: one command kept';
  assert (select (controls -> 0) ? 'at' from rooms where code = 'CHECK1'), 'room_control: stamped with the time';
  update rooms set controls = jsonb_build_array(jsonb_build_object('id', 'check_old', 'cmd', 'play', 'at', now() - interval '5 minutes')) || controls where code = 'CHECK1';
  perform room_control('CHECK1', jsonb_build_object('id', 'check_k' || g, 'cmd', 'next')) from generate_series(1, 25) g;
  select jsonb_array_length(controls) into n from rooms where code = 'CHECK1';
  assert n = 20, 'room_control: keeps the newest 20';
  assert not exists (select 1 from rooms r, jsonb_array_elements(r.controls) e where r.code = 'CHECK1' and e ->> 'id' = 'check_old'), 'room_control: drops commands older than two minutes';
  assert (select controls -> 19 ->> 'id' from rooms where code = 'CHECK1') = 'check_k25', 'room_control: newest last';
  assert exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'room_members' and column_name = 'sync'), 'room_members.sync';
  assert exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'rooms' and column_name = 'jam'), 'rooms.jam';

  -- Version 23: a profile's join code goes with its room, and the sweep clears an idle one.
  assert exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'share_jam'), 'profiles.share_jam';
  assert exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'jam_code'), 'profiles.jam_code';
  assert (select share_jam = false from profiles where account_id = 'check_a2'), 'profiles.share_jam: off by default';
  insert into rooms (code, host_token) values ('CHECKJ', 'tok');
  update profiles set share_jam = true, jam_code = 'CHECKJ' where account_id = 'check_a2';
  delete from rooms where code = 'CHECKJ';
  assert (select jam_code is null from profiles where account_id = 'check_a2'), 'profiles.jam_code: cleared when the room ends';
  begin
    update profiles set jam_code = 'NOPE00' where account_id = 'check_a2';
    raise exception 'profiles.jam_code accepted a room that does not exist';
  exception when foreign_key_violation then null;
  end;
  insert into rooms (code, host_token, updated_at) values ('CHECKS', 'tok', now() - interval '20 minutes');
  update profiles set jam_code = 'CHECKS' where account_id = 'check_a2';
  update profiles set share_jam = true, jam_code = 'CHECK1' where account_id = 'check_a1';

  v := room_sweep();
  assert (v ->> 'rooms')::int = 0 and (v ->> 'members')::int = 0, 'room_sweep leaves fresh rooms alone';
  assert (v ->> 'jams')::int = 1, 'room_sweep clears one idle join code';
  assert (select jam_code is null from profiles where account_id = 'check_a2'), 'room_sweep: the idle room''s code is gone';
  assert (select jam_code = 'CHECK1' from profiles where account_id = 'check_a1'), 'room_sweep: a live room''s code stays';
  delete from rooms where code = 'CHECKS';
  n := purge_events(180);
  assert n = 0, 'purge_events keeps recent events';
  n := retire_push_devices(180);
  assert n = 0, 'retire_push_devices keeps fresh devices';

  perform uptime_tick('check', true, 120);
  perform uptime_tick('check', false, null);
  v := uptime_report(90);
  assert jsonb_array_length(v) >= 1, 'uptime_report';
  select (e ->> 'uptime')::numeric into n from jsonb_array_elements(v) e where e ->> 'component' = 'check';
  assert n = 50, 'uptime_report: one up, one down = 50%';

  assert jsonb_array_length(table_stats()) >= 19, 'table_stats lists every table';
  v := table_counts();
  assert (v ->> 'listeners')::int >= 3 and (v ->> 'rooms')::int >= 1 and (v ->> 'admins') is not null, 'table_counts';

  select count(*) into n from directory where account_id in ('check_a1', 'check_a2');
  assert n = 2, 'directory: one row per person';

  -- V2 1.0.1 — a signed-in listener on a second device (a new browser) is
  -- still ONE row: the newest device's facts, the device count, no "Device only" twin.
  insert into listeners (id, display_name, platform, account_id, first_seen, last_seen) values
    ('check_l4', 'Asha', 'android', 'check_a1', now() - interval '30 days', now() + interval '1 minute');
  select count(*) into n from directory where account_id = 'check_a1' or listener_id in ('check_l1', 'check_l4');
  assert n = 1, 'directory: two devices of one account are one row';
  select devices into n from directory where account_id = 'check_a1';
  assert n = 2, 'directory: the row counts both devices';
  select (platform = 'android' and listener_id = 'check_l4' and first_seen < now() - interval '29 days') into b from directory where account_id = 'check_a1';
  assert b, 'directory: newest device facts, earliest first-seen';
  v := stats_platforms();
  select (e ->> 'listeners')::int into n from jsonb_array_elements(v -> 'platforms') e where e ->> 'platform' = 'android';
  assert n = 1, 'stats_platforms counts the person once, on their newest device';
  v := listener_profile('check_l4', null);
  assert v -> 'account' ->> 'id' = 'check_a1', 'listener_profile: a second device opens its account';
  delete from listeners where id = 'check_l4';

  -- The twin already listed (signed in before its first usage report) folds
  -- in on the next schema apply; a namesake elsewhere or an hour later does not.
  insert into accounts (id, email, name, city, created_at, last_seen) values ('check_a5', 'twin@example.com', 'Twin Person', 'Hyderabad', now() - interval '1 hour', now());
  insert into listeners (id, display_name, city, first_seen, last_seen) values
    ('check_l5', 'Twin Person', 'Hyderabad', now() - interval '58 minutes', now()),
    ('check_l6', 'Twin Person', 'Delhi',     now() - interval '58 minutes', now()),
    ('check_l7', 'Twin Person', 'Hyderabad', now() - interval '5 minutes',  now());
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
  select count(*) into n from directory where email = 'twin@example.com' or listener_id = 'check_l5';
  assert n = 1, 'twin folded into its account';
  select count(*) into n from listeners where id in ('check_l6', 'check_l7') and account_id is null;
  assert n = 2, 'namesakes elsewhere or later stay separate';
  delete from listeners where id in ('check_l5', 'check_l6', 'check_l7');
  delete from accounts where id = 'check_a5';

  -- VinaX AI: search by title and by message text, scoped to the account
  select count(*) into n from ai_conversation_search('check_a1', 'ragas', null, 30);
  assert n = 1, 'ai_conversation_search: by title';
  select count(*) into n from ai_conversation_search('check_a1', 'yaman', null, 30);
  assert n = 1, 'ai_conversation_search: by message text';
  select count(*) into n from ai_conversation_search('check_a2', 'ragas', null, 30);
  assert n = 0, 'ai_conversation_search: another account sees nothing';
  select count(*) into n from ai_conversation_search('check_a1', '%', null, 30);
  assert n = 0, 'ai_conversation_search: % is literal, not a wildcard';
  -- VinaX AI daily allowances: a limit of 2 gives two, then no; 0 gives none
  delete from ai_daily_usage where kind = 'check_kind';
  assert ai_take_daily('check_kind', 2) and ai_take_daily('check_kind', 2), 'ai_take_daily: within the limit';
  assert not ai_take_daily('check_kind', 2), 'ai_take_daily: the limit holds';
  assert not ai_take_daily('check_kind_zero', 0), 'ai_take_daily: 0 means off';
  assert (select count from ai_daily_usage where kind = 'check_kind') = 2, 'ai_take_daily: counted once each';

  begin
    insert into ai_attachments (id, account_id, name, mime, size, kind, storage_path) values ('00000000-0000-4000-8000-00000000c021', 'check_a1', 'x', 'x', 1, 'video', 'x');
    assert false, 'ai_attachments.kind refuses an unknown kind';
  exception when check_violation then null;
  end;

  -- VinaX AI shared links: one per chat, an unguessable id shape, gone with the chat
  begin
    insert into ai_shares (id, account_id, conversation_id, title, messages, message_count, bytes) values ('check_share_0000000003', 'check_a1', '00000000-0000-4000-8000-00000000c001', 'x', '[]', 0, 2);
    assert false, 'ai_shares: one link per chat';
  exception when unique_violation then null;
  end;
  begin
    insert into ai_shares (id, account_id, conversation_id, title, messages, message_count, bytes) values ('short', 'check_a1', '00000000-0000-4000-8000-00000000c002', 'x', '[]', 0, 2);
    assert false, 'ai_shares.id must be 22 base64url characters';
  exception when check_violation then null;
  end;
  begin
    insert into ai_shares (id, account_id, conversation_id, title, messages, message_count, bytes) values ('check_share_0000000004', 'check_a1', '00000000-0000-4000-8000-00000000c002', 'x', '{}', 0, 2);
    assert false, 'ai_shares.messages must be an array';
  exception when check_violation then null;
  end;
  delete from ai_conversations where id = '00000000-0000-4000-8000-00000000c002';
  select exists (select 1 from ai_shares where id = 'check_share_0000000002') into b;
  assert not b, 'ai_shares: deleting the chat removes its link';

  -- VinaX AI projects: limits on the text, and what deleting a project does
  begin
    insert into ai_projects (id, account_id, name) values ('00000000-0000-4000-8000-00000000c034', 'check_a1', '');
    assert false, 'ai_projects.name must not be empty';
  exception when check_violation then null;
  end;
  begin
    insert into ai_projects (id, account_id, name, instructions) values ('00000000-0000-4000-8000-00000000c034', 'check_a1', 'x', repeat('x', 8001));
    assert false, 'ai_projects.instructions are at most 8,000 characters';
  exception when check_violation then null;
  end;
  delete from ai_projects where id = '00000000-0000-4000-8000-00000000c031';
  select project_id is null into b from ai_conversations where id = '00000000-0000-4000-8000-00000000c003';
  assert b, 'ai_projects: deleting a project keeps its chats as ordinary chats';
  select exists (select 1 from ai_attachments where id = '00000000-0000-4000-8000-00000000c033') into b;
  assert not b, 'ai_projects: deleting a project removes its knowledge files';
  delete from ai_conversations where id = '00000000-0000-4000-8000-00000000c003';
  -- VinaX AI memory: a note outlives the chat it came from; shapes are checked
  select conversation_id is null into b from ai_memories where id = '00000000-0000-4000-8000-00000000c030';
  assert b, 'ai_memories: deleting the chat keeps its notes, without the link';
  select count(*) into n from ai_memories where account_id = 'check_a1';
  assert n = 2, 'ai_memories: both notes kept';
  begin
    insert into ai_memories (id, account_id, text) values ('00000000-0000-4000-8000-00000000c032', 'check_a1', '');
    assert false, 'ai_memories.text must not be empty';
  exception when check_violation then null;
  end;
  begin
    insert into ai_memories (id, account_id, text) values ('00000000-0000-4000-8000-00000000c032', 'check_a1', repeat('x', 201));
    assert false, 'ai_memories.text is at most 200 characters';
  exception when check_violation then null;
  end;
  begin
    insert into ai_memories (id, account_id, text, origin) values ('00000000-0000-4000-8000-00000000c032', 'check_a1', 'x', 'model');
    assert false, 'ai_memories.origin is chat or user';
  exception when check_violation then null;
  end;
  select use_memory and not learn into b from ai_memory_prefs where account_id = 'check_a1';
  assert b, 'ai_memory_prefs: use defaults to on, learn as set';
  select incognito into b from ai_conversations where id = '00000000-0000-4000-8000-00000000c001';
  assert not b, 'ai_conversations.incognito defaults to false';

  v := ai_export('check_a1');
  assert v ->> 'format' = 'vinax-ai-chats' and jsonb_array_length(v -> 'conversations') = 1, 'ai_export: one chat';
  assert jsonb_array_length(v -> 'projects') = 1 and v #>> '{projects,0,files,0,name}' = 'syllabus.md'
    and v #>> '{conversations,0,projectId}' = '00000000-0000-4000-8000-00000000c030', 'ai_export: the project, its files by name and the chat in it';
  assert jsonb_array_length(v -> 'conversations' -> 0 -> 'messages') = 3, 'ai_export: every message, every branch';
  assert jsonb_array_length(ai_export('check_a2') -> 'conversations') = 0, 'ai_export: another account gets nothing';
  begin
    insert into ai_messages (id, conversation_id, role, content) values ('00000000-0000-4000-8000-00000000c0ff', '00000000-0000-4000-8000-00000000c001', 'system', '[]');
    assert false, 'ai_messages.role refuses system';
  exception when check_violation then null;
  end;

  -- VinaX AI artifacts gallery: newest version per id per chat, deleted and other accounts' chats left out
  insert into ai_conversations (id, account_id, title, deleted_at) values
    ('00000000-0000-4000-8000-00000000c003', 'check_a1', 'Check chat with artifacts', null),
    ('00000000-0000-4000-8000-00000000c004', 'check_a1', 'Check deleted chat', now()),
    ('00000000-0000-4000-8000-00000000c005', 'check_a2', 'Check other account', null);
  insert into ai_messages (id, conversation_id, role, content, artifacts, created_at) values
    ('00000000-0000-4000-8000-00000000c030', '00000000-0000-4000-8000-00000000c003', 'assistant', '[]',
     '[{"id": "page", "type": "html", "title": "Page v1", "language": null, "content": "<h1>1</h1>", "incomplete": false}]', now() - interval '3 minutes'),
    ('00000000-0000-4000-8000-00000000c031', '00000000-0000-4000-8000-00000000c003', 'assistant', '[]',
     '[{"id": "page", "type": "html", "title": "Page 100%", "language": null, "content": "<h1>2</h1>", "incomplete": false},
       {"id": "sort", "type": "code", "title": "Sort", "language": "python", "content": "x", "incomplete": false}]', now() - interval '2 minutes'),
    ('00000000-0000-4000-8000-00000000c032', '00000000-0000-4000-8000-00000000c004', 'assistant', '[]',
     '[{"id": "gone", "type": "svg", "title": "Gone", "content": "<svg/>"}]', now()),
    ('00000000-0000-4000-8000-00000000c033', '00000000-0000-4000-8000-00000000c005', 'assistant', '[]',
     '[{"id": "theirs", "type": "svg", "title": "Theirs", "content": "<svg/>"}]', now());
  select count(*) into n from ai_artifact_list('check_a1');
  assert n = 2, 'ai_artifact_list: one row per artifact, deleted chats left out';
  select count(*) into n from ai_artifact_list('check_a1') where artifact_id = 'page' and title = 'Page 100%' and versions = 2
    and message_id = '00000000-0000-4000-8000-00000000c031';
  assert n = 1, 'ai_artifact_list: the newest version, with the version count';
  select count(*) into n from ai_artifact_list('check_a2');
  assert n = 1, 'ai_artifact_list: another account sees only its own';
  select count(*) into n from ai_artifact_list('check_a1', 'code');
  assert n = 1, 'ai_artifact_list: by kind';
  select count(*) into n from ai_artifact_list('check_a1', null, '100%');
  assert n = 1, 'ai_artifact_list: by title';
  select count(*) into n from ai_artifact_list('check_a1', null, 'v1');
  assert n = 0, 'ai_artifact_list: an older title does not match';
  select count(*) into n from ai_artifact_list('check_a1', null, '%');
  assert n = 1, 'ai_artifact_list: % is literal, not a wildcard';
  select count(*) into n from ai_artifact_list('check_a1', null, null, null, null, 1);
  assert n = 1, 'ai_artifact_list: the page size holds';
  select count(*) into n from ai_artifact_list('check_a1', null, null,
    (select created_at from ai_artifact_list('check_a1') order by created_at desc, key desc limit 1),
    (select key from ai_artifact_list('check_a1') order by created_at desc, key desc limit 1), 30);
  assert n = 1, 'ai_artifact_list: the next page starts after the cursor';

  v := delete_listener('check_l1', null);
  assert (v ->> 'listener')::int = 1 and (v ->> 'account')::int = 1 and (v ->> 'events')::int > 0 and (v ->> 'memberships')::int = 1, 'delete_listener by listener';
  select exists (select 1 from account_backups where account_id = 'check_a1') into b;
  assert not b, 'delete_listener: the backup went with the account';
  select exists (select 1 from profiles where account_id = 'check_a1') into b;
  assert not b, 'delete_listener: the profile went with the account';
  select exists (select 1 from follows where followee_id = 'check_a1') into b;
  assert not b, 'delete_listener: follows of the account went too';
  select exists (select 1 from shared_playlists where owner_id = 'check_a1') into b;
  assert not b, 'delete_listener: shared playlists went with the account';
  select exists (select 1 from ai_conversations where account_id = 'check_a1') into b;
  assert not b, 'delete_listener: VinaX AI chats went with the account';
  select exists (select 1 from ai_messages where conversation_id = '00000000-0000-4000-8000-00000000c001') into b;
  assert not b, 'delete_listener: VinaX AI messages went with their chat';
  select exists (select 1 from ai_attachments where account_id = 'check_a1') into b;
  assert not b, 'delete_listener: VinaX AI attachments went with the account';
  select exists (select 1 from ai_shares where account_id = 'check_a1') into b;
  assert not b, 'delete_listener: VinaX AI shared links went with the account';
  select exists (select 1 from ai_projects where account_id = 'check_a1') into b;
  assert not b, 'delete_listener: VinaX AI projects went with the account';
  select exists (select 1 from ai_memories where account_id = 'check_a1') into b;
  assert not b, 'delete_listener: VinaX AI memory went with the account';
  select exists (select 1 from ai_memory_prefs where account_id = 'check_a1') into b;
  assert not b, 'delete_listener: VinaX AI memory switches went with the account';
  select exists (select 1 from ai_settings where account_id = 'check_a1') or exists (select 1 from ai_tasks where account_id = 'check_a1') into b;
  assert not b, 'delete_listener: VinaX AI settings and tasks went with the account';
  v := delete_listener(null, 'check_a2');
  assert (v ->> 'account')::int = 1 and (v ->> 'listener')::int = 0, 'delete_listener by account';

  -- security: the public roles can read nothing
  select bool_and(relrowsecurity and relforcerowsecurity) into b
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r';
  assert b, 'row-level security is enabled and forced on every table';
  assert not has_table_privilege('anon', 'public.listeners', 'select'), 'anon cannot read listeners';
  assert not has_table_privilege('authenticated', 'public.events', 'select'), 'authenticated cannot read events';
  assert not has_function_privilege('anon', 'public.stats_overview()', 'execute'), 'anon cannot call stats_overview';
  assert not has_table_privilege('anon', 'public.ai_messages', 'select'), 'anon cannot read VinaX AI messages';
  assert not has_table_privilege('anon', 'public.ai_shares', 'select'), 'anon cannot read VinaX AI shared links directly';
  assert not has_table_privilege('anon', 'public.ai_projects', 'select'), 'anon cannot read VinaX AI projects';
  assert not has_table_privilege('anon', 'public.ai_memories', 'select'), 'anon cannot read VinaX AI memory';
  assert not has_function_privilege('anon', 'public.ai_conversation_search(text, text, timestamptz, integer)', 'execute'), 'anon cannot search VinaX AI chats';

  -- v25: song reactions are gone — the table and both functions were dropped.
  assert to_regclass('public.song_reactions') is null, 'song_reactions is dropped';
  assert not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                     where n.nspname = 'public' and p.proname in ('song_reaction_counts', 'stats_reactions')), 'song_reaction_counts and stats_reactions are dropped';

  assert (select (value ->> 'version')::int from meta where key = 'schema') = 33, 'meta.schema.version';
  -- v24: thumbs on VinaX AI replies. One per reply per account (changeable), the per-model score,
  -- kept when the chat goes, gone with the account, locked like every table.
  insert into accounts (id, email) values ('check_fb', 'fb@example.com');
  insert into ai_conversations (id, account_id, title) values ('00000000-0000-4000-8000-00000000c0f0', 'check_fb', 'Check rated chat');
  insert into ai_feedback (message_id, account_id, conversation_id, model_id, provider, rating, reason, note) values
    ('00000000-0000-4000-8000-00000000c0f1', 'check_fb', '00000000-0000-4000-8000-00000000c0f0', 'check:model-a', 'groq', 'up', null, null),
    ('00000000-0000-4000-8000-00000000c0f2', 'check_fb', '00000000-0000-4000-8000-00000000c0f0', 'check:model-a', 'groq', 'up', null, null),
    ('00000000-0000-4000-8000-00000000c0f3', 'check_fb', '00000000-0000-4000-8000-00000000c0f0', 'check:model-b', 'nvidia', 'down', 'wrong', 'Got the raga wrong');
  insert into ai_feedback (message_id, account_id, conversation_id, model_id, provider, rating, reason) values
    ('00000000-0000-4000-8000-00000000c0f2', 'check_fb', '00000000-0000-4000-8000-00000000c0f0', 'check:model-a', 'groq', 'down', 'too_slow')
    on conflict (message_id, account_id) do update set rating = excluded.rating, reason = excluded.reason, updated_at = now();
  assert (select count(*) from ai_feedback where account_id = 'check_fb') = 3, 'ai_feedback: one rating per reply per account';
  update ai_feedback set updated_at = now() - interval '40 days' where message_id = '00000000-0000-4000-8000-00000000c0f3';
  v := ai_feedback_stats(30);
  assert jsonb_typeof(v) = 'array', 'ai_feedback_stats: an array';
  select count(*) into n from jsonb_array_elements(v) e
    where e ->> 'model' = 'check:model-a' and (e ->> 'up')::int = 1 and (e ->> 'down')::int = 1 and (e -> 'reasons' ->> 'too_slow')::int = 1;
  assert n = 1, 'ai_feedback_stats: ups, downs and reasons per model';
  select count(*) into n from jsonb_array_elements(v) e where e ->> 'model' = 'check:model-b';
  assert n = 0, 'ai_feedback_stats: only the last p_days days';
  select count(*) into n from jsonb_array_elements(ai_feedback_stats(60)) e where e ->> 'model' = 'check:model-b' and (e -> 'reasons' ->> 'wrong')::int = 1;
  assert n = 1, 'ai_feedback_stats: a longer window counts the older rating';
  begin
    insert into ai_feedback (message_id, account_id, rating) values ('00000000-0000-4000-8000-00000000c0f4', 'check_fb', 'meh');
    assert false, 'ai_feedback.rating is up or down';
  exception when check_violation then null;
  end;
  begin
    insert into ai_feedback (message_id, account_id, rating, reason) values ('00000000-0000-4000-8000-00000000c0f4', 'check_fb', 'down', 'rude');
    assert false, 'ai_feedback.reason is one of four';
  exception when check_violation then null;
  end;
  begin
    insert into ai_feedback (message_id, account_id, rating, note) values ('00000000-0000-4000-8000-00000000c0f4', 'check_fb', 'down', repeat('x', 301));
    assert false, 'ai_feedback.note is at most 300 characters';
  exception when check_violation then null;
  end;
  assert (table_counts() ->> 'ai_feedback')::int >= 3, 'table_counts: ai_feedback';
  delete from ai_conversations where id = '00000000-0000-4000-8000-00000000c0f0';
  select count(*) into n from ai_feedback where account_id = 'check_fb' and conversation_id is null;
  assert n = 3, 'ai_feedback: deleting the chat keeps the ratings, without the link';
  v := delete_listener(null, 'check_fb');
  assert (v ->> 'aiFeedback')::int = 3 and (v ->> 'account')::int = 1, 'delete_listener: VinaX AI ratings went with the account';
  assert not exists (select 1 from ai_feedback where account_id = 'check_fb'), 'ai_feedback: none left after delete_listener';
  assert (select relforcerowsecurity from pg_class where relname = 'ai_feedback'), 'ai_feedback: row level security forced';
  assert not has_table_privilege('anon', 'public.ai_feedback', 'select'), 'anon cannot read VinaX AI ratings';
  assert not has_function_privilege('anon', 'public.ai_feedback_stats(integer)', 'execute'), 'anon cannot call ai_feedback_stats';
  -- v20: email + password sign-in. bcrypt in the database, the hash in its own locked table.
  insert into accounts (id, email, name) values ('check_pw', 'Pw@Example.com', 'Pw');
  assert account_set_password('check_nobody', 'long-enough') = false, 'account_set_password: no account';
  assert account_has_password('check_pw') = false, 'account_has_password: none yet';
  assert account_set_password('check_pw', 'sitar-strings') = true, 'account_set_password: set';
  assert (select hash like '$2a$10$%' from account_passwords where account_id = 'check_pw'), 'account_passwords: bcrypt hash, never the password';
  assert account_has_password('check_pw'), 'account_has_password: set';
  assert account_check_password(' pw@example.com', 'sitar-strings') = 'check_pw', 'account_check_password: email any case';
  assert account_check_password('pw@example.com', 'wrong-one') is null, 'account_check_password: wrong password';
  assert account_check_password(null, 'sitar-strings', 'check_pw') = 'check_pw', 'account_check_password: by account';
  begin
    perform account_set_password('check_pw', 'short');
    assert false, 'account_set_password: short password refused';
  exception when invalid_parameter_value then null;
  end;
  insert into email_codes (email, code_hash, expires_at) values ('pw@example.com', 'x', now() + interval '15 minutes');
  begin
    insert into email_codes (email, code_hash, expires_at) values ('Pw@Example.com', 'x', now());
    assert false, 'email_codes: lower-case addresses only';
  exception when check_violation then null;
  end;
  assert not has_table_privilege('anon', 'public.account_passwords', 'select'), 'anon cannot read password hashes';
  assert not has_table_privilege('anon', 'public.email_codes', 'select'), 'anon cannot read email codes';
  assert not has_function_privilege('anon', 'public.account_check_password(text, text, text)', 'execute'), 'anon cannot check passwords';
  delete from accounts where id = 'check_pw';
  assert not exists (select 1 from account_passwords where account_id = 'check_pw'), 'account_passwords: deleted with the account';
  -- v12: sign-in history is locked like every table and goes with its account.
  assert (select relforcerowsecurity from pg_class where relname = 'sign_ins'), 'sign_ins: row level security forced';
  assert not has_table_privilege('anon', 'public.sign_ins', 'select'), 'anon cannot read sign-in history';
  insert into accounts (id, email) values ('check_si', 'si@example.com');
  insert into sign_ins (account_id, ip, browser, signup) values ('check_si', '203.0.113.9', 'Chrome on macOS', true);
  delete from accounts where id = 'check_si';
  assert not exists (select 1 from sign_ins where account_id = 'check_si'), 'sign_ins: deleted with the account';
  -- v24: Songs With Problems and A/B test results. One person on two devices
  -- (check_xa1, check_xa2) and a device nobody signed in on (check_xb).
  insert into accounts (id, email) values ('check_xacc', 'xacc@example.com');
  insert into listeners (id, account_id) values ('check_xa1', 'check_xacc'), ('check_xa2', 'check_xacc');
  insert into listeners (id) values ('check_xb');
  insert into blocked_content (kind, value, label) values ('song', 'check_xs2', 'Check X 2');
  insert into events (at, listener_id, kind, song_id, song_title, song_artist, error_kind, message) values
    (now() - interval '1 hour',  'check_xa1', 'error', 'check_xs1', 'X One', 'X Artist', 'playback', 'audio element error: network; no sources left'),
    (now() - interval '2 hours', 'check_xa2', 'error', 'check_xs1', 'X One', 'X Artist', 'playback', 'audio element error: network; retrying'),
    (now() - interval '3 hours', 'check_xb',  'error', 'check_xs1', 'X One (old title)', 'X Artist', 'playback', 'audio element error: decode; no sources left'),
    (now() - interval '1 hour',  'check_xb',  'error', 'check_xs2', 'X Two', 'X Artist', 'playback', 'audio element error: decode; no sources left'),
    (now() - interval '1 hour',  'check_xb',  'error', 'check_xs3', 'X Three', 'X Artist', 'TypeError', 'not a playback error'),
    (now() - interval '1 hour',  'check_xb',  'error', null, null, null, 'playback', 'audio element error: no song; no sources left'),
    (now() - interval '1 hour',  'check_xa1', 'lyric-miss', 'check_xs4', 'X Four', 'X Artist', null, null),
    (now() - interval '2 hours', 'check_xb',  'lyric-miss', 'check_xs4', 'X Four', 'X Artist', null, null),
    (now() - interval '2 hours', 'check_xb',  'lyric-miss', 'check_xs1', 'X One', 'X Artist', null, null),
    (now() - interval '10 days', 'check_xb',  'lyric-miss', 'check_xs5', 'X Five', 'X Artist', null, null);
  v := stats_song_problems(7, 50);
  assert (v ->> 'playbackErrors')::int = 4 and (v ->> 'songsFailing')::int = 2 and (v ->> 'failedPlays')::int = 3, 'stats_song_problems: playback errors with a song only';
  assert (v ->> 'lyricMisses')::int = 3 and (v ->> 'songsNoLyrics')::int = 2, 'stats_song_problems: lyric misses in the window';
  assert v -> 'playback' -> 0 ->> 'id' = 'check_xs1' and (v -> 'playback' -> 0 ->> 'errors')::int = 3 and (v -> 'playback' -> 0 ->> 'failed')::int = 2, 'stats_song_problems: most failures first, failed = no sources left';
  assert (v -> 'playback' -> 0 ->> 'people')::int = 2 and v -> 'playback' -> 0 ->> 'title' = 'X One' and (v -> 'playback' -> 0 ->> 'blocked')::boolean = false, 'stats_song_problems: two devices of one account are one person; the newest title';
  assert v -> 'playback' -> 1 ->> 'id' = 'check_xs2' and (v -> 'playback' -> 1 ->> 'blocked')::boolean, 'stats_song_problems: says a song is already blocked';
  assert v -> 'lyrics' -> 0 ->> 'id' = 'check_xs4' and (v -> 'lyrics' -> 0 ->> 'misses')::int = 2 and (v -> 'lyrics' -> 0 ->> 'people')::int = 2, 'stats_song_problems: songs with no lyrics, most first';
  assert jsonb_array_length(stats_song_problems(7, 1) -> 'playback') = 1, 'stats_song_problems: p_limit';
  assert (stats_song_problems(30, 50) ->> 'songsNoLyrics')::int = 3, 'stats_song_problems: a longer window counts older misses';
  insert into events (at, listener_id, kind, meta) values
    (now() - interval '10 days', 'check_xa1', 'rec_served',  '{"alg": "x", "exp": {"check-rec": "a"}}'),
    (now() - interval '9 days',  'check_xa2', 'rec_served',  '{"alg": "x", "exp": {"check-rec": "a", "other": "z"}}'),
    (now() - interval '10 days', 'check_xa1', 'rec_outcome', '{"outcome": "complete", "liked": false, "exp": {"check-rec": "a"}}'),
    (now() - interval '10 days', 'check_xa1', 'rec_outcome', '{"outcome": "complete", "liked": true, "exp": {"check-rec": "a"}}'),
    (now() - interval '9 days',  'check_xa2', 'rec_outcome', '{"outcome": "complete", "exp": {"check-rec": "a"}}'),
    (now() - interval '9 days',  'check_xa2', 'rec_outcome', '{"outcome": "skip", "exp": {"check-rec": "a"}}'),
    (now() - interval '2 days',  'check_xb',  'rec_served',  '{"alg": "x", "exp": {"check-rec": "b"}}'),
    (now() - interval '2 days',  'check_xb',  'rec_outcome', '{"outcome": "early_skip", "liked": true, "exp": {"check-rec": "b"}}'),
    (now() - interval '2 days',  'check_xb',  'rec_served',  '{"alg": "x", "exp": {"other": "z"}}'),
    (now() - interval '40 days', 'check_xb',  'rec_served',  '{"alg": "x", "exp": {"check-rec": "c"}}');
  -- check_xacc comes back 2 days after the first exposure, on the other device.
  insert into events (at, listener_id, kind) values (now() - interval '8 days', 'check_xa2', 'play');
  v := stats_experiment('check-rec', 30);
  assert v ->> 'key' = 'check-rec' and (v ->> 'days')::int = 30 and (v ->> 'enough')::boolean = false, 'stats_experiment: key, days, not enough people yet';
  assert jsonb_array_length(v -> 'variants') = 2 and v -> 'variants' -> 0 ->> 'variant' = 'a' and v -> 'variants' -> 1 ->> 'variant' = 'b', 'stats_experiment: one row per version in the window';
  assert (v -> 'variants' -> 0 ->> 'people')::int = 1 and (v -> 'variants' -> 0 ->> 'served')::int = 2 and (v -> 'variants' -> 0 ->> 'outcomes')::int = 4, 'stats_experiment: two devices of one account are one person';
  assert (v -> 'variants' -> 0 ->> 'completeRate')::numeric = 75 and (v -> 'variants' -> 0 ->> 'skipRate')::numeric = 25 and (v -> 'variants' -> 0 ->> 'likedRate')::numeric = 25, 'stats_experiment: rates of outcomes';
  assert (v -> 'variants' -> 0 ->> 'playsPerPerson')::numeric = 4 and (v -> 'variants' -> 0 ->> 'returnOf')::int = 1 and (v -> 'variants' -> 0 ->> 'returnRate')::numeric = 100, 'stats_experiment: plays per person, came back within 7 days';
  assert (v -> 'variants' -> 1 ->> 'earlySkipRate')::numeric = 100 and (v -> 'variants' -> 1 ->> 'returnOf')::int = 0 and v -> 'variants' -> 1 -> 'returnRate' = 'null'::jsonb, 'stats_experiment: too early to tell who came back';
  assert (v -> 'variants' -> 1 ->> 'enough')::boolean = false and (v ->> 'minPeople')::int = 30 and (v ->> 'minOutcomes')::int = 100, 'stats_experiment: minimum sample';
  assert jsonb_array_length(stats_experiment('check-rec', 60) -> 'variants') = 3, 'stats_experiment: a longer window finds the older version';
  assert jsonb_array_length(stats_experiment('home-shelf-order', 30) -> 'variants') = 0, 'stats_experiment: a test with no exposure data has no versions';
  assert jsonb_array_length(stats_experiment(null, 30) -> 'variants') = 0, 'stats_experiment: no key, no versions';
  assert not has_function_privilege('anon', 'public.stats_song_problems(integer, integer)', 'execute'), 'anon cannot call stats_song_problems';
  assert not has_function_privilege('anon', 'public.stats_experiment(text, integer)', 'execute'), 'anon cannot call stats_experiment';
  assert has_function_privilege('service_role', 'public.stats_experiment(text, integer)', 'execute'), 'the Worker can call stats_experiment';
  raise notice 'check.sql: every function answered as expected';
end $$;

do $$
-- version 31: recent days raw, older days compact. Nothing the console shows
-- may change when a day moves (the rollback below undoes it all).
declare
  t0 timestamptz := ((_ist_today() - 12)::timestamp at time zone 'Asia/Kolkata');
  d jsonb; r jsonb; v jsonb; pg record; moved int := 0; raw_n bigint; all_n bigint;
  b_spans jsonb; b_app jsonb; b_eng jsonb; b_trend jsonb; b_skips jsonb; b_geo jsonb; b_prob jsonb; b_retention jsonb;
begin
  delete from events; delete from activity_days; delete from activity_rolled;
  insert into accounts (id, email, name) values ('check_v31', 'v31@example.com', 'V31');
  insert into listeners (id, account_id, platform) values ('check_v31d', 'check_v31', 'web');
  insert into events (at, listener_id, kind, song_id, song_title, song_artist, song_image, language, platform, country, city, message, meta)
    select t0 + x.s * interval '1 second', 'check_v31d', x.kind, x.song, x.song, case when x.song is not null then 'Artist' end, case when x.song is not null then 'img' end, case when x.song is not null then 'telugu' end, 'web', 'IN', 'Hyderabad', x.msg, x.meta::jsonb
    from (values (3600, 'open', null, null, null), (3610, 'play', 's1', null, null), (3635, 'heartbeat', 's1', null, null), (3660, 'heartbeat', 's1', null, null),
                 (3700, 'pause', 's1', null, null), (3800, 'presence', null, null, null), (3900, 'skip', 's1', null, null), (3950, 'search', null, '3|abc', null),
                 (4000, 'rec_served', null, null, '{"alg": "x"}'),
                 -- listening over midnight: this day's last heartbeat runs to the next day's
                 (86390, 'heartbeat', 's2', null, null), (86410, 'heartbeat', 's2', null, null), (86500, 'pause', 's2', null, null),
                 (90000, 'play', 's2', null, null), (950400, 'play', 's3', null, null)) x (s, kind, song, msg, meta);
  insert into events (at, listener_id, kind, error_kind, message, song_id) values (t0 + interval '2 hours', 'check_v31d', 'error', 'playback', 'no sources left', 's1'), (t0 + interval '3 hours', null, 'error', 'js', 'x', null);

  assert events_next_day(8) is null, 'events_next_day: not before the day is rolled up';
  perform activity_rollup();
  d := events_next_day(8);
  assert (d ->> 'day')::date = _ist_today() - 12 and (d ->> 'events')::int = 12 and (d ->> 'archive')::int = 10, format('events_next_day: the oldest day, errors not archived: %s', d);
  assert events_next_day(12) ->> 'day' is not null and events_next_day(13) is null, 'events_next_day: keeps the days it is told to';

  -- the archive page holds every row, and decodes back to it
  select * into pg from events_archive_page(_ist_today() - 12);
  assert pg.listener_id = 'check_v31d' and pg.n = 10 and jsonb_array_length(pg.data -> 'rows') = 10, 'events_archive_page: one row per device';
  assert pg.data -> 'rows' -> 1 ->> 2 = 'play' and (pg.data -> 'rows' -> 1 ->> 1)::bigint = 3610000
     and pg.data -> 'songs' -> (pg.data -> 'rows' -> 1 ->> 3)::int ->> 0 = 's1'
     and pg.data -> 'places' -> (pg.data -> 'rows' -> 1 ->> 4)::int ->> 4 = 'Hyderabad', format('events_archive_page: rows name their song and place: %s', pg.data);
  assert pg.data -> 'rows' -> 0 -> 3 = 'null'::jsonb, 'events_archive_page: an event without a song';
  assert not exists (select 1 from events_archive_page(_ist_today() - 12, 'check_v31d')), 'events_archive_page: nothing after the last device';

  b_spans := (select jsonb_object_agg(day, seconds) from listen_time(array['check_v31d'], null));
  b_app := (select jsonb_object_agg(day, seconds) from app_time(array['check_v31d'], null));
  b_eng := stats_engagement(30); b_trend := stats_trending(30, 50); b_skips := stats_skips(30, 1); b_geo := stats_geo(30);
  b_prob := stats_song_problems(30, 50); b_retention := stats_retention(8);
  select count(*) into raw_n from events;

  r := events_compact(_ist_today() - 12, 9);
  assert (r ->> 'moved')::int = 0 and r ->> 'reason' = 'changed' and (select count(*) from events) = raw_n and not exists (select 1 from events_old), 'events_compact: moves nothing when the archive count is wrong';
  begin
    perform events_compact(_ist_today() - 11, 5);
    raise exception 'events_compact moved a day out of order';
  exception when sqlstate '22023' then null;
  end;
  begin
    perform events_compact(_ist_today() - 2, 0);
    raise exception 'events_compact moved a recent day';
  exception when sqlstate '22023' then null;
  end;
  loop
    d := events_next_day(8);
    exit when d is null;
    r := events_compact((d ->> 'day')::date, (d ->> 'archive')::int);
    assert (r ->> 'moved')::int = (d ->> 'events')::int, format('events_compact: every row of the day: %s %s', d, r);
    moved := moved + 1;
  end loop;
  assert moved = 2 and (select count(*) from events) = 1, 'events_compact: two days moved, the recent one stays raw';
  select sum(n) into all_n from events_all;
  assert all_n = raw_n, 'events_all: no event lost or doubled';
  assert (select n from events_old where kind = 'heartbeat' order by at limit 1) = 2, 'events_old: heartbeats of one hour are one row';
  assert (select listen_ms from events_old where kind = 'heartbeat' and n = 1 order by at limit 1) = 20000, 'events_old: listening runs over midnight';

  assert (select jsonb_object_agg(day, seconds) from listen_time(array['check_v31d'], null)) = b_spans, 'listen_time: the same after compaction';
  assert (select jsonb_object_agg(day, seconds) from app_time(array['check_v31d'], null)) = b_app, 'app_time: the same after compaction';
  assert stats_engagement(30) = b_eng, format('stats_engagement: the same after compaction: %s vs %s', stats_engagement(30), b_eng);
  assert stats_trending(30, 50) = b_trend and stats_skips(30, 1) = b_skips and stats_geo(30) = b_geo and stats_song_problems(30, 50) = b_prob and stats_retention(8) = b_retention, 'stats: the same after compaction';
  v := listener_profile('check_v31d');
  assert (v -> 'stats' ->> 'events')::int = raw_n - 1 and not (v -> 'events' -> 0) ? 'n', 'listener_profile: counts collapsed rows in full';

  assert events_clear_errors() = 2, 'events_clear_errors: counts old reports too';
  assert not exists (select 1 from events_all where kind = 'error'), 'events_clear_errors: none left';
  select coalesce(sum(n), 0) into all_n from events_all where at < now() - interval '11 days';
  assert all_n >= 10 and purge_events(11) = all_n, 'purge_events: counts the old events it deletes';
  raw_n := raw_n - 2 - all_n;
  r := delete_listener('check_v31d');
  assert (r ->> 'events')::int = raw_n, format('delete_listener: recent and old events: %s', r);
  assert not exists (select 1 from event_devices where listener_id = 'check_v31d') and not exists (select 1 from events_old), 'delete_listener: nothing left';
  assert not has_table_privilege('anon', 'public.events_all', 'select') and not has_table_privilege('anon', 'public.events_old', 'select'), 'anon cannot read the history';
  assert not has_function_privilege('anon', 'public.events_compact(date, integer)', 'execute'), 'anon cannot call events_compact';
end $$;

rollback;
select 'VinaX schema check passed' as done;
