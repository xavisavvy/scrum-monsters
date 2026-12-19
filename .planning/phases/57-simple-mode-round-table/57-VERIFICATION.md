---
phase: 57-simple-mode-round-table
verified: 2026-12-19T18:00:00Z
status: gaps_found
score: 4/5 roadmap success criteria verified (94/96 plan must-have truths)
overrides_applied: 0
gaps:
  - truth: "SC-5 / SIMPLE-11: the table is usable on a phone in portrait and landscape with 8+ players (57-12: with 8 AND with 32 voters plus a spectator, at 320x640, 375x667, 667x375, 640x900 and 1024x768, no overlap, no sideways scroll, 44 px targets, host bar clear)"
    status: partial
    reason: "Clean with exactly 8 voters at every tested size, but the layout breaks above that. Wide-layout stool rings (seat index 6+ on a team, so from about 13 voters) use RING_FY 1.25/1.5, which puts the top stools at negative y (about -9% and -20% of the box). SimpleTable pads the box only for maxY > 100, never for minY < 0, so those stools land on the team labels and status line. Ring 2 also reaches about -12% x and passes the px-6 gutter; at 1024x768 with 32 voters the outer stools are cut off. The e2e spec gates the overlap check to voters === 8 (simple-table.spec.ts:136), and the 57-12 summary says the 32-voter cases do not pass. The unit test 'never overlaps two seats' measures only seat-centre distance (>= 44 px), not the avatar + nameplate + card boxes, so it passes while the real layout overlaps. REQUIREMENTS.md still marks SIMPLE-11 Pending. No later phase covers it."
    artifacts:
      - path: "client/src/components/game/simple/table/tableGeometry.ts"
        issue: "widePosition rings 1-2 (lines ~114-121) go above y = 0 and past x = 0/100; portrait stools (x = -10/110) and portrait rows below the table (index 12+) are untested for overlap"
      - path: "client/src/components/game/simple/table/SimpleTable.tsx"
        issue: "maxY/extraPct grows the box only downward (lines ~148-153); there is no minY/minX/maxX padding, and the label row's mb-8 is sized for rim seats only"
      - path: "client/src/components/game/simple/table/tableGeometry.test.ts"
        issue: "the overlap test checks centre-to-centre distance, not rendered seat boxes, so it cannot catch this class of bug"
      - path: "e2e/simple-table.spec.ts"
        issue: "`const checked = voters === 8` skips the overlap and revealed-state checks for the 6 32-voter cases; those cases still run in CI unfiltered and are reported as failing"
    missing:
      - "Geometry rework so stool rings and overflow rows stay inside the table box/gutter at every layout (pad top for negative minY, clamp/compress rings sideways), keeping seats stable as players join"
      - "Remove the `voters === 8` gate so the overlap and revealed checks run for 32 voters at all six sizes, and make them pass"
      - "Ideally an intermediate count (e.g. 14-16 voters, 7-8 per team) in the e2e matrix, since the wide layout starts overlapping at a team's 7th seat"
      - "Mark SIMPLE-11 Complete in REQUIREMENTS.md only after the 32-voter cases pass"
human_verification:
  - test: "On a real phone, open a Simple round with 8+ seats and scroll the page so the address bar slides away and back"
    expected: "The oval and seats keep their size and position while scrolling (the 60svh cap from 2ed75170)"
    why_human: "Headless browsers have no address bar; the fix was checked only at the CSS level (57-12 open item 12)"
---

# Phase 57: Simple Mode Round Table Verification Report

**Phase Goal:** Simple-mode players estimate around a round tavern table with face-down cards that flip on reveal
**Verified:** 2026-12-19T18:00:00Z
**Status:** gaps_found
**Re-verification:** No, initial verification

The core goal is achieved. The round table exists and is mounted (`GamePage` lazy-loads `SimpleScreen`, which renders `SimpleTable` and the hand). Seats are assigned by the server and stay stable. Votes are redacted on every outbound path. Cards flip with a stagger, and per-team spread and consensus or nearest card show on the table. The host controls reveal, re-vote and finalize. One roadmap criterion is only partly met: SC-5 / SIMPLE-11 is met with 8 voters, but larger tables overlap. That matches what the 57-12 summary and code review WR-06 already said, and I confirmed it in the code.

