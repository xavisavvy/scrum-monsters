---
phase: 66-mobile-screens
plan: 17
subsystem: ui
tags: [client, phone, combat, touch, emotes]
requires:
  - phase: 66-04
    provides: useShots, useIncomingShots
  - phase: 66-06
    provides: useBattleEmotes
  - phase: 66-10
    provides: phoneArena, PhoneCombat slot
  - phase: 66-14
    provides: sprite box that calls arena.onSpriteTap
provides:
  - "PhoneCombat: tap to attack, own, ring and other players' shots, arena.sendEmote"
  - "EmoteBubbles"
  - "useIncomingShots: fromWorldPercent is told which end of a ring shot it maps"
affects: [66-16, 66-19, 66-22]
key-files:
  created:
    - client/src/components/game/phone/PhoneCombat.test.tsx
    - client/src/components/game/phone/EmoteBubbles.tsx
    - client/src/components/game/phone/EmoteBubbles.test.tsx
    - client/src/components/game/phone/phone-combat.css
  modified:
    - client/src/components/game/phone/PhoneCombat.tsx
    - client/src/lib/hooks/useIncomingShots.ts
key-decisions:
  - "A tap is one shot; the shot's landing is the only attack_boss and hit sound"
  - "Ring shots are placed around your hero by their percent offset from your place in the line"
requirements-completed: [MOBL-02, MOBL-05]
duration: 15min
completed: 2026-12-27
---

# Phase 66 Plan 17: Phone Combat Summary

**A tap on the boss area of a phone now shoots and damages the boss, incoming shots are drawn and can hit, and emote bubbles show in battle.**

`requirements-completed` copies the plan. The requirements are not marked complete.

## Task Commits

1. Tap, shots and boss hits: `d09e7184`
2. Emote bubbles: `2df2175a`

## Acceptance results

- Sideways rectangle: `player_projectile` at once, one `attack_boss` on landing. Pass.
- Nothing in reveal or discussion. A downed player may shoot, as `handleScreenPointerDown` has no downed check. One `boss_damage_player` for a ring shot on you, none for a far one. Pass.
- Spectator: one `attack_boss` on landing, no `attack_player`. Pass.
- Listeners and the tap handler are gone after unmount. Pass.
- Bubbles: left and right edge, hidden hero, 100 characters, removal after 3.5 seconds, no overlap, never above the header. Pass.
- Browser (throwaway spec, deleted afterwards): a touch tap at the left edge and the centre, upright (375x667) and sideways (667x375), the Enter key, and a tap after voting each sent exactly `player_projectile`, `attack_boss`, and boss HP fell by one hit. A tap on the header sent nothing. `checkLayout` was empty, also with a bubble up.
- `npm test` (pre-commit): 259 files, 4234 passed, 3 skipped. `npm run check`, `lint` (0 errors), `lint:names` pass.
- `desktop-check.mjs --compare`: exit 0, 0 element differences.

## Boss ring hits: phone against desktop

The server sends 6 ring shots around every standing player, and every shot landing within 300px hurts (2 to 4).

- **Phone:** the whole line fits inside 300px, so all nearby rings hit. Measured: 6 hits for your own ring, 12 with one more phone player's ring. So about 6 per standing player in the line, per ring.
- **Standing desktop player:** measured 0 hits from their own ring at 1280x720 and 1920x1080. The game sends their start position (100px, 100px as percent) and draws ring targets from the top, while they stand near the bottom.

This needs a balance decision. In the first browser run, 36 injected hits downed the phone player. A large team on phones would go down fast once the boss rings often. One option is to let only your own 6 shots fly to you. Nothing was changed for it, since the plan asks for the 300px rule and for this note.

## Deviations from Plan

1. `useIncomingShots.ts` changed (not listed): `fromWorldPercent` takes an optional `'start' | 'target'`. Without it the screen cannot tell a ring shot from another player's shot target. PlayerController ignores it.
2. The relayed start is `y = 100 - 18`. `phoneHeroSpot` counts from the bottom (player positions), projectiles count from the top.
3. 66-14-SUMMARY says to send `attack_boss` as `handleBossAttack` does. Doing that at the tap and again on landing would be two attacks, so only the landing sends it.
4. Commit trailer is `Claude Sonnet 5.6`, the model that ran.

## For later plans

- 66-19: send emotes with `arena.sendEmote.current(message)`.
- 66-16: bubbles and shots start at the centres given to `registerHero` and `registerOverflow`. Until then they use the bottom middle of the sprite box. The ring offsets assume `player_pos` sends `phoneHeroSpot(index)`.
- Bubbles sit 36px above a hero's centre. They place again when emotes change or the window resizes.
- The combat layer is `.pb-combat` (z-index 10, `data-over-boss`).

## Known Stubs

None added.
