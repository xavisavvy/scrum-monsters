---
phase: 58-throwing
verified: 2026-12-24T00:00:00Z
status: passed
human_verification_result: "2 passed, 1 skipped by the user (58-HUMAN-UAT.md, 2026-12-24)"
score: 6/6 roadmap success criteria verified (83/84 plan must-have truths: 80 verified, 3 overridden, 1 uncertain)
overrides_applied: 3
overrides:
  - must_have: "On a production client bundle slowed 4 times, a table where everyone throws keeps its slowest-5% frame rate within 10% of the same table with nobody throwing, at 12 and 32 players"
    reason: "Missed in 3 of 4 set-ups even at halved splat caps (86.4%, 41.4%, 64.4%; 12 players on Low passed at 91.7%). The user saw the numbers and chose 'Accept it'"
    accepted_by: "user"
    accepted_at: "2026-12-24T00:00:00Z"
  - must_have: "The user has thrown items on a real phone, upright and sideways, at a table with at least 8 players"
    reason: "An Android phone joined at Stop 7 and showed no flights (Low quality). No phone was connected at Stop 8. The user answered 'Looks good'. No record says an item was thrown from the phone"
    accepted_by: "user"
    accepted_at: "2026-12-24T00:00:00Z"
  - must_have: "D-28: all four original files still exist byte for byte under the other class's name"
    reason: "True after 58-02, no longer true for the rogue's two files: at walkthrough Stop 1 the user asked to change the rogue ('Use the new rogue', de202f31). The originals remain in git history"
    accepted_by: "user"
    accepted_at: "2026-12-24T00:00:00Z"
human_verification:
  - test: "Play the game with sound on and listen to a throw land (on the dev server, move the volume slider first: every page load there starts muted)"
    expected: "One soft splat on a hit, none for a miss or block, following volume and mute"
    why_human: "58-09 records that the user did not say whether they had played the sound and defers it to the 58-16 walkthrough. The walkthrough never mentions sound"
  - test: "On a real phone, pick Full animations, then tap a seat and throw, upright and sideways, at 8 or more players"
    expected: "The menu opens on screen, four buttons are tappable, the item arcs and splats, nothing covers a card or name, no sideways scroll, no bad stutter"
    why_human: "Flights and sideways touch were never tried on real hardware. The speed decision's condition ('if a real phone stutters') could not be tested"
  - test: "Look at the new rogue in Battle mode"
    expected: "The hooded rogue looks right in battle"
    why_human: "58-16-SUMMARY records that the new art was not looked at in Battle, which uses the same files"
---

# Phase 58: Throwing Verification Report

**Phase Goal:** Players at the table can throw items at each other for fun, safely and without gameplay effect
**Verified:** 2026-12-24 (HEAD fe7da7ed, local `main`, not pushed)
**Status:** passed (human_needed at first; the user approved the sound and the rogue, and skipped the real-phone test, 2026-12-24)
**Re-verification:** No, initial verification

The goal is achieved in the code. The server is the only judge of a throw, the client path is wired end to end, and nothing in it touches XP, damage or saved state. I found no code gap. What remains needs a person: the splat sound has no record of being heard, and flights and sideways touch have not been tried on a real phone.

## Goal Achievement

