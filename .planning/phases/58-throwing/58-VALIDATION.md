---
phase: 58
slug: throwing
status: complete
nyquist_compliant: true
wave_0_complete: true
created: 2026-12-24
---

# Phase 58 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | vitest 5.1.2 (happy-dom, @testing-library/react; `// @vitest-environment node` for socket tests); Playwright for e2e |
| **Config file** | `vitest.config.ts`, `playwright.config.ts` (global `reducedMotion: "reduce"`; animated-path tests must override it) |
| **Quick run command** | `npx vitest run <touched test files>` |
| **Full suite command** | `npm test && npm run check && npm run lint && npm run lint:names` |
| **Estimated runtime** | About 60 seconds for the pre-commit hook, which includes the full unit suite; a single file runs in seconds |

---

## Sampling Rate

- **After every task commit:** run the touched test files with `npx vitest run <files>`.
- **After every plan wave:** run `npm test` and `npm run check` (they don't depend on each other, so run them at the same time).
- **Before `/gsd:verify-work`:** the full suite, `npx playwright test e2e/simple-throw.spec.ts e2e/simple-table.spec.ts --project=chromium`, and recorded performance numbers. Art approval and the real-phone walkthrough must be done.
- **Max feedback latency:** 120 seconds.

---

## Per-Task Verification Map

Filled in by the planner, one row per task. The requirement-to-test map it draws from:

| Requirement | Behavior | Test Type | Automated Command | File Exists | Status |
|-------------|----------|-----------|-------------------|-------------|--------|
| THROW-01 | An eligible throw is broadcast; the item flies, the splat lands on the avatar and is gone after about 4 s | unit + component | `npx vitest run server/domains/ThrowManager.test.ts client/src/components/game/simple/table/ThrowLayer.test.tsx` | ✅ | ✅ green |
| THROW-01 | A throw at the real table lands, and causes no horizontal scroll | e2e | `npx playwright test e2e/simple-throw.spec.ts --project=chromium` | ✅ | ✅ green |
| THROW-02 / D-05 | Throws at yourself, at an unvoted player, during the countdown, before the flip delay ends, and in any other phase are ignored. A cancelled countdown reopens throwing. | unit (injected clock) | `npx vitest run server/domains/ThrowManager.test.ts` | ✅ | ✅ green |
| THROW-02 / D-03 | The picker greys out with the right reason, and still offers items to players who re-voted in discussion | component | `npx vitest run client/src/components/game/simple/table/ThrowPicker.test.tsx` | ✅ | ✅ green |
| THROW-03 / D-06 / D-07 | Cooldown, 5 hits in 10 s and the lobby-wide cap hold. No XP, combat or item event is emitted. | unit + integration | `npx vitest run server/domains/ThrowManager.test.ts` | ✅ | ✅ green |
| THROW-04 / D-08 / D-21 | A refused throw sends one identical, reason-free miss to the thrower only. No other client's payload reveals an opt-out. | real-socket contract | `npx vitest run server/throwPrivacy.contract.test.ts` | ✅ | ✅ green |
| THROW-04 / D-20 | The opt-out is saved in the browser and re-sent after create, join and reconnect | unit | `npx vitest run client/src/lib/settings/throwPrefs.test.ts client/src/lib/stores/useWebSocket.lobbySync.test.ts` | ✅ | ✅ green |
| THROW-05 / D-22 | The host switch survives schema validation and the saved preset, works mid-game, is allowed for co-hosts, and keeps the other settings | unit | `npx vitest run shared/socket-schemas.test.ts client/src/lib/utils/lobbySettingsStorage.test.ts server/domains/SessionManager.estimationSettings.test.ts` | ✅ extend | ✅ green |
| THROW-06 | A spectator can throw from the bench and can't be targeted | unit + component | `npx vitest run server/domains/ThrowManager.test.ts client/src/components/game/simple/table/ThrowPicker.test.tsx` | ✅ | ✅ green |
| THROW-07 / D-23 / D-24 | Only hits count. Ties share the title, a departed player keeps their name, a new game resets it, nobody hit hides it, and spectators see it. | unit + component | `npx vitest run server/domains/ThrowManager.test.ts client/src/components/game/simple/ThrowTitleCard.test.tsx` | ✅ | ✅ green |
| THROW-08 / D-17 / D-18 | Three distinct tickets or Expert unlocks. A changed vote or team switch doesn't count twice. The injected random source decides a block. | unit | `npx vitest run server/domains/ThrowManager.test.ts` | ✅ | ✅ green |
| THROW-08 / D-19 | Every class has a move, and the four special pairs resolve to their own | unit | `npx vitest run client/src/components/game/simple/table/classMoves.test.ts` | ✅ | ✅ green |
| D-15 / D-26 | Reduced motion and Low quality show the splat with no flight or wobble | component | `npx vitest run client/src/components/game/simple/table/ThrowLayer.test.tsx` | ✅ | ✅ green |
| D-27 | An offline player is greyed out as "Away", and the server drops the throw | unit + component | `npx vitest run server/domains/ThrowManager.test.ts client/src/components/game/simple/table/ThrowPicker.test.tsx` | ✅ | ✅ green |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

### Plan/task coverage (filled by the planner, 2026-12-24)

The test files named here are created by the task itself, tests first, so no separate Wave 0 plan is needed. The e2e checks are in a new file, `e2e/simple-throw.spec.ts`; the title card is tested in `ThrowTitleCard.test.tsx`, not `SimpleReport.test.tsx`.

| Task | Wave | Covers | Test type | Automated command | Test file | Status |
|------|------|--------|-----------|-------------------|-----------|--------|
| 58-01 T1 | 1 | THROW-01, 03 | unit | `npx vitest run shared/throwableTypes.test.ts` | new | ✅ green |
| 58-01 T2 | 1 | THROW-01, 04, 05, 07 | unit + contract | `npx vitest run shared/ && npm run check` | extend | ✅ green |
| 58-02 T1 | 1 | D-28 | file hashes | `sha256sum -c` of the four swapped files | - | ✅ green |
| 58-02 T2 | 1 | THROW-01 / D-12 | unit | `npx vitest run client/src/lib/stores/useAudio.volume.test.ts client/src/App.sessionTeardown.test.tsx` and a byte compare of `splat.wav` | extend | ✅ green |
| 58-03 T1 | 2 | THROW-01 to 06 / D-05 to D-08, D-21, D-27 | unit | `npx vitest run server/domains/ThrowManager.test.ts` | new | ✅ green |
| 58-03 T2 | 2 | THROW-07, 08 / D-16 to D-18, D-23, D-24 | unit | `npx vitest run server/domains/ThrowManager.test.ts && npm run check` | new | ✅ green |
| 58-04 T1 | 2 | THROW-01 / D-09, D-13 | unit | `npx vitest run client/src/components/game/simple/table/throwArt.test.ts` | new | ✅ green |
| 58-04 T2 | 2 | THROW-08 / D-19 | unit | `npx vitest run client/src/components/game/simple/table/throwArt.test.ts client/src/components/game/simple/table/classMoves.test.ts` | new | ✅ green |
| 58-05 T1 | 2 | THROW-02, 06 / D-03, D-10, D-27 | unit | `npx vitest run client/src/components/game/simple/table/throwEligibility.test.ts client/src/components/game/simple/table/throwMotion.test.ts` | new | ✅ green |
| 58-05 T2 | 2 | THROW-01 / D-10 (spot chosen by the store), D-11, D-12, D-15, D-26 | unit (fake timers) | `npx vitest run client/src/components/game/simple/table/throwStore.test.ts client/src/lib/settings/qualitySettings.test.ts` | new / extend | ✅ green |
| 58-05 T3 | 2 | THROW-01, 07 | unit | `npx vitest run client/src/lib/socket/eventHandlers.test.ts` | extend | ✅ green |
| 58-06 T1 | 2 | THROW-04 / D-20 | unit | `npx vitest run client/src/lib/settings/throwPrefs.test.ts client/src/lib/stores/useWebSocket.lobbySync.test.ts` | new / extend | ✅ green |
| 58-06 T2 | 2 | THROW-04 / D-20, D-21 | component | `npx vitest run client/src/components/ui/SettingsPopover.test.tsx` | extend | ✅ green |
| 58-07 T1 | 3 | THROW-05 / D-22 | unit + component | `npx vitest run client/src/lib/utils/lobbySettingsStorage.test.ts client/src/components/game/LobbySettingsDialog.test.tsx server/domains/SessionManager.estimationSettings.test.ts shared/socket-schemas.test.ts` | extend | ✅ green |
| 58-07 T2 | 3 | THROW-05 / D-22 | component | `npx vitest run client/src/components/game/simple/simpleParts.test.tsx` | extend | ✅ green |
| 58-08 T1 | 3 | THROW-01, 03, 04 | unit | `npx vitest run server/throwThrottle.test.ts server/websocket.throwHandlers.test.ts` | new | ✅ green |
| 58-08 T2 | 3 | THROW-01, 07 / D-23, D-25 | unit | `npx vitest run server/events/ClientEventEmitter.test.ts` | extend | ✅ green |
| 58-08 T3 | 3 | THROW-03, 04, 06, 07, 08 / D-08, D-21 | real-socket contract + integration | `npx vitest run server/throwPrivacy.contract.test.ts server/test/throwFlow.test.ts server/voteSecrecy.contract.test.ts` | new | ✅ green |
| 58-09 T1 | 3 | D-13 | script + lint | `npx tsx scripts/art/throw-contact-sheet.ts --out <path>` | new | ✅ green |
| 58-09 T2 | 3 | THROW-01, 08 / D-12, D-13, D-19, D-28 | user approval (blocking) | `npx vitest run client/src/components/game/simple/table/throwArt.test.ts client/src/components/game/simple/table/classMoves.test.ts` after any change | - | ✅ art; ⚠️ hearing the sound is unrecorded (58-HUMAN-UAT.md) |
| 58-10 T1 | 3 | THROW-01, 02, 06 / D-01 to D-03, D-27, stale `currentPlayer` both ways | component | `npx vitest run client/src/components/game/simple/table/ThrowPicker.test.tsx` | new | ✅ green |
| 58-10 T2 | 3 | THROW-01 / D-01, D-02 | component | `npx vitest run client/src/components/game/simple/table` | extend | ✅ green |
| 58-11 T1 | 3 | THROW-01 / D-10, D-11, D-15 | component | `npx vitest run client/src/components/game/simple/table/ThrowLayer.test.tsx client/src/components/game/simple/table/SimpleTable.test.tsx` | new / extend | ✅ green |
| 58-11 T2 | 3 | THROW-01, 04 / D-08, D-14, D-26 | component | `npx vitest run client/src/components/game/simple/table` | new | ✅ green |
| 58-12 T1 | 3 | THROW-01 / D-04, stale `currentPlayer` both ways | component | `npx vitest run client/src/components/game/simple/SimpleScreen.test.tsx` | extend | ✅ green |
| 58-12 T2 | 3 | THROW-07 / D-23, D-25 | component | `npx vitest run client/src/components/game/simple/ThrowTitleCard.test.tsx client/src/pages/GamePage.simple.test.tsx` | new / extend | ✅ green |
| 58-13 T1 | 4 | THROW-08 / D-15, D-16, D-19 | component | `npx vitest run client/src/components/game/simple/table/ClassMoveFx.test.tsx client/src/components/game/simple/table/ThrowLayer.test.tsx` | new | ✅ green |
| 58-13 T2 | 4 | THROW-08 / D-19 | component | `npx vitest run client/src/components/game/simple/table` | new | ✅ green |
| 58-14 T1 | 5 | THROW-01, 02, 04 to 07 | e2e | `npx playwright test e2e/simple-throw.spec.ts --project=chromium --repeat-each=2`; the task's command starts and stops the server on port 5014 | new | ✅ green |
| 58-14 T2 | 5 | THROW-01, 08, UI-SPEC checks | e2e + a11y | `npx playwright test e2e/simple-throw.spec.ts e2e/simple-table.spec.ts`; same server handling | new | ✅ green |
| 58-15 T1 | 6 | THROW-01, 03 | perf smoke | `npx tsx scripts/perf/simple-throw.ts --window-seconds 5 …` | new | ✅ green |
| 58-15 T2 | 6 | THROW-01 | perf + unit | four measured set-ups, then `npx vitest run client/src/lib/settings/qualitySettings.test.ts` | - | ✅ green |
| 58-16 T1 | 7 | all | full suite | `npm test`, `npm run check`, `npm run lint`, `npm run lint:names` together | - | ✅ green |
| 58-16 T2 | 7 | all | walkthrough (blocking) | the task's `awk` check: every stop in `58-WALKTHROUGH.md` has feedback and an outcome | - | ✅ green |
| 58-16 T3 | 7 | all | records | `npm run lint:names` | - | ✅ green |

---

## Wave 0 Requirements

- [x] `server/domains/ThrowManager.test.ts`: rules, limits, unlock, title (injected `now` and `rng`)
- [x] `server/throwPrivacy.contract.test.ts`: real-socket payload scan, modelled on `server/voteSecrecy.contract.test.ts`
- [x] `client/src/components/game/simple/table/ThrowLayer.test.tsx` and `ThrowPicker.test.tsx`
- [x] `throwAt` helper on the bot in `e2e/helpers/simple-table.ts`

No framework install is needed.

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Items, splats, class moves and the splat sound look and sound right | THROW-01, THROW-08 / D-12, D-13, D-19 | Taste; the user approves the art before merge | Review the generated contact sheet and play the sound |
| Tapping seats and throwing works on a real phone, portrait and landscape | THROW-01 | Touch accuracy and feel | Real-phone walkthrough stop with 8+ players |
| Cooldown, hit limit and block chance feel right | THROW-03, THROW-08 | Tuning needs people | Playtest; the numbers are named constants |
| A throwing table stays smooth on a slow machine | Roadmap research flag | Measured, then judged | Run the throttled perf scenario on a production build and compare with an idle table |

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify or Wave 0 dependencies
- [x] Sampling continuity: no 3 consecutive tasks without automated verify
- [x] Wave 0 covers all MISSING references
- [x] No watch-mode flags
- [x] Feedback latency < 120s for unit and component tasks (the e2e and perf tasks in 58-14 and 58-15 take longer)
- [x] `nyquist_compliant: true` set in frontmatter

**Approval:** walkthrough accepted by the user, 2026-12-24. The 58-15 speed bar was missed in 3 of 4 set-ups and accepted by the user
