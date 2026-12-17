---
phase: 63
slug: per-team-consensus
status: validated
nyquist_compliant: true
wave_0_complete: true
created: 2026-12-16
---

# Phase 63 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest ^5.1.2 with happy-dom (server, shared and client in one config) |
| **Config file** | `vitest.config.ts` |
| **Quick run command** | `npx cross-env NODE_ENV=test vitest run <file>` |
| **Full suite command** | `npm test` (plus `npm run check`, `npm run lint`, `npm run lint:names`) |
| **Estimated runtime** | ~5-20 seconds per file; full suite several minutes |

---

## Sampling Rate

- **After every task commit:** Run the quick command on the test file(s) the task touches
- **After every plan wave:**
  - Wave 1: the per-plan verify commands, plus `npm run check` (green).
  - Wave 2: the per-plan verify commands only. The full gate is red by design here: 63-03 changes `hostFinalize`, and the handler-driven suites and `npx tsc` stay red until 63-06 (see the transient states below).
  - Wave 3 (after 63-06): `npx cross-env NODE_ENV=test vitest run server shared client/src/components/game` must be green, and `npx tsc --noEmit -p .` must show no errors under `server/` or `shared/`. `npm run check` is not yet required: the old `{ estimate }` emit in `Discussion.tsx` is fixed in wave 4.
  - Wave 4 (after 63-07) and from then on: the full gate, `npx cross-env NODE_ENV=test vitest run server shared client/src/components/game` plus `npm run check`, with no exceptions.
- **Gap closure (plans 63-08..63-11, waves G1-G4, run sequentially on the main checkout):** every task commit must leave the full suite green, because the pre-commit hook runs `npm test` and `--no-verify` is not allowed. There are no allowed transient red states in these waves. 63-10 orders its tasks so this holds: shared helpers and the widened schema first (additive), then the server, then the `getPickKind` flip together with the panel.
- **Before `/gsd:verify-work`:** `npm test`, `npm run check`, `npm run lint`, `npm run lint:names` must be green
- **Max feedback latency:** 60 seconds

---

## Per-Task Verification Map

Requirements are the CONTEXT.md decisions (no REQ-IDs are mapped to this phase). The planner fills Task IDs; the decision-to-test map below is the source.

