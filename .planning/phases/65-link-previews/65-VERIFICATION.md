---
phase: 65-link-previews
verified: 2026-12-29T08:45:00Z
status: passed
score: 15/15 must-haves verified
overrides_applied: 0
gaps:
  - truth: "D-11: the invite link and QR code shown inside a recurring room use the room's own /room/<name> link"
    status: partial
    reason: "A room name of exactly 6 letters or digits is taken for a random code, and a room everybody has left stays locked for about 10 minutes"
    artifacts:
      - path: "shared/invitePath.ts"
        issue: "Line 6 decides by the id's shape: room 'sprint' is shared as /join/SPRINT"
      - path: "server/domains/SessionManager.ts"
        issue: "Line 151 refuses a room whose players are all disconnected, until the 10-minute grace period is over"
    missing:
      - "Tell recurring rooms apart by something other than the shape of the id"
      - "Let a room with no connected player be created again, or give the returning host the role back"
      - "Tests for a 6-character room name and for a room everybody has left"
human_verification:
  - test: "After release, paste the home page, a /join link and a /room link into Facebook, Google Chat and iMessage"
    expected: "Each shows its title, description and picture"
    why_human: "Only the real apps draw their cards (planned in 65-04)"
  - test: "Walkthrough stops 1 to 4 in 65-WALKTHROUGH.md"
    expected: "The user accepts all four"
    why_human: "User acceptance (planned in 65-03)"
---

# Phase 65: Link Previews Verification Report

> **Update, 2026-12-29:** findings 1 to 6 are fixed after this report, each code change with a test. A room can be created again once everybody has been gone for two minutes (a lobby with a random code never), rooms are marked with `isRecurringRoom` instead of being recognized by their name, a shared `/game/<ROOM>` address leads to the room page, `/game/<code>.` gets the invite card, all text tags are tested, and the room docs are corrected.
>
> **Closed, 2026-12-29:** the user accepted all four walkthrough stops and the cards work in Messenger, Google Chat and iMessage (`65-APP-CHECK.md`), so SC1 and D-11 are met. The status and score at the top were updated; the report below is as first written.

**Phase Goal:** A shared ScrumMonsters link unfurls with a pretty, informative and engaging image wherever people paste it
**Verified:** 2026-12-29
**Status:** gaps_found (no blocker for SC1 to SC4; the gap is in D-11)
**Re-verification:** No, initial verification

## Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| SC1 | Home link shows title, description, image in the apps | UNCERTAIN (human) | Tags are correct in code; real apps come after release |
| SC2 | `/join/<code>` unfurls as an invitation | VERIFIED in code | No redirect left in `server/routes.ts`; `server/vite.test.ts` gets 200 with the invite title |
| SC3 | Image readable when small, approved by the user | VERIFIED | JPEGs match the approved proofs (mean difference below 3 of 255 per channel) |
| SC4 | No names, tickets or votes; fetching changes nothing | VERIFIED | `getMetaForPath` returns a fixed entry; no lookup and no handler on these paths |
| D-01, D-02 | Heroes against the Deadline Dragon | VERIFIED | `og-main-v2.jpg` viewed |
| D-03, D-04 | Two pictures, invite with the empty spot | VERIFIED | `og-invite-v1.jpg` viewed; no third picture is used |
| D-05, D-06, D-07 | One fixed text for every code | VERIFIED | `server/seoMiddleware.ts:62-73`; the code is only in og:url and canonical, as planned |
| D-08 | Room links get the invite, name not repeated | VERIFIED | Same entry; tested in any letter case |
| D-09 | Approved pictures shipped unchanged | VERIFIED | 1200x630, 290,280 and 245,741 bytes |
| D-10 | New home title in both places | VERIFIED | Server and client copies compared by a test |
| D-11 | Rooms can be joined and are shared by their own link | PARTIAL | Works for names such as `daily-standup`; see findings 1 and 2 |

SC1 to SC4 and D-01 to D-11 are counted one by one: 13 of 15 verified, SC1 waits for a human, D-11 is partial.

## Findings

1. **Should fix: `server/domains/SessionManager.ts:151`.** Ann hosts `/room/daily-standup`, closes her tab, and comes back by her bookmark. "Create" answers "This room is already open". "Join Existing" makes her "Ann (2)" without the host role. The room is free, or she becomes host, only after the 10-minute grace period plus a sweep of up to 30 seconds. Leaving with the leave button frees it at once. Reproduced against `SessionManager` at 0, 9.9 and 10.1 minutes.
2. **Should fix: `shared/invitePath.ts:6`.** In room `sprint` (or `retros`, `review`), the copied link and QR code are `/join/SPRINT`. It works while the room is open. The next day it ends in "Lobby not found" on `/play`, while `/room/sprint` would work. The tests only use names that cannot match a code.
3. **Minor: `client/src/pages/GamePage.tsx:216` with `client/src/pages/MenuPage.tsx:31`.** Someone in a room shares the address bar, `/game/DAILY-STANDUP`. A visitor without a saved name goes to `/play?join=DAILY-STANDUP`, which accepts only 6-character codes, so they see the main menu without a hint. This was so before the phase.
4. **Minor: `server/vite.ts:104`.** `/game/ABC123.` (address bar link plus a period) still answers a plain 404 without a card; only /join and /room are let through. This was so before the phase.
5. **Minor: `server/seoMiddleware.test.ts`.** No test checks `og:description`, `twitter:title`, `twitter:description` or `twitter:image`. If `og:description` were empty, every test would still pass.
6. **Minor: `docs/features/RECURRING_ROOMS.md`.** Says a room closes 15 minutes after the host disconnects (it is 10), and "Code References" still names the deleted route handler.

## Checked, no problem found

- Script injection and `$&` patterns in the path; `SITE_URL` always comes first, so no foreign address
- Stored tokens and last-lobby data: clients already compare in capitals, and lobbies do not survive a deploy
- The replace navigations keep their targets and cause no loop; Back leaves (unit test)
- `/join` and `/room` without a trailing part get the home card and land on the home page, as before

## Checks run

| Check | Result |
|---|---|
| `npx vitest run` on the changed areas | 11 files, 224 tests pass |
| `npm run check`, `npm run lint:names` | pass |
| Browser tests | not run here, by instruction; read only |

## Requirements Coverage

SC1: needs human. SC2, SC3, SC4: satisfied in code.

## Anti-Patterns Found

None in the code read: no debt markers or stubs in the diff.

---

_Verifier: Claude (gsd-verifier)_
