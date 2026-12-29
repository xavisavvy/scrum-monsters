---
phase: 66-mobile-screens
plan: 21
subsystem: ui
tags: [client, ui, lobby, phone]
requires: ["66-08", "66-11", "66-12"]
provides:
  - "Tavern tab: full scene, D-pad and Jump beside it, frame loop off while closed"
  - "useLobbyChangeCues and the gold dot on a closed tab"
  - "The phone lobby is live for every phone, Battle and Simple"
affects: [66-26, 66-27, 66-28]
key-files:
  created:
    - client/src/lib/hooks/useLobbyChangeCues.ts
    - client/src/lib/hooks/useLobbyChangeCues.test.ts
    - e2e/phone-wide/tavern.spec.ts
  modified:
    - client/src/components/game/Lobby.tsx
    - client/src/components/game/TavernScene.tsx
    - client/src/components/game/TavernScene.test.tsx
    - client/src/components/game/phone/PhoneLobby.tsx
    - client/src/components/game/phone/PhoneLobby.test.tsx
    - client/src/components/game/phone/phone-lobby.css
    - e2e/phone-layout.spec.ts
    - e2e/overlays.spec.ts
    - e2e/new-bosses.spec.ts
    - e2e/phone-wide/battle-shell.spec.ts
key-decisions:
  - "Lobby settings dialog stays open across a desktop to phone resize; its state already sat above the layouts"
  - "On phones remote spawn slots wrap inside the shorter screen side"
requirements-completed: []
duration: 60min
completed: 2026-12-27
---

# Phase 66 Plan 21: Tavern Tab and Switch Summary

**Phones now get the four-tab lobby: the Tavern shows the scene with walking and jumping controls beside it, and a gold dot marks changes on a closed tab.**

## Commits

| Task | Commit | Content |
|------|--------|---------|
| 1 | c73fb823 | Tavern tab, frame loop, releasing held directions |
| 2 | 7d3b3f80 | change dots, `useIsMobile()` in Lobby |
| 3 | 914add8a | browser checks, spell banner size |

## Acceptance results

Task 1:
- Unit tests cover the frame loop off and on, the hidden panel (inert, not `display: none`) and release on tab change, turn, page hide and page leave. The release tests fail with the release removed.
- Same canvas element after switching tabs: checked in `tavern.spec.ts`.

Task 2:
- Tests cover each cause, own changes, first load, reconnect and clearing.
- `git grep usePhoneLayout -- Lobby.tsx` finds nothing.
- Coachmarks for all three lobby steps open on screen at 375x667 and 667x375.

Task 3:
- `run.mjs e2e/phone-layout.spec.ts e2e/overlays.spec.ts` (chromium): 7 passed. The new CI session took 3.4 s.
- `phone-wide.mjs lobby tavern`: lobby 3 passed; tavern 4 tests passed (walking 59 s; the two walkthrough tests after a test-side fix).
- Simple suite: chromium 47 of 47. Firefox 46 of 47; `auto-reveal ... after the last vote` (desktop size) hit the 30 s test limit and passed alone in 17 s.
- `desktop-check.mjs --compare`: exit 0, 0 element differences.
- `phone-wide.mjs avatar`: 8 passed. `battle-shell`: 3 of 3 parts passed after the fix below.
- `forced-boss.mjs heisenbug`, three phone-size intro card tests: 3 passed.
- Full Vitest (commit hook), `npm run check`, `npm run lint` (0 errors, 70 warnings), `lint:names`: pass.

## Deviations from Plan

- **[Rule 3]** `e2e/new-bosses.spec.ts` (not in the plan) opened a lobby at phone width without tabs; it now uses `openLobbyTab`.
- **[Rule 1]** `e2e/phone-wide/battle-shell.spec.ts` (not in the plan) found the ticket field by the desktop placeholder, so all three boss parts timed out. It has had the phone lobby (preview flag) since 66-11. It now uses the label.
- **[Rule 2]** `TavernScene.test.tsx` (not in the plan) holds the frame loop test.
- **[Rule 1]** The layer in front of the avatars swallowed the tap that makes your own avatar jump; it lets taps through on phones.
- **[Rule 1]** Other players who had not moved yet were drawn off the narrow scene. On phones their spawn slot wraps inside the shorter screen side, so name tags can now sit close together.
- **[Rule 1]** Turning upright after walking right left your own avatar off the scene; it is moved back inside.
- **[Rule 1]** The spell banners were cut off in the small scene; they are smaller there.
- `useLobbyChangeCues` takes `selfId`, `ownTicketIds` and `resetKey` besides the planned inputs. `resetKey` counts `lobby_sync` and `system:full_state`.
- `overlays.spec.ts` needed no dialog change: the open dialog survives the layout swap.
- `simple-table.spec.ts` and `simple-throw.spec.ts` needed no edit.
- Commit messages name Claude Sonnet 5.6, the model that did the work.

## Found, not fixed

- **Lobby walkthrough is skipped for new players (all devices, older than this plan).** `TutorialOverlay` starts `walkthrough:lobby` while the avatar screen is up (the phase is already `lobby`), finds no target and completes it within about a second. `tavern.spec.ts` reloads the lobby to check the coachmarks.
- The phone lobby menu has no way to replay the walkthrough.

## For later plans

- `usePhoneLayout()` is now used only by `BattleScreen` (66-26).
- The Tavern panel sits beside `.phone-lobby-content`, not inside it; the content box is hidden while the Tavern is open.

## Known Stubs

None.
