# 5. Data Model & API Design

## Tables

### `venues` (seeded, read-only to clients)
| column | type | notes |
|---|---|---|
| id | uuid PK | |
| name | text | e.g. "Soju House", "Blender Space" |
| lat, lng | double precision | venue center |
| radius_m | int | default 100 |

### `groups`
| column | type | notes |
|---|---|---|
| id | uuid PK | |
| owner_id | uuid → auth.users | one group per anonymous user |
| name | text | |
| size | int | 1–10 |
| vibe | text | ≤ 80 chars |
| venue_id | uuid → venues, nullable | null = not checked in |
| is_available | bool | default false |
| checked_in_at | timestamptz | |
| created_at | timestamptz | |

### `pings`
| column | type | notes |
|---|---|---|
| id | uuid PK | |
| from_group, to_group | uuid → groups | |
| venue_id | uuid → venues | where it happened |
| note | text | ≤ 140 chars, optional |
| status | text | `pending` · `accepted` · `declined` |
| created_at | timestamptz | |
| | | unique pending pair (from_group, to_group) |

### `messages`
| column | type | notes |
|---|---|---|
| id | uuid PK | |
| ping_id | uuid → pings | the accepted match |
| sender_group | uuid → groups | |
| body | text | |
| created_at | timestamptz | |

## Row Level Security (summary)
| table | read | write |
|---|---|---|
| venues | everyone | none (seeded) |
| groups | groups at a venue (for browsing) + your own | insert/update only your own (`owner_id = auth.uid()`) |
| pings | only if you own `from_group` or `to_group` | insert only from your own group; status changes only via `respond_ping` |
| messages | only participants of an accepted ping | insert only as your own group, only into an accepted ping |

## API (supabase-js)

| Action | Call | FR |
|---|---|---|
| Start session | `auth.signInAnonymously()` | FR-1 |
| Create group | `from('groups').insert({ name, size, vibe })` | FR-2 |
| Get my group | `from('groups').select().eq('owner_id', uid).single()` | FR-3 |
| Check in by GPS | `rpc('check_in', { lat, lng })` → venue or null | FR-4 |
| List venues (fallback) | `from('venues').select()` | FR-5 |
| Check in manually | `from('groups').update({ venue_id, checked_in_at })` | FR-5 |
| Toggle available | `from('groups').update({ is_available })` | FR-6 |
| Check out | `from('groups').update({ venue_id: null, is_available: false })` | FR-7 |
| List groups here | `from('groups').select().eq('venue_id', v).eq('is_available', true).neq('id', me)` | FR-8, FR-10 |
| Send ping | `from('pings').insert({ from_group, to_group, venue_id, note })` | FR-11, FR-12 |
| Respond | `rpc('respond_ping', { ping_id, accept })` | FR-13 |
| Send message | `from('messages').insert({ ping_id, sender_group, body })` | FR-16 |
| Load chat | `from('messages').select().eq('ping_id', p).order('created_at')` | FR-15 |

## RPC functions (Postgres)
- **`check_in(lat, lng) → venues`** — Haversine distance to every venue; picks the nearest within `radius_m`; updates the caller's group; returns the venue or null. Coordinates aren't stored (NFR-5).
- **`respond_ping(ping_id, accept) → pings`** — Checks the caller owns `to_group` and the ping is pending; sets `accepted` or `declined`.

## Realtime subscriptions
| Screen | Table | Filter | Purpose |
|---|---|---|---|
| Venue | `groups` | `venue_id=eq.{venue}` | live list (FR-9) |
| Venue | `pings` | `to_group=eq.{me}` | incoming pings (FR-13) |
| Venue | `pings` | `from_group=eq.{me}` | sent ping status (FR-14) |
| Chat | `messages` | `ping_id=eq.{ping}` | live chat (FR-16) |
