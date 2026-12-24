-- =============================================================================
-- VinaX database · remove VinaX AI (schema version 33 → 34)
--
-- VinaX AI, the chat assistant, was removed from the app. Schema version 34
-- stopped creating its tables and functions, but schema.sql never deletes
-- data, so a database that ran version 4–33 still holds them. This file
-- removes them.
--
-- THIS DELETES DATA, FOR GOOD: every VinaX AI chat, message, file record,
-- shared link, project, memory, rating, connector, skill, preference and
-- scheduled task of every listener, and the VinaX AI settings of the console.
-- Nothing else is touched: accounts, play history, libraries and playlists stay.
--
-- Run it by hand, once the version without VinaX AI is live on BOTH the Worker
-- and the API server (an older one still reads these tables):
--   1. on Supabase (SQL Editor), after schema.sql version 34 is applied;
--   2. on Neon, the database that held the "ai" group. Or delete that Neon
--      project: nothing else lives in it.
-- The files themselves are not in a table: empty and delete the private
-- Storage bucket "ai-attachments" in the Supabase dashboard (Supabase refuses
-- to delete stored files from SQL). Safe to re-run.
-- =============================================================================

drop table if exists
  ai_tasks, ai_settings, ai_skills, ai_connectors, ai_feedback, ai_memory_prefs, ai_memories, ai_shares,
  ai_daily_usage, ai_attachments, ai_messages, ai_conversations, ai_projects
cascade;

do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('ai_conversation_search', 'ai_artifact_list', 'ai_export', 'ai_take_daily', 'ai_feedback_stats',
                        'ai_tasks_due', 'ai_chat_recall')
  loop
    execute format('drop function if exists %s cascade', r.sig);
  end loop;

  -- The console's switches (Neon has no settings table).
  if to_regclass('public.settings') is not null then
    delete from settings where key in ('vinax-ai', 'ai-model-check');
    update settings set value = value - 'ai-model-check' where key = 'jobs' and value ? 'ai-model-check';
  end if;
  if to_regclass('public.settings_history') is not null then
    delete from settings_history where key in ('vinax-ai', 'ai-model-check');
  end if;
end $$;

select 'VinaX AI removed' as done, (select count(*) from pg_tables where schemaname = 'public') as tables;
