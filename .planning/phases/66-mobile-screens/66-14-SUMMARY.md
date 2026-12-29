---
phase: 66-mobile-screens
plan: 14
subsystem: ui
tags: [client, phone, battle, boss, playwright]
requires:
  - phase: 66-06
    provides: useBossEffects, usePhaseLook
  - phase: 66-10
    provides: PhoneBattle grid, phoneArena, slot files
provides:
  - "PhoneBossArea: boss name, HP bar, warning line, sprite box and popups"
  - "WarningLine: the one 16px warning line"
  - "BattleScreen picks PhoneBattle or DesktopBattle with usePhoneLayout()"
  - "e2e/phone-wide/battle-shell.spec.ts"
affects: [66-17, 66-18, 66-19, 66-20, 66-22, 66-24, 66-26]
key-files:
  created:
    - client/src/components/game/phone/PhoneBossArea.test.tsx
    - client/src/components/game/phone/WarningLine.test.tsx
    - e2e/phone-wide/battle-shell.spec.ts
  modified:
    - client/src/components/game/phone/PhoneBossArea.tsx
    - client/src/components/game/phone/WarningLine.tsx
    - client/src/components/game/phone/phone-battle.css
    - client/src/components/game/BattleScreen.tsx
key-decisions:
  - "A boss area mounted in reveal or scoring hands useBossEffects an undefeated boss, so a death is not replayed where desktop shows no boss"
  - "Warnings are set on the app's store in the browser spec, so every boss gets all three"
requirements-completed: [MOBL-01, MOBL-02, MOBL-03, MOBL-04]
duration: 20min
completed: 2026-12-27
---

# Phase 66 Plan 14: Phone Boss Area Summary

**The phone battle now shows the boss with its name, HP bar and one warning line, behind the preview flag; the frame holds its height budgets at six phone sizes.**

`requirements-completed` copies the plan. The requirements are not marked complete: the other parts are still stubs.

## Task Commits

1. Boss area and warning line: `fbef4a54`
2. Choice of layout and browser checks: `353105a0`

## Acceptance results

- Warning order, silent live region before voting, one call per pointer tap and per keyboard press, no button in reveal and discussion, `Heal {name}` for a spectator: covered by `PhoneBossArea.test.tsx` and `WarningLine.test.tsx`. Pass.
- One `boss_hit` plays one explosion sound. Pass.
- Without the preview flag a phone shows today's battle (spec test 2). Full suite in pre-commit: 256 files, 4212 passed, 3 skipped.
- `node scripts/e2e/phone-wide.mjs battle-shell`: passed for bug-hydra, heisenbug and meeting-lich at all six sizes. Sprite box at or above budget minus 1px, `checkLayout` empty, same element after each turn, no warning moved name, HP bar, warning line or sprite box.
- `desktop-check.mjs --compare`: exit 0, 0 element differences (victory 1.38% of pixels differ, as reported by the script).
- `npm run check`, `npm run lint` (0 errors, 70 warnings), `lint:names`: pass.
- The wave-wide browser run is left for after the wave is merged.

## Deviations from Plan

1. The CSS went into the Task 1 commit, since the boss area needs it to fit.
2. "Keep their 20px size": hit numbers are 20px; CRIT and MISS keep their `FloatingDamage` sizes, as on desktop.
3. WarningLine also carries the "Boss slowed for N seconds" announcement, which lived in the Slowed chip that phones no longer draw.
4. The boss keeps today's orange ring from phase 2 on.
5. The spec also checks reveal and discussion (set on the store) and the flag-off battle.
6. Commit trailer is `Claude Sonnet 5.6`, the model that ran, not the `Opus 5.6` line in the shared rules.

## For later plans

- The sprite box only calls `arena.onSpriteTap.current(point)` and flashes. **66-17 must do the attack itself** (`attack_boss` and the hit sound, as `handleBossAttack` does on desktop) as well as the shot. Nothing is sent from a phone tap until then.
- DesktopBattle holds the emote bubbles and modal, E hint, team stats, XP numbers, level-up, countdown, combo, team celebration and rotate prompt. The phone battle has none of these until its slots draw them. `useBattleEmotes` is called in DesktopBattle only, so PhoneCombat calls it for phones.
- Crit, hit and miss popups are in `.pb-popups` (data-over-boss) inside the box, which clips (`overflow: hidden`). LimitBreak is the last child of the box, and in battle that box is a button, so LimitBreak must hold no controls.
- `useBossEffects` is used by PhoneBossArea; mount no second user.
- Desktop replays a boss death when discussion mounts; the phone does the same, not more.

## Known Stubs

None added. LimitBreak (66-20) and the other slots are still the 66-10 stubs.

## Self-Check: PASSED

The listed files are committed in fbef4a54 and 353105a0.
