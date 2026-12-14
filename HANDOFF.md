# Handoff — 2026-12-14

## Where we left off
This was a planning-only session; no app code or database changed. We set a five-phase roadmap (`ROADMAP.md`): personal profiles → one-night groups → chat and games → real accounts → friends. Phase 1 has a full build plan in `PLAN-profiles.md`, already hardened by an adversarial review. The reasons behind each choice are in `DECISIONS.md`, and the gaps we chose not to fix are in `BACKLOG.md` and the "Open gaps" section of the roadmap. Everything is committed and pushed on the new branch `feature/profiles`.

The app itself is unchanged: live at https://pocha-ashen.vercel.app from `main`.

## Your tasks (only you can do these)
None until the build session writes `supabase/006_profiles.sql`. Then you paste it into Supabase → SQL Editor → New query → Run.

## My next task
Build roadmap phase 1 on branch `feature/profiles` by following `PLAN-profiles.md`: write `supabase/006_profiles.sql` first and get it reviewed (the `can_see_profile` helper and the tightened `group_members` policy especially) before any app code.

## Open decisions
None blocking phase 1. Before phase 2 is planned: what record of "who matched whom" survives the 6am cleanup, so that friends (phase 5) can still be added afterward.

## How to work on it
- Branches: `feature/profiles` (current work, branched from `feature/soju-game`, which is `main` plus planning docs). `feature/soju-game` holds the game plan for phase 3. Merge to `main` only after tests and a two-phone test.
- Config: `app/.env.local` (git-ignored) holds `VITE_SUPABASE_URL` and the publishable key.
- Local dev: `cd app && npx vite --host`. Deploy: `cd app && npx vercel deploy --prod --yes -b VITE_SUPABASE_URL=… -b VITE_SUPABASE_ANON_KEY=…`. The Vercel CLI is logged in as phan1129.
- Database changes: write a new `supabase/00N_*.sql` file and have Patrick paste it into the Supabase SQL Editor. There's no Supabase CLI link, and there is only the one production database, so every migration must be safe with the live app.
- Demo reset: `supabase/reset_demo_data.sql`.
