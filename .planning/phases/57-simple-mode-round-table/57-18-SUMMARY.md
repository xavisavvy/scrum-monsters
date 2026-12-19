---
phase: 57-simple-mode-round-table
plan: 18
subsystem: e2e
tags: [e2e, mobile, simple-mode, gap-closure]
requires: ["57-13", "57-14", "57-15", "57-16", "57-17"]
provides: ["Ungated 8/16/32-voter layout proof in a real browser", "Deterministic bot helper"]
affects: [SIMPLE-03, SIMPLE-04, SIMPLE-05, SIMPLE-06, SIMPLE-07, SIMPLE-09, SIMPLE-10, SIMPLE-11]
key-files:
  modified:
    - e2e/helpers/simple-table.ts
    - e2e/simple-table.spec.ts
    - .planning/REQUIREMENTS.md
decisions:
  - "No 57-13 model constants needed correction; every case passed against the real DOM"
metrics:
  completed: 2026-12-19
  tasks: 2
---

# Phase 57 Plan 18: Real-browser layout proof Summary

The `voters === 8` gate is gone: overlap and revealed-state checks now run for 8, 16 (long names) and 32 voters at all six sizes, and the full Simple table spec passes with one worker.

## Tasks

1. Bots resolve on the server's `session:team_changed` for their own player id (developers resolve at once, since the join default emits no event), replacing the 150 ms sleep (WR-07). `botSpecs` gained a `longNames` option. Commit 599c2bd9.
2. Matrix changed to `[8, 16, 32]`, 16-voter cases use `Bot<n> Longname Here`, both `if (checked)` wrappers removed. SIMPLE-11 marked Complete in REQUIREMENTS.md. Commit c8b08db3.

## Results

- Layout cases (voting and revealed, overlap, no sideways scroll, 44px hand cards and host-bar buttons, bar not covering hand): 18 of 18 passed, no retries. The 608x360 compact case is not in this matrix (six sizes only: 320x640, 375x667, 667x375, 640x900, 1024x768, 1280x800); all passed.
- Layout matrix run time: 3m17s (single worker).
- Full spec (25 tests, including rotation, seat stability, manual reveal, break and re-vote, auto-reveal, timer expiry @slow, axe): 25 passed in 6.0 min, one worker, against http://localhost:5002.
- `npm run check` and `npm run lint:names` exit 0. The pre-commit unit suite passed on both commits.
- Model corrections: none. tableGeometry.ts, TableSeat and SimpleTable untouched.

## Deviations from Plan

None. The dev server was already running (started by the orchestrator), so it was not started or stopped here.

## Notes

- CI cost: the 18 layout cases add about 3 minutes to the e2e job.
- Not pushed.

## Self-Check: PASSED
