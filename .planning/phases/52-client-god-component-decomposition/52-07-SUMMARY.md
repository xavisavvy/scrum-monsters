---
phase: 52-client-god-component-decomposition
plan: 07
subsystem: client-combat-ui
tags: [downed, revive, uat-gap, client]
requires: []
provides:
  - Q revives only for healer-role classes
  - reviveEndsAt stored from combat:player_downed
  - DownedOverlay (countdown, healer cue, knocked-out text)
  - downed marker on PlayerCharacter
affects: [PlayerController, PlayerCharacter, eventHandlers]
key-files:
  created:
    - client/src/components/game/DownedOverlay.tsx
    - client/src/components/game/DownedOverlay.test.tsx
  modified:
    - client/src/components/game/PlayerController.tsx
    - client/src/components/game/PlayerController.test.tsx
    - client/src/components/game/PlayerCharacter.tsx
    - client/src/components/game/PlayerCharacter.test.tsx
    - client/src/lib/socket/eventHandlers.ts
    - client/src/lib/socket/eventHandlers.test.ts
key-decisions:
  - "No new socket event and no shared type change: countdownSeconds plus the existing PlayerCombatState.reviveEndsAt field carry the revive window."
  - "Healer set derived from AVATAR_CLASSES role === 'healer', never hardcoded."
duration: short
completed: 2026-12-10
---

# Phase 52 Plan 07: Downed state UX (client half) Summary

A non-healer's Q now always fires the special attack, and a downed player sees a banner with a live revive countdown and the healers who can revive them. No new socket event was needed: `countdownSeconds` from `combat:player_downed` plus the existing `reviveEndsAt` field are enough.

## Tasks

| Task | Commit | Result |
|------|--------|--------|
| 1. Q revive only for healers | 789e284 | Warrior/Rogue beside a downed teammate emit attack_boss, never revive_start; Cleric keeps heal_party; Paladin/Bard still revive |
| 2. Store revive window, avatar marker | f167bfb | `reviveEndsAt = Date.now() + countdownSeconds*1000` on downed, cleared on revive and on heal above 0 hp; `isDowned` prop on PlayerCharacter with `downed-marker`, grayscale and death animation |
| 3. DownedOverlay and wiring | 88c9080 | Self-ticking banner (heading, countdown, healer cue, knocked-out text at 0); wired for the local player; `isDowned` passed to local and remote avatars |

## Verification

- vitest: PlayerController, PlayerCharacter, DownedOverlay, eventHandlers all green (existing MAINT-06/11 guards included). A full run at the Task 1 commit hook also passed (1141 tests).
- `npm run check` clean, `npm run lint` 0 errors (5 pre-existing warnings), `npm run lint:names` clean.
- No change under `shared/`.

## Deviations from Plan

- Worktree HEAD was at 9f0f040, not the required base; reset to 21ea73e per the branch check.
- Task 1's first commit attempt failed commitlint on body line length; recommitted with wrapped body. No code change.
- No other deviations.

## Known Stubs

None.

## Threat Flags

None. Overlay shows only class names and the player's own countdown (T-52-07-02).

## Self-Check: PASSED
