-- 002: stale-group cleanup (heartbeat + check-in expiry) and group photos
-- Run once in Supabase Dashboard → SQL Editor

alter table public.groups add column photo_url text;

-- ============ PRESENCE ============
-- Separate table, deliberately NOT in the realtime publication:
-- heartbeats every 30 s must not make every client refetch the list.
create table public.group_presence (
  group_id uuid primary key references public.groups(id) on delete cascade,
  last_seen timestamptz not null default now()
);
alter table public.group_presence enable row level security;
create policy "presence readable" on public.group_presence for select to authenticated using (true);

-- Called by the client every 30 s while the app is open
create or replace function public.heartbeat() returns void
language sql security definer set search_path = public as $$
  insert into public.group_presence (group_id, last_seen)
  select id, now() from public.groups where owner_id = auth.uid()
  on conflict (group_id) do update set last_seen = now();
$$;

-- Groups visible at a venue: available, seen in the last 15 min, checked in within 6 h
create or replace function public.venue_groups(v uuid)
returns table (id uuid, name text, size int, vibe text, photo_url text,
               checked_in_at timestamptz, last_seen timestamptz)
language sql stable security definer set search_path = public as $$
  select g.id, g.name, g.size, g.vibe, g.photo_url, g.checked_in_at, p.last_seen
  from public.groups g
  join public.group_presence p on p.group_id = g.id
  where g.venue_id = v
    and g.is_available
    and g.id is distinct from public.my_group_id()
    and p.last_seen > now() - interval '15 minutes'
    and g.checked_in_at > now() - interval '6 hours'
  order by p.last_seen desc;
$$;

-- ============ PHOTOS ============
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('group-photos', 'group-photos', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

-- Anyone can view (public bucket); users can upload only into their own folder: <uid>/...
create policy "upload own group photo" on storage.objects for insert to authenticated
  with check (bucket_id = 'group-photos' and (storage.foldername(name))[1] = auth.uid()::text);
