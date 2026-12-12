---
phase: 53-estimation-extraction-per-ticket-timeout
plan: 03
subsystem: server-estimation
tags: [testing, characterization, estimation]
requires: [53-01]
provides:
  - server/estimation.consensus.characterization.test.ts
affects: [53-05, 53-10]
key-files:
  created:
    - server/estimation.consensus.characterization.test.ts
decisions:
  - "finalize() helper isolates the handleFinalizeEstimate deps so plan 10 changes one line"
metrics:
  tasks: 2
  completed: 2026-12-12
---

# Phase 53 Plan 03: Consensus characterization suite Summary

Characterization suite for ESTM-03 / ESTM-05 pinning exactly-once consensus rewards and reveal wire order on all three reveal paths (submit, 3-minute timeout, host force reveal), the spectator-host finalize flow, combat after reveal and zero-vote force reveal. 17 tests: 15 pass, 2 `it.fails`.

## Commits
- 29c404c test(53-03): characterize consensus rewards, wire order, spectator finalize and combat after reveal (both tasks in one commit: one file, written together)

## Coverage
- `describe.each(['submit','timeout','force'])`: full_consensus_reached once with `{lobbyId, ticketId:'t1', voterIds (developers then qa), votingStartedAt}`; progression and class-mastery consensus XP once per voter; combo ultimate once; StatsTracker `consensusCount` 1 per voter; `combat:countdown_started` once; wire order `votes_revealed(developers)`, `votes_revealed(qa)`, one battle->discussion; split vote emits no consensus and keeps the wire order.
- ESTM-05: spectator host, two devs vote `?`, finalize 3 gives no game_error, `next_level`, `discussion_ended` `{reason:'host_finalized', finalEstimate:3}`, `storyPoints` 3; finalize 7 gives the not-on-deck game_error and stays in discussion.
- D-21 keep: unanimous vote, countdown starts then `countdown_complete` and `team_attack` within 15 s.

## it.fails cases (owned by plan 53-05, flip to `it` with the fix)
1. D-21: "stops boss, minion and modifier events once a split vote reveals" (today player_damaged, modifier_updated etc. keep firing for 60 s after reveal).
2. D-23: "rejects the force reveal and stays in battle" (today zero-vote force_reveal empties into discussion with no game_error).
Both were verified to fail for the intended reason by temporarily running them as `it`.

## Deviations from Plan
- [Rule 3] The 3-minute timeout path let the live boss loops down the whole party (`game_over`) before the timeout fired. The timeout branch of `revealVia` calls `combatManager.stopAttackLoops` for the wait only (idempotent, emits nothing).
- [Rule 3] `gameState.io` is unset in tests, so the timeout cascade (`emitRevealCascade`) would no-op. The suite calls `setGameStateIO` with a stub io in setup; the harness was not modified.
- The plan said two commits; the file was written as one unit and committed once.
- Host-did-not-vote case: on timeout/force paths the host has no vote, so voterIds are Dev1 and Qa1 only (asserted).

## Verification
- `npm run check` clean; eslint clean on the file.
- Pre-commit hook full suite: 93 files, 1241 passed, 2 expected fail.

## Self-Check: PASSED