## Goal Achievement

### Observable Truths (roadmap success criteria)

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | Players sit at fixed server-assigned seats that survive reconnects and don't shift when others join or leave; spectators have a place with no combat role | VERIFIED | `SessionManager.assignSeat` (SessionManager.ts:679) picks the lowest free index per team, derived from `lobby.players` and never from list order. It runs on join, with the old seat preferred for a stale same-name rejoin (line 396), and in `applyTeamChange` (line 703). Spectators get `undefined`. Token reconnect keeps the same Player object (`SessionManager.seats.test.ts:86`). `seatIndex` is carried on `session:player_joined`/`team_changed`. The client places seats only via `getSeatPosition(player.seatIndex, ...)` (SimpleTable.tsx:104) and skips voters with no index. `SpectatorBench` labels the spectator area "Watching" and gives it no card slot. e2e "seats are stable when players come and go and after a reload". |
| 2 | A face-down card appears at a player's seat once they vote, and no client receives vote values before the reveal, reconnect snapshots included | VERIFIED | `redactLobbyForWire` strips `currentScore` from `players[]` and from all three `teams.*[]` arrays during battle/scoring. `redactPlayerForWire` covers `lobby_joined.player`, `lobby_sync.yourPlayer`, `reconnect_response` (websocket.ts:417-443, websocket.handlers.ts:188-189), `player_joined` (websocket.ts:495), `quest_abandoned` (978) and `system:full_state` (ClientEventEmitter.ts:667). The remaining unredacted emits are safe: `lobby_created` is a fresh lobby, and `battle_started` (handlers:531) comes after `beginRound` has reset the votes. `SeatCard` renders the label only when `state === 'revealed'`. `SimpleTable` derives `hidden` from `hasSubmittedScore` only. `voteSecrecy.contract.test.ts` checks the payloads over real sockets, including the break vote, and passes. |
| 3 | On reveal the cards flip and the table shows the vote spread and the consensus or nearest card | VERIFIED | `SeatCard`: preserve-3d `rotateY` 0 to 180 over 400 ms with a per-seat delay from `getFlipDelayMs(getFlipRanks(...))`, and a 200 ms re-flip when a revealed label changes. `TeamHalfResult` uses `describeTeamResult`/`formatVoteSpread` (D-18/19/30 maths in `shared/nearestCard.ts`, unit-tested). The centre shows the "☕ N want(s) a break" line. `SimpleScreen` no longer mounts `Discussion` or `SimpleVoterList`, and `SimpleVoterList` is gone. Walkthrough Stop 3 sampled the flip frame by frame (last card at 1026 ms). Stop 4 showed the spreads and Consensus/Nearest. |
| 4 | Players can change a vote before reveal, play '?' and break cards, re-vote and move to the next ticket; the host can enable the voting timer and auto-reveal | VERIFIED | `SimpleHand`: the scale's cards plus `?` and `BREAK_VOTE`. "Cast vote" becomes "Change vote" and is disabled until a different card is picked. In discussion it sends `update_discussion_vote`. On the server, `castVote`/`updateDiscussionVote` accept the break vote only when `rules.allowsBreakVote` (EstimationManager.ts:459, 803). `SimpleHostBar` has "Reveal cards" (`force_reveal`), "Advance Now" and "Finalize ticket", which sends one `finalize_estimate` with `buildFinalizePayload`. `LobbySettingsDialog` has the Estimation Timer section and the Simple-only "Auto-reveal when everyone has voted" checkbox, and every call spreads `...currentLobby.estimationSettings`. `simpleEstimationRules`: `'never'` by default, `'countdown'` (3 s) when autoReveal is on. With the timer off the hidden timeout only re-arms (D-27, line 645). Timer expiry reveals. e2e covers manual reveal, auto-reveal, timer expiry (@slow), and break plus re-vote. |
| 5 | The table is usable on a phone in portrait and landscape with 8+ players, 44px tap targets and reduced motion respected | PARTIAL (gap) | Met with 8 voters at 320x640, 375x667, 667x375, 640x900, 1024x768 and 1280x800, in the voting and revealed states, plus rotation. The 44 px hand cards and host-bar buttons are e2e-asserted. Reduced motion: `useReducedMotion` in SeatCard, SimpleHand, SimpleScreen and the host-bar pulse, and a `prefers-reduced-motion` CSS rule for the seat bob. **Not met above 8:** see Gaps. Wide stool rings sit above the box, and `SimpleTable` never pads for negative y. |

