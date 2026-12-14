# Pocha roadmap

Written 2026-12-14. Pocha is moving from "groups ping groups" toward a place to **make friends on a night out**: Hinge-like personal profiles, but for friends rather than dating.

## Phases

| Phase | What | Plan |
|---|---|---|
| 1 | **Personal profiles** | `PLAN-profiles.md` (ready to build) |
| 2 | **One-night groups** | Outline below; needs its own plan |
| 3 | **Chat + games** | `PLAN-soju-game.md`; chat upgrades need planning |
| 4 | **Real accounts** | Outline below |
| 5 | **Friends** | Outline below |

Each phase gets its own planning session and `PLAN-*.md` before it is built, and its own branch. `main` only receives tested work.

### Phase 1: personal profiles
A profile belongs to the person, not to a group: name, up to 4 photos, up to 3 prompt answers. Name and 1 photo are required to create or join a group. Anyone who can see your group can open its members' profiles. Stored against today's anonymous device user.

### Phase 2: one-night groups
- `groups.ends_at` is set at creation to the next 6am (New York time for now; a per-venue timezone later).
- `my_group_id()` ignores ended groups, so the next evening you open Pocha with your profile intact and land on "Start tonight's group" or join by code.
- Ended groups' pings and messages are deleted by a scheduled cleanup: the night is the night.
- Add leave group / switch group.
- Fold in the backlog P1 items that touch group writes: check-in and Available only through RPCs, and `my_group_id()` returning exactly one row.
- Open questions: can a group be extended past 6am; can the creator end it early; what record of "who matched whom" must survive the cleanup for phase 5.

### Phase 3: chat + games
- The soju-bet memory game, as planned in `PLAN-soju-game.md`.
- Chat upgrades from the backlog: a visible match moment, the chat opening on both sides, unread markers, a member list that updates.
- Open question: which games come after the first.

### Phase 4: real accounts
- Upgrade the anonymous user in place with Supabase identity linking (Google, Apple, or phone), so the user id and profile carry over with no migration.
- Log in on a new device.
- Profile creation becomes part of sign-up.
- Open questions: which providers; whether sign-up is mandatory or stays optional until you want to keep friends.

### Phase 5: friends
- In a matched chat, two people can add each other; both must agree.
- Friendships are person-to-person and survive the night ending.
- A "friend is here tonight" notice when a friend's group is Available at your venue.
- Depends on phase 4: a friendship tied to one browser's storage is too easy to lose.
- Open questions: a friend list screen; inviting friends to tonight's group in one tap; direct messages between friends.

## The journey we are building toward

```
 FIRST VISIT
   Intro → Sign up / log in (P4) → Create your profile (P1)

 EVERY NIGHT OUT
   Start tonight's group or join by code (P2)
     → Check in
     → Venue: browse groups, tap a member to see their profile (P1),
              "a friend is here tonight" (P5), send a ping
     → Chat: tap a face for a profile (P1), play the soju game (P3),
             add each other as friends (P5)
     → 6am: the group, its pings and chats vanish (P2);
            your profile and friends stay
```

## Open gaps (from the adversarial review, 2026-12-14)

None of these has a phase yet. Each needs a decision before the phase it affects.

- **Identity is fragile until phase 4.** iPhone Safari clears a site's storage after about 7 days without a visit (from memory; confirm on a real iPhone), and links opened inside messenger apps get a separate identity. A device-saved profile can vanish between nights out. Accepted for now (see `DECISIONS.md`).
- **Venues.** Only four seeded bars exist. "Any bar" needs venue search or creation.
- **Alerts.** There is no push. Pings, and the phase 5 "friend is here" notice, only work while the app is open; web push on iPhone needs the app added to the home screen.
- **Safety.** No age confirmation, block, report, or admin removal, while phase 1 adds personal photos and free text. In `BACKLOG.md` as P1.
- **Phase 2 vs phase 5.** If a night's pings and chats are deleted at 6am, "add someone I met before" needs a small lasting record of who matched whom.
- **Group size is self-declared.** A card can say "3 ppl" and show one profile.
- **Process.** One production database with no staging, no automated tests before phase 1, and no usage metrics to tell whether a feature helps.
