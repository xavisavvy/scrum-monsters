---
phase: 52
plan: 09
subsystem: game/class-mastery
tags: [gap-closure, dev-tooling, security, class-mastery, websocket]
dependency_graph:
  requires: []
  provides: [dev_grant_class_xp, ClassMasteryManager.grantClassXPToTier, isDevGrantAllowed]
  affects: [server/websocket.ts, shared/gameEvents.ts, shared/socket-schemas.ts, client AbilityBar]
tech_stack:
  added: []
  patterns: [environment-allowlist-fail-closed, structural-socket-type-for-handler-tests]
key_files:
  created:
    - server/devClassXPGrant.ts
    - server/devClassXPGrant.test.ts
    - client/src/components/game/DevClassXPGrant.tsx
    - client/src/components/game/DevClassXPGrant.test.tsx
  modified:
    - shared/classMasteryTypes.ts
    - shared/gameEvents.ts
    - shared/socket-schemas.ts
    - shared/socket-schemas.test.ts
    - server/domains/ClassMasteryManager.ts
    - server/domains/ClassMasteryManager.test.ts
    - server/websocket.ts
    - client/src/components/game/AbilityBar.tsx
decisions:
  - "Server gate is an allowlist (NODE_ENV exactly development or test), stricter than 'refuse in production': unset or unexpected NODE_ENV fails closed."
  - "dev_grant_class_xp is intentionally NOT in specs/asyncapi.yaml: it is a dev-only control and should not be advertised in the public API spec."
  - "Added ClassXPSource = XPSource | 'dev_grant' in classMasteryTypes.ts instead of widening progressionTypes XPSource (client Records keyed by it would break)."
  - "Handler registered unconditionally in websocket.ts so production refusals are exercised and logged."
metrics:
  completed: "2026-12-10"
  tasks: 3
  files_created: 4
  files_modified: 8
---

# Phase 52 Plan 09: Dev-only class XP grant Summary

Dev-only, server-gated class-XP grant end to end: DEV buttons beside the ability bar emit `dev_grant_class_xp`, a handler refuses unless NODE_ENV is development/test, and `ClassMasteryManager.grantClassXPToTier` raises the caller's current class to Expert/Master through the normal `awardClassXP` path, so xp_awarded/tier_up reach the client and abilities unlock live (UAT Tests 7 and 8; the manual re-run is in plan 52-11).

## Tasks

| Task | Name | Commit |
|------|------|--------|
| 1 | grantClassXPToTier + dev_grant_class_xp contract (schema, registry parity 49) | ac32562 |
| 2 | Server handler with environment allowlist, wired into websocket.ts | b6af593 |
| 3 | DEV-only grant buttons in AbilityBar | 876690a |

## Security

- T-52-09-01: `isDevGrantAllowed` allowlist; tests cover production, undefined, staging, development.
- T-52-09-02: zod enum via the `on()` gateway; no client amount, player id or class (identity from socket.data, class from server state).
- T-52-09-03: `socketLogger.warn` on every refusal with socket id and NODE_ENV.
- T-52-09-05: component returns null unless `import.meta.env.DEV`.

## Deviations from Plan

None. The worktree base was reset to 21ea73e as instructed (the plan files were absent from the initial HEAD). The specs/asyncapi.yaml omission is a plan-directed choice, noted above.

## Verification

`npm run check`, eslint on touched files and `npm run lint:names` clean; targeted vitest suites pass, and the pre-commit hook ran the full suite on each commit.

## Known Stubs

None.

## Self-Check: PASSED
