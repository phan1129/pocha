# Backlog

Deferred on purpose. Most items come from the Fable review on 2026-12-10.

## P1: security and abuse (a curious developer could trigger these)
- [ ] **"Hidden" isn't hidden at the API.** `groups`, `group_members` and `group_presence` all have select policies `using (true)`, so anyone can list every group and member at every venue, including user_id, name and photo. Fix: limit reads to your own group plus groups you share a ping with, and make `venue_groups` the only way to list groups.
- [ ] **Group rows can be written too freely.** An insert can set `is_available`, `venue_id` and a future `checked_in_at`. Members can update `owner_id`, `venue_id` (so GPS can be spoofed) and `photo_url` (unvalidated, any external URL). Fix: a `before insert/update` trigger or column grants; do check-in and toggling only through RPCs; validate `groups.photo_url` the way `valid_my_photo` does.
- [ ] **`my_group_id()` falls back to the owner's group and returns several rows** if someone owns two groups with no membership, which breaks every RLS policy for that user. Fix: `order by created_at desc limit 1`. (The app no longer creates orphan groups, but the DB should still be safe.)
- [ ] **Pings aren't checked on the server** for same venue, availability, or the sender being checked in. A declined group can be pinged again without limit.
- [ ] **No age confirmation, block, or report**, and no admin tool to remove an offensive group or profile. More pressing once profiles add personal photos and free text (deliberately left out of roadmap phase 1 on 2026-12-14).
- [ ] **Storage has no per-user quota.**
- [ ] **Invite codes are 32-bit, and `join_group` has no attempt limit.**

## P2: UX
- [ ] An invite link does nothing if you already have a group. Add "leave group / switch group".
- [ ] The match moment is easy to miss. Add vibration or animation, open the chat on both sides, and add unread markers; the venue screen is hidden while a chat is open.
- [ ] Chat member list loads once, so people who join later show the group name instead.
- [ ] Pending pings never expire.
- [ ] Check the iOS keyboard covering the ping sheet and chat input on a real iPhone.
- [ ] Real accounts (Google/Apple/phone) so a profile lasts across devices. Now roadmap phase 4 in `ROADMAP.md`.
- [ ] Group size is self-declared, so a card can say "3 ppl" and show one profile. Derive it from members or show "1 of 3 joined".

## P3: housekeeping
- [ ] `docs/04-architecture.md` and `docs/05-data-model-and-api.md` describe the design before members, codes, presence and photos. Update them from `supabase/005_*.sql`.
- [ ] Turn the `supabase/*.sql` files into proper Supabase migrations (`supabase/migrations/`).
- [ ] Delete old test photos from the `group-photos` bucket.
- [ ] Photos uploaded in the profile editor but never saved are left in storage. Clean up orphans.
- [ ] No staging database: migrations are tested against production. Consider a second Supabase project (`valid_my_photo` hardcodes the production URL, which would need to change).
- [ ] No usage metrics, so there is no way to tell whether a feature helps.
- [ ] Venues are four seeded bars; "any bar" needs venue search or creation (see open gaps in `ROADMAP.md`).
- [ ] No push alerts; pings only arrive while the app is open (see open gaps in `ROADMAP.md`).
