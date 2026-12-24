---
phase: 58-throwing
reviewed: 2026-12-24
depth: standard
files_reviewed: 87
findings:
  critical: 0
  warning: 4
  info: 8
  total: 12
fixed: 7
open: 5
status: issues_found
---

# Phase 58 code review

Two reviewers read the phase's changes (`git diff origin/main...main`): one the server, shared code and scripts, one the
client and browser tests. They read code and ran nothing. Every warning was then checked against the code; all four were
real and are fixed, each with a test that fails on the old code. Neither reviewer found a way for a refused throw to
show that someone opted out. The client reviewer didn't read most unit test files line by line.

## Fixed

| ID | Severity | Where | Problem | Fix |
|----|----------|-------|---------|-----|
| CL-WR-01 | warning | `ThrowLayer.tsx` | Turning a phone left splats and block poses at the old avatar size, clipped, for up to 4 s | Measured again when the table changes size |
| CL-WR-02 | warning | `throwStore.ts` | The same result twice within 3 s was read once by a screen reader | The live region is emptied for 100 ms first |
| CL-WR-03 | warning | `throwPrefs.ts` | A throw in an older second tab could undo a saved opt-out | Only the changed field is saved |
| SV-WR-01 | warning | `ThrowManager.ts` | Hits split when a player left and rejoined, so the title could name the wrong person, or one person twice | Hits are summed by name |
| CL-IN-01 | info | `ThrowSwitch.tsx` | A co-host's tap replaced their own saved room settings with the lobby's | Only the throwing choice is saved |
| CL-IN-02 | info | `simple-throw.spec.ts` | The "layer moves nothing" check could not fail for the bug it describes | It now also checks that the layer covers the table exactly |
| CL-IN-04 | info | `ThrowLayer.tsx` | A new object on each render defeated the class move memo | Computed once, with the measurements |

## Open (in `deferred-items.md`)

| ID | Where | Problem |
|----|-------|---------|
| CL-IN-03 | `TableSeat.tsx` | If the target leaves while the picker is open, keyboard focus drops to the page |
| SV-IN-01 | `throwableTypes.ts` | With 32 players all throwing without pause, the lobby cap of 8 a second drops about half, silently |
| SV-IN-02 | `ThrowManager.ts` | Leaving and rejoining resets a thrower's 2-second wait; the hit limit and lobby cap still hold |
| SV-IN-03 | `websocket.ts` | No test fails if the per-connection flood caps are removed |
| SV-IN-04 | `ThrowManager.ts` | A first vote cast during discussion doesn't count towards the class-move unlock |
