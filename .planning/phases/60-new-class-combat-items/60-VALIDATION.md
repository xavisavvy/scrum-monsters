---
phase: 60
slug: new-class-combat-items
status: draft
nyquist_compliant: true
wave_0_complete: false
created: 2026-12-31
---

# Phase 60 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution. Source: 60-RESEARCH.md, Validation Architecture.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest (happy-dom), Playwright for browser checks |
| **Config file** | `vitest.config.ts`, `playwright.config.ts` |
| **Quick run command** | `npx vitest run <the task's files>` |
| **Full suite command** | `npm test && npm run check && npm run lint && npm run lint:names && npm run lint:specs` |
| **Balance command** | `npm run sim -- --strict` (30 seeds, about 5 s) |
| **Estimated runtime** | 94 s for the full Vitest suite, measured 2026-12-31 |

---

## Sampling Rate

- **After every task commit:** the task's targeted test files
- **After every plan wave:** `npm test` and `npm run check`, which can run at the same time
- **Before `/gsd:verify-work`:** full suite green, strict simulation, and UI-SPEC "Checks that must pass" 1 to 9
- **Max feedback latency:** 60 seconds per task, except browser checks

---

## Per-Task Verification Map

One row per task, by wave. Threat refs are those of the plan. "❌ W0" means that the task creates a test file.

