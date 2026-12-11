---
phase: 52-client-god-component-decomposition
plan: 06
subsystem: boss-ai
tags: [threat, healer, uat-gap]
requires: []
provides: [support-threat-ceiling]
affects: [server/domains/boss-ai/ThreatEvaluator.ts]
key-files:
  modified:
    - server/domains/boss-ai/ThreatEvaluator.ts
    - server/domains/boss-ai/ThreatEvaluator.test.ts
decisions:
  - "Cap only (weights unchanged): healing/revival add threat but never exceed topOtherThreat - 1 (SUPPORT_THREAT_MARGIN)"
  - "A healer with nothing above 0 after the cap gets no entry, so highest_threat sorting never picks a zero-threat healer"
metrics:
  tasks: 2
  completed: 2026-12-10
---

# Phase 52 Plan 06: Healer threat ceiling Summary

Healing and revival in `ThreatEvaluator.addThreat` are now capped at one point below the highest threat any other player holds; damage and buff threat stay uncapped, weights (healing 0.8, revival 150) unchanged.

## Investigation

- Threat recorded per path (server/domains/CombatManager.ts): `healParty` (Cleric Q) records 'healing' with amount 1, so only 0.8 threat per press; `completeRevival` records a fixed 150 (revival); `playerHealTeammate` records actualHealAmount x 0.8 but has no live caller outside tests; damage paths record raw damage.
- Target modes across boss patterns: highest_threat 13, random 10, multi 10, all 8, lowest_hp 4 (lowest_hp is a random placeholder). So 32 of 45 patterns ignore the threat table; a healer can be hit by those regardless of threat. Only highest_threat and selectTarget's 70/20 rolls read the table. This explains why the Cleric could be downed first even with low threat; plan 52-11 should copy this evidence into 52-UAT.md.
- Before the fix, revival (fixed 150) alone beat a fighter with 30 damage threat, and 500 healing gave 400.

## RED output (before the cap)

3 of 4 new tests failed:
- "expected 30 to be greater than 550" (fighter vs healer after healing 500 + revival)
- "expected 160 to be +0" (healing alone on empty table created an entry)
- "expected 20 to be greater than 800" (healing 1000 vs fighter 20)
The "healer who deals damage can lead" test passed before and after, as intended.

## Deviations from Plan

**1. [Process] Single commit instead of separate RED and GREEN commits.** The repo pre-commit hook runs the full test suite, so a RED-only commit was rejected (hooks not bypassed). Tests and fix were committed together in d06f93c. RED output above was captured from a real run before the fix.

**2. Existing weight tests** (healing 0.8x, revival 150) now seed a fighter at 1000 damage threat so the ceiling doesn't interfere, as the plan specified.

## Verification

- `npx vitest run server/domains/boss-ai/`: 4 files, 68 tests pass
- `npm run check` (tsc): clean; full pre-commit suite passed
- Only ThreatEvaluator.ts and its test were changed

## Commits

- d06f93c: fix(game): cap healing and revival threat below the top damage dealer

## Known Stubs

None.

## Self-Check: PASSED