| Task ID | Wave | Decision | Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|----------|----------|-----------|-------------------|-------------|--------|
| 63-01-T1 | 1 | helper | per-team status agreed/split/unsure/skipped/absent; "?" ignored; pick kinds; no-deadlock fallback; sum | unit | `npx cross-env NODE_ENV=test vitest run shared/teamConsensus.test.ts` | ✅ (created by 63-01-T1 / 63-02-T1) | ✅ green |
| 63-01-T2 | 1 | D-15 (type) | `CompletedTicket` team entries gain `present?: boolean` | type | `npx tsc --noEmit -p .` + `vitest run shared/gameEvents.test.ts` | ✅ | ✅ green |
| 63-02-T1 | 1 | D-02 | team stats total = summed value from `completedTickets.at(-1)` | unit | `... vitest run server/teamStatsManager.test.ts` | ✅ (created by 63-01-T1 / 63-02-T1) | ✅ green |
| 63-02-T2 | 1 | D-03 | accuracy vs own team's value | unit | `... vitest run server/teamStatsManager.test.ts` | ✅ after 63-02-T1 | ✅ green |
| 63-03-T1 | 2 | D-04 / D-05 / D-12 | `teamsAgree` per team (different values agree); countdown starts on per-team agreement, cleared on a split; Advance Now false on partial agreement | unit (fake timers) | `... vitest run server/domains/EstimationManager.test.ts -t "computeDiscussionAgreement\|consensus countdown\|advanceNow"` | ✅ | ✅ green |
| 63-03-T2 | 2 | D-01 / D-07 / D-08 / D-09 / D-12 / D-15 | closeTicket stores the sum (5/5 = 10, one team = its value), `present`/`participated` truthful; hostFinalize per-team reasons incl. pick_required, team_locked, no_teams | unit | `... vitest run server/domains/EstimationManager.test.ts` | ✅ | ✅ green |
| 63-04-T1 | 2 | D-11 / D-12 / D-15 | "Dev 5 + QA 8 = 13 Story Points"; one-team "Total: 5 Story Points"; skipped N/A; absent block/chip hidden | component | `... vitest run client/src/components/game/endScreens/TicketResultRow.test.tsx` | ✅ | ✅ green |
| 63-04-T2 | 2 | D-02 / D-13 / D-15 | victory total, Dev/QA tiles (absent tile hidden), Copy text Z = sum, "Total Story Points: N" | component/unit | `... vitest run client/src/components/game/endScreens/` | ✅ | ✅ green |
| 63-05-T1 | 2 | D-14 | badges "Agreed: N" / "Split" / "All unsure" / "No votes" | component | `... vitest run client/src/components/game/discussion/TeamAgreementBadge.test.tsx` | ✅ (created by 63-05) | ✅ green |
| 63-05-T2 | 2 | D-07 / D-08 / D-09 / D-10 | team rows, locked value, voted-only buttons, deck for all-"?", arithmetic label, stale picks dropped, only split/unsure picks sent | component | `... vitest run client/src/components/game/discussion/` | ✅ (created by 63-05) | ✅ green |
| 63-06-T1 | 3 | D-10 / D-06 | strict zod accepts `{developers?, qa?}`, rejects `{estimate}`, strings, NaN, extra keys; no settings added | unit | `... vitest run shared/socket-schemas.test.ts shared/clientEventSchemas.contract.test.ts` | ✅ | ✅ green |
| 63-06-T2 | 3 | D-10 (security) | handler refusal table incl. new reasons; picks logged; co-host allowed, player refused | unit | `... vitest run server/coHostPermissions.test.ts server/websocket.handlers.test.ts` | ✅ | ✅ green |
| 63-06-T3 | 3 | D-01 / D-07..D-09 / D-12 / ESTM-03 / ESTM-05 | through the real handler: skipped team closes with the other value, sum on agreement, real split needs a pick, rewards exactly once | integration | `... vitest run server/gameState.discussionFinalize.test.ts server/estimation.consensus.characterization.test.ts server/estimation.characterization.test.ts` | ✅ | ✅ green |
| 63-07-T1 | 4 | D-04 / D-05 / D-10 / D-12 / D-14 | Discussion uses the shared rule; badges; Advance Now disabled until all agree; prod example "Finalize ticket: 3 + 5 = 8" emits `{ qa: 5 }` | component | `... vitest run client/src/components/game/Discussion.test.tsx client/src/components/game/discussion/` | ✅ | ✅ green |
| 63-07-T2 | 4 | phase gate | full suite, types, lint, names; folded todo closed | gate | `npm test && npm run check && npm run lint && npm run lint:names` | ✅ | ✅ green |
| 63-08-T1 | G1 | D-17 | while a consensus team attack is pending (`combat:countdown_started` in discussion) evaluateDiscussion starts no auto-advance countdown; `combat:battle_complete` releases it; if battle_complete never arrives a roundId-guarded 20 s safety timer releases it (test 'D-17 safety: battle_complete never arrives': no countdown at 19.9 s, countdown active after 20 s, ticket closes once 5 s later); Advance Now unchanged; battle_complete a no-op when nothing is pending; both listeners wired and disposed | unit (fake timers) | `npx cross-env NODE_ENV=test vitest run server/domains/EstimationManager.test.ts server/domains/index.test.ts server/domains/battleCompleteNoDiscussion.test.ts server/domains/CombatManager.test.ts server/integration/gameFlow.test.ts server/estimation.consensus.characterization.test.ts server/estimation.characterization.test.ts` | ✅ | ✅ green |
| 63-08-T2 | G1 | SC-1 / WR-02 / D-04 / D-17 / ESTM-03 | agreement at reveal (Dev 5,5 / QA 8, autoAdvance on) with no discussion vote: team attack lands on the current boss at ~10.5 s, then the ticket closes at ~15.5 s with 13 (team_attack before discussion_ended); with no pending attack the countdown starts at reveal; autoAdvance off starts nothing; team change / leave / disconnect in discussion re-evaluate; full_consensus_reached, team_attack and discussion_ended each exactly once | unit (fake timers) + integration | `npx cross-env NODE_ENV=test vitest run server/domains/EstimationManager.test.ts server/estimation.consensus.characterization.test.ts server/estimation.characterization.test.ts server/gameState.discussionFinalize.test.ts server/gameState.test.ts server/gameState-characterization.test.ts server/websocket.autoAdvance.reconnect.test.ts server/domains/index.test.ts server/domains/battleCompleteNoDiscussion.test.ts` | ✅ | ✅ green |
| 63-08-T3 | G1 | SC-1 / WR-02 (client copy) | "Auto-advancing soon..." only with autoAdvance on; otherwise "Every team agreed. The host can advance." | component | `... vitest run client/src/components/game/Discussion.test.tsx client/src/components/game/discussion/` | ✅ | ✅ green |
| 63-09-T1 | G2 | WR-01 / D-04 | evaluateDiscussion stores `lobby.discussionStatus` and emits `estimation:discussion_status` from the reveal roster (late joiner leaves QA absent); cleared on beginRound and on leaving discussion; bridge adds seq/timestamp and drops lobbyId | unit | `... vitest run server/domains/EstimationManager.test.ts server/events/ClientEventEmitter.test.ts server/estimation.consensus.characterization.test.ts server/estimation.characterization.test.ts server/gameState.discussionFinalize.test.ts shared` | ✅ | ✅ green |
| 63-09-T2 | G2 | WR-01 / D-05 / D-07 | client handler stores the status; Discussion renders badges, Advance Now and the finalize panel from it; WR-01 deadlock case shows no QA row; other-ticket status ignored | unit + component | `... vitest run client/src/lib/socket/eventHandlers.test.ts client/src/components/game/Discussion.test.tsx client/src/components/game/discussion/` | ✅ | ✅ green |
| 63-10-T1 | G3 | D-16 / D-10 | needsTicketPick / finalizeStoryPoints / isFinalizeReady; strict schema accepts `storyPoints`, still rejects `{ estimate }`, strings, NaN, Infinity, extra keys | unit | `... vitest run shared` | ✅ | ✅ green |
| 63-10-T2 | G3 | D-16 / WR-04 / D-12 | all-skipped: one deck value recorded as storyPoints, every team participated:false; ticket_pick_required / ticket_pick_not_allowed / team_locked / not_on_deck refusals with static messages; D-07..D-12 unchanged | unit + integration | `... vitest run server/domains/EstimationManager.test.ts server/gameState.discussionFinalize.test.ts server/estimation.consensus.characterization.test.ts server/estimation.characterization.test.ts server/coHostPermissions.test.ts shared` | ✅ | ✅ green |
| 63-10-T3 | G3 | D-16 / WR-04 | getPickKind never gives a skipped team a pick; panel shows one "Ticket" row and emits `{ storyPoints }`; Discussion integration | unit + component | `... vitest run shared client/src/components/game/discussion/ client/src/components/game/Discussion.test.tsx server/domains/EstimationManager.test.ts server/gameState.discussionFinalize.test.ts` | ✅ | ✅ green |
| 63-11-T1 | G4 | WR-03 / D-10 / D-16 / WR-01 | AsyncAPI finalize payload `{ developers?, qa?, storyPoints? }` strict, discussion_status message, teamBreakdown.present; D-16 ticket renders "Dev N/A + QA N/A = 5" | lint + component | `npm run lint:asyncapi-spec && npx cross-env NODE_ENV=test vitest run client/src/components/game/endScreens/` | ✅ | ✅ green |
| 63-11-T2 | G4 | phase gate (gap closure) | full suite, types, lint, names, AsyncAPI lint | gate | `npm test && npm run check && npm run lint && npm run lint:names && npm run lint:asyncapi-spec` | ✅ | ✅ green |

