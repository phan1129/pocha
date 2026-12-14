# Plan: Soju-bet memory game in chat

> **Update 2026-12-14:** this is now **phase 3** of `ROADMAP.md`, after personal profiles and one-night groups. Migration `006` goes to profiles, so this game's migration number is assigned when it is built; read `006_soju_game.sql` below as "the next free number". Re-check the design against whatever phases 1 and 2 changed (`my_group_id()`, group lifetime) before building.

Branch: `feature/soju-game`. `main` stays frozen as the Builder Day submission until this is reviewed and tested.

## The game
- In a **matched chat** (accepted ping), either group taps **🎴 Challenge** and picks a bet: preset 🍶 soju / 🍺 beer / 🥃 shots, or custom text (≤ 60 chars). Default: "Loser buys a bottle of soju 🍶".
- The other group **accepts** (any member can). The **accepting group goes first**.
- A 4×4 board holds 8 hidden pairs (emoji faces). Groups take turns; **any member flips for their group**.
- A turn is 2 flips. **Match:** +1 point, both cards stay face up, and **the same group goes again** (classic rule). **Miss:** both cards show for about 1.5 s, flip back, and the turn passes.
- **First to 4 points wins.** With 8 pairs someone always reaches 4. A 🎉 result card goes into the chat: "<Loser> owes <Winner> a bottle of soju 🍶".

## Anti-cheat (the key design constraint)
The audience is developers, so assume they'll open DevTools.
- The **card layout lives only on the server**, in a table with RLS enabled and **no select policy** (`game_decks`). Clients never receive unflipped faces.
- Clients see `games` (public state: revealed faces, matched indexes, turn, scores, status), readable only by members of the two groups in that ping.
- **Every move goes through RPCs** (`security definer`), which check membership, turn, status, and that the index is valid and not already matched or flipped. There are no insert/update policies on game tables.

## Data model (new migration `supabase/006_soju_game.sql`)
```sql
games(
  id uuid pk, ping_id uuid → pings (accepted only),
  challenger_group uuid, opponent_group uuid,
  stake text check (char_length(stake) between 1 and 60),
  status text check (status in ('invited','playing','finished','declined')) default 'invited',
  turn_group uuid,                 -- whose turn
  board jsonb not null,            -- 16 slots, public: null = hidden, else revealed emoji
  matched int[] default '{}',      -- indexes permanently face up
  pending_flip int,                -- first card of the current turn (null if none)
  last_miss int[],                 -- the 2 indexes just missed (client shows them ~1.5 s)
  score_challenger int default 0, score_opponent int default 0,
  winner_group uuid, created_at, updated_at
)
game_decks(game_id uuid pk → games, faces text[16])   -- SECRET: RLS on, no policies
```
- RLS select on `games`: `public.my_group_id() in (challenger_group, opponent_group)`.
- Add `games` to `supabase_realtime`. Do **not** add `game_decks`.
- One active game per ping: unique partial index on `ping_id where status in ('invited','playing')`.

## RPCs
| Function | Rules |
|---|---|
| `start_game(ping_id, stake)` | Ping is accepted and caller's group is in it; no active game; shuffle 8 emoji pairs into `game_decks`; `board` = 16 nulls; status `invited`. |
| `answer_game(game_id, accept)` | Caller is the opponent group; status `invited` → `playing` (turn = opponent) or `declined`. |
| `flip_card(game_id, idx)` | Status `playing`; caller's group = `turn_group`; `0 ≤ idx < 16`; not matched; not equal to `pending_flip`. **First flip:** reveal `board[idx]`, set `pending_flip`, clear `last_miss`. **Second flip:** reveal; if faces equal → add both to `matched`, +1 to the caller's score, same turn, and if the score reaches 4 → `finished` + `winner_group`. If not equal → hide both again in `board`, set `last_miss = {a,b}`, switch `turn_group`. Clear `pending_flip`. Use `select … for update` on the game row so two members tapping at once can't double-flip. |

Note on misses: the server hides the faces right away, so the client needs them for the 1.5 s reveal. Have `flip_card` **return** the two faces of the miss to the caller, and add `last_miss_faces text[]` to `games` so the other group sees them too. They're already revealed, so nothing leaks.

## App (App.jsx)
- Chat header: **🎴 Challenge** button (hidden while a game is active) → small sheet with stake presets + custom input.
- Invite banner in chat for the opponent: "Sunday Scaries challenged you: loser buys soju 🍶" [Accept] [Nah].
- `Game` panel above the messages while `playing`: a 4×4 grid of cards with a flip animation, a score bar for both groups with faces, and a "Your turn!" / "Their turn" indicator. Taps are disabled when it's not your turn or during the 1.5 s miss reveal.
- Live updates: subscribe to `games` filtered by `ping_id=eq.X`, plus a 3 s polling fallback (same pattern as chat).
- Finished: a confetti-ish result card and a "Rematch" button (`start_game` again).

## Tests (scratchpad scripts, same style as t3/t5)
1. Start → accept → board is all null for both sides; `game_decks` is unreadable by either group or an outsider.
2. Flip out of turn → rejected. Flip a matched index → rejected. The same index twice → rejected.
3. Match keeps the turn and scores; a miss passes the turn and exposes `last_miss_faces`.
4. Play to 4 → `finished`, correct `winner_group`, further flips rejected.
5. Outsider can't read `games` or call any RPC on it.
6. Two concurrent flips from two members of the same group → only one is accepted.

## Rollout (the same safety pattern as tonight)
1. Write and review `006_soju_game.sql` (have Fable review it first, especially RLS and `flip_card`).
2. Build the app on this branch; run `vite build`.
3. Patrick runs 006 in the SQL Editor (it's purely additive: new tables and functions, nothing existing changes, so `main` keeps working).
4. Run the tests above, then two-device play test locally with `npx vite --host`.
5. Only then merge to `main` and deploy with `vercel deploy --prod`.
