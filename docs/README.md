# Pocha — Docs Overview

> Working name. A location-based "hunting pocha" for any bar or restaurant: groups check in at a venue, mark themselves available, and ping other groups there.

Built solo at **Supabase Builder Day × Codex Community NYC** (2026-12-10, 90-minute build, crowd-voted).

| # | Doc | Answers |
|---|-----|---------|
| 1 | [PRD](01-prd.md) | Why, who, what success looks like, scope |
| 2 | [Functional requirements](02-functional-requirements.md) | What the app must do, screen by screen |
| 3 | [Technical requirements](03-technical-requirements.md) | Stack, constraints, non-functional needs |
| 4 | [Architecture](04-architecture.md) | How the pieces fit and data flows |
| 5 | [Data model & API](05-data-model-and-api.md) | Tables, security rules, RPCs, realtime channels |

## One-line pitch
"Hunting pocha, anywhere: see which groups are at your bar right now, and send them a ping."

## Ground rules
- **App-only.** Nothing physical at the venue (no QR codes, no table tablets).
- **Location is the check-in.** Live GPS confirms you're at the venue.
- **Groups, not individuals.** You browse and ping groups.
- **Working beats perfect.** Ship the core loop first; extras only if time remains.
