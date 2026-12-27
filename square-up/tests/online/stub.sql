create role anon; create role authenticated; create schema auth;
create table auth.users(id uuid primary key default gen_random_uuid(), email text unique, pw text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.uid', true), '')::uuid $$;
grant usage on schema public, auth to anon, authenticated; grant execute on function auth.uid() to anon, authenticated;
-- like Supabase's defaults, which the schema must override
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant execute on functions to anon, authenticated;
create publication supabase_realtime;