### Observable Truths (roadmap success criteria)

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | A voted player throws at a voted player; it arcs and leaves a splat that fades | VERIFIED (Medium and High quality; see note) | `ThrowPicker.tsx` emits `throw_item` (in the seat popover via `TableSeat.tsx` and `PlayerNameplate` `actions`). `websocket.ts` `on('throw_item')` calls `handleThrowItem`, then `ThrowManager.attempt`, which emits `simple:item_thrown`; `ClientEventEmitter` `emitTransient` sends it to the lobby. `eventHandlers.ts` hands it to `throwStore.receiveThrown`; `ThrowLayer` (mounted last in `SimpleTable`) flies it for 650 ms, portals a `Splat` into the avatar box, and the store removes it after 3000 + 1000 ms. Note: on Low quality, and with reduced motion, there is no arc (D-15, D-26). Auto puts nearly every Android phone on Low; the user said "Keep it as is". |
| 2 | Refused during countdown and reveal, at yourself, at players still voting; spectators can throw | VERIFIED | `ThrowManager.isEligible` and `isWindowOpen`: Simple only, throwing on, `battle` without `revealCountdown`, or `discussion` 1500 ms after the reveal; not self; thrower voted or spectator; target seated, voted and online. A discussion vote sets `hasSubmittedScore` on the server (`updateDiscussionVote`), so client and server agree. The picker greys out with a reason (`throwEligibility.ts`). Bench sprites carry `data-throw-anchor`; bench names offer no items. |
| 3 | Rate-limited; no XP or damage | VERIFIED | 2000 ms client cooldown, 1800 ms server cooldown, 5 hits per target per 10 s, lobby bucket of 16 at 8/s, per-socket `createThrowLimiter`. `simple:item_thrown` has one listener, the client bridge; `ThrowManager` calls no XP, combat or storage code. |
| 4 | Personal opt-out; host can turn throwing off in Simple | VERIFIED | `SettingsPopover` switch saves `throwPrefs` and emits `set_throw_preference`; `useWebSocket` re-sends it on every `lobby_sync`. Opt-outs live only in `ThrowManager`; an opted-out target and a full one share one branch and one reason-free miss, sent to the thrower's socket only. Host: checkbox in `LobbySettingsDialog` and `ThrowSwitch` in the host bar, through `update_estimation_settings` (permission `lobby_settings`, allowed mid-game) and `session:settings_updated`. The server refuses throws when `throwingEnabled === false`. |
| 5 | Session summary shows who was thrown at most, that session only | VERIFIED | `ThrowManager.getTitle` (hits summed by name, ties share), reset in `gameState.startBattle`; sent with `stats:session_summary` (and on replay), stored by `setSessionSummaries`, drawn by `ThrowTitleCard` on both Simple end screens. No per-player hit counts are sent. |
| 6 | A player with enough voted tickets sometimes blocks with a class move, no splat, no effect | VERIFIED | `rollBlock`: 3 distinct voted tickets or Expert/Master, chance 0.25 / 0.30 / 0.35. A block is not counted toward the limit or title. `ThrowLayer` draws `ClassMoveFx` through `resolveMove`; `CLASS_MOVES` is a full `Record<AvatarClass, …>` with four special pairs. |

**Score:** 6/6 roadmap truths verified.

### Plan must-haves

| Plan | Truths | Status | Notes |
|------|--------|--------|-------|
| 58-01 contract | 6 | 6 VERIFIED | Strict schemas, `THROW_RULES`, `throwingEnabled` not defaulted |
| 58-02 art and sound | 4 | 3 VERIFIED, 1 PASSED (override) | The ranger files are byte-identical to the old rogue files. The rogue files were replaced by user request, so the old ranger files are no longer in the tree |
| 58-03 ThrowManager | 6 | 6 VERIFIED | |
| 58-04 pixel art and moves | 5 | 5 VERIFIED | |
| 58-05 client store | 8 | 8 VERIFIED | |
| 58-06 opt-out | 4 | 4 VERIFIED | |
| 58-07 host switch | 5 | 5 VERIFIED | |
| 58-08 server wiring | 6 | 6 VERIFIED | |
| 58-09 approval | 4 | 3 VERIFIED, 1 UNCERTAIN | "the user has heard the splat sound and approved it": the only approval answer was "Yes, redraw those"; hearing it is unrecorded |
| 58-10 picker | 7 | 7 VERIFIED | |
| 58-11 layer | 6 | 6 VERIFIED | |
| 58-12 hint, announcement, title | 5 | 5 VERIFIED | |
| 58-13 class moves | 6 | 6 VERIFIED | |
| 58-14 e2e | 5 | 5 VERIFIED (from recorded runs) | Not re-run here |
| 58-15 speed | 3 | 2 VERIFIED, 1 PASSED (override) | Flights were proven on screen; caps halved and re-measured; the miss was reported |
| 58-16 walkthrough | 4 | 3 VERIFIED (from the walkthrough record), 1 PASSED (override) | Nothing pushed |

### Required Artifacts and Key Links

`gsd-sdk query verify.artifacts` could not parse these plans ("No must_haves.artifacts found"), so I checked with a script: 33 artifacts exist and meet their `contains`, `min_lines` and `exports` rules, and 30 key-link patterns were checked. Three patterns did not match literally and were checked by hand; all are wired (double-quoted imports in `throw-contact-sheet.ts`; `ClassMoveFx` reaches `resolveClassMove` through `resolveMove.ts`; `58-WALKTHROUGH.md` names THROW ids).