**Score:** 4/5 roadmap truths verified.

### Plan must-haves (merged, grouped by plan)

| Plan | Truths | Status | Notes |
|------|--------|--------|-------|
| 57-01 vote leaks (D-32) | 5 | 5 VERIFIED | Key link `redactPlayerForWire(` in websocket.ts was confirmed manually; the gsd tool failed only on its own regex escaping. |
| 57-02 helpers | 5 | 4 VERIFIED, 1 PARTIAL | "No two seats overlap for 0..63 seats per team": the unit test checks only that seat centres are at least 44 px apart. The rendered avatar, nameplate and card boxes do overlap from a team's 7th seat (same root cause as the SC-5 gap). |
| 57-03 shared contracts | 9 | 9 VERIFIED | `npm run check` exits 0. The phase adds `as any` only in test files. |
| 57-04 seats | 7 | 7 VERIFIED | The `applyTeamChange -> assignSeat` link was confirmed manually (the tool could not resolve the `file method` form). |
| 57-05 reveal policy | 9 | 9 VERIFIED | `getEstimationRules` is wired through `domains/index.ts:178`. Battle rules are unchanged (`BATTLE_ESTIMATION_RULES`). Review WR-01/02/03 robustness edges are listed below. |
| 57-06 client wiring | 7 | 7 VERIFIED | The settings spread pattern is present at LobbySettingsDialog.tsx:212/230/250/284; the tool missed it because of double escaping. |
| 57-07 primitives | 9 | 9 VERIFIED | |
| 57-08 hand | 7 | 7 VERIFIED | Review WR-04 notes that the optimistic `voted` state is never reconciled with the server (a warning, not a truth failure). |
| 57-09 server Simple rules | 6 | 6 VERIFIED | `allowsBreakVote` / `finalizeSplitToAnyDeckValue` / `clearVoteOnTeamSwitch` are used at EstimationManager.ts:459/587/803/1043. |
| 57-10 table composition | 12 | 12 VERIFIED | |
| 57-11 screen and host bar | 10 | 10 VERIFIED | Status copy, live-region buckets, ErrorBoundary fallback, `max-w-3xl lg:max-w-5xl`, `pb-32`. |
| 57-12 e2e and walkthrough | 10 | 9 VERIFIED, 1 FAILED | Truth 1 (8 **and 32** voters, overlap-free at every size) fails for 32. The walkthrough truth is verified: 6 stops approved, real phone at Stop 6. |

**Plan truths:** 94/96.

### Required Artifacts

