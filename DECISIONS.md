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
