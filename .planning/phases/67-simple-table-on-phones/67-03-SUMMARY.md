---
phase: 67-simple-table-on-phones
plan: 03
subsystem: ui
tags: [client, hooks, host-actions, throwing]
requires:
  - phase: 67-01
    provides: "Desktop reference for the comparison after the wave"
provides:
  - "usePlayerActions(playerId): who may do what to a player, and the send"
  - "PlayerActionConfirm: the question before a host action, its wording and its own closing"
  - "useThrowItems(targetId, onThrown): reason, send, cooldown and hint for the four items"
affects: [67-10, 67-11]
tech-stack:
  added: []
  patterns: ["rules in a hook, markup in the desktop and the phone component"]
key-files:
  created:
    - client/src/components/game/usePlayerActions.ts
    - client/src/components/game/PlayerActionConfirm.tsx
    - client/src/components/game/PlayerActionConfirm.test.tsx
    - client/src/components/game/simple/table/useThrowItems.ts
    - client/src/components/game/simple/table/useThrowItems.test.tsx
  modified:
    - client/src/components/game/PlayerActionsMenu.tsx
    - client/src/components/game/simple/table/ThrowPicker.tsx
key-decisions:
  - "PlayerActionConfirm ignores a second press on its action while it fades out, so an event is sent once"
requirements-completed: []
completed: 2026-12-29
---

# Phase 67 Plan 03: Shared Player Rules Summary

**The rules for host actions and throwing moved out of the desktop menus into two hooks and one confirm dialog, and the desktop menus now use them.**

C4 and C5 are not marked complete: the phone panel comes in plan 10, and the desktop comparison runs after the wave is merged.

## Results

- The exports have the signatures of the plan.
- `PlayerActionsMenu` keeps its props, trigger, items, stopped events and focus rules. The dialog is still inside `MenuRoot`.
- `ThrowPicker` keeps its markup, arrow keys, sizes and the 18px reason line.
- The existing tests of the menu, the picker, the table, the lobby, the discussion and the phone are unedited and pass.
- `npm run check`, ESLint on the changed files and `npm run lint:names` pass. The whole unit suite passes in the commit hook.
- The remove question's text and the `throw_item` send are each in one non-test file.

## Deviations from Plan

None in behaviour. The tests are in the same commit as the code, not in a failing commit before it, because every commit has to be green.

The desktop comparison was not run here, as planned.

## For plans 10 and 11

- Keep `PlayerActionConfirm` mounted and pass `question={null}` to close it. Unmounting it cuts the fade-out.
- It closes a remove question by itself: when the player is back (with a toast), has left, or may no longer be removed. The caller only sets its question to null in `onClose`.
- Its clicks bubble through React to the parents of the component, although it renders in a portal.
- Without `onCloseAutoFocus`, focus goes back to what had it when the dialog opened, if that is still on the page.
- `usePlayerActions` is false for `canManage` and `canRemove` on the viewer's own id.
- `canManage` stays true for an offline player. The desktop menu greys those items out with `targetOffline`, and the phone has to do the same.
- `useThrowItems` reads the whole lobby, so it renders on every vote. Call it only from an open panel.
