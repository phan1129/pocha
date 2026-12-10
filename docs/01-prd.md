# 1. Product Requirements (PRD)

## Problem
In Korea, hunting pochas are bars built for meeting other groups. Elsewhere, groups of friends at the same bar rarely mix. Walking up to a strange table feels awkward, and you can't tell who's open to it.

## Solution
A web app that turns any bar or restaurant into a hunting pocha:
1. Sign up as a group (e.g. "3 guys, here for soju").
2. Live location confirms you're at a venue (e.g. Soju House NYC).
3. Toggle **Available**.
4. See other available groups at the same venue, and ping one.
5. If they accept, the two groups chat and meet up.

## Target users
- Groups of friends (2–6) out at bars or restaurants who are open to meeting another group.
- Secondary (later): venues that want more social nights.

## Key principle: mutual opt-in
You only see groups that marked themselves Available **at the same venue right now**. Nobody is contacted without opting in, and a chat only opens after the receiving group accepts.

## Success (hackathon)
- The demo room can use it live: everyone opening the link is checked in to the event venue and can ping each other.
- The full loop works end to end: sign up → check in → browse → ping → accept → chat.
- People in the room vote for it.

## Scope
| In (MVP) | Later (stretch / post-hackathon) |
|---|---|
| Anonymous group sign-up | Group photos (Supabase Storage) |
| GPS check-in to a seeded venue list | Reservation-based check-in |
| Available toggle | "Send a drink" pings |
| Live list of groups at the venue | Real venue search (Places API) |
| Ping → accept/decline | Block / report, safety tools |
| Chat between matched groups | Auto check-out when you leave the venue |
| Manual venue pick (fallback) | Venue partner dashboard |

## Risks
- **Location in the demo room** may be inaccurate indoors → manual venue fallback.
- **Safety and abuse** of a stranger-meeting app → mutual opt-in now; block/report later.
- **Location spoofing** → server-side distance check; good enough for an MVP.
