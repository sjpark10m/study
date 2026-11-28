-- Study app database. Paste this whole file into Supabase → SQL Editor → Run.
-- Safe to run again: it only creates what's missing.

-- ---------- tables ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  name text not null default 'Friend',
  hue text not null default 'blue',
  created_at timestamptz not null default now()
);

create table if not exists public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  code text not null unique,
  created_by uuid references auth.users on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.group_members (
  group_id uuid not null references public.groups on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

-- Append-only study log: session_start, break_start, break_end, session_end,
-- day_end, leave, excuse. Extra fields (planned, note, ref, text, ...) live in data.
create table if not exists public.events (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  type text not null,
  ts bigint not null,
  day text not null,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists events_user_ts on public.events (user_id, ts);

-- thread is 'g:<group id>' or 'dm:<user a>|<user b>' (ids sorted)
create table if not exists public.messages (
  id text primary key,
  thread text not null,
  sender uuid not null default auth.uid() references auth.users on delete cascade,
  text text not null,
  quote text,
  ts bigint not null,
  created_at timestamptz not null default now()
);
create index if not exists messages_thread_ts on public.messages (thread, ts);

create table if not exists public.push_subs (
  endpoint text primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  sub jsonb not null,
  created_at timestamptz not null default now()
);

-- ---------- helpers (security definer so policies don't recurse) ----------
create or replace function public.is_member(g uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from group_members where group_id = g and user_id = auth.uid());
$$;

create or replace function public.shares_group(other uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select other = auth.uid() or exists (
    select 1 from group_members a join group_members b on a.group_id = b.group_id
    where a.user_id = auth.uid() and b.user_id = other);
$$;

create or replace function public.can_see_thread(t text) returns boolean
language plpgsql stable security definer set search_path = public as $$
begin
  if t like 'g:%' then
    return is_member(substr(t, 3)::uuid);
  elsif t like 'dm:%' then
    return auth.uid()::text = any (string_to_array(substr(t, 4), '|'));
  end if;
  return false;
end $$;

create or replace function public.create_group(gname text) returns uuid
language plpgsql security definer set search_path = public as $$
declare gid uuid; c text;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  loop
    c := upper(substr(md5(random()::text), 1, 6));
    exit when not exists (select 1 from groups where code = c);
  end loop;
  insert into groups (name, code, created_by) values (coalesce(nullif(trim(gname), ''), 'Study group'), c, auth.uid()) returning id into gid;
  insert into group_members (group_id, user_id) values (gid, auth.uid());
  return gid;
end $$;

create or replace function public.join_group(gcode text) returns uuid
language plpgsql security definer set search_path = public as $$
declare gid uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select id into gid from groups where code = upper(trim(gcode));
  if gid is null then raise exception 'No group with that code'; end if;
  if (select count(*) from group_members where group_id = gid) >= 8 then raise exception 'That group is full (8 people)'; end if;
  insert into group_members (group_id, user_id) values (gid, auth.uid()) on conflict do nothing;
  return gid;
end $$;

-- ---------- row level security ----------
alter table public.profiles enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.events enable row level security;
alter table public.messages enable row level security;
alter table public.push_subs enable row level security;

drop policy if exists "see friends' profiles" on public.profiles;
create policy "see friends' profiles" on public.profiles for select using (shares_group(id));
drop policy if exists "edit own profile" on public.profiles;
create policy "edit own profile" on public.profiles for all using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "see own groups" on public.groups;
create policy "see own groups" on public.groups for select using (is_member(id));
drop policy if exists "rename own groups" on public.groups;
create policy "rename own groups" on public.groups for update using (is_member(id));

drop policy if exists "see group members" on public.group_members;
create policy "see group members" on public.group_members for select using (is_member(group_id));
drop policy if exists "leave groups" on public.group_members;
create policy "leave groups" on public.group_members for delete using (user_id = auth.uid());

drop policy if exists "see friends' events" on public.events;
create policy "see friends' events" on public.events for select using (shares_group(user_id));
drop policy if exists "write own events" on public.events;
create policy "write own events" on public.events for insert with check (user_id = auth.uid());
drop policy if exists "edit own events" on public.events;
create policy "edit own events" on public.events for update using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "delete own events" on public.events;
create policy "delete own events" on public.events for delete using (user_id = auth.uid());

drop policy if exists "read own threads" on public.messages;
create policy "read own threads" on public.messages for select using (can_see_thread(thread));
drop policy if exists "send to own threads" on public.messages;
create policy "send to own threads" on public.messages for insert with check (sender = auth.uid() and can_see_thread(thread));

drop policy if exists "own push subscriptions" on public.push_subs;
create policy "own push subscriptions" on public.push_subs for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------- API access (signed-in users only; the rules above still apply) ----------
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.profiles, public.groups, public.group_members, public.events, public.messages, public.push_subs to authenticated;
revoke all on public.profiles, public.groups, public.group_members, public.events, public.messages, public.push_subs from anon;
grant execute on function public.create_group(text), public.join_group(text) to authenticated;
revoke execute on function public.create_group(text), public.join_group(text) from anon, public;

-- ---------- live updates ----------
do $$
declare t text;
begin
  foreach t in array array['profiles', 'groups', 'group_members', 'events', 'messages'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
-- deletes need the old row's columns for realtime filtering
alter table public.events replica identity full;
alter table public.group_members replica identity full;
