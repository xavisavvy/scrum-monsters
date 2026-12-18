---
phase: 57
slug: simple-mode-round-table
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-12-18
---

# Phase 57 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | vitest 5.1.2 (happy-dom, @testing-library/react); Playwright for e2e |
| **Config file** | `vitest.config.ts`, `playwright.config.ts` (global `reducedMotion: "reduce"`; animated-path tests must override it) |
| **Quick run command** | `npx vitest run <touched test file>` |
| **Full suite command** | `npm test && npm run check && npm run lint:names` |
| **Estimated runtime** | ~120 seconds for the full suite; a single file runs in under 10 s |

---

## Sampling Rate

- **After every task commit:** run the touched test file with `npx vitest run <file>`.
- **After every plan wave:** run `npm test` and `npm run check`.
- **Before `/gsd:verify-work`:** the full suite, `npm run lint:names` and the Simple e2e smoke (`npx playwright test e2e/simple-table.spec.ts`) must be green.
- **Max feedback latency:** 120 seconds.

---

## Per-Task Verification Map

Filled in by the planner, one row per task. The requirement-to-test map it draws from:

| Requirement | Behavior | Test Type | Automated Command | File Exists | Status |
|-------------|----------|-----------|-------------------|-------------|--------|
| SIMPLE-03 | Each player gets the lowest free seat on their team. Seats stay put on join, leave and reconnect. A stale rejoin keeps the old seat. A team switch reassigns the seat. Spectators get no seat. | unit | `npx vitest run server/domains/SessionManager.seats.test.ts` | ❌ W0 | ⬜ pending |
| SIMPLE-03 | `getSeatPosition` returns a position for every index, positions don't overlap, they are stable, and each team stays on its half (N = 0 to 64) | unit | `npx vitest run client/src/components/game/simple/table/tableGeometry.test.ts` | ❌ W0 | ⬜ pending |
| SIMPLE-03 | `seatIndex` is carried in `session:player_joined` and `session:team_changed`, and the client handlers copy it | unit | `npx vitest run server/events/ClientEventEmitter.test.ts client/src/lib/socket/eventHandlers.test.ts` | ✅ extend | ⬜ pending |
| SIMPLE-04 / D-32 | Payload scan: no vote value in any pre-reveal emission, covering join, reconnect, mid-round join, team change, full state, `yourPlayer`, `teams[*]` and `player_joined` | contract | `npx vitest run server/voteSecrecy.contract.test.ts` | ❌ W0 | ⬜ pending |
| SIMPLE-05 | `computeNearestCard` on numeric and T-shirt scales; `?` and break are ignored; a single vote counts as consensus (D-30) | unit | `npx vitest run shared/nearestCard.test.ts` | ❌ W0 | ⬜ pending |
| SIMPLE-05 | `SeatCard` shows empty, hidden and revealed states and the reduced-motion path, and maps T-shirt points back to sizes | component | `npx vitest run client/src/components/game/simple/table/SeatCard.test.tsx` | ❌ W0 | ⬜ pending |
| SIMPLE-06 | The break card is accepted only in Simple, counts like `?`, and is ignored for consensus | unit | `npx vitest run server/domains/EstimationManager.test.ts shared/teamConsensus.test.ts` | ✅ extend | ⬜ pending |
| SIMPLE-06 / D-29 / D-31 | A changed vote before the reveal doesn't announce the change. After the reveal it flips in place. A split team can be finalized to any card in Simple only. A Dev ↔ QA switch clears the vote in Simple. | unit / component | `npx vitest run server/domains/EstimationManager.test.ts server/domains/SessionManager.seats.test.ts client/src/components/game/ScoreSubmission.test.tsx` | ✅ / ❌ W0 | ⬜ pending |
| SIMPLE-07 | Spectators get no seat and no deck, sit on the bench and see the watching copy | component | `npx vitest run client/src/components/game/simple/SimpleScreen.test.tsx` | ✅ extend | ⬜ pending |
| SIMPLE-09 | With the timer on, the cards reveal at expiry even with auto-reveal off. With the timer off, the timeout only re-arms. | unit (fake timers) | `npx vitest run server/domains/EstimationManager.test.ts` | ✅ extend | ⬜ pending |
| SIMPLE-10 | With auto-reveal off, the last vote never reveals. With it on, a 3 s countdown runs and then reveals. A vote change during the countdown is kept. Force reveal cancels the countdown. A stale generation is ignored. The 15 s reconnect grace applies. Battle is unchanged. | unit (fake timers) | `npx vitest run server/domains/EstimationManager.test.ts server/domains/modes/modes.test.ts` | ✅ extend | ⬜ pending |
| SIMPLE-10 | `autoReveal` survives the zod gateway and the storage preset, appears in the dialog only in Simple, and is preserved when other settings change | unit | `npx vitest run shared/socket-schemas.test.ts client/src/lib/utils/lobbySettingsStorage.test.ts` | ✅ extend | ⬜ pending |
| SIMPLE-11 | With 8+ and 32 players at 320, 375, 640 and 1024 px: no horizontal scroll, 44 px targets, the host bar doesn't cover Reveal, and reduced motion shows no transforms | e2e + a11y | `npx playwright test e2e/simple-table.spec.ts` | ❌ W0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

