---
phase: 66-mobile-screens
plan: 19
subsystem: ui
tags: [client, ui, mobile, menu, popover]
requires:
  - phase: 66-07
    provides: GameMenu, MenuButton, menu rows
  - phase: 66-09
    provides: PHONE_PILL_PADDING, usePillBar, usePhoneToastArea
  - phase: 66-10
    provides: BattleMenu, PhoneBar and BattleFloats slots
  - phase: 66-17
    provides: arena.sendEmote
provides:
  - "BattleMenu: the menu button, its rows and the Emote, Team Stats and Abandon dialogs"
  - "PhoneBar: portrait, health and tickets done, with a details popover"
  - "BattleFloats: celebrations and tracker, with a box over the boss sprite"
affects: [66-20, 66-24]
key-files:
  created:
    - client/src/components/game/phone/BattleMenu.test.tsx
    - client/src/components/game/phone/PhoneBar.test.tsx
    - client/src/components/game/phone/phone-bar.css
  modified:
    - client/src/components/game/phone/BattleMenu.tsx
    - client/src/components/game/phone/PhoneBar.tsx
    - client/src/components/game/phone/BattleFloats.tsx
    - client/src/components/game/EmoteModal.tsx
    - client/src/components/game/FloatingXPManager.tsx
    - client/src/components/game/TeamCelebration.tsx
    - client/src/components/game/LevelUpCelebration.tsx
    - client/src/components/game/LevelUpCelebration.css
    - client/src/components/game/LevelUpCelebration.test.tsx
    - client/src/components/game/XPBar.css
    - client/src/components/game/phone/phone-vote.css
key-decisions:
  - "Shared celebration pieces take a contained prop; desktop passes nothing"
  - "BattleFloats mounts each piece only in the phases DesktopBattle does"
requirements-completed: [MOBL-01, MOBL-02, MOBL-04, MOBL-05]
duration: 30min
completed: 2026-12-27
---

# Phase 66 Plan 19: Phone Menu, Bottom Bar and Celebrations Summary

**The phone battle now has one menu button, a one-line bottom bar with your details a tap away, and celebrations that stay over the boss.**

`requirements-completed` copies the plan. The requirements are not marked complete.

## Task Commits

1. Battle menu: `5eea1993`
2. Bottom bar and celebrations: `3a9f18d8`

## Acceptance results

- Menu rows for host, co-host, player and spectator in battle and discussion, the emote being sent, Abandon only after the confirm, focus back on the menu button: `BattleMenu.test.tsx`. Pass.
- HP and ticket names, the popover for a host, a co-host and a player, each celebration component mounted exactly once: `PhoneBar.test.tsx`. Pass.
- Level-up hint: `Tap to skip` with `level-up-skip--phone` on a phone, desktop text and class as before. Existing cases pass unedited.
- Full suite (pre-commit): 268 files, 4352 passed, 3 skipped. `npm run check`, `lint` (0 errors, 70 warnings), `lint:names` pass.
- `desktop-check.mjs --compare`: exit 0, 0 element differences in all nine states.
- `phone-wide.mjs battle-shell`: passed for all three bosses at all six sizes, after the ticket row fix below.
- Browser at 375x667 and 667x375 (throwaway spec, deleted): bar, details, menu, emote, XP number, team celebration and level-up looked at. All legible. `checkLayout` empty for the battle and the menu.

## Deviations from Plan

1. [Rule 1] `phone-vote.css` changed (not listed, owned by 66-15): sideways, the ticket row's box ran under the menu button (`menu-button overlaps ticket-row by 44x44`), which only showed once the button existed. The row now gets narrower instead of padding itself.
2. EmoteModal had no key or Click wording, so only the 16px input changed.
3. On phones the team celebration does not bounce or ping (it would leave the box), and has an opaque background with 12px text.
4. On phones the experience numbers start in the middle of the boss box with a hard black outline.
5. The first run of the full suite failed once on my own timer test (clock read at module load); fixed before the commit.
6. Commit trailer is `Claude Sonnet 5.6`, the model that ran.

`TierUpToast` is mounted nowhere, so there was nothing to move.

## For later plans

- 66-24: the details popover is not a dialog to `checkLayout`, so with it open the check reports the vote buttons under it as covered (upright). That is expected for an open popover. It carries `data-over-boss`.
- The toast area is the sprite box (`[data-testid="phone-floats"]`), set by BattleFloats. No other battle part may call `usePhoneToastArea`.
- Upright, `Tap to skip` sits over the lower edge of the Submit button. It is readable and never blocks a tap.
- The wave-wide run in the plan's verification section was not run; it belongs after the wave is merged.

## Known Stubs

None added. LimitBreak and PhoneDiscussion remain for 66-20.

## Self-Check: PASSED

The listed files are committed in 5eea1993 and 3a9f18d8.