### Data-Flow Trace

| Artifact | Data | Source | Status |
|----------|------|--------|--------|
| `ThrowLayer` | `throwStore.entries` | `simple:item_thrown` / `simple:throw_missed` from `ThrowManager` | FLOWING |
| `ThrowTitleCard` | `useGameState.throwTitle` | `stats:session_summary` from `getTitle` | FLOWING |
| `ThrowPicker` | reason | live `lobby.players`, `offlinePlayerIds`, store flags | FLOWING |
| `ThrowSwitch` | `throwingEnabled` | `estimationSettings` via `session:settings_updated` | FLOWING |

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| Rules, privacy, real-socket flow, handlers, layer, picker, class moves | `npx vitest run` on 7 files | 7 files, 193 tests passed | PASS |
| Full unit suite | commit hook (reported by the caller) | 3240 passed, 3 skipped | not re-run |
| Browser tests | none (port 5014 in use) | Last record: 93 of 94 on the fixed build; the one failing test was changed and passed 12 of 12 | SKIP |

Step 7c (probes): none declared.

### Requirements Coverage

| Requirement | Source plans | Status | Evidence |
|-------------|--------------|--------|----------|
| THROW-01 | 01-05, 08-12, 14-16 | SATISFIED | SC-1 |
| THROW-02 | 03, 05, 08, 10, 11, 14, 16 | SATISFIED | SC-2 |
| THROW-03 | 01, 03, 08, 15, 16 | SATISFIED | SC-3 |
| THROW-04 | 01, 03, 06, 08, 10, 11, 14, 16 | SATISFIED | SC-4 |
| THROW-05 | 01, 03, 07, 14, 16 | SATISFIED | SC-4 |
| THROW-06 | 03, 05, 08, 10, 14, 16 | SATISFIED | SC-2 |
| THROW-07 | 01, 03, 05, 08, 12, 14, 16 | SATISFIED | SC-5 |
| THROW-08 | 02-04, 09, 13, 14, 16 | SATISFIED | SC-6 |

No orphaned requirements: REQUIREMENTS.md maps THROW-01 to THROW-08 to this phase, and all eight are claimed.

### Anti-Patterns Found

No `TBD`, `FIXME`, `XXX`, `TODO` or `HACK` in the phase's changed source files. Five minor review findings stay open in `deferred-items.md` (keyboard focus if the target leaves; silent drops at the lobby cap with 32 players; rejoin resets the cooldown; flood caps untested; a first vote in discussion does not count toward the unlock). None blocks the goal.

## Are the known limits recorded honestly?

| Item | Record | Judgement |
|------|--------|-----------|
| Speed bar missed 3 of 4 | 58-15-SUMMARY (full numbers), WALKTHROUGH "Speed decision", VALIDATION approval line, 58-16-SUMMARY | Honest. Caveats: VALIDATION marks task 58-15 T2 "green"; the condition "optimise if a phone stutters" was untestable because the phone never drew a flight |
| Low hides flights (D-26) | CONTEXT D-26, WALKTHROUGH Stop 7 and "Not checked", deferred-items, 58-16-SUMMARY | Honest |
| Real-phone truth partly met | WALKTHROUGH Stops 7-8, 58-16-SUMMARY "Deviations" | Honest about flights and sideways. It does not say whether anything was thrown from the phone, so "thrown items on a real phone" is unproven even upright |
| Splat sound approval | 58-09-SUMMARY says it was not confirmed and hands it to plan 16 | Incomplete: plan 16's records drop it, and VALIDATION marks 58-09 T2 "green" |

Also: `.planning/STATE.md` still says the speed decision is pending. Update it when closing the phase.

### Human Verification Required

1. **Splat sound.** Play with sound on (on the dev server move the volume slider first). Expect one soft splat on a hit and none for a miss or block.
2. **Real phone with Full animations.** Tap a seat and throw, upright and sideways, at 8 or more players. Expect flight and splat, nothing covered, no sideways scroll, no bad stutter.
3. **New rogue in Battle mode.** Check it looks right.

The user may also choose to waive any of these.

### Gaps Summary

No code gaps. The phase goal is met in the codebase; three short checks remain for a person.

---

_Verified: 2026-12-24_
_Verifier: Claude (gsd-verifier)_
