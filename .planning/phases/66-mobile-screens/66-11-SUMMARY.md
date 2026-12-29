---
phase: 66-mobile-screens
plan: 11
subsystem: ui
tags: [client, ui, lobby, phone]
requires: ["66-02", "66-03", "66-07", "66-08", "66-09"]
provides:
  - "PhoneLobby frame: header, tabs, one scrolling area and a fixed bar"
  - "LobbyMenu: lobby settings, sound, settings, music status"
  - "Phone Party, Tickets and Invite tabs inside Lobby()"
  - "LobbySettingsDialog hideTrigger, LobbyReadyButton className"
affects: [66-20, 66-21, 66-26]
key-files:
  created:
    - client/src/components/game/phone/PhoneLobby.tsx
    - client/src/components/game/phone/PhoneLobby.test.tsx
    - client/src/components/game/phone/LobbyMenu.tsx
    - client/src/components/game/phone/phone-lobby.css
    - e2e/phone-wide/lobby.spec.ts
  modified:
    - client/src/components/game/Lobby.tsx
    - client/src/components/game/LobbySettingsDialog.tsx
    - client/src/components/game/LobbyReadyButton.tsx
    - client/src/components/game/PlayerActionsMenu.tsx
    - client/src/components/game/PlayerActionsMenu.test.tsx
key-decisions:
  - "The phone Invite tab builds the join address itself when the store has no invite link"
  - "The bar's marked element sits inside the safe areas; its painted box runs to the screen edges"
requirements-completed: []
duration: 30min
completed: 2026-12-27
---

# Phase 66 Plan 11: Phone Lobby Summary

**Behind the preview flag, the phone lobby now has Party, Tickets and Invite tabs, one scrolling area, a fixed chat and Ready or start bar, and a menu.**

MOBL-01 and MOBL-05 are not marked complete: the Tavern tab and switching the lobby on come in 66-21.

## Commits

| Task | Commit | Content |
|------|--------|---------|
| 1 | 9fad3155 | frame, tabs, bar, menu, dialog and button props |
| 2 | 13526ce0 | the three tabs filled from Lobby |
| 3 | 1e266a1f | wide spec and the fixes it and the screenshots led to |

## Acceptance results

Task 1:
- Arrow keys between tabs, menu rows for host, co-host and player, `Lobby settings` missing without the permission: tested in `PhoneLobby.test.tsx`.
- Remove co-host confirm: red on desktop, not on a phone (tested); the existing cases pass unedited.
- `phone-lobby.css` has no `position: fixed` (tested).

Task 2:
- `lobbyPermissions.static`, `canvasIndependence` and `jiraLinkGuard` pass unedited.
- The start button appears once, in the bar.
- `npx vitest run client/src/components/game client/src/lib/hooks`: 1211 passed. `npm run check` clean.

Task 3:
- `phone-wide.mjs lobby`: 3 passed, 29 to 36 s. One run while other agents loaded the machine took 112 s (marked `long`, all passed), so the spec was not split.
- `desktop-check.mjs --compare`: exit 0, 0 element differences on all nine states.
- `run.mjs e2e/overlays.spec.ts` (no preview flag): 4 passed, unedited.

Plan: full Vitest passed in the pre-commit hook; `npm run lint` 0 errors, 70 warnings; `lint:names` passes. The wave-level browser run was not run here.

## UI-SPEC table rows that needed another solution

- Copy Invite Link and QR: the store usually has no `inviteLink` (see below), so the phone tab falls back to `${origin}/join/<code>`, the same address the copy-code button copies. Joined players see the link and QR too.
- QR: shown directly, no toggle (spec choice 17).
- Tavern rows (scene, D-pad, Jump, screen shake, spell overlays): not on the phone yet (66-21).
- Emote: with no tavern on screen, the phone sends the emote with a position worked out from the window width. The sender sees no bubble until 66-21.

## Found, not fixed (desktop)

A host who creates a lobby from `/play` gets no `Copy Invite Link` or QR button. `lobby_created` is sent while `/play` is still mounted, and only `GamePage` stores `inviteLink`. Seen at phone size before the fallback; the desktop code path is the same. Desktop was left unchanged.

## Deviations from Plan

- **[Rule 1]** The Invite link fallback above.
- **[Rule 1]** `handleEmoteSubmit` no longer returns early on phones, where there is no tavern element.
- One `renderTicketTitle` helper gives both ticket lists the same Jira link and guard. Desktop markup is unchanged.
- `copyText` handles a refused clipboard on phones only.
- The retro glow's black stroke is turned off inside `.phone-lobby`. Portaled dialogs keep their shared styles; the menu title was readable in a screenshot.
- Commit messages carry `Co-Authored-By: Claude Sonnet 5.6`, the model that did the work.

## For later plans

- `PhoneLobby` shows the Tavern tab once it gets a `tavern` node. Its panel still needs `forceMount` and `visibility: hidden`, and the panels sit in the padded `.phone-lobby-content`.
- `.phone-lobby` is a size container (`phone-lobby`), so `position: fixed` inside it is relative to the shell.
- Change dots: the tab triggers are `relative`.
- `data-testid="phone-bar"` is the row inside the safe areas, not the painted bar.
- The Settings popover has no accessible name; specs find it by its text.

## Known Stubs

None. The missing Tavern tab is 66-21's work, and the lobby stays behind `usePhoneLayout()`.
