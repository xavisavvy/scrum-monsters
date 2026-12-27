---
phase: 59-new-bosses
reviewed: 2026-12-26
depth: standard
reviewed_commit: f4b39485
findings:
  critical: 0
  warning: 3
  info: 4
  total: 7
fixed: 6
open: 1
status: issues_found
---

# Phase 59 code review

Two reviewers read `git diff origin/main...HEAD`: one the server, shared code and scripts, one the client and browser
tests. They read code and ran nothing. The client reviewer read only part of the unit test files. The browser run done
at the same time turned up two test problems, listed last.

## Fixed

| ID | Severity | Where | Problem | Fix |
|----|----------|-------|---------|-----|
| CL-WR-01, SV-IN-01 | warning | `CombatManager.ts`, `index.ts`, `GamePage.tsx` | Older bug: abandoning during Limit Break left the countdown running in the lobby, and it could freeze over the next boss | Abandon and party wipe cancel it, and a new battle clears it on screen |
| CL (note to server) | info | `CombatManager.ts` | Older bug: a team attack within 500 ms of the next ticket hit the next boss | The pending hit is cancelled with its fight |
| CL-WR-02 | warning | `useBossIntro.ts`, `BossIntroCard.tsx` | Leaving the page with the intro card open brought it back later, over live voting | The card's clock runs on while the player is away |
| CL-WR-03 | warning | `BossStatusRow.tsx` | Screen readers heard "Meeting Lich of 3 Challenges (4 Warriors) is silencing Sam" | Only the boss's name is spoken |
| CL-IN-01 | info | `BossStatusRow.tsx` | The phased-out chip could show a wrong number for one frame | Read from the clock at render |
| CL-IN-02 | info | `ComboNotification.tsx` | A fading combo banner could play again at the reveal | Timed from the combo, not from the mount |

All but the `GamePage.tsx` line have a unit test.

## Open

| ID | Severity | Where | Problem | Why it stays |
|----|----------|-------|---------|--------------|
| SV-IN-02 | info | `EstimationManager.ts`, `BossIntroCard.tsx` | Reloading in the last moments of the 4 s intro shows the card for a fresh 4 s | A tap closes it, the server's clock is right, and nothing is lost |

## Browser tests corrected

- The boss card height on phones is now 164px, not 228px, because the title was shortened at walkthrough Stop 8.
- "Held for the whole intro" counted samples, so a busy machine failed it. It now measures elapsed time.
