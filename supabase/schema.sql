-- Pocha schema: run once in Supabase Dashboard → SQL Editor
-- See docs/05-data-model-and-api.md

-- ============ TABLES ============
create table public.venues (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  lat double precision not null,
  lng double precision not null,
  radius_m int not null default 100
);

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  size int not null check (size between 1 and 10),
  vibe text not null default '' check (char_length(vibe) <= 80),
  venue_id uuid references public.venues(id),
  is_available boolean not null default false,
  checked_in_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.pings (
  id uuid primary key default gen_random_uuid(),
  from_group uuid not null references public.groups(id) on delete cascade,
  to_group uuid not null references public.groups(id) on delete cascade,
  venue_id uuid references public.venues(id),
  note text not null default '' check (char_length(note) <= 140),
  status text not null default 'pending' check (status in ('pending','accepted','declined')),
  created_at timestamptz not null default now(),
  check (from_group <> to_group)
);
-- FR-12: only one pending ping per pair
create unique index pings_one_pending on public.pings (from_group, to_group) where status = 'pending';

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  ping_id uuid not null references public.pings(id) on delete cascade,
  sender_group uuid not null references public.groups(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 500),
  created_at timestamptz not null default now()
);

-- ============ HELPERS ============
-- the caller's group id (security definer avoids RLS recursion)
create or replace function public.my_group_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from public.groups where owner_id = auth.uid()
$$;

-- ============ RLS ============
alter table public.venues   enable row level security;
alter table public.groups   enable row level security;
alter table public.pings    enable row level security;
alter table public.messages enable row level security;

create policy "venues readable" on public.venues for select to authenticated using (true);

create policy "groups readable" on public.groups for select to authenticated using (true);
create policy "insert own group" on public.groups for insert to authenticated with check (owner_id = auth.uid());
create policy "update own group" on public.groups for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

create policy "see my pings" on public.pings for select to authenticated
  using (from_group = public.my_group_id() or to_group = public.my_group_id());
create policy "send ping from my group" on public.pings for insert to authenticated
  with check (from_group = public.my_group_id() and status = 'pending');
-- no update policy: status changes only through respond_ping()

create policy "read my chats" on public.messages for select to authenticated
  using (exists (select 1 from public.pings p where p.id = ping_id
                 and p.status = 'accepted'
                 and public.my_group_id() in (p.from_group, p.to_group)));
create policy "send in my chats" on public.messages for insert to authenticated
  with check (sender_group = public.my_group_id()
              and exists (select 1 from public.pings p where p.id = ping_id
                          and p.status = 'accepted'
                          and public.my_group_id() in (p.from_group, p.to_group)));

-- ============ RPC ============
-- FR-4: server-side location check; coordinates are not stored (NFR-5)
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

  update public.groups set venue_id = v.id, checked_in_at = now()
  where owner_id = auth.uid();
  return v;
end $$;

-- FR-13: only the receiving group can accept/decline a pending ping
create or replace function public.respond_ping(ping_id uuid, accept boolean)
returns public.pings
language plpgsql security definer set search_path = public as $$
declare p public.pings;
begin
  update public.pings set status = case when accept then 'accepted' else 'declined' end
  where id = respond_ping.ping_id and status = 'pending' and to_group = public.my_group_id()
  returning * into p;
  if p.id is null then raise exception 'Ping not found or already answered'; end if;
  return p;
end $$;

-- ============ REALTIME ============
alter publication supabase_realtime add table public.groups, public.pings, public.messages;

-- ============ SEED VENUES ============
-- Coordinates for the K-town bars are approximate.
insert into public.venues (name, lat, lng, radius_m) values
  ('Blender Space (Builder Day)', 40.7459949, -73.9839746, 200),
  ('Soju House',                  40.7478,    -73.9866,    100),
  ('Pocha 32',                    40.7476,    -73.9861,    100),
  ('Barn Joo 35',                 40.7497,    -73.9858,    100);
