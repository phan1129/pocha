# Handoff — 2026-12-10

## Where we left off
Pocha is built and live at https://pocha-ashen.vercel.app. It's a "hunting pocha for any bar": individuals create or join a group with an invite code, check in by GPS (or the demo link `?at=blender`), see other available groups at the venue live, ping them, and chat Messenger-style with per-person photos. The Supabase schema is `supabase/schema.sql` plus migrations 002–005, all applied. A Fable review was done and its demo-critical fixes are deployed; the rest is in `BACKLOG.md`, with reasoning in `DECISIONS.md`. Everything is committed and pushed to github.com/phan1129/pocha (private). The demo database was reset (only two hidden "zz test" groups remain).

## Your tasks (only you can do these)
1. Make the demo QR code: open `https://pocha-ashen.vercel.app/?at=blender` in Chrome, use the share icon, then **Create QR code**.
2. Reload the app on your phone and create your demo group with photos, so the room never sees an empty list.
3. Optional: to make the repo public for judges, run `gh repo edit phan1129/pocha --visibility public --accept-visibility-change-consequences`.

## My next task
Build the soju-bet memory game on branch `feature/soju-game` by following `PLAN-soju-game.md`: write `supabase/006_soju_game.sql` first and get it reviewed (RLS and `flip_card`) before any app code. Don't touch `main`; it's the frozen Builder Day submission.

## Decided (2026-12-10)
- Next feature: a soju-bet 4×4 memory game in the matched chat. A match gives another turn, the accepting group goes first, bets are presets plus custom text, and first to 4 wins.
- Work happens on `feature/soju-game`; merge to `main` only after tests and a two-device play test.

## How to work on it
- Config: `app/.env.local` (git-ignored) holds `VITE_SUPABASE_URL` and the publishable key.
- Local dev: `cd app && npx vite --host`. Deploy: `cd app && npx vercel deploy --prod --yes -b VITE_SUPABASE_URL=… -b VITE_SUPABASE_ANON_KEY=…`. The Vercel CLI is logged in as phan1129.
- Database changes: write a new `supabase/00N_*.sql` file and have Patrick paste it into Supabase → SQL Editor → New query → Run. There's no Supabase CLI link. Ship app code that works before and after the SQL, then run the SQL.
- Demo reset: `supabase/reset_demo_data.sql`.
