---
phase: 54-ability-effect-consumers-fight-simulator
verified: 2026-12-13T08:30:00Z
status: passed
human_verified: 2026-12-13 (browser walkthrough, 54-WALKTHROUGH.md; boss-HP-versus-consensus deferred by the user)
score: 6/6 must-haves verified
overrides_applied: 0
human_verification:
  - test: "Crit popup: use a crit-boost ability, attack the boss from one client, watch a second client"
    expected: "Sometimes a crit popup appears on both clients with the doubled damage"
    why_human: "Visual rendering; the server and client wiring is verified in code only"
  - test: "DODGE popup: have a dodge-buffed player take boss hits"
    expected: "Some hits show DODGE over that player on every client and HP is unchanged"
    why_human: "Visual and timing"
  - test: "Cooldown ring and buff ring drain with Time Warp active"
    expected: "On-screen cooldown shortens and matches the server expiry; buff ring drains over the right duration"
    why_human: "Visual"
  - test: "Cast Aura of Dread and watch the boss"
    expected: "The Slowed Ns chip shows on the boss and the visible attack cadence is slower; the chip clears at expiry"
    why_human: "Visual; real-time feel"
---

# Phase 54 Verification: Ability effect consumers and fight simulator

**Goal:** Existing ability effects that were inert now change fights, and balance is measured by a deterministic simulator.
**Status:** human_needed (all automated checks pass; visual items not yet seen in a browser)
**Re-verification:** No, initial verification.

## Observable truths

| # | Truth (ROADMAP SC) | Status | Evidence |
|---|---|---|---|
| 1 | Crit boost lands crits; other players see them (ABIL-05) | VERIFIED | `CombatManager.rollCrit` reads `getCritChance` (`CombatManager.ts:1868`). `applyAbilityDamageToBoss` takes `canCrit` and applies `CRIT_DAMAGE_MULTIPLIER`. Only the ability hook sets `canCrit: true` (`combatEffects.ts:154`). Production wires `getCritChance` to `effectStore` (`domains/index.ts:126`). `combat:boss_damaged` carries `isCrit` (`shared/gameEvents.ts:468`). Every client's `eventHandlers.ts:373` calls `showBossCrit`. |
| 2 | Dodge buff sometimes avoids a boss hit (ABIL-06) | VERIFIED | `createDamageInterceptor` rolls dodge first and returns early, leaving HP and shields untouched (`combatEffects.ts:36-42`). It is wired in production (`domains/index.ts:129-133`). It emits `combat:player_dodged`, and the client shows the popup (`eventHandlers.ts:513`). |
| 3 | Cooldown reduction shortens cooldowns; on-screen cooldown matches the server (ABIL-07) | VERIFIED | `AbilityManager.ts:117-126` computes the effective cooldown before applying the effect, so Time Warp does not discount itself. The server sends that value in `ability:cooldown_started`, and the client store uses `durationMs` and `expiresAt` from the server (`useAbilities.tsx:~125`). Wired at `domains/index.ts:199`. |
| 4 | Aura of Dread visibly slows boss attack rate (ABIL-08) | VERIFIED | `scheduleNextAttack` multiplies the interval by `1 + slowPct/100`, leaving the initial delay and telegraphs untouched (`CombatManager.ts:1327-1329`). It is wired to `effectStore.getAttackSlowPercent` (`domains/index.ts:127`). `SlowedChip` is rendered in `BossDisplay.tsx:62, 450, 512`. |
| 5 | Divine Intervention never replaces stronger Holy Shield; both block correctly (ABIL-09) | VERIFIED | Shields are layered per source key (`addShield` keyed by `abilityId`). Both layers coexist and `absorbShield` drains earliest-expiry first (`EffectStore.ts:151-235`). A unit test covers "holy 40 + divine 30 = 70" (`combatEffects.test.ts:142`). Shields go through the same interceptor in production. |
| 6 | Seeded simulator reproduces the fight at 2/5/8 players for every boss and prints a report (BAL-02) | VERIFIED | `server/sim/{cli,runFight,rng,report,parties,simPlayer}.ts` exist. `npx vitest run server/sim` passes 3 files and 31 tests, including a same-seed reproducibility test and a band test. `npm run sim` produced 30 cells x 30 seeds in 5.1s and printed "30/30 cells in band". `54-BALANCE-BEFORE.md` and `54-BALANCE-AFTER.md` are committed. |

**Score:** 6/6

## Requirements coverage

All six IDs appear in PLAN frontmatter and in REQUIREMENTS.md (lines 21-25 and 83, traceability rows 138-143). No orphans.

| ID | Plans | Status |
|---|---|---|
| ABIL-05 | 05, 07, 08, 09, 10 | SATISFIED (code); crit popup visual pending |
| ABIL-06 | 02, 06, 07, 08, 10, 13 | SATISFIED (code); DODGE popup visual pending |
| ABIL-07 | 03, 09, 13 | SATISFIED (code) |
| ABIL-08 | 02, 05, 07, 08, 09, 10, 13 | SATISFIED (code); Slowed chip visual pending |
| ABIL-09 | 02, 06, 09 | SATISFIED |
| BAL-02 | 01, 04, 11, 12, 14 | SATISFIED |

REQUIREMENTS.md still shows these as unchecked/"Pending". The orchestrator should tick them after UAT.

## Behavioral spot-checks and probes

| Check | Result |
|---|---|
| `npx vitest run server/sim` | PASS, 31 tests |
| `npm run sim` | PASS, 30/30 cells in band |
| Orchestrator post-merge: build, check, test (1565), lint, lint:names, lint:estimation | PASS (as reported; not re-run) |

## Anti-patterns

None found. A scan of `server/sim`, `combatEffects.ts` and `EffectStore.ts` found no TBD, FIXME or XXX markers.

## Observations (non-blocking, for the human reviewer)

- The balance tuning (D-21 permits it) set each boss's `hpMultiplier` to 5.8 and scaled `baseDamage` to about 12% of the original. Every boss shows the same factors, and "random" parties show near-zero variance (min equals max for time to kill). The simulator passes its own band, but this is a large shift that depends on the D-18 behavior model: 50% telegraph avoidance, Master tier, an ideal ability policy. It was approved by the user as the D-18 amendment and is treated as honored. The numbers still deserve a live playtest, because real players may kill bosses faster or slower than the model.
- The simulator's dodge, crit and shield paths use the same classes as production, but `runFight.ts` builds its own wiring. Production wiring was confirmed separately above.

## Gaps

None.
