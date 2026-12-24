---
phase: 58
slug: throwing
status: draft
nyquist_compliant: false
wave_0_complete: false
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
- **Before `/gsd:verify-work`:** the full suite, `npx playwright test e2e/simple-table.spec.ts --project=chromium`, and recorded performance numbers. Art approval and the real-phone walkthrough must be done.
- **Max feedback latency:** 120 seconds.

---

## Per-Task Verification Map

Filled in by the planner, one row per task. The requirement-to-test map it draws from:

| Requirement | Behavior | Test Type | Automated Command | File Exists | Status |
|-------------|----------|-----------|-------------------|-------------|--------|
| THROW-01 | An eligible throw is broadcast; the item flies, the splat lands on the avatar and is gone after about 4 s | unit + component | `npx vitest run server/domains/ThrowManager.test.ts client/src/components/game/simple/table/ThrowLayer.test.tsx` | ❌ W0 | ⬜ pending |
| THROW-01 | A throw at the real table lands, and causes no horizontal scroll | e2e | `npx playwright test e2e/simple-table.spec.ts --project=chromium` | ✅ extend | ⬜ pending |
| THROW-02 / D-05 | Throws at yourself, at an unvoted player, during the countdown, before the flip delay ends, and in any other phase are ignored. A cancelled countdown reopens throwing. | unit (injected clock) | `npx vitest run server/domains/ThrowManager.test.ts` | ❌ W0 | ⬜ pending |
| THROW-02 / D-03 | The picker greys out with the right reason, and still offers items to players who re-voted in discussion | component | `npx vitest run client/src/components/game/simple/table/ThrowPicker.test.tsx` | ❌ W0 | ⬜ pending |
| THROW-03 / D-06 / D-07 | Cooldown, 5 hits in 10 s and the lobby-wide cap hold. No XP, combat or item event is emitted. | unit + integration | `npx vitest run server/domains/ThrowManager.test.ts` | ❌ W0 | ⬜ pending |
| THROW-04 / D-08 / D-21 | A refused throw sends one identical, reason-free miss to the thrower only. No other client's payload reveals an opt-out. | real-socket contract | `npx vitest run server/throwPrivacy.contract.test.ts` | ❌ W0 | ⬜ pending |
| THROW-04 / D-20 | The opt-out is saved in the browser and re-sent after create, join and reconnect | unit | the store's test file | ❌ W0 | ⬜ pending |
| THROW-05 / D-22 | The host switch survives schema validation and the saved preset, works mid-game, is allowed for co-hosts, and keeps the other settings | unit | `npx vitest run shared/socket-schemas.test.ts client/src/lib/utils/lobbySettingsStorage.test.ts server/domains/SessionManager.estimationSettings.test.ts` | ✅ extend | ⬜ pending |
| THROW-06 | A spectator can throw from the bench and can't be targeted | unit + component | `npx vitest run server/domains/ThrowManager.test.ts client/src/components/game/simple/table/ThrowPicker.test.tsx` | ❌ W0 | ⬜ pending |
| THROW-07 / D-23 / D-24 | Only hits count. Ties share the title, a departed player keeps their name, a new game resets it, nobody hit hides it, and spectators see it. | unit + component | `npx vitest run server/domains/ThrowManager.test.ts client/src/components/game/simple/SimpleReport.test.tsx` | ❌ W0 / ✅ extend | ⬜ pending |
| THROW-08 / D-17 / D-18 | Three distinct tickets or Expert unlocks. A changed vote or team switch doesn't count twice. The injected random source decides a block. | unit | `npx vitest run server/domains/ThrowManager.test.ts` | ❌ W0 | ⬜ pending |
| THROW-08 / D-19 | Every class has a move, and the four special pairs resolve to their own | unit | `npx vitest run client/src/components/game/simple/table/classMoves.test.ts` | ❌ W0 | ⬜ pending |
| D-15 / D-26 | Reduced motion and Low quality show the splat with no flight or wobble | component | `npx vitest run client/src/components/game/simple/table/ThrowLayer.test.tsx` | ❌ W0 | ⬜ pending |
| D-27 | An offline player is greyed out as "Away", and the server drops the throw | unit + component | `npx vitest run server/domains/ThrowManager.test.ts client/src/components/game/simple/table/ThrowPicker.test.tsx` | ❌ W0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

### Plan/task coverage (filled by the planner)

---

## Wave 0 Requirements

- [ ] `server/domains/ThrowManager.test.ts`: rules, limits, unlock, title (injected `now` and `rng`)
- [ ] `server/throwPrivacy.contract.test.ts`: real-socket payload scan, modelled on `server/voteSecrecy.contract.test.ts`
- [ ] `client/src/components/game/simple/table/ThrowLayer.test.tsx` and `ThrowPicker.test.tsx`
- [ ] `throwAt` helper on the bot in `e2e/helpers/simple-table.ts`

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

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 120s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
