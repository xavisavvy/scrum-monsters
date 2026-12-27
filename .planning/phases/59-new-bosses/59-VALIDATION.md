---
phase: 59
slug: new-bosses
status: complete
nyquist_compliant: true
wave_0_complete: true
created: 2026-12-25
---

# Phase 59 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution. Source: 59-RESEARCH.md, Validation Architecture.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest with happy-dom |
| **Config file** | `vitest.config.ts` |
| **Quick run command** | the targeted file for the task (table below) |
| **Full suite command** | `npm test && npm run check && npm run lint && npm run lint:names` |
| **Balance command** | `npm run sim -- --seeds 30 --strict` (see the note below) |
| **Estimated runtime** | ~35 seconds for the full Vitest suite, measured 2026-12-25 |

---

**Balance note (2026-12-25):** until 59-01 lands, the simulator runs one boss attack loop per voter and its 10-30% band is not valid. 59-01 fixes the clock, records the golden table and replaces the band with the rule in 59-MECHANICS.md. Strict runs need exactly 30 seeds.

---

## Sampling Rate

- **After every task commit:** run the task's targeted test file
- **After every plan wave:** run `npm test` and `npm run check`
- **Before `/gsd:verify-work`:** full suite green, plus a strict 30-seed simulation saved as `59-BALANCE.md`
- **Max feedback latency:** 60 seconds, except 59-16-1 (browser fights in real time)

---

## Per-Task Verification Map

Task ids are plan-task: 59-09-2 is Task 2 of 59-09-PLAN.md.
Every listed test file now exists. Each task's `<verify>` has the full command.