### Plan/task coverage (filled by the planner, 2026-12-18)

| Row | Covered by | Test file(s) |
|-----|------------|--------------|
| SIMPLE-03 seats (server) | 57-04 T1 | `server/domains/SessionManager.seats.test.ts` (new) |
| SIMPLE-03 geometry | 57-02 T2 | `client/src/components/game/simple/table/tableGeometry.test.ts` (new) |
| SIMPLE-03 seatIndex on the wire / client | 57-04 T2, 57-06 T1 | `server/events/ClientEventEmitter.test.ts`, `client/src/lib/socket/eventHandlers.test.ts` |
| SIMPLE-04 / D-32 payload scan | 57-01 T1-T2, 57-09 T2 (break) | `server/voteSecrecy.contract.test.ts` (new), `server/events/ClientEventEmitter.test.ts` |
| SIMPLE-05 nearest card / D-30 | 57-02 T1, 57-10 T1 | `shared/nearestCard.test.ts` (new), `client/src/components/game/simple/table/TeamHalfResult.test.tsx` (new) |
| SIMPLE-05 SeatCard states | 57-07 T1, 57-10 T2 | `client/src/components/game/simple/table/SeatCard.test.tsx` (new), `SimpleTable.test.tsx` (new) |
| SIMPLE-06 break card | 57-03 T1, 57-09 T1 | `shared/teamConsensus.test.ts`, `shared/socket-schemas.test.ts`, `server/domains/EstimationManager.test.ts` |
| SIMPLE-06 / D-29 / D-31 / D-11 / D-20 | 57-08 T1, 57-09 T1, 57-06 T1 | `client/src/components/game/simple/SimpleHand.test.tsx` (new), `server/domains/EstimationManager.test.ts`, `client/src/lib/socket/eventHandlers.test.ts` |
| SIMPLE-07 spectators | 57-04 T1, 57-07 T2, 57-11 T2 | `SessionManager.seats.test.ts`, `tablePrimitives.test.tsx` (new), `client/src/components/game/simple/SimpleScreen.test.tsx` |
| SIMPLE-09 timer | 57-05 T3, 57-06 T2, 57-12 T1 (@slow) | `server/domains/EstimationManager.test.ts`, `LobbySettingsDialog.test.tsx`, `e2e/simple-table.spec.ts` |
| SIMPLE-10 reveal policy / grace | 57-05 T1-T3 | `server/domains/EstimationManager.test.ts`, `server/domains/modes/modes.test.ts` |
| SIMPLE-10 setting | 57-03 T1, 57-06 T2 | `shared/socket-schemas.test.ts`, `client/src/lib/utils/lobbySettingsStorage.test.ts`, `client/src/components/game/LobbySettingsDialog.test.tsx` |
| SIMPLE-10 host bar / countdown UI | 57-06 T1, 57-11 T1 | `client/src/lib/hooks/useRevealCountdown.test.ts` (new), `client/src/components/game/simple/simpleParts.test.tsx` |
| SIMPLE-11 e2e + a11y | 57-12 T1 | `e2e/simple-table.spec.ts` + `e2e/helpers/simple-table.ts` (new; helper is its own file rather than lobby-flow.ts) |
| SIMPLE-11 manual phone check | 57-12 T2 (checkpoint) | Walkthrough "Stop N of M" |

Note: the pre-commit hook runs the full `npm test`, so RED steps are run and recorded but never committed red; each task commits test and fix together.

---

## Wave 0 Requirements

- [ ] `server/voteSecrecy.contract.test.ts`: must fail on today's `teams[*]`, `player_joined` and `yourPlayer` leaks before they are fixed
- [ ] `server/domains/SessionManager.seats.test.ts`
- [ ] `shared/nearestCard.test.ts`
- [ ] `client/src/components/game/simple/table/tableGeometry.test.ts`
- [ ] `client/src/components/game/simple/table/SeatCard.test.tsx`
- [ ] `e2e/simple-table.spec.ts` plus a Simple-lobby helper in `e2e/helpers/lobby-flow.ts`
- [ ] Reveal-policy scaffolding in `server/domains/EstimationManager.test.ts` (`getRevealPolicy` and a disconnect-time dep)

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Phone performance with 8+ and up to 32 seats, portrait and landscape, flip smoothness | SIMPLE-11 | Needs a real device; it can't be measured in CI | A browser-pane walkthrough ("Stop N of M") with mobile emulation, plus the user's own phone: join 8+ players, vote, reveal, and watch for dropped frames and overlap |
| The flip looks right with motion on | SIMPLE-05 | It's a visual judgement | In the walkthrough, with reduced motion off: vote, reveal, and check that the cards flip within about 1 s, left to right |

---

## Validation Sign-Off

- [ ] All tasks have an `<automated>` verify step or a Wave 0 dependency
- [ ] Sampling continuity: no 3 consecutive tasks without an automated verify step
- [ ] Wave 0 covers every MISSING reference
- [ ] No watch-mode flags
- [ ] Feedback latency < 120 s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
