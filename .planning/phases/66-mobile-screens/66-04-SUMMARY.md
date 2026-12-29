---
phase: 66-mobile-screens
plan: 04
subsystem: client
tags: [refactor, combat, react-hooks]

requires:
  - phase: 66-01
    provides: desktop-check reference comparison
provides:
  - useSpecialAttack and isSpecialSilenced
  - useShots, with the boss hit test and relay mapping passed in
  - useIncomingShots, with the screen mapping passed in
  - getProjectileEmoji in lib/projectiles
affects: [66-17, phone battle screen]

tech-stack:
  added: []
  patterns:
    - "Shared combat hooks read their newest callbacks through a ref, so listeners and shoot() keep one identity"

key-files:
  created:
    - client/src/lib/hooks/useSpecialAttack.ts
    - client/src/lib/hooks/useShots.ts
    - client/src/lib/hooks/useIncomingShots.ts
    - client/src/lib/projectiles/projectileEmoji.ts
  modified:
    - client/src/components/game/PlayerController.tsx

key-decisions:
  - "shoot() sends targetPlayerId to the relay only, not to the local projectile, because that is what desktop does today"

requirements-completed: []  # MOBL-02 and MOBL-05 are not complete; this plan only prepares them

completed: 2026-12-27
---

# Phase 66 Plan 04: Shared combat hooks Summary

**PlayerController's special attack, own shots and incoming shots now live in three hooks that the phone battle screen can use.**

## Task Commits

1. Special attack and cooldown: `8ab6f0a3`
2. Own shots: `08bad195`
3. Incoming shots: `d1d1f928`

## Verification

- Full suite (pre-commit, last commit): 243 files passed, 4093 tests passed, 3 skipped.
- `npm run check` and `npm run lint:names` pass. `npm run lint`: 0 errors, warnings only.
- `PlayerController.test.tsx` and `battleRenderScope.test.tsx` are unchanged.
- `git grep boss_ring_attack` finds nothing in PlayerController.tsx.
- `desktop-check.mjs --compare` exits 0 on all 9 screens.
- The wave-wide browser specs were not run here.

## Found, not fixed: Ctrl never hits a player

On desktop today a spectator's Ctrl shot flies at the nearest player, but the local
projectile has no `targetPlayerId`, so `attack_player` is never sent. On landing it takes
the boss hit test instead, and heals the boss if the point is inside the boss rectangle.
This was already so at `e95f9ead` and is left as it was, because desktop must not change.
66-CONTEXT.md describes Ctrl as hitting a player. The `attack_player` branch is kept in
`useShots.handleComplete` and tested, but nothing on screen reaches it.

## Deviations from Plan

- `useShots` tests the spectator branch by giving `handleComplete` a projectile with
  `targetPlayerId`, for the reason above.
- `onShoot` now goes through `shoot()`, so it would relay the shot if it were called.
  PlayerCharacter never calls it.

## For later plans

- `useShots({ player, gamePhase, emit, playHit, addAttackAnimation, isBossHit, toRelay })`:
  `shoot()` never changes identity.
- `useIncomingShots`: listeners register on `socket` and `playerId` only, so inline
  callbacks are fine. `heroCenter` must answer for your own id too.
- `useSpecialAttack`: call `use()` and read `cooldownMs`. Leave `findReviveTarget` out on
  phones.

## Self-Check: PASSED
