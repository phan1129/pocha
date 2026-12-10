-- 004: invite codes are private to the group (review finding #1)
-- Before: groups.code was readable by every signed-in user → anyone could join any group.
-- After: codes live in group_invites, readable only by the group's members and creator.

create table public.group_invites (
  group_id uuid primary key references public.groups(id) on delete cascade,
  code text not null unique default upper(substr(md5(random()::text || clock_timestamp()::text), 1, 8))
);
insert into public.group_invites (group_id, code) select id, code from public.groups;

alter table public.group_invites enable row level security;
create policy "members read own invite" on public.group_invites for select to authenticated
  using (group_id = public.my_group_id()
         or exists (select 1 from public.groups g where g.id = group_id and g.owner_id = auth.uid()));
-- not added to the realtime publication

-- every new group gets an invite automatically
create or replace function public.make_invite() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.group_invites (group_id) values (new.id);
  return new;
end $$;
create trigger groups_make_invite after insert on public.groups
  for each row execute function public.make_invite();

alter table public.groups drop column code;

create or replace function public.join_group(join_code text, display_name text)
returns public.groups
language plpgsql security definer set search_path = public as $$
declare g public.groups;
begin
  select gr.* into g from public.groups gr
  join public.group_invites i on i.group_id = gr.id
  where i.code = upper(trim(join_code));
  if g.id is null then raise exception 'No group with that code'; end if;
  insert into public.group_members (user_id, group_id, display_name)
  values (auth.uid(), g.id, trim(join_group.display_name))
  on conflict (user_id) do update set group_id = excluded.group_id,
    display_name = excluded.display_name, joined_at = now();
  return g;
end $$;
