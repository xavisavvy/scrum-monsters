---
phase: 66-mobile-screens
plan: 16
subsystem: ui
tags: [client, phone, heroes, battle]
requires:
  - phase: 66-10
    provides: PhoneBattle grid, .pb-heroes and the arena contract
  - phase: 66-08
    provides: PlayerChipName
  - phase: 66-03
    provides: clean combat state at every round start
provides:
  - "layoutHeroLine: who shows in the line, in which order, and how many are left"
  - "HeroLine, HeroPlace, EveryoneList (the Party dialog)"
  - "usePhoneHeroPosition: the fixed player_pos of a phone hero"
affects: [66-22, 66-25]
key-files:
  created:
    - client/src/components/game/phone/heroLineSlots.ts
    - client/src/components/game/phone/HeroPlace.tsx
    - client/src/components/game/phone/EveryoneList.tsx
    - client/src/components/game/phone/phone-heroes.css
    - client/src/components/game/AvatarDamageNumber.tsx
    - client/src/lib/hooks/usePhoneHeroPosition.ts
  modified:
    - client/src/components/game/phone/HeroLine.tsx
    - client/src/components/game/PlayerCharacter.tsx
    - client/src/components/game/BuffIconRow.tsx
key-decisions:
  - "An Out hero is picked like a standing one when the line is full (both cost 1 slot)"
  - "Phone popups are 12px and move inward at both ends so SILENCED stays on screen"
requirements-completed: []
completed: 2026-12-27
---

# Phase 66 Plan 16: Phone Hero Line Summary

**Phone heroes now stand in one line below the boss, with the rest one tap away behind `+N`, and desktop players get one fixed place for each.**

MOBL-01 and MOBL-02 are not marked complete; no page mounts PhoneBattle yet.

## Task Commits

1. Who fits: `78ac88f5`
2. The line: `ad548b15`
3. Fixed position: `2a9ef959`

## Verification

- `heroLineSlots.test.ts` covers every UI-SPEC table row and the sweep (283 to 600 wide, 1 to 32 players, 0 to 5 down, both bands).
- `HeroLine.test.tsx`: four looks, Out after `reviveEndsAt` with no event, `+25` and its dialog, same-name suffix, one hit redraws no sprite, popups, icons, arena registration.
- `PlayerCharacter.test.tsx` and `BuffIconRow.test.tsx` pass unedited.
- `usePhoneHeroPosition.test.ts`: once on entering, on reconnect, on index change, otherwise none.
- Full suite (commit hook): 263 files, 4285 passed, 3 skipped. `npm run check` clean, `npm run lint` 0 errors and 70 warnings, `lint:names` passes.
- `desktop-check.mjs --compare`: exit 0, 0 element differences.
- Looked at screenshots from a throwaway page (deleted) at 375x667, 375x548 and 667x375: nothing left the band.
- Wave-wide browser specs not run; they run after the wave is merged.

## Deviations from Plan

1. **[Rule 3] `BuffIconRow.tsx` edited (not listed).** It drew every icon at 24px. It now takes optional `size`, `max` and `hide`; desktop passes none.
2. `AvatarDamageNumber` takes an optional `y` (default -84, the desktop value), so the phone can start it at the band.
3. `+1` reads `1 more player. Show everyone` (the spec only gives the plural). It happens with four downed teammates.
4. Out is decided in HeroLine (one timeout at the earliest `reviveEndsAt`), because the layout needs it too. HeroPlace gets `state` as a prop.
5. Own `silenced` icon is hidden. The boss slow is not a player effect, so there was nothing else to hide.
6. Commit trailer is `Claude Sonnet 5.6`, the model that ran.

## Not in this plan

No `BLOCKED N` popup and no damage flash on phone heroes: the UI-SPEC and the task list neither.

## For later plans

- 66-25: the place is a `div` with `data-testid="hero-place"`, `data-player-id` and `data-state`. Make a downed place the Revive button there; the 4px above the tag is free for the channel bar. EveryoneList rows are `party-row`, with a `Condition` cell to extend.
- 66-17: `getHeroCenter` is the centre of the whole place; `+N` is registered only while it is shown. The arena contract is unchanged.
- 66-22: popups are under `[data-over-boss]` and rise into the sprite box.

## Known Stubs

None.

## Self-Check: PASSED

The listed files are committed in 78ac88f5, ad548b15 and 2a9ef959.
