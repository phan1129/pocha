# Plan: personal profiles (roadmap phase 1)

Branch: `feature/profiles`. `main` keeps serving the current app until this is tested. See `ROADMAP.md` for where this fits.

## What we are building
- A profile that belongs to the **person**: name, up to **4 photos**, up to **3 prompt answers**.
- **Name + 1 photo are required** to create or join a group. Extra photos and prompts are optional, with a "Finish your profile" nudge.
- The profile is filled in once and follows the person across groups and nights. It is stored against today's anonymous device user; no sign-up (accounts are phase 4, and upgrade the same user id).
- **Visible with the group:** anyone who can see your group can tap a member and see their profile.

Not in this phase: sign-up, age confirmation, block/report (backlog P1), one-night groups.

## Database: `supabase/006_profiles.sql`

The migration must be safe to run while the current app on `main` is live. Write it and have it reviewed, the visibility helper especially, **before any app code**.

### Table
```sql
profiles(
  user_id uuid pk default auth.uid() → auth.users on delete cascade,
  display_name text  check (char_length between 1 and 30),
  photos text[] default '{}'  check (cardinality(photos) <= 4),  -- photos[1] is the main face
  prompts jsonb default '[]',   -- [{ "id": "go_to_order", "a": "..." }], max 3
  created_at, updated_at
)
```
- Prompts are stored by **id**, validated against a fixed list in SQL, so questions can be reworded or translated later and can't be arbitrary text.
- **Backfill** from `group_members`: name, and `photo_url` as the single photo when present. Backfilled rows may have no photo; the app sends those people to the editor.
- Not added to the Realtime publication.

### Reads
RLS select policy `using (public.can_see_profile(user_id))`. The helper is `security definer` and true when the target is:
1. me; or
2. in my group; or
3. in a group that has an **accepted** ping with mine, in either direction; or
4. in a group that sent mine a **pending** ping (the receiver sees the sender, never the reverse, otherwise pinging any group id would reveal its profiles); or
5. in a group at my venue that passes the same conditions as `venue_groups` (Available, seen in the last 15 min, checked in within 6 h), **and** my own group is checked in at that venue.

### Writes
No insert or update policies. Everything goes through RPCs:
- `save_profile(display_name, photos, prompts)`
  - 1 to 4 photos, each passing the existing `valid_my_photo()` (`supabase/005_member_profiles.sql`);
  - at most 3 prompts, each id in the allowed list and used once, answer 1–150 chars;
  - upserts the profile, then copies `display_name` and `photos[1]` onto the caller's `group_members` row, so the venue list, chat and invite card keep working unchanged.
- `delete_my_profile()` removes the caller's profile and membership. The app deletes the photo files first.

### Changes to existing objects
- `venue_groups(v)`: add `user_id` to each member object (same return type, so `create or replace`; the current client ignores the extra key). Return rows **only when `v` is the caller's own group's venue**; today anyone can list any venue's groups from anywhere.
- `group_members` select policy: tighten from `using (true)` to my own group, or a group that shares an accepted ping with mine or sent mine a pending ping. The live app only reads its own group and matched groups directly (`app/src/App.jsx` `App` and `Chat`), and the venue list goes through `venue_groups`, so it keeps working. Without this, names, faces and user ids stay readable by every signed-in user.
- `join_group`: when the caller has a profile, take name and photo from it and ignore the client's values, so a group can't show a different identity than the profile. Keep the parameters so the current app still works.
- `set_my_photo` stays for the current app; the new app stops using it.
- Storage: add a delete policy on `storage.objects` for a user's own folder in `group-photos`. The bucket is public, so a removed photo otherwise stays reachable by URL forever.
- End the file with a commented rollback block.

### Follow-up `007`, only after the new app is live on `main`
`join_group` refuses callers without a complete profile (name + photo). It can't go in 006 because the current app has no profile step.

## App

