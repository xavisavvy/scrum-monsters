---
phase: 60-new-class-combat-items
reviewed: 2027-01-02
depth: standard
reviewed_commit: 2ba55462
findings:
  critical: 0
  warning: 7
  info: 9
  total: 16
fixed: 9
open: 7
status: issues_found
---

# Phase 60 code review

Two reviewers read `git diff origin/main...HEAD`: one the server, shared code and CI, one the client and browser tests.
They read code and ran nothing. Not read: the art and perf scripts, `specs/asyncapi.yaml`, most of the unit tests and
parts of the new browser specs.

## Fixed

| ID | Severity | Where | Problem | Fix |
|----|----------|-------|---------|-----|
| SV-WR-01 | warning | `ItemManager.ts`, `useItemRefusals.ts` | Damage Boost and Shield Charm were used up for nothing once the boss was dead (against D-14) | Refused and kept, with a sentence each |
| SV-WR-02 | warning | `CombatManager.ts`, `ItemManager.ts` | A Revive Token could go to someone who moved to Spectators while down, and such a spectator could use items | Spectators are passed over and refused |
| CL-WR-01 | warning | `PlayerController.tsx` | The control reached by Tab was forgotten at every player update, so Space jumped instead of pressing it | Kept in refs |
| CL-WR-02 | warning | `PlayerController.tsx` | Older bug: a second Space in the air pressed an item that had been clicked earlier | Space never presses a button that was only clicked |
| CL-WR-03 | warning | `useSpriteAnimation.ts` | One frame outside the sheet when Oathbreaker or Monk turned sideways | Column kept inside the cycle |
| CL-WR-04 | warning | `ItemBar.tsx` | Keyboard focus was lost when the last of an item was used | Moves to a neighbour; holding Enter stops at the first item |
| CL-WR-05 | warning | `GamePage.tsx`, `useItemStore.tsx` | Item counts could carry over into another lobby, or new counts be wiped on arrival | The store remembers which lobby the counts belong to |
| CL-IN-02 | info | `LimitBreak.tsx` | Turning the phone during a combo kept the old toast offset | Measured again on resize |
| CL-IN-05 | info | `GamePage.tsx` | A variable sat between a comment and its function | Gone with CL-WR-05 |

All but the last two have a unit test.

## Open

| ID | Severity | Where | Problem | Why it stays |
|----|----------|-------|---------|--------------|
| SV-IN-01 | info | `CombatManager.ts` | A Revive Token can pick an ally who is offline | D-11 says "the least time left"; a change is the user's choice |
| SV-IN-02 | info | `abilityTypes.ts` | Supply Drop's text says "holding the fewest", but fighters come before downed allies | The user accepted this order at Stop 4 |
| SV-IN-03 | info | `CombatManager.ts` | An Artificer who joins mid-ticket brings Weak Point without the extra boss HP | Follows `main`'s rule that boss HP is set at ticket start |
| SV-IN-04 | info | `websocket.items.test.ts` | Waits a flat 150 ms in places | Has not failed; may on a very busy runner |
| CL-IN-01 | info | `ItemsPanel.tsx` | Its "closes itself" path can't run today, because the phase change removes the panel | Harmless |
| CL-IN-03 | info | `items.spec.ts` | The full-HP check could be upset by a boss hit | Local check only, and the boss waits for the first vote |
| CL-IN-04 | info | `artificer.spec.ts` | The claw check needs a good frame rate | Local check only; passed on every run |
