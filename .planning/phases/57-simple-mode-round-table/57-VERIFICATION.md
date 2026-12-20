---
phase: 57-simple-mode-round-table
verified: 2026-12-20T19:25:00Z
status: passed
score: 5/5 roadmap success criteria verified (132/132 plan must-have truths: 96 original incl. the 2 re-checked, plus 36 gap-closure)
overrides_applied: 0
re_verification:
  previous_status: gaps_found
  previous_score: 4/5 roadmap success criteria (94/96 plan truths)
  gaps_closed:
    - "SC-5 / SIMPLE-11: the table is usable on a phone in portrait and landscape with 8+ players (8, 16 and 32 voters plus a spectator at six sizes, no overlap, no sideways scroll, 44 px targets, host bar clear)"
    - "57-02 truth: no two seats overlap for 0..63 seats per team (now a drawn-box test, not a centre-distance test)"
    - "57-12 truth 1: 8 AND 32 voters overlap-free at every size (e2e gate removed)"
    - "Previous human item: address-bar scroll on a real phone (walkthrough 57-19 Stop 2 passed)"
  gaps_remaining: []
  regressions: []
human_verification_resolved:
  - test: "Full-name popover on a real phone (cc437967)"
    result: "Passed. The user tapped nameplates and avatars on their phone over the ngrok tunnel on 2026-12-20 and confirmed it works"
  - test: "Re-run e2e/simple-table.spec.ts at HEAD"
    result: "Passed. 25/25 at 24f5e229 (one worker, chromium, BASE_URL=http://localhost:5002, 6.5 min), including the 18 layout cases and the axe scan"
---

# Phase 57: Simple Mode Round Table Verification Report

**Phase Goal:** Simple-mode players estimate around a round tavern table with face-down cards that flip on reveal
**Verified:** 2026-12-20T19:25:00Z (HEAD 24f5e229; the only commit after cc437967 is docs)
**Status:** passed (both human items resolved 2026-12-20)
**Re-verification:** Yes, after gap closure (plans 57-13 to 57-19 plus follow-up cc437967)

The one gap from the first verification is closed in the code, not only in the summaries. The seat geometry was rebuilt: phone seats sit in one column per side, and wide-layout stools sit in rows below the oval, never above it or past the gutter. The unit test now models each seat's drawn boxes (avatar, name row, card, host actions button) for 32 seats per team at eight box sizes. `SimpleTable` sizes its box from the same extent helper the test uses. The e2e `voters === 8` gate is gone, so the overlap and revealed checks run for 8, 16 (long names) and 32 voters at all six sizes. REQUIREMENTS.md now marks SIMPLE-11 Complete. The review warnings WR-01, 02, 03, 04, 06 and 07 are fixed in code. WR-05 and IN-01..06 stay deferred, as agreed.

Two human items came from the post-walkthrough commit cc437967 (tap a seat for the full name). Both were resolved on 2026-12-20: the user confirmed the popover on their phone, and the full Simple table e2e passed 25/25 at HEAD 24f5e229.

## Goal Achievement

