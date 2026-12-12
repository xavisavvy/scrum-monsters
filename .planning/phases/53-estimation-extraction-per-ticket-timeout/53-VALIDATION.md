---
phase: 53
slug: estimation-extraction-per-ticket-timeout
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-12-12
---

# Phase 53 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest 5.1.2 (`happy-dom`, globals on) |
| **Config file** | `vitest.config.ts` |
| **Quick run command** | `npx cross-env NODE_ENV=test vitest run server/domains/EstimationManager.test.ts server/estimation.characterization.test.ts` |
| **Server estimation suite** | `npx cross-env NODE_ENV=test vitest run server/gameState.voteCast.test.ts server/gameState.consensusRewards.test.ts server/gameState.discussionFinalize.test.ts server/gameState.test.ts server/domains/battleCompleteNoDiscussion.test.ts server/domains/index.test.ts server/websocket.handlers.test.ts server/ticketProgression.test.ts server/integration/gameFlow.test.ts server/metrics.recording.test.ts` |
| **Full suite command** | `npm test && npm run check && npm run lint && npm run lint:names && npm run lint:asyncapi-spec` |
| **Estimated runtime** | quick ~5 s; server suite ~10 s; full suite a few minutes |

---

## Sampling Rate

- **After every task commit:** Run the quick run command plus the touched file's existing test
- **After every plan wave:** Run the server estimation suite + `npm run check`
- **Before `/gsd:verify-work`:** Full suite must be green, plus the ESTM-04 grep gate
- **Max feedback latency:** 15 seconds (quick run)

---

## Per-Task Verification Map

Filled in from PLAN.md `<automated>` verify blocks during execution. Requirement → test anchors (from 53-RESEARCH.md § Validation Architecture):

| Requirement | Behavior | Test Type | Automated Command | File Exists | Status |
|-------------|----------|-----------|-------------------|-------------|--------|
| ESTM-01 | One manager owns round state; no vote Map; GameState holds no vote/round fields | unit + grep gate | `vitest run server/domains/EstimationManager.test.ts` + grep gate | ❌ W0 | ⬜ pending |
| ESTM-02 | Ticket 2+ times out (3 min / host minutes); stale ticket-1 timer is a no-op; no-vote re-arm; clamp | unit (fake timers) + handler | `vitest run server/domains/EstimationManager.test.ts -t "timeout"`; characterization `it.fails` flips | ❌ W0 | ⬜ pending |
| ESTM-03 | Exactly-once account XP, class XP, combo, stats; payload carries `voterIds`/`votingStartedAt` | integration | `vitest run server/estimation.characterization.test.ts -t "consensus"` | partial | ⬜ pending |
| ESTM-04 | Dead paths gone | grep gate + tsc | `npm run check` + grep gate | ❌ W0 | ⬜ pending |
| ESTM-05 | Spectator host finalizes all-'?' discussion via the manager | unit + client | `vitest run server/domains/EstimationManager.test.ts -t "all question"`; `vitest run client/src/components/game/Discussion.test.tsx` | partial | ⬜ pending |
| ESTM-06 | Join never moves phase; stale-name rejoin does not reveal; D-15/D-16 | unit + handler | `vitest run server/domains/EstimationManager.test.ts -t "join"` | ❌ W0 | ⬜ pending |
| D-18/D-19 | Leave/switch recheck; vote cleared on switch to Spectators | unit | `vitest run server/domains/EstimationManager.test.ts -t "recheck"` | ❌ W0 | ⬜ pending |
| D-21 | No combat events after reveal; countdown + boss defeat still work | unit/integration | `vitest run server/domains/CombatManager.test.ts -t "stopAttackLoops"` | ❌ W0 | ⬜ pending |
| D-11/D-12 | Timer shown only when enabled; schema clamps | unit | `vitest run shared/clientEventSchemas.contract.test.ts client/src/components/game/TimerDisplay.test.tsx` | partial | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `server/websocket.handlers.ts` — extract `start_battle` / `proceed_next_level` / `force_reveal` bodies (pure move) so they are testable
- [ ] `server/estimation.characterization.test.ts` — D-04 characterization tests (`it.fails` for today's broken behaviors)
- [ ] `server/domains/EstimationManager.test.ts` — unit tests with fake deps
- [ ] `client/src/components/game/TimerDisplay.test.tsx` — shown only when enabled and in `battle`
- [ ] `server/domains/index.test.ts` — update listener counts when `wireDomains` gains estimation listeners

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Countdown visible on ticket 2 when host enabled the timer; hidden when off | D-11 | Visual, multi-client timing | Two browser tabs, enable timer at 1 min, play ticket 1 then ticket 2, confirm countdown and auto-reveal on ticket 2 |
| Combat quiet during discussion | D-21 | Visual confirmation of no damage numbers / downs | Split vote → reveal → watch discussion for 30 s; no boss attacks |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 15s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
