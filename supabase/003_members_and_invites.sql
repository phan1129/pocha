-- 003: individual members + invite codes (Partiful/Luma-style group joining)
-- Run once in Supabase Dashboard → SQL Editor, AFTER 002.

-- A person can create more than one group over time (membership decides the active one)
alter table public.groups drop constraint groups_owner_id_key;

-- Short shareable code on every group, e.g. "K7Q2MX"
alter table public.groups add column code text unique
  default upper(substr(md5(random()::text), 1, 6));
update public.groups set code = upper(substr(md5(id::text), 1, 6)) where code is null;

-- One row per person in a group (one active group per person)
create table public.group_members (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  group_id uuid not null references public.groups(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 30),
  joined_at timestamptz not null default now()
);
create index on public.group_members (group_id);
alter table public.group_members enable row level security;
create policy "members readable" on public.group_members for select to authenticated using (true);
-- writes only through join_group()

-- My group = the group I'm a member of (fallback: one I created before members existed)
create or replace function public.my_group_id() returns uuid
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select group_id from public.group_members where user_id = auth.uid()),
    (select id from public.groups where owner_id = auth.uid()))
$$;

-- Join (or switch to) a group by its code. Also used by the creator right after creating it.
create or replace function public.join_group(join_code text, display_name text)
returns public.groups
language plpgsql security definer set search_path = public as $$
declare g public.groups;
begin
  select * into g from public.groups where code = upper(trim(join_code));
  if g.id is null then raise exception 'No group with that code'; end if;
  insert into public.group_members (user_id, group_id, display_name)
  values (auth.uid(), g.id, trim(join_group.display_name))
  on conflict (user_id) do update set group_id = excluded.group_id,
    display_name = excluded.display_name, joined_at = now();
  return g;
end $$;

-- Any member (not just the creator) can update the group: check in, toggle available, photo
drop policy "update own group" on public.groups;
create policy "members update group" on public.groups for update to authenticated
  using (id = public.my_group_id()) with check (id = public.my_group_id());

-- check_in and heartbeat now act on the caller's group via membership
create or replace function public.check_in(lat double precision, lng double precision)
returns public.venues
language plpgsql security definer set search_path = public as $$
declare v public.venues;
begin
  select * into v from (
    select ve.*, 6371000 * 2 * asin(sqrt(
        power(sin(radians(ve.lat - check_in.lat) / 2), 2) +
        cos(radians(check_in.lat)) * cos(radians(ve.lat)) *
        power(sin(radians(ve.lng - check_in.lng) / 2), 2))) as dist
    from public.venues ve
  ) x where x.dist <= x.radius_m order by x.dist limit 1;
  if v.id is null then return null; end if;
  update public.groups set venue_id = v.id, checked_in_at = now() where id = public.my_group_id();
  return v;
end $$;

create or replace function public.heartbeat() returns void
language sql security definer set search_path = public as $$
  insert into public.group_presence (group_id, last_seen)
  select public.my_group_id(), now() where public.my_group_id() is not null
  on conflict (group_id) do update set last_seen = now();
$$;

-- Venue list now includes member first names
drop function public.venue_groups(uuid);
create or replace function public.venue_groups(v uuid)
returns table (id uuid, name text, size int, vibe text, photo_url text,
               checked_in_at timestamptz, last_seen timestamptz, members text[])
language sql stable security definer set search_path = public as $$
  select g.id, g.name, g.size, g.vibe, g.photo_url, g.checked_in_at, p.last_seen,
         coalesce((select array_agg(m.display_name order by m.joined_at)
                   from public.group_members m where m.group_id = g.id), '{}')
  from public.groups g
  join public.group_presence p on p.group_id = g.id
  where g.venue_id = v
    and g.is_available
    and g.id is distinct from public.my_group_id()
    and p.last_seen > now() - interval '15 minutes'
    and g.checked_in_at > now() - interval '6 hours'
  order by p.last_seen desc;
$$;

-- Members joining/leaving should update everyone's screen live
alter publication supabase_realtime add table public.group_members;