| Task ID | Plan | Wave | Requirement | Threat Ref | Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|----------|-----------|-------------------|-------------|--------|
| 59-01-1 | 01 | 1 | BOSS-07, BOSS-08 | T-59-01 | Leaving during a warning never throws; remaining targets are still hit | unit, regression | `npx vitest run server/domains/CombatManager.test.ts` | ✅ | ✅ green |
| 59-01-2 | 01 | 1 | BOSS-07, BOSS-08 | T-59-02 | Golden table of the five, 30 literal rows; one attack loop per fight | golden | `npx vitest run server/sim/golden.test.ts server/sim/fight.test.ts` | ✅ | ✅ green |
| 59-01-3 | 01 | 1 | BOSS-07, BOSS-08 | — | Corrected medians pinned; new-boss rule; `--strict` uses the same rule | simulation | `npx vitest run server/sim server/domains/bossHp.test.ts` | ✅ | ✅ green |
| 59-02-1 | 02 | 1 | BOSS-07, BOSS-08, BOSS-10 | T-59-04 | New events and fields are bridged; ordinary telegraphs keep their exact keys | unit | `npx vitest run server/events/ClientEventEmitter.test.ts && npm run lint:asyncapi-spec` | ✅ | ✅ green |
| 59-02-2 | 02 | 1 | BOSS-10 | T-59-03 | D-22 copy bans; the victory line is stable per ticket | unit | `npx vitest run shared/bossCopy.test.ts` | ✅ | ✅ green |
| 59-03-1 | 03 | 2 | BOSS-07, BOSS-08 | T-59-06 | Dead attack code removed; play unchanged | golden, unit | `npx vitest run server/sim/golden.test.ts server/domains/CombatManager.test.ts server/domains/boss-ai` | ✅ | ✅ green |
| 59-03-2 | 03 | 2 | BOSS-07, BOSS-08 | T-59-05 | One landing method; no landing timer survives a stop or cleanup | unit, fake timers | `npx vitest run server/domains/CombatManager.test.ts server/domains/CombatManager.minions.test.ts server/sim/golden.test.ts` | ✅ | ✅ green |
| 59-03-3 | 03 | 2 | BOSS-07, BOSS-08 | T-59-06 | One wiring factory for the live game and the simulator | integration | `npx vitest run server/domains/combatEffects.test.ts server/domains/effectConsumers.integration.test.ts server/domains/index.test.ts server/sim/golden.test.ts` | ✅ | ✅ green |
| 59-04-1 | 04 | 3 | BOSS-10 | T-59-07 | The victory line belongs to the beaten boss, not the next one | unit | `npx vitest run client/src/components/game/endScreens` | ✅ | ✅ green |
| 59-04-2 | 04 | 3 | BOSS-10 | T-59-07 | The Victory screen shows the last boss; Simple is unchanged | unit | `npx vitest run client/src/components/game/endScreens client/src/pages/GamePage.simple.test.tsx` | ✅ | ✅ green |
| 59-05-1 | 05 | 2 | BOSS-07, BOSS-08 | T-59-08 | Warning wording, 25-character limit, popup variants | unit | `npx vitest run client/src/lib/bossMechanicsUi.test.ts client/src/components/game/FloatingDamage.test.tsx` | ✅ | ✅ green |
| 59-05-2 | 05 | 2 | BOSS-07, BOSS-08 | T-59-08 | Ordinary attacks never replace or clear a special warning | unit, fake timers | `npx vitest run client/src/lib/socket/eventHandlers.test.ts` | ✅ | ✅ green |
| 59-05-3 | 05 | 2 | BOSS-07 | T-59-09 | Own misses and missed combos show MISS | unit | `npx vitest run client/src/lib/socket/eventHandlers.test.ts client/src/components/game/ComboNotification.test.tsx` | ✅ | ✅ green |
| 59-18-1 | 18 | 2 | BOSS-10 | T-59-41 | Every boss has both images on disk; unknown sprites fall back | unit | `npx vitest run client/src/lib/bossAssets.test.ts client/src/components/game/BossDisplay.test.tsx client/src/components/game/endScreens` | ✅ | ✅ green |
| 59-06-1 | 06 | 3 | BOSS-07, BOSS-08, BOSS-09 | T-59-11 | Pure rules: windows, silence cap, drain, gate, no repeat, equal odds | unit, seeded | `npx vitest run server/domains/boss-ai/mechanics.test.ts` | ✅ | ✅ green |
| 59-06-2 | 06 | 3 | BOSS-07, BOSS-08 | — | Boss harness drives real managers and leaves nothing behind | harness | `npx vitest run server/test/bossHarness.test.ts` | ✅ | ✅ green |
| 59-06-3 | 06 | 3 | BOSS-07, BOSS-08, BOSS-09 | T-59-10 | Contract over every registered boss, data and behavior | contract | `npx vitest run server/domains/boss-ai server/sim/golden.test.ts` | ✅ | ✅ green |
| 59-07-1 | 07 | 3 | BOSS-07, BOSS-08 | T-59-12, T-59-13 | Status row: warning, chip, "Phase N of M" | unit | `npx vitest run client/src/components/game/BossStatusRow.test.tsx client/src/components/game/BossDisplay.test.tsx` | ✅ | ✅ green |
| 59-07-2 | 07 | 3 | BOSS-07 | — | Fade, glitch and MISS; reduced animations | unit | `npx vitest run client/src/components/game/BossDisplay.test.tsx client/src/test/retroCssReduced.test.ts` | ✅ | ✅ green |
| 59-07-3 | 07 | 3 | BOSS-07, BOSS-08 | T-59-12 | Phone strip | unit | `npx vitest run client/src/components/game/BossStatusStrip.test.tsx client/src/test/battleRenderScope.test.tsx` | ✅ | ✅ green |
| 59-08-1 | 08 | 3 | BOSS-08 | — | Debuff icons and popups on the avatar | unit | `npx vitest run client/src/components/game/BuffIconRow.test.tsx client/src/components/game/PlayerCharacter.test.tsx` | ✅ | ✅ green |
| 59-08-2 | 08 | 3 | BOSS-08 | T-59-14 | Ability buttons lock with a countdown | unit, fake timers | `npx vitest run client/src/components/game/AbilityBar.test.tsx` | ✅ | ✅ green |
| 59-08-3 | 08 | 3 | BOSS-08 | T-59-14 | Only the Cleric's Q is locked | unit | `npx vitest run client/src/components/game/PlayerController.test.tsx` | ✅ | ✅ green |
| 59-09-1 | 09 | 4 | BOSS-07 | T-59-15, T-59-17 | Misses in a window: no damage, threat, crit or boost bonus; cooldown still starts; 3 s of every 15 s with a warning | harness | `npx vitest run server/domains/CombatManager.phaseOut.test.ts server/domains/EffectStore.test.ts server/sim/golden.test.ts` | ✅ | ✅ green |
| 59-09-2 | 09 | 4 | BOSS-07 | T-59-16, T-59-42 | Combos miss; ring attacks, reported hits, minions and spectators hurt nobody in a window; team attack lands | integration | `npx vitest run server/domains/ComboManager.test.ts server/gameState.test.ts server/gameState.playerHp.test.ts server/domains/CombatManager.minions.test.ts server/domains/CombatManager.phaseOut.test.ts server/sim/golden.test.ts` | ✅ | ✅ green |
| 59-09-3 | 09 | 4 | BOSS-07 | T-59-17 | Nothing runs after abandon or wipe; contract phase-out checks | integration, contract | `npx vitest run server/domains/index.test.ts server/domains/boss-ai/bossContract.test.ts server/sim/golden.test.ts` | ✅ | ✅ green |
| 59-10-1 | 10 | 4 | BOSS-09 | T-59-20 | Never before the unlock ticket, never twice in a row, both creation paths, play again | unit, seeded | `npx vitest run server/bossFactory.test.ts server/domains/modes` | ✅ | ✅ green |
| 59-10-2 | 10 | 4 | BOSS-10 | — | A closed ticket stores the beaten boss | unit | `npx vitest run server/domains/EstimationManager.test.ts server/test/simpleModeFlow.test.ts` | ✅ | ✅ green |
| 59-10-3 | 10 | 4 | BOSS-09 | T-59-19 | Dev override refused in production and when NODE_ENV is unset | unit | `npx vitest run server/devForceBoss.test.ts server/bossFactory.test.ts` | ✅ | ✅ green |
| 59-11-1 | 11 | 5 | BOSS-07, BOSS-09, BOSS-10 | T-59-21 | Heisenbug: random targeting only, full cycle, contract | contract, harness | `npx vitest run server/domains/boss-ai server/domains/CombatManager.phaseOut.test.ts shared/bossCopy.test.ts` | ✅ | ✅ green |
| 59-11-2 | 11 | 5 | BOSS-07 | — | Heisenbug within 5 points of the target medians | simulation | `npx vitest run server/sim` | ✅ | ✅ green |
| 59-12-1 | 12 | 6 | BOSS-08 | T-59-26 | Silence and drain land with warning, dodge and cap; restored on rejoin | harness | `npx vitest run server/domains/CombatManager.debuffs.test.ts server/domains/EffectStore.test.ts server/domains/combatEffects.test.ts` | ✅ | ✅ green |
| 59-12-2 | 12 | 6 | BOSS-08 | T-59-24, T-59-25, T-59-27 | use_ability and heal_party refused while silenced; other actions allowed; drain applied once | unit | `npx vitest run server/domains/AbilityManager.test.ts server/domains/CombatManager.debuffs.test.ts server/combatRejection.test.ts` | ✅ | ✅ green |
| 59-12-3 | 12 | 6 | BOSS-08 | T-59-26 | Contract debuff checks; simulator counters | contract, golden | `npx vitest run server/domains/boss-ai/bossContract.test.ts server/sim/golden.test.ts` | ✅ | ✅ green |
| 59-13-1 | 13 | 7 | BOSS-08, BOSS-09, BOSS-10 | T-59-28 | Meeting Lich: silence counts per phase; text matches the length | contract, harness | `npx vitest run server/domains/boss-ai server/domains/CombatManager.debuffs.test.ts shared/bossCopy.test.ts` | ✅ | ✅ green |
| 59-13-2 | 13 | 7 | BOSS-08 | T-59-29 | Meeting Lich within 5 points of the target medians | simulation | `npx vitest run server/sim` | ✅ | ✅ green |
| 59-14-1 | 14 | 7 | BOSS-10 | T-59-30 | Intro once per boss per game; the boss waits for the hold | unit, harness | `npx vitest run server/domains/modes server/gameState.test.ts server/domains/CombatManager.test.ts server/sim/golden.test.ts` | ✅ | ✅ green |
| 59-14-2 | 14 | 7 | BOSS-10 | T-59-31, T-59-32 | Voting clock offset; early votes; no leftover timer | unit, fake timers | `npx vitest run server/domains/EstimationManager.test.ts server/estimation.characterization.test.ts server/test/simpleModeFlow.test.ts` | ✅ | ✅ green |
| 59-15-1 | 15 | 8 | BOSS-10 | T-59-33, T-59-34 | Card opens once, closes itself, and its closing press does nothing else | unit | `npx vitest run client/src/components/game/BossIntroCard.test.tsx` | ✅ | ✅ green |
| 59-15-2 | 15 | 8 | BOSS-10 | — | Timer never above full; rotate prompt waits; preload | unit | `npx vitest run client/src/components/game/TimerDisplay.test.tsx client/src/components/game/BossDisplay.test.tsx client/src/components/game/endScreens` | ✅ | ✅ green |
| 59-16-1 | 16 | 9 | BOSS-07, BOSS-08, BOSS-10 | T-59-37 | UI-SPEC checks in a real browser at five sizes, both forced bosses, plus the card height of an existing boss | e2e | `node scripts/e2e/forced-boss.mjs` (longer than 60 s, fights run in real time) | ✅ | ✅ green |
| 59-16-2 | 16 | 9 | BOSS-10 | T-59-35, T-59-36 | Art script output size, mode and transparency; approval sheet has every line | script | command in the task's `<verify>` | ✅ | ✅ green |
| 59-17-1 | 17 | 10 | BOSS-10 | T-59-38, T-59-39 | 13 approvals recorded | blocking checkpoint | awk check in the task's `<verify>` plus `npx vitest run shared/bossCopy.test.ts` | ✅ | ✅ green |
| 59-17-2 | 17 | 10 | BOSS-07, BOSS-08, BOSS-09, BOSS-10 | T-59-40 | All seven bosses released, strict simulation, full suite | full suite | `npm run sim -- --seeds 30 --strict && npm test && npm run check && npm run lint && npm run lint:names` | ✅ | ✅ green |
| 59-17-3 | 17 | 10 | BOSS-07, BOSS-08, BOSS-09, BOSS-10 | T-59-39 | Eight walkthrough stops have a user result | blocking checkpoint | awk check in the task's `<verify>` | ✅ | ✅ green |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

