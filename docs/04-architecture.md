# 4. Architecture

## Overview
No custom backend server. The React app talks directly to Supabase; Postgres functions hold the logic that must be trusted (check-in, accepting pings), and Row Level Security enforces who can see and change what.

```
 Phone browser (React, Vercel)
   │
   │  supabase-js
   ├──► Auth ............ anonymous session (one per device = one group owner)
   ├──► REST / RPC ...... create group, check_in(lat,lng), ping, respond, send message
   └──◄ Realtime ........ live changes on groups, pings, messages
                │
        Supabase Postgres
        venues · groups · pings · messages   (+ RLS policies, RPC functions)
```

## Key flows

### Check in
1. Browser gets coordinates from the Geolocation API.
2. App calls `rpc('check_in', { lat, lng })`.
3. Postgres computes the distance to each venue and picks the nearest one within its radius.
4. It sets the group's `venue_id` and `checked_in_at`, and returns the venue (or nothing → fallback picker).

### Live venue list
1. The venue screen loads `groups where venue_id = X and is_available`.
2. It subscribes to Realtime changes on `groups` filtered by `venue_id = X`.
3. Inserts, updates and check-outs change the list in place.

### Ping → chat
1. Sender inserts a row in `pings` (status `pending`).
2. Receiver's subscription on `pings` (filtered by `to_group = me`) shows it immediately.
3. Receiver calls `rpc('respond_ping', { ping_id, accept })`.
4. Sender's subscription on `pings` (filtered by `from_group = me`) sees the status change.
5. If accepted, both open the chat; messages stream via Realtime on `messages` filtered by `ping_id`.

## Why this shape
- **No server to deploy**, which suits a 90-minute build.
- **Trusted logic in Postgres** (distance check, accept) so a modified client can't bypass it.
- **Realtime from table changes** means every live feature uses the same mechanism.
