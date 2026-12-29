---
phase: 66-mobile-screens
plan: 01
subsystem: testing
tags: [e2e, playwright, tooling, desktop-regression]
requires: []
provides:
  - "scripts/e2e/server.mjs: shared local server helper with a port claim"
  - "node scripts/e2e/run.mjs <spec>: any browser spec against its own server"
  - "node scripts/e2e/desktop-check.mjs --compare: proof that desktop did not change"
  - "Desktop reference for nine states, taken from untouched client, server and shared code"
affects: [66-mobile-screens plans 02-28]
tech-stack:
  added: []
  patterns: ["local browser runners claim a port by listening on port+20000 before starting a server"]
key-files:
  created:
    - scripts/e2e/server.mjs
    - scripts/e2e/run.mjs
    - scripts/e2e/desktop-check.mjs
    - e2e/desktop-reference.spec.ts
  modified:
    - scripts/e2e/forced-boss.mjs
key-decisions:
  - "Game over is reached through the real server (a second voter reports its own boss damage), not by injecting store state"
  - "Elements that look and sit the same are paired whatever their key, so a new plain wrapper is not a difference"
requirements-completed: []
duration: 30min
completed: 2026-12-27
---

# Phase 66 Plan 01: Desktop Reference Summary

**The nine desktop screens are recorded at 1280x720 outside the repo, and `node scripts/e2e/desktop-check.mjs --compare` (about 45 s) fails on any moved, added, removed or restyled element.**

MOBL-05 is not marked complete: this plan only protects desktop; the phone screens come later.

## Commits

| Task | Commit | Content |
|------|--------|---------|
| 1 | 614460e6 | shared server helper, run.mjs, forced-boss.mjs uses the helper |
| 2 | 46294ca6 | desktop-reference.spec.ts, desktop-check.mjs |

The reference was captured from 614460e6 (in `meta.json`) with client/, server/ and shared/ clean. It is in `~/.scrum-monsters-desktop-ref`.

## Acceptance results

Task 1:
- `forced-boss.mjs bug-hydra`: 5 passed, exit 0, nothing listening on 5015 afterwards.
- With a dummy server on 5015: exit 1, "port 5015 is already in use", dummy still answered.
- `grep -c net.connect scripts/e2e/forced-boss.mjs`: 0.
- In a worktree without `.env` or `node_modules`, with dummies on 5000 and 5030: run.mjs took port 5031, 5 passed and 1 skipped, both dummies still answered.
- `e2e/visual/...` and `-- -u` (also `--update-snapshots=all`, `e2e/visual`): exit 1 before a server starts.

Task 2:
- Two comparisons in a row: exit 0, 0 element differences on all nine states, 45 s each.
- 3px top margin on the boss card title: exit 1, names `heading "Bug Hydra of 2 Challenges (2 Warriors)"` moved from y 34 to 37.
- Border color on the boss card and background on the side panel (neither has text): exit 1, `borderTop ... rgb(75, 85, 99) -> rgb(239, 68, 68)` and `backgroundColor ... rgba(0, 0, 0, 0.95) -> rgba(30, 58, 138, 0.95)`.
- All temporary edits reverted: `git diff --stat client server shared` empty.
- Two at once: both exit 0, ports 5016 and 5017, separate run folders. Also five at once (one a worktree capture, one a worktree compare): all passed, ports 5016 to 5020, about 70 s each.
- Without the variable: 3 skipped.
- A second reference captured by the header's rebuild steps compared clean from the main checkout.
- `npm run lint`: 0 errors (70 warnings, none in these files). `npm run lint:names` passes. Vitest (pre-commit): 4074 passed, 3 skipped.

## Deviations from Plan

**1. [Rule 1 - Bug] Two runners started together could share one server.** Both would see the same port free, and the loser's health check would be answered by the winner. `server.mjs` now claims a partner port (port+20000) before starting. It also exports `startOnFreePort`, `startProcess` and `ROOT`.

**2. [Rule 1 - Bug] Values that differ between runs, found by comparing:** boss victory lines (picked from the random ticket id, and they wrap differently), vote speeds, the newcomer avatar dropping through the lobby door at a random spot, and the 10 s team attack over the discussion. The first two are replaced by tokens, the avatar is excluded, and the walk waits for the attack and its callout to end.

**3. Screenshots hide the ignored elements instead of masking them.** The tavern canvas fills the lobby, so a mask painted the whole picture over.

`game-over` needs no store injection (see key decisions); the host watches as a spectator there.

## For later plans

- Run `node scripts/e2e/desktop-check.mjs --compare`; it works from any worktree. On failure read `runs/<time>-<pid>/<state>.txt`; DOM-path keys come with the element's classes.
- Do not use `--capture --force` after desktop code has changed. Rebuild steps are in the script header.
- **Not watched** (can change unnoticed): battle heroes (`[data-damaged]`), lobby avatars and the newcomer drop, lobby clouds, the tavern canvas, iframes, toasts, hit and XP numbers. Also screens not walked: reveal, non-host and non-spectator variants, dialogs and menus, ticket-less lobby.
- Lobby states depend on `div.z-10.transition-all.duration-100`, `div.left-0.bottom-0[style*="will-change"]` and `[style*="moveClouds"]` to leave out movement. A plan that changes those classes will see differences on `lobby-host`.
- The walk uses the labels "Confirm Avatar", "Begin Battle", "Submit Score: N", "Advance Now (Host)", "Next Ticket", "LIMIT BREAK" and the helpers in `e2e/helpers/`. If a helper changes, keep it working at 1280x720.
- Pixel percentages are information only. The boss title glow (about 0.6%) and the victory boss art (up to 1.7%) vary between identical runs.
- A cold dev server can take about 16 s to show the lobby when two browser runs with many workers share the machine, past the 15 s in `solo-battle.ts`. One `battle.spec.ts` run failed that way beside `forced-boss.mjs`, and passed alone.
- Run folders are never deleted automatically (about 5 MB each); clear `~/.scrum-monsters-desktop-ref/runs` when it grows.

## Known Stubs

None.

## Self-Check: PASSED

The four created files exist, and commits 614460e6 and 46294ca6 are in the log.
