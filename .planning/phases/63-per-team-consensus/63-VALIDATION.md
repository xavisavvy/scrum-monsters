---
phase: 63
slug: per-team-consensus
status: draft
nyquist_compliant: false
wave_0_complete: false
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
- **After every plan wave:** Run `npx cross-env NODE_ENV=test vitest run server shared client/src/components/game` plus `npm run check`
- **Before `/gsd:verify-work`:** `npm test`, `npm run check`, `npm run lint`, `npm run lint:names` must be green
- **Max feedback latency:** 60 seconds

---

## Per-Task Verification Map

Requirements are the CONTEXT.md decisions (no REQ-IDs are mapped to this phase). The planner fills Task IDs; the decision-to-test map below is the source.

| Decision | Behavior | Test Type | Automated Command | File Exists | Status |
|----------|----------|-----------|-------------------|-------------|--------|
| helper | per-team status agreed/split/unsure/skipped/absent; "?" ignored | unit | `npx cross-env NODE_ENV=test vitest run shared/teamConsensus.test.ts` | ❌ W0 | ⬜ pending |
| D-04 | `teamsAgree` true when each participating team agrees on different values | unit | `... vitest run server/domains/EstimationManager.test.ts -t "computeDiscussionAgreement"` | ✅ | ⬜ pending |
| D-04/D-05 | countdown starts on per-team agreement, none while partial | unit (fake timers) | `... EstimationManager.test.ts -t "consensus countdown"` | ✅ | ⬜ pending |
| D-05 | Advance Now disabled until all participating teams agree | unit + component | `... EstimationManager.test.ts -t "Advance Now"`, `client/src/components/game/Discussion.test.tsx` | ✅ | ⬜ pending |
| D-01 | closeTicket stores the sum; 5/5 = 10; one team = its value; `finalEstimate` = sum | unit | `... EstimationManager.test.ts -t "closeTicket"` | ✅ | ⬜ pending |
| D-12 | no-vote team skipped, adds 0, `participated:false`, `present:true` | unit | `EstimationManager.test.ts`, `server/gameState.discussionFinalize.test.ts` | ✅ | ⬜ pending |
| D-15 | absent team `present:false`, block hidden | unit + component | `EstimationManager.test.ts`, `TicketResultRow.test.tsx` | ✅ | ⬜ pending |
| D-07/D-08 | host picks only for split team from its voted values; agreed team locked | unit | `... EstimationManager.test.ts -t "hostFinalize"` | ✅ | ⬜ pending |
| D-09 | all-"?" team needs deck pick; ticket waits | unit | `EstimationManager.test.ts`, `gameState.discussionFinalize.test.ts` | ✅ | ⬜ pending |
| D-10 | zod accepts `{developers?, qa?}`, rejects old `{estimate}` and junk | unit | `... vitest run shared/socket-schemas.test.ts shared/clientEventSchemas.contract.test.ts` | ✅ | ⬜ pending |
| D-10 (security) | handler refusals incl. new reasons; co-host allowed, player refused | unit | `... vitest run server/websocket.handlers.test.ts server/coHostPermissions.test.ts` | ✅ | ⬜ pending |
| D-10/D-14 | team rows, badges, locked value, voted-only buttons, arithmetic label | component | `... vitest run client/src/components/game/Discussion.test.tsx` | ✅ | ⬜ pending |
| D-11/D-15 | "Dev 5 + QA 8 = 13 Story Points"; one-team single value | component | `... vitest run client/src/components/game/endScreens/TicketResultRow.test.tsx` | ✅ | ⬜ pending |
| D-02/D-13 | victory total, split tiles, Copy text Z = sum, "Total Story Points: N" | component/unit | `... vitest run client/src/components/game/endScreens/` | ✅ | ⬜ pending |
| D-02/D-03 | team stats total = summed value; accuracy vs own team's value | unit | `... vitest run server/teamStatsManager.test.ts` | ❌ W0 | ⬜ pending |
| ESTM-03 | rewards exactly once; none added at agreement | integration | `... vitest run server/estimation.consensus.characterization.test.ts` | ✅ | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `shared/teamConsensus.ts` + `shared/teamConsensus.test.ts` — shared per-team status helper used by server and client
- [ ] `server/teamStatsManager.test.ts` — no coverage exists today
- [ ] Type changes first (`CompletedTicket` team-breakdown `present?`, `finalize_estimate` type, zod schema) so downstream tasks type-check

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Discussion screen readability for the host | D-10, D-14 | Visual clarity of team rows/badges in team colours | Two-team lobby: Dev votes 3,3,3; QA votes 5,8. Confirm "Agreed: 3" / "Split", QA pick buttons 5 and 8, Advance Now disabled, Finalize shows "3 + 5 = 8" |
| Solo battle still closes via "Advance Now (Host)" | D-05 | Needs running stack | `npx playwright test e2e/battle.spec.ts` |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 60s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