### Observable Truths (roadmap success criteria)

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | Players sit at fixed server-assigned seats that survive reconnects and do not shift when others join or leave; spectators have a place with no combat role | VERIFIED (regression check) | Unchanged since the first verification: `SessionManager.assignSeat` (lowest free index per team; never list order) on join, on stale rejoin and in `applyTeamChange`. `getSeatPosition` is still a pure function of (seatIndex, team, layout, compact) (tableGeometry.ts:148-157). New this round: `getTableExtentPct` grows the box from occupied seat indices, and the coordinate group keeps `height: 100/scale %`, so a join that grows the box never moves a seat. SimpleTable.test.tsx covers this when the box grows and when the phone oval grows from 4 to 5 per team. The e2e "seats are stable…" test passed in 57-18 (25/25). `SessionManager.seats.test.ts` passed in this run. The empty oval after seat churn is deferred by design (seats never compact, D-02/D-35), and it does not break this criterion. |
| 2 | A face-down card appears at a player's seat once they vote, and no client receives vote values before the reveal, reconnect snapshots included | VERIFIED (regression check) | `voteSecrecy.contract.test.ts` passed in this run. 620dac68 (before the gap work) redacts `battle_started`. The gap plans add no emit that carries `currentScore`: the 57-14 handlers only reschedule the recheck and emit `reveal_countdown {remainingMs: null}`. `SeatCard` still renders the label only when revealed, and `SimpleTable` derives `hidden` from `hasSubmittedScore` (SimpleTable.tsx:256-262). SimpleHand reads only its own `currentScore`, and only in discussion (SimpleHand.tsx:51-54, 119). |
| 3 | On reveal the cards flip and the table shows the vote spread and the consensus or nearest card | VERIFIED (regression check) | SeatCard flip and stagger are unchanged (`getFlipDelayMs`). A revealed break card now renders `BreakGlyph` (SeatCard.tsx:105). `TeamHalfResult` gets every team vote (SimpleTable.tsx:280-288). The e2e revealed-state assertions (no `data-state="hidden"` left, the "☕ N want(s) a break" line) now run for all 18 layout cases. Walkthrough 57-19 Stops 4 and 5 showed the 32-voter revealed table, the per-team results and the ☕ card. |
| 4 | Players can change a vote before reveal, play '?' and break cards, re-vote and move to the next ticket; the host can enable the voting timer and auto-reveal | VERIFIED | Earlier evidence still holds, and the robustness edges are now fixed. WR-04: SimpleHand follows the server (`pendingFirst`/`pendingDisc`, `VOTE_CONFIRM_TIMEOUT_MS` = 3000, and a true-to-false `ownHasSubmitted` in battle resets the hand; SimpleHand.tsx:59-112). WR-01: `beginRound` calls `rearmGraceRechecks` (EstimationManager.ts:261, 1029-1039). WR-02: `scheduleCompletionRecheck` cancels a dead countdown (lines 985-987), and the new `handlePlayerJoined`/`handlePlayerConnectionChanged` are wired on the bus in domains/index.ts:334-341. WR-03: `ESTIMATION_SETTINGS_LOCKED` blocks an autoReveal change outside the lobby phase (SessionManager.ts:997-1002). EstimationManager, SessionManager.estimationSettings and SimpleHand tests passed in this run. The e2e manual reveal, auto-reveal, break with re-vote and timer expiry tests passed in 57-18. |
| 5 | The table is usable on a phone in portrait and landscape with 8+ players, 44px tap targets and reduced motion respected | VERIFIED (gap closed) | **Geometry:** portrait puts every index in one column per side, at x = 4/96 and y = 15 + 14i. Wide stools sit in rows below the oval (startY 117/122) at x 3/18/33 (compact 5/29), never at y < 0 (tableGeometry.ts:109-131). **Model test:** the "drawn seat boxes" suite builds 32 seats per team on both teams for 8 box sizes: 320x640, 375x667, 640x900, 608x360, 667x375, 768x1024, 1024x768 and 1280x800. It asserts: no solid-part overlap, no card over its own name, no actions-button collisions, nothing past the side margins, nothing above `TABLE_TOP_CLEARANCE_PX`, nothing over the centre text, and nothing past `getTableExtentPct` for every count from 1 to 32 (tableGeometry.test.ts:206-293). It passed in this run. **Wiring:** `SimpleTable` takes `aspectRatio`, `maxHeight: calc(60svh * scale)`, the oval height and the label/centre margins from `getTableExtentPct` and `TABLE_TOP_CLEARANCE_PX` (SimpleTable.tsx:161-170, 196-240). The old downward-only `extraPct` is gone. **Real DOM:** e2e/simple-table.spec.ts:118-182 runs for `[8, 16, 32]` voters plus "Watcher" (the helper's `botSpecs(voters, true, …)`, so 32 voters means 33 players) at six sizes. It has no gate (the old `checked` variable is gone). It checks `seatOverlaps` in the voting and revealed states, no sideways scroll, hand cards and host-bar buttons ≥ 43.5 px, and that the bar does not cover the hand. 57-18 recorded 18/18 and the full spec at 25/25 with one worker (c8b08db3). **Real phone:** walkthrough 57-19 passed all 5 stops: portrait with 4 per team, address-bar scroll (60svh holds), 16 long-named voters upright and sideways, 1280 px with 32 voters revealed, and the ☕ glyph and wording. **Reduced motion:** `useReducedMotion` in SeatCard, SimpleHand, SimpleHostBar, SimpleScreen and TeamHalfResult, plus the `prefers-reduced-motion` rule in table.css:22. **Design deviation:** stool rows below the oval replace D-04/D-34's "outer ring of stools". The user accepted this on the phone at Stop 3. |

**Score:** 5/5 roadmap truths verified.

### Plan must-haves

| Plan | Truths | Status | Notes |
|------|--------|--------|-------|
| 57-01 .. 57-12 | 96 | 96 VERIFIED | The two earlier failures are now verified. 57-02 "no two seats overlap" is backed by the drawn-box suite. 57-12 truth 1 ("8 AND 32 voters, overlap-free") is backed by the ungated e2e matrix. The other 94 got a regression check: the targeted tests pass and `npm run check` is clean. |
| 57-13 seat geometry | 5 | 5 VERIFIED | Drawn-box suite at 32 per team. Developers on the left, QA on the right; rim seats 0..5, stools 6+ (`ring` field). Positions stay pure. Deviation: compact 608x360 passes with zero clearance (0.5 px tolerance), and that size is not in the e2e matrix (Info). |
| 57-14 reveal timing | 5 | 5 VERIFIED | WR-01/02/03 in code, as described under SC-4. Battle behaviour is unchanged: `handlePlayerJoined` only reschedules a recheck, and the recheck returns unless the lobby is in `battle` with a round state, under the rules dispatch. |
| 57-15 hand reconciliation | 7 | 7 VERIFIED | Pending and timeout state, D-31 reset, joined-late note, `BreakGlyph` with `aria-hidden`. The card keeps its "Need a break" aria-label. |
| 57-16 table sizing | 5 | 5 VERIFIED | `getTableExtentPct` gives an oval of 15 + 14·3 + 15 = 72% (≤ 75%) with 4 per team. `60svh` is used, with no `dvh` in the file. Seats are `pointer-events-auto` over a `pointer-events-none` group. |
| 57-17 polish | 4 | 4 VERIFIED | Revealed `BreakGlyph` (SeatCard.tsx:105). Bench nameplates are `max-w-[120px]`. Auto-advance wording is mode-gated (LobbySettingsDialog.tsx:237). `useQuietConnectedPill` is mounted in SimpleScreen.tsx:60, with a `html[data-connection-pill="quiet"] [data-connection-state="connected"]` rule (retro.css:717). |
| 57-18 e2e proof | 5 | 5 VERIFIED | Matrix `[8, 16, 32]` with no gate. 16-voter cases use long names. Bots resolve on their own `session:team_changed`, so the 150 ms sleep is gone (helpers/simple-table.ts:94-111). The 25/25 run is recorded. SIMPLE-11 is Complete. |
| 57-19 phone walkthrough | 5 | 5 VERIFIED | 57-WALKTHROUGH.md "Gap closure walkthrough" table: 5 stops, each with a user verdict, all passed. |

**Plan truths:** 132/132.

### Required Artifacts

| Artifact | Status | Details |
|----------|--------|---------|
| `client/src/components/game/simple/table/tableGeometry.ts` (280 lines) | VERIFIED | Stool rows below the oval, `SEAT_METRICS`, `getSeatRects`, `getTableExtentPct`, `TABLE_TOP_CLEARANCE_PX`. Imported by SimpleTable and TableSeat. |
| `client/src/components/game/simple/table/tableGeometry.test.ts` | VERIFIED | Drawn-box suite at 32 per team across 8 sizes, and the extent check for 1..32 |
| `client/src/components/game/simple/table/SimpleTable.tsx` | VERIFIED | Box, oval and clearance come from the geometry helpers. The old `extraPct` is gone. |
| `client/src/components/game/simple/table/TableSeat.tsx` | VERIFIED | Reads `SEAT_METRICS`. Actions button at the avatar side (portrait/compact) or the row end (wide). |
| `client/src/components/game/simple/table/PlayerNameplate.tsx` | VERIFIED (new behaviour needs a human check) | cc437967: the nameplate is a `<button>` PopoverTrigger, and the full name shows in `PopoverContent`. Wired from TableSeat (controlled `open`) and SpectatorBench. |
| `client/src/components/game/simple/SimpleHand.tsx`, `BreakGlyph.tsx` | VERIFIED | WR-04 reconciliation; glyph used in the hand and on the seat card |
| `server/domains/EstimationManager.ts`, `SessionManager.ts`, `index.ts` | VERIFIED | WR-01/02/03, with the bus handlers registered and unregistered (`bus.off`) |
| `client/src/components/ui/ConnectionIndicator.tsx`, `client/src/lib/hooks/usePillBar.ts`, `client/src/styles/retro.css` | VERIFIED | Quiet connected pill on the Simple screen only |
| `e2e/simple-table.spec.ts`, `e2e/helpers/simple-table.ts` | VERIFIED | No gate; event-driven bot readiness |

### Key Link Verification

| From | To | Via | Status |
|------|----|-----|--------|
| SimpleTable | getSeatPosition / getTableExtentPct / TABLE_TOP_CLEARANCE_PX | seat placement and box sizing (SimpleTable.tsx:107, 163-170, 205, 214) | WIRED |
| TableSeat | SEAT_METRICS / getSeatSize | avatar, card offsets, actions placement | WIRED |
| tableGeometry.test.ts | getSeatRects mirrors TableSeat | same `SEAT_METRICS` constants | WIRED. The model is cross-checked by the real-DOM `seatOverlaps` in the e2e. |
| domains/index.ts | EstimationManager.handlePlayerJoined / handlePlayerConnectionChanged | `bus.on('session:player_joined' / 'session:player_connection_changed')` | WIRED |
| EstimationManager.beginRound | rearmGraceRechecks | line 261 | WIRED |
| SessionManager.updateEstimationSettings | ESTIMATION_SETTINGS_LOCKED | autoReveal change outside the lobby phase | WIRED |
| SimpleHand | selectOwnHasSubmitted / own currentScore | reconciliation effects | WIRED |
| SeatCard / SimpleHand | BreakGlyph | break label | WIRED |
| SimpleScreen | useQuietConnectedPill → html attribute → retro.css | hide the connected pill | WIRED |
| TableSeat avatar onClick | PlayerNameplate `open` | `setNameOpen(true)` | WIRED |

### Data-Flow Trace (Level 4)

| Artifact | Data Variable | Source | Produces Real Data | Status |
|----------|---------------|--------|--------------------|--------|
| SimpleTable | `players[].seatIndex/hasSubmittedScore/currentScore`, extent | Zustand `currentLobby` fed by session and estimation events; extent from seated indices | Yes | FLOWING |
| SimpleHand | `ownHasSubmitted`, `ownScore`, `pendingFirst/Disc` | store selectors plus server echoes (`estimation:vote_cast`, `discussion_vote_updated`) | Yes | FLOWING |
| SimpleHostBar | countdown | `estimation:reveal_countdown`, now also `{remainingMs: null}` on cancel | Yes | FLOWING |
| PlayerNameplate | `name`, `isOffline` | props from SimpleTable / SpectatorBench | Yes | FLOWING |

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| Phase unit and contract tests | `npx vitest run client/src/components/game/simple server/domains/EstimationManager.test.ts server/domains/SessionManager.estimationSettings.test.ts server/domains/SessionManager.seats.test.ts server/voteSecrecy.contract.test.ts client/src/components/ui/ConnectionIndicator.test.tsx client/src/components/game/LobbySettingsDialog.test.tsx` | 16 files, 435 passed, 3 skipped | PASS |
| Type check | `npm run check` | tsc exit 0 | PASS |
| Retired-name lint | `npm run lint:names` | exit 0 | PASS |
| ESLint on phase files | `npx eslint client/src/components/game/simple e2e/simple-table.spec.ts e2e/helpers/simple-table.ts server/domains/EstimationManager.ts server/domains/SessionManager.ts` | 0 errors, 29 warnings (unused vars in tests, plus `missingPicks` at EstimationManager.ts:42) | PASS |
| Full unit suite | not re-run | Recorded 2797 passing on cc437967. HEAD 24f5e229 changes only `.planning/` docs | PASS (recorded) |
| e2e layout matrix and full Simple spec | not run (instructions) | Recorded 18/18 and 25/25 at c8b08db3 (57-18). Not re-run after cc437967 | SKIP, see human item 2 |

### Probe Execution

Not applicable. No probes are declared, and this is not a migration or tooling phase.

### Requirements Coverage

| Requirement | Source Plans | Description | Status | Evidence |
|-------------|--------------|-------------|--------|----------|
| SIMPLE-03 | 02, 03, 04, 06, 07, 10, 12, 13, 16 | Round table, server-assigned seats that survive reconnects and don't shift | SATISFIED | SC-1 |
| SIMPLE-04 | 01, 07, 09, 12, 14 | Face-down at seat; no values before reveal | SATISFIED | SC-2, contract test |
| SIMPLE-05 | 02, 07, 10, 11, 12, 17 | Flip on reveal; spread and consensus or nearest | SATISFIED | SC-3 |
| SIMPLE-06 | 03, 08, 09, 11, 12, 15 | Change vote, '?' and break, re-vote, next ticket | SATISFIED | SC-4; WR-04 fixed |
| SIMPLE-07 | 04, 07, 10, 11, 12, 17 | Spectators have a place, no combat role | SATISFIED | Watching bench, full names, no seat, no hand |
| SIMPLE-09 | 05, 06, 12 | Host can turn on the voting timer | SATISFIED | SC-4 |
| SIMPLE-10 | 03, 05, 06, 11, 12, 14 | Auto-reveal once everyone has voted, off by default | SATISFIED | SC-4; WR-01/02/03 fixed |
| SIMPLE-11 | 02, 07, 08, 10, 11, 12, 13, 16, 17, 18, 19 | Phones portrait and landscape, 8+ players, 44 px, reduced motion | SATISFIED | SC-5; REQUIREMENTS.md:44 and :156 now Complete, consistent with the code |

REQUIREMENTS.md maps no other IDs to Phase 57, so none are orphaned.

### Review Findings Status (57-REVIEW.md)

| ID | Status | Evidence |
|----|--------|----------|
| WR-01 | Fixed | `rearmGraceRechecks` at round start (EstimationManager.ts:261, 1029) |
| WR-02 | Fixed | Dead countdown cancelled in `scheduleCompletionRecheck` (985-987); join and reconnect handlers wired |
| WR-03 | Fixed | `ESTIMATION_SETTINGS_LOCKED` (SessionManager.ts:997-1002) |
| WR-04 | Fixed | SimpleHand reconciliation (SimpleHand.tsx:59-112) |
| WR-05 | Deferred (agreed) | `useRevealCountdown` clock skew on reload mid-countdown |
| WR-06 | Fixed | Geometry rework plus extent-based box (SC-5) |
| WR-07 | Fixed | Bots resolve on `session:team_changed` (helpers/simple-table.ts:94-111) |
| IN-01..IN-06 | Deferred (agreed) | Not goal-affecting |

57-SECURITY.md: 43/43 threats closed. The gap plans add no new wire paths that carry votes.

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
|------|------|---------|----------|--------|
| (28 code files changed since da40da0f) | - | TBD/FIXME/XXX/TODO/HACK/placeholder | none found | - |
| client/src/components/game/simple/table/PlayerNameplate.tsx | 30-41 | The new full-name `<button>` is about 18 px tall (`text-xs leading-tight`, 1 px border); the UI-SPEC says "every tappable control is at least 44 x 44px" | Warning (accepted) | It's a secondary disclosure, and the avatar above it opens the same popover, so the combined hit column is about 46 px tall in portrait. It's still under 44 px wide for short names on a 28 px portrait avatar. The core controls (hand cards, host bar, host actions button) keep 44 px. Accepted: widening the button's hit area would overlap the host actions button and the next stool row in tight layouts; the user confirmed tapping works on a phone. |
| client/src/components/game/simple/table/PlayerNameplate.tsx | 33 | `aria-label="Show full name: {name}"` replaces the button's content, so the RoleBadge's "Host"/"Co-host" label is no longer in the nameplate's accessible name | Info | SrVoterList still lists the voters; the role is just not read out on the nameplate |
| client/src/components/game/simple/table/TableSeat.tsx | 105 | `onClick` on a non-interactive `<span>` (avatar) with no key handler | Info | Mouse and touch convenience only; the nameplate button is the keyboard path |
| e2e/simple-table.spec.ts | - | Not re-run since cc437967 changed the seat DOM (button plus Radix trigger attributes inside the axe-scanned screen) | Resolved | Re-run at 24f5e229: 25/25 passed, axe included |
| client/src/components/game/simple/table/tableGeometry.test.ts | 23, 299-305 | Unused `BOX`; the "never moves a seat" test compares two identical calls (trivially true) | Info | Real stability coverage is in SimpleTable.test.tsx and the e2e |
| tableGeometry (compact 608x360) | - | Passes the model at zero clearance; not in the e2e matrix | Info | 57-13 deviation 3; worth adding if it ever regresses |
| 57-WALKTHROUGH.md / 57-19-SUMMARY.md | - | Say "the player cap is 32, counting spectators", but the server has no player-count check (`LobbyFullError` is defined and never thrown), and the e2e joins 32 voters plus Watcher | Info (corrected) | Wording fixed: the lobby screen shows "Players: N / 32"; Watcher was left out to match it, the server does not enforce it |

### Human Verification

Both items are resolved (2026-12-20):

1. **Full-name popover on a real phone (cc437967):** the user tapped nameplates and avatars on their phone and confirmed it works.
2. **Simple table e2e at HEAD:** `BASE_URL=http://localhost:5002 npx playwright test e2e/simple-table.spec.ts --project=chromium --workers=1` passed 25/25 at 24f5e229 in 6.5 min, including the 18 layout cases and the axe scan.

### Gaps Summary

No gaps remain. The SIMPLE-11 root cause (stool rings above the box, and a box that only grew downward) is gone from the code. Stools are rows below the oval, and the box, oval and top clearance come from the same helper that the drawn-box unit test checks. The e2e that used to hide the failure now runs ungated at 8, 16 and 32 voters on six sizes; it is recorded green, and a real-phone walkthrough confirmed it. The fixes for review warnings WR-01, 02, 03, 04, 06 and 07 are in code and tested.

The follow-up commit cc437967 was checked on a real phone and through the full e2e spec at HEAD, so the status is `passed`.

Deferred, as agreed and not counted: empty oval after seat churn, Simple end-screen "Victory!" wording, average vote speed, mode-switch toast, Settings Escape/translucency, sticky host bar, WR-05, IN-01..IN-06.

---

_Verified: 2026-12-20T19:25:00Z_
_Verifier: Claude (gsd-verifier)_