| Artifact | Status | Details |
|----------|--------|---------|
| `server/events/ClientEventEmitter.ts` | VERIFIED | `redactLobbyForWire` covers players and teams; `redactPlayerForWire` exported |
| `server/voteSecrecy.contract.test.ts` | VERIFIED | Real-socket payload scan, passes |
| `shared/voteValue.ts`, `shared/nearestCard.ts` | VERIFIED | Exports present, unit-tested |
| `client/.../table/tableGeometry.ts` | PARTIAL | Pure and total, but the stool-ring geometry overflows the box (WR-06) |
| `shared/gameEvents.ts`, `shared/socket-schemas.ts` | VERIFIED | `seatIndex?`, `z.literal('break')`, `autoReveal` default false |
| `server/domains/SessionManager.ts` (+ `.seats.test.ts`) | VERIFIED | `assignSeat` at 3 call sites |
| `server/domains/modes/estimationRules.ts`, `EstimationManager.ts` | VERIFIED | Rules dispatch, guarded countdown, grace recheck |
| `client/src/lib/hooks/useRevealCountdown.ts`, `LobbySettingsDialog.tsx` | VERIFIED | |
| `SeatCard.tsx`, `TableSeat.tsx`, `SpectatorBench.tsx`, `SrVoterList.tsx` | VERIFIED | |
| `SimpleHand.tsx`, `ScoreSubmission.tsx` (layout prop) | VERIFIED | |
| `SimpleTable.tsx`, `TeamHalfResult.tsx`, `finalizePicksStore.ts` | VERIFIED (SimpleTable PARTIAL for >8 voters) | |
| `SimpleHostBar.tsx`, `SimpleScreen.tsx` | VERIFIED | Mounted from `GamePage.tsx:513` |
| `e2e/helpers/simple-table.ts`, `e2e/simple-table.spec.ts` | VERIFIED (exists, substantive, 344 lines) | The 32-voter cases are gated or failing |

### Key Link Verification

| From | To | Via | Status |
|------|----|-----|--------|
| websocket.ts | redactPlayerForWire / redactLobbyForWire | lobby_joined, player_joined, lobby_sync, quest_abandoned | WIRED (manual) |
| websocket.handlers.ts | redactPlayerForWire | reconnect yourPlayer | WIRED |
| nearestCard.ts | ESTIMATION_SCALES, TeamAgreement | deck options, agreement status | WIRED |
| gameEvents.ts / estimationScale.ts | voteValue.ts / BREAK_VOTE | re-export, passthrough | WIRED |
| SessionManager.applyTeamChange | assignSeat | on team change | WIRED (manual) |
| ClientEventEmitter | session events | `seatIndex: payload.seatIndex` | WIRED |
| domains/index.ts | profile.getEstimationRules | EstimationManagerDeps | WIRED |
| EstimationManager | estimation:reveal_countdown | emitToLobby | WIRED |
| eventHandlers.ts | lobby.revealCountdown | synced handler | WIRED |
| LobbySettingsDialog | onEstimationUpdate spread | `...currentLobby.estimationSettings` | WIRED (manual) |
| TableSeat | PlayerActionsMenu (host only) | canManage | WIRED |
| SeatCard | useReducedMotion | instant state change | WIRED |
| SimpleHand | submit_score / update_discussion_vote / BREAK_VOTE | confirm by phase | WIRED |
| EstimationManager | allowsBreakVote / finalizeSplitToAnyDeckValue / clearVoteOnTeamSwitch | rules | WIRED (manual) |
| SimpleTable | getSeatPosition(seatIndex, team, layout) | seat placement | WIRED (manual) |
| TeamHalfResult | describeTeamResult, useFinalizePicks | result text, staged pick | WIRED |
| SimpleHostBar | finalize_estimate(buildFinalizePayload), useRevealCountdown | Finalize ticket, hide Reveal | WIRED |
| SimpleScreen | ScoreSubmission variant="simple" layout="hand" | voters | WIRED |
| e2e helper | socket.io-client bots | join/change_own_team/submit_score | WIRED |

Every "not verified" result from `gsd-sdk verify.key-links` was a tool artifact (double-escaped `\\(` or a `file method` source string). Each was confirmed by grep.

### Data-Flow Trace (Level 4)