| Task ID | Plan | Wave | Requirement | Threat Ref | Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|----------|-----------|-------------------|-------------|--------|
| 60-01-1 | 01 | 1 | ITEM-05, ITEM-06 | T-60-01, T-60-02 | Every registered item can drop at its odds; refusal text in one place | unit | `npx vitest run shared/itemTypes.test.ts shared/itemCopy.test.ts client/src/components/game/phone/ActionButtons.test.tsx server/domains/ItemManager.test.ts` | ❌ W0 | ⬜ pending |
| 60-01-2 | 01 | 1 | ITEM-05, ITEM-06 | T-60-01, T-60-02 | New event fields bridged; golden hashes unchanged | unit | `npx vitest run shared/abilityTypes.test.ts server/events server/sim/golden.test.ts && npm run check` | ✅ | ⬜ pending |
| 60-02-1 | 02 | 1 | AVAT-02 | T-60-03 | Claw art follows the art rules | unit | `npx vitest run client/src/components/game/simple/table/throwArt.test.ts client/src/components/game/simple/table/classMoves.test.ts` | ✅ | ⬜ pending |
| 60-02-2 | 02 | 1 | AVAT-02 | T-60-03 | Claw timing, both sides, reduced motion, Low quality | unit | `npx vitest run client/src/components/game/simple/table && npm run check` | ✅ | ⬜ pending |
| 60-03-1 | 03 | 1 | AVAT-03 | T-60-04 | Random parties pinned | unit | `npx vitest run server/sim/parties.test.ts server/sim/golden.test.ts server/sim/report.test.ts` | ❌ W0 | ⬜ pending |
| 60-03-2 | 03 | 1 | AVAT-03 | T-60-04 | Median over ten classes | unit | `npx vitest run server/domains/bossHp.test.ts && npm run sim -- --strict && npm run check` | ✅ | ⬜ pending |
| 60-04-1 | 04 | 1 | AVAT-02 | T-60-05, T-60-06 | Two prompts with sizes and picking rules | script | `f=.planning/phases/60-new-class-combat-items/60-IMAGE-PROMPTS.md; grep -q "FF00FF" $f && grep -q "goggles" $f && grep -q "wrench" $f && grep -q "claw" $f && grep -qi "teal" $f && grep -q "artificer.png" $f && test "$(grep -c '^```text' $f)" -ge 2` | ✅ | ⬜ pending |
| 60-04-2 | 04 | 1 | AVAT-02 | T-60-05, T-60-06 | Cleanup script and approval page work on Monk | script | command in the task's `<verify>` | ✅ | ⬜ pending |
| 60-05-1 | 05 | 2 | AVAT-02, AVAT-03, AVAT-04 | T-60-07, T-60-08 | Socket accepts exactly the registered classes | unit | `npx vitest run shared/socket-schemas.test.ts server/throwPrivacy.contract.test.ts && npm run check` | ✅ | ⬜ pending |
| 60-05-2 | 05 | 2 | AVAT-02, AVAT-03, AVAT-04 | T-60-07, T-60-08 | Class registered everywhere; not a healer | unit | command in the task's `<verify>` | ✅ | ⬜ pending |
| 60-05-3 | 05 | 2 | AVAT-02, AVAT-03, AVAT-04 | T-60-07, T-60-08 | Hand-kept lists and docs say 11 | unit | `npm run lint:specs && npm run lint && grep -q "artificer" specs/asyncapi.yaml && grep -q "artificer" e2e/helpers/lobby-flow.ts && grep -qi "11 " README.md` | ✅ | ⬜ pending |
| 60-06-1 | 06 | 2 | AVAT-03 | T-60-09, T-60-10 | Exposed percent: refresh, expiry, snapshot, inert | unit | `npx vitest run server/domains/EffectStore.test.ts server/domains/combatEffects.test.ts` | ✅ | ⬜ pending |
| 60-06-2 | 06 | 2 | AVAT-03 | T-60-09, T-60-10 | Each damage path boosted once or not at all | unit | command in the task's `<verify>` | ❌ W0 | ⬜ pending |
| 60-07-1 | 07 | 2 | AVAT-03 | T-60-11 | Chips, outline and announcement on desktop | unit | `npx vitest run client/src/lib/hooks/useBossEffectSeconds.test.ts client/src/components/game/BossDisplay.test.tsx && npm run check` | ❌ W0 | ⬜ pending |
| 60-07-2 | 07 | 2 | AVAT-03 | T-60-11 | Phone warning line and outline | unit | `npx vitest run client/src/components/game/phone/WarningLine.test.tsx client/src/components/game/phone/PhoneBossArea.test.tsx client/src/components/game/phone/PhoneBattle.test.tsx && npm run check` | ✅ | ⬜ pending |
| 60-08-1 | 08 | 2 | ITEM-05, AVAT-03 | T-60-12, T-60-13, T-60-14 | Refusal clears pendingItem, one toast, inventory resend | unit | `npx vitest run client/src/lib/stores/useItemStore.test.ts client/src/lib/socket/eventHandlers.test.ts && npm run check` | ❌ W0 | ⬜ pending |
| 60-08-2 | 08 | 2 | ITEM-05, AVAT-03 | T-60-12, T-60-13, T-60-14 | Cooldown reset only for its own player | unit | `npx vitest run client/src/lib/stores/useAbilities.test.ts && npm run check` | ✅ | ⬜ pending |
| 60-08-3 | 08 | 2 | ITEM-05, AVAT-03 | T-60-12, T-60-13, T-60-14 | Early refusal reasons and count pulse | unit | `npx vitest run client/src/lib/hooks/useItemRefusals.test.ts client/src/lib/hooks/useCountPulse.test.ts && npm run check` | ❌ W0 | ⬜ pending |
| 60-09-1 | 09 | 3 | AVAT-04 | T-60-15, T-60-16, T-60-17 | Field Upgrade partners and priority; three tiers | unit | `npx vitest run server/domains/ComboManager.test.ts server/domains/ClassMasteryManager.test.ts && npm run check` | ✅ | ⬜ pending |
| 60-09-2 | 09 | 3 | AVAT-04 | T-60-15, T-60-16, T-60-17 | Mastery row round trip in real Postgres | integration | `npx vitest run server/storage.classMastery.pg.test.ts && grep -q "storage.classMastery.pg.test" .github/workflows/ci.yml && test -z "$(git status --porcelain migrations/)" && npm run check` | ❌ W0 | ⬜ pending |
| 60-10-1 | 10 | 3 | AVAT-02 | T-60-18 | 11 cells, arrow keys | unit | `npx vitest run client/src/components/game/AvatarSelection.phone.test.tsx && npm run check && npm run build` | ✅ | ⬜ pending |
| 60-10-2 | 10 | 3 | AVAT-02 | T-60-18 | No lone card at any size (UI check 7) | e2e, longer than 60 s | `node scripts/e2e/phone-wide.mjs avatar` | ✅ | ⬜ pending |
| 60-11-1 | 11 | 3 | ITEM-05, AVAT-03 | T-60-19, T-60-20, T-60-21 | One-player debuff clear, cooldown finish, supply refusal | unit | `npx vitest run server/domains/EffectStore.test.ts server/domains/AbilityManager.test.ts server/domains/CombatManager.debuffs.test.ts` | ✅ | ⬜ pending |
| 60-11-2 | 11 | 3 | ITEM-05, AVAT-03 | T-60-19, T-60-20, T-60-21 | Item damage and token revive | unit | `npx vitest run server/domains/CombatManager.items.test.ts server/domains/CombatManager.test.ts server/domains/CombatManager.phaseOut.test.ts server/gameState.test.ts && npm run check` | ❌ W0 | ⬜ pending |
| 60-12-1 | 12 | 3 | ITEM-05 | T-60-22 | Panel states and tap guards | unit | `npx vitest run client/src/components/game/phone/ItemsPanel.test.tsx && npm run check` | ❌ W0 | ⬜ pending |
| 60-12-2 | 12 | 3 | ITEM-05 | T-60-22 | Four buttons, ticket details | unit | `npx vitest run client/src/components/game/phone && npm run check` | ✅ | ⬜ pending |
| 60-12-3 | 12 | 3 | ITEM-05 | T-60-22 | Button row at phone sizes (UI check 1) | e2e, longer than 60 s | `node scripts/e2e/phone-wide.mjs actions` | ✅ | ⬜ pending |
| 60-13-1 | 13 | 3 | ITEM-05 | T-60-23 | Held items only, refusal toast, click guard | unit | `npx vitest run client/src/components/game/combat/ItemBar.test.tsx && npm run check` | ❌ W0 | ⬜ pending |
| 60-13-2 | 13 | 3 | ITEM-05 | T-60-23 | Downed banner and tutorial text | unit | `npx vitest run client/src/components/game/DownedOverlay.test.tsx client/src/components/game/phone/PhoneBossArea.test.tsx client/src/components/game/PlayerController.test.tsx client/src/lib/stores/useTutorial.test.ts && npm run check` | ✅ | ⬜ pending |
| 60-14-1 | 14 | 4 | ITEM-05, ITEM-06, AVAT-03 | T-60-24, T-60-25, T-60-26, T-60-27 | All refusals keep the item; all effects | unit | `npx vitest run server/domains/ItemManager.test.ts server/domains/CombatManager.debuffs.test.ts server/domains/combatEffects.test.ts && npm run check` | ✅ | ⬜ pending |
| 60-14-2 | 14 | 4 | ITEM-05, ITEM-06, AVAT-03 | T-60-24, T-60-25, T-60-26, T-60-27 | Supply Drop receivers, overflow, refusal | unit | `npx vitest run server/domains/ItemManager.supplyDrop.test.ts server/domains/ItemManager.test.ts && npm run check` | ❌ W0 | ⬜ pending |
| 60-15-1 | 15 | 4 | AVAT-03 | T-60-28 | Boss HP factor for exposers | unit | `npx vitest run server/domains/bossHp.test.ts server/domains/CombatManager.exposed.test.ts server/sim/golden.test.ts server/sim/report.test.ts && npm run check` | ❌ W0 | ⬜ pending |
| 60-15-2 | 15 | 4 | AVAT-03 | T-60-28 | Artificer parties in the balance band; 42/42 unchanged | sim | `npx vitest run server/sim shared/abilityTypes.test.ts server/domains/bossHp.test.ts server/domains/CombatManager.test.ts && npm run sim -- --strict && grep -q "42/42" .planning/phases/60-new-class-combat-items/60-BALANCE.md` | ❌ W0 | ⬜ pending |
| 60-16-1 | 16 | 5 | ITEM-05, ITEM-06, AVAT-03 | T-60-29, T-60-30, T-60-31, T-60-32 | Supply listener, dispose, local-only grant | unit | `npx vitest run server/domains/index.test.ts server/devStartItems.test.ts server/devForceBoss.test.ts && npm run check` | ❌ W0 | ⬜ pending |
| 60-16-2 | 16 | 5 | ITEM-05, ITEM-06, AVAT-03 | T-60-29, T-60-30, T-60-31, T-60-32 | Coded refusals; inventory to one socket | integration | `npx vitest run server/websocket.items.test.ts server/websocket.handlers.test.ts server/websocket.rejoinEffects.test.ts server/estimation.characterization.test.ts server/throwPrivacy.contract.test.ts server/voteSecrecy.contract.test.ts && npm run check` | ❌ W0 | ⬜ pending |
| 60-17-1 | 17 | 6 | AVAT-02, AVAT-03, ITEM-05 | T-60-33 | Phone items (UI checks 1 to 4) | e2e, longer than 60 s | `node scripts/e2e/phone-wide.mjs items actions` | ❌ W0 | ⬜ pending |
| 60-17-2 | 17 | 6 | AVAT-02, AVAT-03, ITEM-05 | T-60-33 | Desktop bar and Exposed (UI checks 4 to 6) | e2e, longer than 60 s | `node scripts/e2e/phone-wide.mjs items-desktop && node scripts/e2e/forced-boss.mjs meeting-lich -- --grep "silence"` | ❌ W0 | ⬜ pending |
| 60-17-3 | 17 | 6 | AVAT-02, AVAT-03, ITEM-05 | T-60-33 | Exposed, banner, claw, text size (UI checks 6, 8, 9) | e2e, longer than 60 s | `node scripts/e2e/phone-wide.mjs artificer avatar` | ❌ W0 | ⬜ pending |
| 60-18-1 | 18 | 7 | AVAT-02 | T-60-34, T-60-35 | Three approvals recorded | blocking checkpoint | command in the task's `<verify>` | ✅ | ⬜ pending |
| 60-18-2 | 18 | 7 | AVAT-02 | T-60-34, T-60-35 | Art files differ from every other class | script | command in the task's `<verify>` | ✅ | ⬜ pending |
| 60-19-1 | 19 | 8 | AVAT-02, AVAT-03, AVAT-04, ITEM-05, ITEM-06 | T-60-36, T-60-37 | Full suite, strict sim, all browser specs | full suite | `npm test && npm run check && npm run lint && npm run lint:names && npm run lint:specs && npm run build && npm run sim -- --strict` | ✅ | ⬜ pending |
| 60-19-2 | 19 | 8 | AVAT-02, AVAT-03, AVAT-04, ITEM-05, ITEM-06 | T-60-36, T-60-37 | Nine walkthrough stops have a user result | blocking checkpoint | command in the task's `<verify>` | ✅ | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