### New `app/src/Profile.jsx` (`App.jsx` is already 800 lines)
- `PROMPTS`: about 10 friend-focused questions keyed by id, matching the SQL list. Examples: "My go-to order is…", "Buy me a round if…", "My karaoke song is…", "I'll talk your ear off about…", "Ask me about…", "Best night out I've had…".
- `ProfileEditor`: name; a 4-slot photo grid (tap to add or replace, remove, first slot is the main photo; each pick uploads straight away with a visible busy and retry state); up to 3 prompt pickers with answers; Save calls `save_profile`; a "Delete my profile" link. Used both as the first-run step and for editing.
- `ProfileSheet`: bottom sheet for viewing a person, Hinge-style with photos and prompt cards interleaved. Loads `profiles` by `user_id`; if nothing comes back, it falls back to the name and face it was opened with.

### Shared module
Move `uploadPhoto` and `Face` out of `app/src/App.jsx` into a small shared file used by both. Add a matching `deletePhoto(url)` that removes the file from storage; call it when a photo is removed or replaced.

### Changes in `app/src/App.jsx`
- `App`: load my profile after sign-in. If there is no profile or it has no photo, show `ProfileEditor` before anything else, prefilled from my `group_members` row or `localStorage.pocha_name`. Keep `?join=` and `?at=` in the URL through this step. The header pill becomes my face, which opens the editor.
- `Onboard`: drop the name and photo fields; `joinParams` sends `profile.display_name` and `profile.photos[0]`.
- `InviteCard`: my own face opens the editor (replacing the direct `set_my_photo` upload); friends' faces open `ProfileSheet`.
- `Venue`: people in the existing people sheet open `ProfileSheet` (using the new `user_id` from `venue_groups`); a "Finish your profile" card shows while I have one photo or no prompts.
- `Chat`: tapping a face or sender name opens `ProfileSheet`.

### Styles
Editor grid, prompt cards and profile sheet in `app/src/index.css`, reusing `.sheet`, `.card`, `.face` and `.people-grid`.

## Rollout
1. Write and review `006_profiles.sql`.
2. Patrick runs it in the Supabase SQL Editor. Confirm the live app on `main` still works (venue list, chat, invite card).
3. Build the app on `feature/profiles`; `npx oxlint` and `npx vite build` in `app/`.
4. Run the tests below, then a Vercel **preview** deploy for a two-phone test.
5. Merge to `main` and deploy to production.
6. Run `007`.

## Verification

### Scripts, committed under `supabase/tests/`
Several anonymous supabase-js clients. They are kept in the repo because later phases rewrite `my_group_id()`, which every policy depends on.
1. `save_profile` rejects: a photo URL outside my own folder, a fifth photo, zero photos, a fourth prompt, an unknown or repeated prompt id, an over-long answer. Direct insert or update on `profiles` is refused.
2. Saving updates my `group_members` name and photo. `join_group` with a different name still shows the profile's name.
3. Profile visibility. Readable by: me; a group-mate; a group checked in at my venue while mine is Available and fresh; the receiver of my pending ping; both sides of an accepted ping. Not readable by: a stranger at another venue; someone who is not checked in at my venue; the **sender** of a pending ping to my group (sending a ping must not unlock the receiver's profiles); anyone once my group is Hidden and we share no ping.
4. `venue_groups` returns nothing for a venue the caller is not checked in at, and its members include `user_id`.
5. `group_members` rows of an unrelated group are not readable.
6. A user can delete a file in their own storage folder and not in someone else's.

### By hand, two browsers, then two phones on the preview deploy
- New device → profile step → create group.
- Second device opens the invite link → profile step → joins; the `?join=` code survives the profile step.
- Tap a member in the venue list, the invite card, and the chat → the profile sheet shows photos and prompts.
- Edit a profile → name and face update on the other device.
- An existing device with a group but no profile gets the editor prefilled.
- Photo upload on a slow connection shows progress and can be retried.
