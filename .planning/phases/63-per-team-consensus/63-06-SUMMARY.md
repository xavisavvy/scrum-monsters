---
phase: 63-per-team-consensus
plan: 06
subsystem: estimation
tags: [estimation, socket, contract, security]
requires: [63-03]
provides:
  - finalize_estimate per-team wire contract (type + strict zod schema)
  - handler with static rejection messages for every reason
  - handler-driven suites on the per-team rule
affects: [63-07]
key-files:
  modified:
    - shared/gameEvents.ts
    - shared/socket-schemas.ts
    - shared/socket-schemas.test.ts
    - shared/clientEventSchemas.contract.test.ts
    - server/websocket.handlers.ts
    - server/websocket.ts
    - server/coHostPermissions.test.ts
    - server/gameState.discussionFinalize.test.ts
    - server/estimation.consensus.characterization.test.ts
    - server/estimation.characterization.test.ts
requirements-completed: [D-01, D-06, D-07, D-08, D-09, D-10, D-12]
completed: 2026-12-16
---

# Phase 63 Plan 06: Per-team finalize contract Summary

`finalize_estimate` now carries `{ developers?, qa? }` validated by a strict zod schema (old `{ estimate }`, strings, NaN, Infinity and forged keys rejected). The handler copies only the two known keys, passes them to `hostFinalize`, and answers every refusal reason with a static, id-free message.

## Commits
- 273cd6c feat(api): per-team finalize_estimate payload with strict schema (task 1)
- c0bca53 feat(game): finalize handler passes per-team picks with full rejection table (task 2)
- 7398089 test(game): move handler-driven suites onto the per-team finalize rule (task 3)
- 63-03 landed alongside: b58c985 (see 63-03-SUMMARY.md)

## Verification
- `npm test`: 172 files, 2254 tests passed (run by the pre-commit hook on every commit)
- `npx tsc --noEmit -p .`: only `client/src/components/game/Discussion.tsx` (old `{ estimate }` emit, fixed by 63-07); no server/ or shared/ errors
- `npm run lint:names` passes

## Deviations from Plan
- [Rule 1 - test expectation] In the "all-? team needs a deck pick while QA stays locked" test, `finalize(HOST, { qa: 5 })` returns `pick_required` (not `team_locked`) because `hostFinalize` checks teams in order (developers, then qa) and Developers' missing pick fails first. The test sends `{ developers: 5, qa: 5 }` to reach QA's lock and notes the ordering.
- The hook-driven commit sequence differs from "one commit per plan" for 63-03; see its summary.

## Known Stubs
None.