Each file is created by the task that first needs it.

- [x] `server/sim/golden.test.ts` (59-01-2)
- [x] `shared/bossCopy.test.ts` (59-02-2)
- [x] `client/src/lib/bossAssets.test.ts` (59-18-1)
- [x] `client/src/lib/bossMechanicsUi.test.ts` (59-05-1)
- [x] `client/src/components/game/ComboNotification.test.tsx` (59-05-3)
- [x] `server/domains/boss-ai/mechanics.test.ts` (59-06-1, replaces the planned selectBoss.test.ts)
- [x] `server/test/bossHarness.ts` and `server/test/bossHarness.test.ts` (59-06-2)
- [x] `server/domains/boss-ai/bossContract.test.ts` (59-06-3, extended in 59-09-3 and 59-12-3)
- [x] `client/src/components/game/BossStatusRow.test.tsx` (59-07-1)
- [x] `client/src/components/game/BossStatusStrip.test.tsx` (59-07-3)
- [x] `client/src/components/game/AbilityBar.test.tsx` (59-08-2)
- [x] `server/domains/CombatManager.phaseOut.test.ts` (59-09-1)
- [x] `server/devForceBoss.test.ts` (59-10-3)
- [x] `server/domains/CombatManager.debuffs.test.ts` (59-12-1)
- [x] `client/src/components/game/BossIntroCard.test.tsx` (59-15-1)
- [x] `e2e/new-bosses.spec.ts` and `scripts/e2e/forced-boss.mjs` (59-16-1)

