-- =============================================================================
-- VinaX database · what Supabase gives for free, on a plain Postgres
--
-- Since 2026-12 the tables live on Aiven (a plain PostgreSQL) behind our own
-- PostgREST on the API server. Supabase quietly grants every table in public
-- to service_role; a plain Postgres does not, so PostgREST would answer
-- "permission denied" for every table. Run this after schema.sql (ci.sh apply
-- does it by itself when the database is not a Supabase one). Idempotent.
--
-- The login role PostgREST connects as (authenticator, which switches to
-- service_role for a request signed with the server's JWT secret) is made by
-- hand once, with a password that lives only on the API server:
--   create role authenticator login noinherit password '…';
--   grant service_role to authenticator;
-- anon and authenticated stay without any table: an unsigned request is refused.
-- =============================================================================

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon')          then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role')  then create role service_role nologin bypassrls; end if;
end $$;

grant usage on schema public to service_role;
grant usage on schema extensions to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- Tables, sequences and functions a later schema.sql adds get the same.
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;

select 'plain Postgres grants for service_role applied' as done;
