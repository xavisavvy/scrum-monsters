---
phase: 67-simple-table-on-phones
plan: 01
subsystem: testing
tags: [e2e, desktop, desktop-regression]
requires: []
provides:
  - "Desktop reference of this phase in ~/.scrum-monsters-desktop-ref-67, 13 screens, from untouched client, server and shared code"
  - "Recorded Simple screens: simple-voting, simple-voted, simple-popover, simple-discussion, simple-discussion-split"
affects: [67-simple-table-on-phones plans 02-14]
tech-stack:
  added: []
  patterns: ["scroll to the top before a record: boxes are measured from the window"]
key-files:
  created: []
  modified:
    - e2e/desktop-reference.spec.ts
key-decisions:
  - "The new screens are recorded with the page scrolled to the top, so an earlier click cannot shift every box"
requirements-completed: []
completed: 2026-12-29
---

# Phase 67 Plan 01: Desktop Reference Summary

**The desktop Simple table is recorded at 1280x720 in five states, from code that equals `main`, and two comparisons in a row found no difference.**

C5 is not marked complete: this plan only makes it checkable. Plans 02 to 14 have to keep it true.

## The command for plans 02 to 14

From the repo root, in Git Bash (about 70 s; it starts and stops its own server):

```bash
DESKTOP_REF_DIR="$HOME/.scrum-monsters-desktop-ref-67" node scripts/e2e/desktop-check.mjs --compare
```

It must end with "desktop is unchanged". Never pass `--capture --force` on this folder once client code has changed.

- Folder: `C:\Users\Preston\.scrum-monsters-desktop-ref-67`
- Commit in its `meta.json`: `0241e47369b7f5e72ebb52309dec3d76afc12e34`

## Commits

| Task | Commit | Content |
|------|--------|---------|
| 1 | 0241e473 | test "simple voted, popover and discussion" in desktop-reference.spec.ts |
| 2 | none | the reference is outside the repo; the spec needed no fix |

## Results

| Run | Processor load before | Result |
|-----|-----------------------|--------|
| Capture | 55% | 4 tests passed, 13 screens |
| Compare 1 | 58% | 0 differences on all 13, "desktop is unchanged" |
| Compare 2 | 56% | 0 differences on all 13, "desktop is unchanged" |

- Up to 1.51% of pixels differed on `victory` (compare 1), and 0.04% or less on two other screens. Pixels never decide the result. All four new screens were at 0.00%.
- `git diff main -- client server shared` is empty at the captured commit.
- The old reference's `meta.json` still says 614460e6, 2026-12-27T18:27:50.617Z.
- Five `record(page, "simple-...")` calls. ESLint and `npm run check` pass; `npm run lint` has 0 errors.
- No `IGNORE` entry was added.

## Deviations from Plan

**1. [Rule 1 - Bug] Scroll to the top before the new records**
- **Found during:** Task 1, in a trial capture into a temporary folder
- **Issue:** clicks had scrolled the page by 442 to 464 px. Boxes are measured from the window, so they depended on that offset, and the seats were outside the pictures.
- **Fix:** the new test scrolls to the top before each record. The popover opens from there.
- **Commit:** 0241e473

## Limits of the reference

- **The Nudge button is not covered.** `record()` hides it on purpose, so the older reference stays comparable. The host bar is therefore recorded without it. A plan that changes `NudgeButton` or its place on desktop needs another check.
- The pictures show the top 720 px only. The result boxes, bench, hand and host bar are below that, but their boxes and styles are in the JSON and are compared.
- Toasts are left out, as before.

## Self-Check: PASSED

The reference folder with `meta.json`, commit 0241e473 and the spec file exist.
