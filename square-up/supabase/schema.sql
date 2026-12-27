-- Square up: tables and access rules. Paste into the Supabase SQL editor and run once.
-- Only people who belong to a group can see or change it. People join with an invite code.

create table public.groups (
  id text primary key check (id ~ '^[a-z0-9]{6,40}$'),
  data jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) < 60000),
  invite text not null unique default replace(gen_random_uuid()::text, '-', ''),
  created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.group_users (
  group_id text not null references public.groups (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  member_id text,                       -- which name in the group this account is
  primary key (group_id, user_id),
  unique (group_id, member_id)
);
create index on public.group_users (user_id);

create table public.entries (
  id text primary key check (id ~ '^[a-z0-9]{6,40}$'),
  gid text not null references public.groups (id) on delete cascade,
  data jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) < 30000),
  updated_at timestamptz not null default now()
);
create index on public.entries (gid);

create function public.in_group(g text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.group_users where group_id = g and user_id = auth.uid());
$$;

alter table public.groups enable row level security;
alter table public.group_users enable row level security;
alter table public.entries enable row level security;

create policy "members read" on public.groups for select to authenticated using (public.in_group(id));
create policy "creator deletes" on public.groups for delete to authenticated using (created_by = auth.uid());
create policy "members read" on public.group_users for select to authenticated using (public.in_group(group_id));
create policy "leave" on public.group_users for delete to authenticated using (user_id = auth.uid());
create policy "members read" on public.entries for select to authenticated using (public.in_group(gid));
create policy "members add" on public.entries for insert to authenticated with check (public.in_group(gid));
create policy "members edit" on public.entries for update to authenticated using (public.in_group(gid)) with check (public.in_group(gid));
create policy "members delete" on public.entries for delete to authenticated using (public.in_group(gid));

-- Create a group (and join it), or save changes to one you belong to.
create function public.save_group(p_id text, p_data jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'sign in first' using errcode = '42501'; end if;
  insert into public.groups (id, data, created_by) values (p_id, p_data, auth.uid()) on conflict (id) do nothing;
  if found then
    insert into public.group_users (group_id, user_id) values (p_id, auth.uid());
  elsif public.in_group(p_id) then
    update public.groups set data = p_data where id = p_id;
  else
    raise exception 'not in this group' using errcode = '42501';
  end if;
end $$;

create function public.join_group(p_code text) returns text
language plpgsql security definer set search_path = '' as $$
declare g text;
begin
  if auth.uid() is null then raise exception 'sign in first' using errcode = '42501'; end if;
  select id into g from public.groups where invite = p_code;
  if g is null then return null; end if;
  insert into public.group_users (group_id, user_id) values (g, auth.uid()) on conflict do nothing;
  return g;
end $$;

-- "I'm Asha": ties your account to a name in the group. Null lets go of it.
create function public.claim_member(p_group text, p_member text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_member is not null and not exists (select 1 from public.groups where id = p_group and data -> 'members' ? p_member) then
    raise exception 'no such person' using errcode = '22023';
  end if;
  update public.group_users set member_id = p_member where group_id = p_group and user_id = auth.uid();
end $$;

-- Replace the invite link, so the old one stops working.
create function public.new_invite(p_group text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.in_group(p_group) then raise exception 'not in this group' using errcode = '42501'; end if;
  update public.groups set invite = replace(gen_random_uuid()::text, '-', '') where id = p_group;
end $$;

-- Signed-out visitors get nothing; signed-in people get exactly what the rules above need.
revoke all on public.groups, public.group_users, public.entries from anon, authenticated;
grant select, delete on public.groups, public.group_users to authenticated;
grant select, insert, update, delete on public.entries to authenticated;
revoke execute on function public.in_group(text), public.save_group(text, jsonb), public.join_group(text),
  public.claim_member(text, text), public.new_invite(text) from public, anon;
grant execute on function public.in_group(text), public.save_group(text, jsonb), public.join_group(text),
  public.claim_member(text, text), public.new_invite(text) to authenticated;

-- Live updates.
alter publication supabase_realtime add table public.groups, public.group_users, public.entries;
