---
phase: 66-mobile-screens
plan: 10
subsystem: ui
tags: [client, phone, battle, css-grid, container-queries]
requires:
  - phase: 66-03
    provides: useIsMobile right on the first render
  - phase: 66-05
    provides: useVoteSubmission
  - phase: 66-07
    provides: phone.css safe-area variables, MenuButton and GameMenu
provides:
  - "PhoneBattle: the phone battle grid, data-state, one menu button and the slots"
  - "phoneArena: PhoneArenaContext, usePhoneArena, createPhoneArena, phoneHeroSpot, PhoneVote"
  - "one empty slot file per part for wave 4"
affects: [66-14, 66-15, 66-16, 66-17, 66-18, 66-19, 66-20]
key-files:
  created:
    - client/src/components/game/phone/PhoneBattle.tsx
    - client/src/components/game/phone/PhoneBattle.test.tsx
    - client/src/components/game/phone/phone-battle.css
    - client/src/components/game/phone/phoneArena.ts
    - client/src/components/game/phone/{PhoneBossArea,WarningLine,VotePanel,VotedLine,TicketDetails,YourButtons,HeroLine,PhoneCombat,ActionButtons,BattleMenu,PhoneBar,BattleFloats,LimitBreak,PhoneDiscussion}.tsx
key-decisions:
  - "The bar box reaches the screen edges and PhoneBar adds its own safe padding, so insets are not applied twice"
  - "The menu button is placed by its data-testid, so BattleMenu needs no wrapper and no props"
requirements-completed: []
duration: 15min
completed: 2026-12-27
---

# Phase 66 Plan 10: Phone Battle Contracts Summary

**The phone battle now has its grid, shared refs and one file per part. No page mounts it yet.**

## Task Commits

1. Contracts, slots and grid: `2524f4da`
2. Tests: `3cc5ca36`

## Slots and props

All named exports in `client/src/components/game/phone/`. All return null.

| Export | Props | Owner | Rendered in state | Box |
|--------|-------|-------|-------------------|-----|
| `PhoneBossArea` | none | 66-14 | all | returns a fragment: `.pb-header` and `.pb-sprite` |
| `WarningLine` | none | 66-14 | inside PhoneBossArea | |
| `BattleMenu` | none | 66-19 | all | `MenuButton` as a top-level element |
| `HeroLine` | none | 66-16 | all but discussion | `.pb-heroes` |
| `VotePanel` | `{ vote: PhoneVote }` | 66-15 | voting | `.pb-panel` |
| `PhoneDiscussion` | none | 66-20 | discussion | `.pb-panel` |
| `ActionButtons` | none | 66-18 | voted | `.pb-actions` |
| `VotedLine` | `{ vote: PhoneVote }` | 66-15 | voted, spectator, reveal | `.pb-voted` |
| `PhoneBar` | none | 66-19 | all | `.pb-bar` |
| `PhoneCombat` | none | 66-17 | all | child of the root, not the grid |
| `BattleFloats` | none | 66-19 | all | child of the root, not the grid |
| `TicketDetails` | `{ open, onOpenChange, vote }` | 66-15 | all (dialog) | |
| `YourButtons` | none | 66-18 | inside TicketDetails | |
| `LimitBreak` | none | 66-20 | inside the sprite box (66-14 renders it) | |

## Arena (`phoneArena.ts`)

`usePhoneArena()` gives: `spriteBoxRef`, `registerHero(id, el | null)`, `getHeroCenter(id)`, `registerOverflow(el | null)`, `getOverflowCenter()`, `getOwnCenter()`, `getSpriteRect()`, `onSpriteTap` and `sendEmote` (refs, set `.current`), `openTicketDetails()`. Also exported: `PhoneArenaContext`, `createPhoneArena(openTicketDetails)` (for slot tests), types `PhoneArena`, `Point`, `PhoneVote`, `phoneHeroSpot(index)` with `PHONE_HERO_LEFT` 32, `PHONE_HERO_SPACING` 4, `PHONE_HERO_BOTTOM` 18.

## Names, areas and variables

- Root: `.phone-battle`, `data-phone-shell`, `data-testid="phone-battle"`, `data-state` = `voting | voted | spectator | reveal | discussion` (type `PhoneBattleState`). Then `.phone-battle-box` (size container `phone-battle`) and `.phone-battle-grid`.
- Grid areas: `header`, `boss`, `heroes`, `panel`, `actions`, `voted`, `bar`; sideways after voting also `menu` and `side`.
- Variables on the grid: `--hero-h` 64/44, `--vote-h` 52/44, `--submit-h` 48/44, `--voted-h` 44 upright and 60 sideways, `--panel-h`, `--menu-room-header`, `--menu-room-ticket`, `--menu-room-status`. `--vote-rows` is on the root.
- Menu selector: `.phone-battle-grid > [data-testid='menu-button']`.
- Test ids set here: `phone-battle` only.

## For later plans

- GamePage keys BattleScreen on the phase, so every phase remounts PhoneBattle: arena, pick and open dialogs start fresh.
- A spectator in reveal has state `reveal`, not `spectator`. VotedLine must read the team itself.
- Side padding of 8px is already on `.pb-heroes`, `.pb-actions` and `.pb-voted` (none on `.pb-panel`). Sideways, `.pb-voted` also has 8px below. `.pb-actions` has 8px below upright.
- `.pb-panel` is `--panel-h` tall or less. VotePanel fills it and scrolls only its grid.
- 66-14: PhoneBattle already draws the lair and the 20% layer. Set the sprite box with a callback ref (`ref={el => { arena.spriteBoxRef.current = el; }}`), since the ref holds an `HTMLElement`. `.pb-sprite` is already `position: relative`. The header's side padding is yours (8px was measured with).
- 66-19: PhoneBar's box is `48px + var(--safe-bottom)` and full screen width; pad it with the safe variables.
- 66-17 and 66-19: PhoneCombat and BattleFloats must position their own content.
- 66-20: the short discussion panel is `@container phone-battle (orientation: landscape) and (max-height: 363.98px)`.
- DOM order is header, sprite box, menu, so tab order reaches the attack button before the menu in every state.

## Verification

- `PhoneBattle.test.tsx`: 13 passed. Full suite (pre-commit): 254 files, 4195 passed, 3 skipped.
- `npm run check`, `npm run lint:names` pass. `npm run lint`: 0 errors, 70 warnings.
- No `position: fixed` in phone-battle.css; no `useGameState()` without a selector in `phone/`; BattleScreen does not mention PhoneBattle.
- Grid measured in Chromium with a throwaway page (real phone-battle.css, stand-in contents) at 375x667, 390x844 (insets 47/34), 375x548, 667x375, 844x390 (47/47/21) and 667x325, all five states: header, sprite, hero and panel heights match the UI-SPEC budgets and the menu button overlaps no row.
- `desktop-check.mjs --compare`: exit 0, 0 element differences.
- Wave-wide browser specs not run (after the wave is merged). No 66-02 files were needed.

## Deviations from Plan

- Added the `PhoneVote` type to `phoneArena.ts`.
- The bar extends into the safe areas, although the root pads them, because 66-19 has PhoneBar add its own safe padding.
- The worktree started behind the expected base and was reset to `c117a78a`.
- Commit trailer is `Claude Sonnet 5.6`, the model that ran, not the `Opus 5.6` line in the shared rules.

## Known Stubs

The fourteen slot files return null by design; 66-14 to 66-20 fill them.

## Self-Check: PASSED

The listed files are committed in 2524f4da and 3cc5ca36.
