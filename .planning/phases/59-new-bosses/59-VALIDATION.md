---
phase: 59
slug: new-bosses
status: draft
nyquist_compliant: false
wave_0_complete: false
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

**Balance note (2026-12-25):** the simulator currently runs one boss attack loop per voter, so its 10-30% band is not valid. Use the balance rule, golden table and contract test in 59-MECHANICS.md. The planner adds those tests to the map below.

---

## Sampling Rate

- **After every task commit:** run the task's targeted test file
- **After every plan wave:** run `npm test` and `npm run check`
- **Before `/gsd:verify-work`:** full suite green, plus a strict 30-seed simulation saved as `59-BALANCE.md`
- **Max feedback latency:** 60 seconds

---

## Per-Task Verification Map

The planner fills in task, plan, wave and threat references.

| Task ID | Plan | Wave | Requirement | Threat Ref | Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|----------|-----------|-------------------|-------------|--------|
| TBD | TBD | TBD | BOSS-07 | TBD | Misses in a window: no damage, XP, threat, crit or boost bonus; cooldown still starts | unit | `npx vitest run server/domains/CombatManager.phaseOut.test.ts` | ❌ W0 | ⬜ pending |
| TBD | TBD | TBD | BOSS-07 | TBD | Team attack lands mid-window and ends it | integration | `npx vitest run server/domains/CombatManager.phaseOut.test.ts` | ❌ W0 | ⬜ pending |
| TBD | TBD | TBD | BOSS-07 | TBD | 3 s about every 15 s with a warning; nothing from the boss lands in a window; no timers left after reveal, defeat, cleanup or abandon | unit, fake timers | `npx vitest run server/domains/CombatManager.phaseOut.test.ts server/gameState.test.ts` | ❌ W0 | ⬜ pending |
| TBD | TBD | TBD | BOSS-07 | TBD | Random targeting only | unit | `npx vitest run server/domains/boss-ai` | ✅ | ⬜ pending |
| TBD | TBD | TBD | BOSS-08 | TBD | Silence counts, cap and 5 s; useAbility and heal_party rejected; basic attack, items and revive allowed | unit | `npx vitest run server/domains/AbilityManager.test.ts server/domains/CombatManager.debuffs.test.ts` | ❌ W0 | ⬜ pending |
| TBD | TBD | TBD | BOSS-08 | TBD | Drained lowers damage 25% once; dodge blocks it; heals don't clear it; restored on rejoin | unit | `npx vitest run server/domains/CombatManager.debuffs.test.ts server/domains/EffectStore.test.ts` | ❌ W0 | ⬜ pending |
| TBD | TBD | TBD | BOSS-09 | TBD | Never before ticket 3, never twice in a row, equal odds, both call sites, play-again | unit, seeded | `npx vitest run server/domains/boss-ai/selectBoss.test.ts server/domains/modes` | ❌ W0 | ⬜ pending |
| TBD | TBD | TBD | BOSS-09 | TBD | Dev override refused in production | unit | `npx vitest run server/domains/boss-ai/selectBoss.test.ts` | ❌ W0 | ⬜ pending |
| TBD | TBD | TBD | BOSS-10 | TBD | Card on first appearance only; timer offset; dismissing is local | unit | `npx vitest run server/domains/EstimationManager.test.ts client/src/components/game/BossIntroCard.test.tsx` | ❌ W0 | ⬜ pending |
| TBD | TBD | TBD | BOSS-10 | TBD | Victory line belongs to the beaten boss, not the next one | unit | `npx vitest run client/src/components/game/endScreens` | ✅ | ⬜ pending |
| TBD | TBD | TBD | BOSS-10 | TBD | Every available boss has both images on disk | unit | `npx vitest run client/src/lib/bossAssets.test.ts` | ❌ W0 | ⬜ pending |
| TBD | TBD | TBD | BOSS-10 | TBD | D-22 copy bans | unit | `npx vitest run shared/bossCopy.test.ts` | ❌ W0 | ⬜ pending |
| TBD | TBD | TBD | BOSS-07, BOSS-08 | TBD | Balance within 5 points of the corrected medians of the existing five at 2, 5 and 8 players | simulation | `npx vitest run server/sim` | ✅ | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

Each file is created by the task that first needs it.

- [ ] `server/domains/CombatManager.phaseOut.test.ts` (BOSS-07)
- [ ] `server/domains/CombatManager.debuffs.test.ts` (BOSS-08)
- [ ] `server/domains/boss-ai/selectBoss.test.ts` (BOSS-09)
- [ ] `client/src/components/game/BossIntroCard.test.tsx` (BOSS-10)
- [ ] `client/src/lib/bossAssets.test.ts` (BOSS-10)
- [ ] `shared/bossCopy.test.ts` (BOSS-10)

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

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 60s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
