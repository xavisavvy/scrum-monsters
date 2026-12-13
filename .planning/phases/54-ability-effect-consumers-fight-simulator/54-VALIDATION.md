---
phase: 54
slug: ability-effect-consumers-fight-simulator
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-12-12
---

# Phase 54 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest ^5.1.2, happy-dom, globals on |
| **Config file** | `vitest.config.ts` (already includes `server/**`, `client/src/**`, `shared/**` tests) |
| **Quick run command** | `npx vitest run server/domains/EffectStore.test.ts server/domains/CombatManager.test.ts server/domains/AbilityManager.test.ts` |
| **Full suite command** | `npm test` |
| **Other gates** | `npm run check`, `npm run lint`, `npm run lint:names`, `npm run lint:estimation` |
| **Estimated runtime** | ~30 seconds quick, a few minutes full |

---

## Sampling Rate

- **After every task commit:** Run the quick command for the files the task touched
- **After every plan wave:** Run `npm test` and `npm run check`
- **Before `/gsd:verify-work`:** Full suite, check, lint, lint:names and lint:estimation green; `npm run sim` before/after reports committed to the phase directory
- **Max feedback latency:** 60 seconds

---

## Per-Task Verification Map

Filled in by the planner/executor per task. Requirement-level map from research:

| Requirement | Behavior | Test Type | Automated Command | File Exists | Status |
|-------------|----------|-----------|-------------------|-------------|--------|
| ABIL-05 | Crit doubles damage with `isCrit: true` under a crit buff; never without; damage-boost bonus hit does not re-roll | unit | `npx vitest run server/domains/CombatManager.test.ts -t crit` | ❌ W0 (add cases) | ⬜ pending |
| ABIL-05 | `isCrit` survives the ClientEventEmitter bridge; non-attacker client renders the crit popup | unit | `npx vitest run server/events/ClientEventEmitter.test.ts client/src/lib/socket/eventHandlers.test.ts` | ✅ (add cases) | ⬜ pending |
| ABIL-06 | Dodge rolls before shield; dodged hit leaves HP and shield unchanged and emits `combat:player_dodged`; covers boss attack, client-reported hit, minion hit | unit | `npx vitest run server/domains/EffectStore.test.ts server/domains/AbilityEffectHandler.test.ts` | ❌ W0 | ⬜ pending |
| ABIL-07 | Cast under Time Warp: stored cooldown equals emitted `durationMs`/`expiresAt` at the reduced value; running cooldowns unchanged; client store shows the same numbers | unit | `npx vitest run server/domains/AbilityManager.test.ts client/src/lib/stores` | ✅ (add cases) | ⬜ pending |
| ABIL-08 | Aura of Dread lengthens the next scheduled boss attack delay; returns to base on expiry; Slowed state emitted | unit (fake timers) | `npx vitest run server/domains/CombatManager.test.ts -t slow` | ✅ (add cases) | ⬜ pending |
| ABIL-09 | Holy Shield + Divine Intervention stack as layers, never smaller; drain by earliest expiry; one expiring leaves the other; summed `shieldRemaining` | unit | `npx vitest run server/domains/EffectStore.test.ts server/domains/index.test.ts` | ❌ W0 | ⬜ pending |
| D-14 | `EffectStore.snapshot()` lists active effects with `remainingMs`; reconnect/join carries it; client hydrates | unit | `npx vitest run server/websocket.handlers.test.ts client/src/lib/socket/eventHandlers.test.ts` | ✅ (add cases) | ⬜ pending |
| D-15 | `describeAbility` contains each definition's numbers for all 20 abilities; retuning changes the text | unit | `npx vitest run shared/abilityTypes.test.ts` | ❌ W0 (confirm) | ⬜ pending |
| BAL-02 | Same seed gives identical fight result twice; `Math.random` throws during a run; 2/5/8 players × every boss in band | integration | `npx vitest run server/sim/fight.test.ts` | ❌ W0 | ⬜ pending |
| BAL-02 | `npm run sim` prints the balance report and exits 0 | smoke | `npm run sim -- --quick` | ❌ W0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `server/domains/EffectStore.test.ts` — layers, rolls, snapshot, expiry under fake timers (ABIL-06, ABIL-09)
- [ ] `server/sim/fight.test.ts` and the `server/sim/*.ts` harness (BAL-02)
- [ ] `shared/abilityTypes.test.ts` (or confirm the existing file) for `describeAbility` (D-15)
- [ ] `package.json` script `sim`; devDependency `@sinonjs/fake-timers` behind a human-verify checkpoint
- [ ] Client tests for crit popup, dodge popup, buff row hydration and Slowed icon, following `eventHandlers.test.ts` and `FloatingDamageManager.test.tsx`

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Crit popup (gold, "CRIT!") over the boss, seen by another player | ABIL-05, D-11 | Visual placement in the R3F scene | Two browser tabs in one lobby; cast Eagle Eye, attack; check the other tab |
| DODGE popup over the dodging avatar | ABIL-06, D-12 | Visual | Cast Shadow Step, take boss hits |
| Buff icon row with draining rings, survives reconnect | D-14 | Visual and timing | Cast buffs, reload one tab mid-buff |
| Boss visibly slower under Aura of Dread, Slowed icon shown | ABIL-08 | Perceived pacing | Cast Aura of Dread, watch attack cadence |
| Ability tooltips state real numbers | D-15 | Copy review | Hover each class's abilities |

Run as a browser walkthrough with "Stop N of M" stops (user's UAT preference).

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 60s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
