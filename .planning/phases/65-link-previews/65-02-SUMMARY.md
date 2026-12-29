---
phase: 65-link-previews
plan: 02
completed: 2026-12-29
requirements-completed: [SC2, SC4]
---

# Phase 65 Plan 02: Links, Back and recurring rooms

`/join` and `/room` answer 200 with the invite card. The browser forwards people to the same places as before, and Back leaves the app.

**Browser tests** (`e2e/link-previews.spec.ts`): 19 pass in Chromium. In Firefox one run lost a test to `NS_ERROR_OUT_OF_MEMORY` on its first page load; the test then passed 5 of 5. The production build run is done in Chromium. `lobby.spec.ts` and `simple-throw.spec.ts` still pass.

**Proved by undoing them:** `redirect()` in the join loader, a missing `replace` in GamePage, and rooms saved in lower case each make the spec fail.

**Recurring rooms (D-11), found while building:**
- Rooms were saved in lower case and looked up in capitals, so nobody could enter one.
- "Create Room" replaced a room with people in it. It is refused now, and allowed again once everybody has been gone for two minutes, so a dropped connection costs nobody their room. A lobby with a random code is never replaced.
- `Lobby.isRecurringRoom` decides which link is shared, because a name such as `sprint` looks like a code.

**Also changed:** `/game/<code>.` gets the card instead of a 404, and `/game/<ROOM>` sends a visitor without a name to the room page.
