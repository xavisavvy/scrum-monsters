---
phase: 54-ability-effect-consumers-fight-simulator
plan: 04
subsystem: testing
tags: [fake-timers, devDependency, simulator]
requires: []
provides:
  - "@sinonjs/fake-timers ^15.5.0 as a devDependency for the out-of-Vitest simulator virtual clock (D-16)"
affects: [54-11, 54-12]
tech-stack:
  added: ["@sinonjs/fake-timers ^15.5.0 (dev)"]
  patterns: []
key-files:
  created: []
  modified: [package.json, package-lock.json]
key-decisions:
  - "Installed only after explicit human approval (package legitimacy gate); devDependency only"
requirements-completed: [BAL-02]
duration: 5min
completed: 2026-12-12
---

# Phase 54 Plan 04: fake-timers devDependency Summary

Installed `@sinonjs/fake-timers@^15.5.0` as a devDependency after the user approved the legitimacy checkpoint, so `npm run sim` can fake `setTimeout`, `setInterval` and `Date` outside Vitest.

## Tasks

| Task | Name | Commit |
|------|------|--------|
| 1 | Human verifies package (checkpoint) | approved in chat, no commit |
| 2 | Install devDependency and smoke-check | 6845434 |

## Verification

- `devDependencies['@sinonjs/fake-timers']` is `^15.5.0`; absent from `dependencies`.
- Smoke script under `npx tsx`: faked timeout fired, `Date.now()` advanced by exactly 1000.
- Types resolve (tsc on a temporary in-repo import reported no errors), so `@types/sinonjs__fake-timers` was not needed or installed.
- `npm run check` exits 0.
- `.planning/config.json` and `scripts/runner/local-runner.sh` remain modified and unstaged.

## Deviations from Plan

The plan said to type-check the scratch file from the scratchpad. It could not resolve the module from there (no node_modules above it), so I ran the same tsc check on a temporary file inside the repo and deleted it afterwards. Nothing else changed.

## Self-Check: PASSED

Commit 6845434 exists; package.json and package-lock.json committed; no stubs.