| Artifact | Data Variable | Source | Produces Real Data | Status |
|----------|---------------|--------|--------------------|--------|
| SimpleTable | `lobby.players[].seatIndex/hasSubmittedScore/currentScore` | Zustand `currentLobby`, fed by `session:player_joined`/`team_changed` (seatIndex), `estimation:vote_cast` (hasVoted), `estimation:votes_revealed` (values) | Yes | FLOWING |
| TeamHalfResult | team votes + agreement | `selectTeamStatuses(lobby)` + players' `currentScore` after reveal | Yes | FLOWING |
| SimpleHostBar | countdown, allVoted, staged picks | `useRevealCountdown` (from the `estimation:reveal_countdown` event), store, `useFinalizePicks` | Yes | FLOWING |
| SimpleHand | `ownHasSubmitted`, `ownScore` | `selectOwnHasSubmitted`, own player in `currentLobby.players` | Yes (local `voted` not reconciled, WR-04) | FLOWING |

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| Phase unit and contract tests | `npx vitest run` on 21 phase test files (voteSecrecy contract, seats, EstimationManager, modes, simpleModeFlow, nearestCard, teamConsensus, socket-schemas, client simple/*, useRevealCountdown, LobbySettingsDialog, eventHandlers) | 21 files, 543 passed, 3 skipped | PASS |
| Type check | `npm run check` | tsc exit 0 | PASS |
| e2e (Playwright) | not run (needs a live dev server; per instructions) | Summary: 13/13 non-32-voter cases pass; the 32-voter layout cases do not | SKIP (judged from the spec and summaries) |

The full 2712-test suite was not re-run. The phase subset above passed. I take the full-suite count from the pre-commit hook record.

### Probe Execution

Not applicable: no probes are declared, and this is not a migration or tooling phase.

### Requirements Coverage

| Requirement | Source Plans | Description | Status | Evidence |
|-------------|--------------|-------------|--------|----------|
| SIMPLE-03 | 02, 03, 04, 06, 07, 10, 12 | Round table, server-assigned seats that survive reconnects and don't shift | SATISFIED | SC-1 |
| SIMPLE-04 | 01, 07, 09, 12 | Face-down at seat; no values before reveal, reconnect snapshots included | SATISFIED | SC-2, contract test |
| SIMPLE-05 | 02, 07, 10, 11, 12 | Flip on reveal; spread and consensus or nearest | SATISFIED | SC-3 |
| SIMPLE-06 | 03, 08, 09, 11, 12 | Change vote, '?' and break, re-vote, next ticket | SATISFIED | SC-4 (WR-04 edge cases noted) |
| SIMPLE-07 | 04, 07, 10, 11, 12 | Spectators have a place, no combat role | SATISFIED | Watching bench, no seat, no hand |
| SIMPLE-09 | 05, 06, 12 | Host can turn on the voting timer in Simple | SATISFIED | Timer section in Simple; timeout reveals (D-26) |
| SIMPLE-10 | 03, 05, 06, 11, 12 | Auto-reveal once everyone has voted, off by default | SATISFIED | `autoReveal` default false; 3 s countdown |
| SIMPLE-11 | 02, 07, 08, 10, 11, 12 | Phones portrait and landscape, 8+ players, 44 px, reduced motion | **BLOCKED (partial)** | Met at exactly 8 voters; overlaps above (WR-06, 32-voter e2e) |

All 8 phase IDs appear in plan frontmatter. REQUIREMENTS.md maps no other IDs to Phase 57, so none are orphaned. REQUIREMENTS.md already shows SIMPLE-11 as Pending, which is consistent with this report. 57-02-SUMMARY lists SIMPLE-11 under `requirements-completed`, but the code contradicts that.

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
|------|------|---------|----------|--------|
| (phase diff, 75 files) | - | TBD/FIXME/XXX/TODO/HACK | none found | - |
| client/src/components/game/simple/table/SimpleTable.tsx | ~148-153 | Box grows only for `maxY > 100`; no negative-y/x padding | Blocker (part of the SIMPLE-11 gap) | Stools overlap the team labels from a team's 7th seat |
| e2e/simple-table.spec.ts | 136 | `const checked = voters === 8` | Warning | The 32-voter overlap check is silenced, not fixed |
| e2e/simple-table.spec.ts | 118 | 32-voter cases still run in CI (`playwright test`, no grep filter) | Warning | The phase is 60 commits ahead of origin/main. If the 32-voter cases still fail, `e2e.yml` will go red on push (per the 57-12 summary they "do not pass"; I could not run them) |
| server/domains/EstimationManager.ts | 972-989, 1013-1033 | WR-01 grace recheck lost at round boundary; WR-02 dead countdown not cancelled (hides Reveal for up to 3 s) | Warning | Auto-reveal edge cases; host can still reveal manually after at most 3 s |
| server/domains/SessionManager.ts | ~989 | WR-03 `autoReveal` accepted mid-round (UI-gated only) | Warning | A stale dialog could leave an all-voted round waiting with no pulse |
| client/src/components/game/simple/SimpleHand.tsx | 52, 69-91 | WR-04 optimistic `voted` never reconciled | Warning | After a D-31 vote clear, the same value can't be re-cast directly |
| client/src/lib/hooks/useRevealCountdown.ts | 22-24 | WR-05 full-state countdown uses the server's `startedAt` against the client clock | Warning | Clock skew on reload mid-countdown |
| e2e/helpers/simple-table.ts | 94-107 | WR-07 fixed 150 ms sleep | Warning | Flaky seat-stability test (one flake already seen) |
| client/src/components/game/simple/table/node_modules/.vite | - | Stray Vite cache dir inside the source tree (gitignored) | Info | Harmless; can be deleted |
| table.css / SeatCard | - | Reduced motion follows the OS setting only; the in-app "Animations: Reduced" setting doesn't stop the flip or bob | Info | Matches the UI-SPEC, and the in-app setting is documented as afterimages/shake/effects only |

### Human Verification Required

#### 1. Address-bar scroll on a real phone

**Test:** On a real phone, open a Simple round with 8+ seats and scroll so the address bar slides away and back.
**Expected:** The oval and seats keep their size and position (the `60svh` cap from 2ed75170).
**Why human:** Headless browsers have no address bar. The fix was checked only at the CSS level (57-12 open item 12).

The approved 6-stop walkthrough (57-WALKTHROUGH.md) already covers real-device performance with 9 seats (Stop 6) and the motion-on flip (Stop 3, sampled frame by frame). Its fixes are in history: 5b5a7643, 81d65f93, e1459ecc, 7432be4a, 9389dbd4, 4d3e78a4, 2ed75170.

### Gaps Summary

One gap with one root cause. **The round-table geometry only works for rim seats.** Rim seats are indices 0-5 per team, so up to 12 voters in total, laid out cleanly with 8. The wide layout's stool rings (index 6-25) are concentric ellipses with a larger y factor, so the top stools sit above the table box. `SimpleTable` only extends the box downward, so they collide with the team labels and status line, and ring 2 also passes the side gutter. The portrait stool column and the rows below the table were never overlap-checked either.

Three things hid the problem:
- the unit "overlap" test measures centre distance, not rendered boxes;
- the e2e overlap check is gated to 8 voters;
- the 57-02 summary claimed SIMPLE-11 complete.

The roadmap's "8+ players" and 57-12's explicit 32-voter truth therefore fail. No later milestone phase (58-63) covers table layout, so this is not deferred.

Everything else in the goal holds in the code: stable server seats, vote secrecy on every wire path, face-down cards, the staggered flip, per-team results, host-controlled reveal with optional auto-reveal, the timer, the break card, re-vote and finalize. The 7 review warnings are robustness edges, not goal failures. WR-01, WR-02 and WR-04 are worth folding into the gap-closure plan because they touch the same reveal and hand flow.

---

_Verified: 2026-12-19T18:00:00Z_
_Verifier: Claude (gsd-verifier)_

## Orchestrator note (2026-12-19): CI warning checked

The warning that pushing will turn CI red does not hold. The 32-voter layout cases skip only the overlap
assertions (`checked = voters === 8`); everything else in them runs. Run one at a time against the dev
server (`--workers=1`, as CI does via `playwright.config.ts`, with 2 retries), all six passed in 1.8 min.
Run in parallel locally, four failed in setup (the host page never showed the team picker, the known
"Loading Game..." stall under load), not on a layout assertion. The SIMPLE-11 gap itself stands.
