# 3. Technical Requirements

## Stack
| Layer | Choice | Why |
|---|---|---|
| Frontend | Vite + React (JavaScript), mobile-first CSS | Fastest to scaffold; runs in any phone browser, nothing to install |
| Backend | Supabase (Postgres, Auth, Realtime) | Required by the event; one service covers data, auth and live updates |
| Auth | Supabase **anonymous sign-in** | No email step in a 90-minute build or a bar |
| Live updates | Supabase Realtime (`postgres_changes`) | Live list, pings and chat with no custom server |
| Location | Browser Geolocation API | App-only; no maps API key needed |
| Hosting | Vercel | https is required for geolocation; phones need a public URL |

## Non-functional requirements
- **NFR-1 Mobile-first.** Usable one-handed on a phone; demo audience uses phones.
- **NFR-2 Latency.** Pings and messages appear on the other phone in under ~2 s.
- **NFR-3 Security.** Row Level Security on every table; a user can only modify their own group and only read chats they're part of.
- **NFR-4 Location check is server-side.** The client sends coordinates; a Postgres function decides the venue.
- **NFR-5 Privacy.** Exact coordinates are not stored; only the resolved venue.
- **NFR-6 Demo resilience.** Manual venue fallback; seeded demo venue (Blender Space).

## Configuration
- `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` in `.env.local` (and Vercel env vars).
- The anon key is public by design; security comes from RLS.
- Supabase dashboard: enable **Anonymous sign-ins** (Authentication → Sign In / Providers) and enable Realtime on `groups`, `pings`, `messages`.

## Constraints
- 90 minutes, solo.
- No physical items at venues.
- No paid third-party APIs.