Each new test file is created by the task that needs it.

- [ ] `shared/itemTypes.test.ts` (ITEM-06)
- [ ] `server/domains/CombatManager.exposed.test.ts` (AVAT-03)
- [ ] `server/storage.classMastery.pg.test.ts` and its CI step (AVAT-04)
- [ ] `server/websocket.items.test.ts` (ITEM-05)
- [ ] `server/sim/artificer.test.ts` (balance)
- [ ] `ItemBar.test.tsx`, `ItemsPanel.test.tsx` (ITEM-05)
- [ ] `shared/itemCopy.test.ts`, `useItemStore.test.ts`, `useItemRefusals.test.ts`, `ItemManager.supplyDrop.test.ts`, `CombatManager.items.test.ts` (ITEM-05)
- [ ] `server/devStartItems.test.ts` (local-only grant, T-60-31)
- [ ] `e2e/phone-wide/items.spec.ts`, `items-desktop.spec.ts`, `artificer.spec.ts` (UI-SPEC checks)

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Artificer art approved | AVAT-02 | The user picks the images (D-21) | Approval sheet: portrait at 160, 53 and 32px, all 16 cells at 60 and 28px, beside Monk and Sorcerer |
| Thumb reach, mis-taps, emoji rendering | ITEM-05 | Needs a real phone | Items button and panel rows on iPhone and Android |

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify or Wave 0 dependencies
- [x] Sampling continuity: no 3 consecutive tasks without automated verify
- [x] Wave 0 covers all MISSING references
- [x] No watch-mode flags
- [x] Feedback latency < 60s, except browser checks, 60-04 and 60-19-1
- [x] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
