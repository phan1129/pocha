-- Fresh start before the demo: removes all groups, pings, chats, members, presence and invites.
-- Keeps venues and user accounts. Run in Supabase → SQL Editor.
begin;
delete from public.messages;
delete from public.pings;
delete from public.group_presence;
delete from public.group_members;
delete from public.group_invites;
delete from public.groups;
commit;
select (select count(*) from public.groups) as groups_left,
       (select count(*) from public.venues) as venues_kept;
