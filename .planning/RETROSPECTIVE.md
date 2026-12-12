# Project Retrospective

*A living document updated after each milestone. Lessons feed forward into future planning.*

## Milestone: v6.0 — Maintainability & Extensibility

**Shipped:** 2026-12-11
**Phases:** 6 (47-52) | **Plans:** 26 (incl. 6 gap-closure plans in Phase 52)

### What Was Built
- Data-driven registries: every ability effect applies; class and boss data are `Record<Union, ...>` registries checked by `tsc`
- Testability seams: constructable `GameStateManager`, first-class `damageInterceptor`, `wireDomains` factory, server mock socket
- Single sources of truth: derived `teams[]`, CombatManager owns boss HP and revival, field-scoped Zustand selectors
- Compile-time event contract: typed emit, `satisfies` parity guards, `Sequenced<T>`, `registerSynced*Handler` helpers
- Client decomposition: Lobby.tsx and PlayerController split along verified seams, with a tested buff reducer

### What Worked
- Following the review council's ordering (test seams, then state consolidation, then large refactors) meant every later refactor had characterization tests to lean on
- Phases 47-51 and the first five Phase 52 plans ran from 2026-06-21 to 2026-06-24; plans with no file overlap ran as parallel waves
- Perf guardrails written as acceptance criteria (render-count tests, no fresh selector objects) kept the refactors from regressing the 60fps loops
- Live UAT and live re-checks found real problems that unit tests passed: healer threat, the downed UX, the re-vote scale, and each audit gap was verified in a real game before it was marked resolved

### What Was Inefficient
- Phase 52 stalled for about five months between the code plans (2026-06-24) and UAT (2026-12-10), so six gap-closure plans landed long after the original work
- Phase verifications all passed, yet the milestone audit's cross-phase trace found a blocker (INT-1: consensus rewards never fired in live play) and four wiring gaps; per-phase checks don't see flows that cross domains
- The bookkeeping lagged: v6.0 never got a REQUIREMENTS.md section, only 3 of 26 SUMMARYs filled `requirements-completed`, and v5.0 itself was never archived until this close

### Patterns Established
- `Record<Union, ...>` registry plus derived lookups for any per-class/per-boss/per-effect data
- `satisfies` parity maps between wire events, the client bridge and the Zod schemas
- Pure reducers and helpers (`buffReducer`, `applySpellEffects`, `worldToPercent`) pulled out of components so they can be unit-tested
- Reproduce first, then fix, for UAT gaps; record the live check in the UAT or audit file

### Key Lessons
1. Run a cross-phase integration trace before calling a refactor milestone done; "each phase verified" does not mean the flows still connect.
2. When a refactor leaves two copies of a model (GameState vs EstimationManager), check which one live play actually feeds before wiring subscribers to it.
3. Put new requirements in REQUIREMENTS.md at milestone start and archive each milestone when it ships; reconstructing them later costs a session.
4. Don't let UAT trail the code by months; schedule it right after the last plan.

### Cost Observations
- Model profile: balanced (planner opus, executor sonnet)
- Notable: the long UAT gap, not execution, set the milestone's calendar length

---

## Cross-Milestone Trends

### Process Evolution

| Milestone | Phases | Key Change |
|-----------|--------|------------|
| v6.0 | 6 | Review-council-seeded roadmap; perf guardrails as acceptance criteria; audit with cross-phase integration trace before close |

### Cumulative Quality

| Milestone | Code size at ship | Notes |
|-----------|-------------------|-------|
| v5.0 | — | 825 tests passing at ship |
| v6.0 | ~69k lines TS (client/server/shared) | 1,199 tests (91 files) passing at close; 18/18 requirements; 6/6 phase verifications passed |

### Top Lessons (Verified Across Milestones)

1. Archive each milestone when it ships (v5.0 was missed and had to be archived at v6.0 close).