No framework install is needed.

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Art for both bosses and both lairs | BOSS-10 | User approval required (D-16, D-20) | Blocking checkpoint: show all four images in the game; no merge before approval |
| Intro and victory wording | BOSS-10 | User approval required (D-22) | Show every line in the same checkpoint |
| Glitch, warnings, chip, MISS, ability locks and Drained icon | BOSS-07, BOSS-08 | Visual feel | Browser walkthrough with `DEV_FORCE_BOSS`, one screen per stop, at the UI-SPEC sizes and with reduced animations |

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify or Wave 0 dependencies
- [x] Sampling continuity: no 3 consecutive tasks without automated verify
- [x] Wave 0 covers all MISSING references
- [x] No watch-mode flags
- [x] Feedback latency < 60s (59-16-1 is the one exception)
- [x] `nyquist_compliant: true` set in frontmatter

**Approval:** plan-level sign-off 2026-12-25; results recorded 2026-12-26 at the final code: full suite 4054 passed and 3 skipped, strict simulation 42/42, types and lint clean, 8 of 8 walkthrough stops accepted. Browser runs: heisenbug 29 passed, meeting-lich 27, bug-hydra 5. In the first full run on the merged code, two Heisenbug intro checks failed while other work slowed the machine (over 30 s a test, against about 16 s); the rerun on a quiet machine passed all 29