Known transient states between waves (documented in the plans, not failures to fix early):
- After wave 2: `npx tsc` errors at the `hostFinalize` call in `server/websocket.handlers.ts` and at `server/coHostPermissions.test.ts` L90; the handler-driven suites (`gameState.discussionFinalize`, both `estimation*.characterization`) may fail. Plan 63-06 (wave 3) fixes all of them.
- After wave 3: 63-06 changes the `finalize_estimate` type, so `npx tsc` reports exactly one error, the old `{ estimate }` emit at `client/src/components/game/Discussion.tsx` L63. All vitest suites are green. 63-07 (wave 4, `depends_on` 63-06) removes the error; after wave 4 everything must be green.

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [x] `shared/teamConsensus.ts` + `shared/teamConsensus.test.ts` — shared per-team status helper used by server and client (planned: 63-01-T1, wave 1)
- [x] `server/teamStatsManager.test.ts` — no coverage exists today (planned: 63-02-T1, wave 1)
- [x] Type changes: `CompletedTicket` team-breakdown `present?` lands first (63-01-T2, wave 1). The `finalize_estimate` type and zod schema land with the handler in wave 3 (63-06-T1) by design, because the handler cannot change before `hostFinalize` does (63-03, wave 2); see the transient states above

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Discussion screen readability for the host | D-10, D-14 | Visual clarity of team rows/badges in team colours | Two-team lobby: Dev votes 3,3,3; QA votes 5,8. Confirm "Agreed: 3" / "Split", QA pick buttons 5 and 8, Advance Now disabled, Finalize shows "3 + 5 = 8" |
| Solo battle still closes via "Advance Now (Host)" | D-05 | Needs running stack | `npx playwright test e2e/battle.spec.ts` |
| Auto-advance at reveal (gap closure) | SC-1, D-17 | Needs a running two-team lobby with Auto Advance on | Dev votes 5,5 and QA votes 8; after reveal the screen says "Consensus Reached! Auto-advancing soon..."; the 10 s team-attack countdown runs and the team attack visibly hits this ticket's boss first, then about 5 s later (about 15 s after reveal in total) the ticket closes on its own with "Dev 5 + QA 8 = 13". It must not close before the attack lands. With Auto Advance off it says "Every team agreed. The host can advance.", the attack still lands, and the ticket waits for the host |
| Nobody took part (gap closure) | D-16 | Needs voters to leave or switch to Spectators after reveal | Host sees one "Ticket" row; picking 5 closes the ticket; the result shows "Dev N/A + QA N/A = 5 Story Points" |

