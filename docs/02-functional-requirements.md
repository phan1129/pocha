# 2. Functional Requirements

IDs (FR-x) are referenced in the build checklist.

## Onboarding
- **FR-1** The user can start without email/password (anonymous session created automatically).
- **FR-2** The user creates a group: name, size (1–10), short vibe line (≤ 80 chars).
- **FR-3** The group persists on the device; reopening the app resumes the same group.

## Check-in
- **FR-4** The app requests live location and finds the nearest seeded venue within its radius (default 100 m).
- **FR-5** If no venue is in range, or location is denied, the user can pick a venue from a list (fallback).
- **FR-6** After check-in, the group can toggle **Available** on or off.
- **FR-7** The group can check out (leaves the venue and is hidden from others).

## Browse
- **FR-8** The venue screen lists other groups that are **checked in at the same venue AND available**, showing name, size and vibe.
- **FR-9** The list updates live as groups join, leave or toggle availability (no refresh).
- **FR-10** The user's own group is never shown in the list.

## Ping
- **FR-11** The user can ping a listed group with an optional short note (≤ 140 chars).
- **FR-12** A group can't send a second pending ping to the same group.
- **FR-13** The receiving group sees incoming pings live and can **Accept** or **Decline**.
- **FR-14** The sender sees the ping's status update live (pending → accepted/declined).

## Chat
- **FR-15** An accepted ping opens a chat between the two groups.
- **FR-16** Messages appear live for both sides.
- **FR-17** Only the two groups in the match can read or send messages in it.

## Screens
1. **Create group** (FR-1–3)
2. **Check in** (FR-4, FR-5)
3. **Venue** — Available toggle, group list, incoming pings, check out (FR-6–14)
4. **Chat** (FR-15–17)
