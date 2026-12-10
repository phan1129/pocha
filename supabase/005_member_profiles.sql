-- 005: individual profile photos + per-person chat messages (Messenger-style)
-- Run once in Supabase Dashboard → SQL Editor, AFTER 004.

-- Personal photo per member
alter table public.group_members add column photo_url text;

-- Only accept photos from our own storage bucket, in the caller's own folder
create or replace function public.valid_my_photo(url text) returns boolean
language sql stable as $$
  select url is null or url like
    'https://hhtvifacgckdmvifgnkc.supabase.co/storage/v1/object/public/group-photos/' || auth.uid()::text || '/%'
$$;

-- Set or change my own photo (no general update policy, so nobody can switch groups without a code)
create or replace function public.set_my_photo(photo_url text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.valid_my_photo(photo_url) then raise exception 'Invalid photo'; end if;
  update public.group_members set photo_url = set_my_photo.photo_url where user_id = auth.uid();
end $$;

-- join_group now takes an optional personal photo
drop function public.join_group(text, text);
create or replace function public.join_group(join_code text, display_name text, photo_url text default null)
returns public.groups
language plpgsql security definer set search_path = public as $$
declare g public.groups;
begin
  if not public.valid_my_photo(join_group.photo_url) then raise exception 'Invalid photo'; end if;
  select gr.* into g from public.groups gr
  join public.group_invites i on i.group_id = gr.id
  where i.code = upper(trim(join_code));
  if g.id is null then raise exception 'No group with that code'; end if;
  insert into public.group_members (user_id, group_id, display_name, photo_url)
  values (auth.uid(), g.id, trim(join_group.display_name), join_group.photo_url)
  on conflict (user_id) do update set group_id = excluded.group_id,
    display_name = excluded.display_name,
    photo_url = coalesce(excluded.photo_url, public.group_members.photo_url),
    joined_at = now();
  return g;
end $$;

-- Each message records which PERSON sent it; set by the server so it can't be faked
alter table public.messages add column sender_user uuid references auth.users(id) on delete set null;
create or replace function public.stamp_sender() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.sender_user := auth.uid();
  return new;
end $$;
create trigger messages_stamp_sender before insert on public.messages
  for each row execute function public.stamp_sender();

-- Venue list returns members with photos
drop function public.venue_groups(uuid);
create or replace function public.venue_groups(v uuid)
returns table (id uuid, name text, size int, vibe text, photo_url text,
               checked_in_at timestamptz, last_seen timestamptz, members jsonb)
language sql stable security definer set search_path = public as $$
  select g.id, g.name, g.size, g.vibe, g.photo_url, g.checked_in_at, p.last_seen,
         coalesce((select jsonb_agg(jsonb_build_object('name', m.display_name, 'photo_url', m.photo_url)
                                    order by m.joined_at)
                   from public.group_members m where m.group_id = g.id), '[]'::jsonb)
  from public.groups g
  join public.group_presence p on p.group_id = g.id
  where g.venue_id = v
    and g.is_available
    and g.id is distinct from public.my_group_id()
    and p.last_seen > now() - interval '15 minutes'
    and g.checked_in_at > now() - interval '6 hours'
  order by p.last_seen desc;
$$;