Not manually verifiable in this phase: team stats (D-02, D-03, the team-stats part of SC-4). `trackPlayerPerformance` is not wired into live play until Phase 62, so no running lobby updates `teamCompetition` totals or accuracy. These decisions are covered only by `server/teamStatsManager.test.ts` (63-02). Verify-work and UAT must not claim team stats as observed live.

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify or Wave 0 dependencies
- [x] Sampling continuity: no 3 consecutive tasks without automated verify
- [x] Wave 0 covers all MISSING references (63-01-T1 and 63-02-T1 create the two missing test files in wave 1)
- [x] No watch-mode flags
- [x] Feedback latency < 60s (per-task commands; the full suite runs only in the 63-07-T2 phase gate)
- [x] `nyquist_compliant: true` set in frontmatter

**Approval:** approved 2026-12-16 (Nyquist audit, see below)

---

## Validation Audit 2026-12-16

State A audit after execution, the walkthrough fixes (7d39e23, ee51866) and the security audit (bf02c9b).

| Metric | Count |
|--------|-------|
| Tasks mapped | 25 |
| Gaps found | 0 |
| Resolved | 0 |
| Escalated | 0 |

Evidence:
- All 19 test files named in the map exist. Key behaviors have named tests, for example `EstimationManager.test.ts` 'D-17 safety: battle_complete never arrives' (L1625), 'D-17 at reveal: waits for the team attack, then closes' (L1674), the D-16 ticket-pick cases (L1311-1352), the reveal-roster cases (L1022, L1395); `Discussion.test.tsx` prod example `{ qa: 5 }` (L150), `{ storyPoints }` row (L273), other-ticket status ignored (L419); `estimation.consensus.characterization.test.ts` 'lands the team attack on the current ticket first, then auto-closes with rewards exactly once' (L343).
- Union of the per-task commands (59 files): 1440 tests passed. Full `npm test` passed in the pre-commit hook on bf02c9b.
- `npm run check`: 0 errors. `npm run lint`: 0 errors (41 warnings). `npm run lint:names`: pass. `npm run lint:asyncapi-spec`: 0 errors (11 warnings, 1 info).
- Manual-only rows are unchanged; team stats (D-02/D-03) remain unit-test-only until Phase 62 wires live tracking.
