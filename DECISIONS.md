# Decisions

All made 2026-12-10 during the Supabase Builder Day NYC build.

- **App-only, no QR codes or anything physical at venues.** The app has to work at any bar without the venue's involvement.
- **Location is the check-in.** A server-side haversine RPC (`check_in`) picks the nearest seeded venue within its radius, and coordinates are never stored. This replaces the QR/table tablet of a real hunting pocha.
- **No custom backend.** React talks directly to Supabase, trusted logic lives in Postgres functions, and access is enforced by RLS. This was the fastest path for a 90-minute build with nothing extra to deploy.
- **Anonymous sign-in plus a display name.** Email signup takes too much time at a bar or a demo. Real accounts (Google/Apple/phone) are deferred until profiles need to last across devices.
- **Stale groups are hidden by a heartbeat (15 min) and check-in expiry (6 h), not Realtime Presence.** Presence drops when a phone locks, which would hide groups that are still at the bar. Heartbeats go to a separate table that isn't in the realtime publication, so 30-second beats don't trigger refetches on every phone.
- **A group is made of individual members who join with an invite code** (Partiful/Luma model), and a group means one night out. This is closer to how friends actually go out. Any member can act for the group.
- **Invite codes live in a private `group_invites` table** (review finding #1). Codes stored on `groups` were readable by everyone, so anyone could take over any group.
- **Personal photos, faces visible while a group is Available, and a Messenger-style chat with the sender stamped by a DB trigger.** People decide to meet people, not group names. The trigger means the sender can't be faked.
- **Photo URLs must point at our own bucket in the caller's own folder** (`valid_my_photo`). This blocks external tracking or offensive images on member photos.
- **Bright Hinge/Partiful look:** cream background, Fraunces serif, black pill buttons, pink→purple gradients, photo cards. The audience is people in their early 20s, and the look should feel fun.
- **Demo resilience for about 380 phones:** polling fallbacks, a jittered throttle, filtered subscriptions, lazy images, and the `?at=blender` link that skips GPS. The free plan caps realtime connections at roughly 200.

## 2026-12-13 and 2026-12-14: roadmap planning

- **Pocha is for making friends, not dating.** Profiles borrow Hinge's shape (photos and prompts), with friend-focused prompts.
- **A profile belongs to the person, not the group.** Name and photo used to live on the group membership and were re-entered for every group. A profile is filled in once and follows you.
- **Profile = name, up to 4 photos, up to 3 prompt answers; name + 1 photo required.** Everyone at the bar has a face, without a long form to fill in while standing at a bar.
- **Profiles are visible with the group.** Anyone who can see your group can open its members' profiles. Pocha stays group-first; individuals are not browsable or pingable on their own.
- **Profiles are built on anonymous device users; accounts stay at phase 4.** Supabase can upgrade an anonymous user to a real account with the same user id, so nothing has to be migrated. The review warned that a device-saved profile can be lost (iPhone Safari clears storage after about 7 days without a visit; in-app browsers get a separate identity). Patrick chose to accept that until phase 4 instead of moving accounts earlier.
- **A group lasts one night and auto-expires the next morning (6am).** A new group every time you go out matches how people actually go out. When the night ends, its pings and chats disappear.
- **Friends are how people outlast the night.** People who matched can add each other; friends persist, and you get a notice when a friend is Available at your bar. Phase 5, after accounts.
- **Order: profiles → one-night groups → chat and games → accounts → friends.** The profile is what every later phase attaches to. The soju game moves from "next" to phase 3.
- **Safety work is not part of phase 1** (age confirmation, block, report, admin removal). Patrick chose to keep it in the backlog as P1.
- **Planning and building are separate sessions.** Plans are written into the repo (`ROADMAP.md`, `PLAN-*.md`) so a fresh session can build from them.
- **Profile security rules from the adversarial review are part of the phase 1 plan:** a pending ping only reveals the sender to the receiver, the same-venue rule mirrors `venue_groups` and requires the viewer to be checked in there, `venue_groups` only answers for the caller's own venue, `group_members` is no longer readable by everyone, and `join_group` takes identity from the profile. Without these, a modified client could read any profile.
