---
phase: 66-mobile-screens
plan: 06
subsystem: ui
tags: [react, hooks, refactor, boss, emotes]
requires:
  - phase: 66-01
    provides: desktop-check.mjs and the desktop reference
provides:
  - "useBossEffects(boss): hit flash, explosion and death sounds, music fade, crit, hit and miss popups"
  - "usePhaseLook(isBossDead): phase-out look of the sprite"
  - "useBattleEmotes({ getOwnPosition }): emotes by player id and sendEmote(message)"
affects: [66-mobile-screens phone battle plans]
tech-stack:
  added: []
  patterns: ["screen effects live in hooks, so a second layout reuses them"]
key-files:
  created:
    - client/src/lib/hooks/useBossEffects.ts
    - client/src/lib/hooks/useBossEffects.test.ts
    - client/src/lib/hooks/usePhaseLook.ts
    - client/src/lib/hooks/useBattleEmotes.ts
    - client/src/lib/hooks/useBattleEmotes.test.ts
  modified:
    - client/src/components/game/BossDisplay.tsx
    - client/src/components/game/BattleScreen.tsx
key-decisions:
  - "One emote timer per player; a renewed emote restarts its 3.5 seconds"
  - "The death explosion timers are cleared on unmount, as the plan requires"
requirements-completed: []
duration: 30min
completed: 2026-12-27
---

# Phase 66 Plan 06: Boss Effects and Battle Emotes Summary

**The boss sounds, flash, death animation, popups, phase-out look and battle emotes are now three hooks that any layout can use; BossDisplay and BattleScreen call them.**

MOBL-02 is not marked complete: the phone screens come later.

## Commits

| Task | Commit | Content |
|------|--------|---------|
| 1 | 87b80471 | useBossEffects, usePhaseLook, BossDisplay |
| 2 | b620dd67 | useBattleEmotes, BattleScreen |

## Acceptance results

- Boss effect tests (7): one explosion per new boss_hit, none for a repeated render or a boss_miss; four explosions and one fade on defeat; reset for a new boss; no timer after unmount. Pass.
- `BossDisplay.test.tsx` passes unedited.
- Emote tests (5): receive, local echo, removal after 3.5 s, renewed emote, no timer or listener after unmount. Pass.
- `node scripts/e2e/desktop-check.mjs --compare`: exit 0, 0 element differences on all nine states.
- `npm run check` and `npm run lint:names` pass; `npm run lint` has 0 errors (70 warnings).
- Full Vitest suite: 4086 passed, 3 skipped.
- The wave-level browser specs were not run here; they are for after the wave merge.

## Desktop change for the walkthrough

A second emote by the same player within 3.5 seconds now stays for its full time. Before, the first emote's timer removed the newer text early.

## Deviations from Plan

1. **Explosion timers on unmount.** The four death explosions were untracked timeouts. To leave no timer after unmount they are now cleared too, so if the boss view unmounts within 0.8 s of the defeat, the later explosions are not played. Before, they played anyway.
2. **BattleScreen no longer subscribes to the socket**, which only the moved listener used.
3. **Commit model line.** The shared rules name Opus 5.6; both task commits and this one carry Sonnet 5.6, the session's attribution and the model that wrote them. The two task commits were reworded with a rebase of this branch before this summary.

## Flaky test seen

`server/websocket.gameModeReconnect.test.ts` ("a host switch reaches every client...") failed once in a pre-commit run (`expected [] to have a length of 1`). It passed alone (4 of 4) and in the next two full runs. These commits change no server code.

## For later plans

- Mount only one `useBossEffects` user at a time, or sounds play twice. A newly mounted user with an already defeated boss replays the death animation and sounds, as BossDisplay does today. This matters if a layout switch (for example on rotation) swaps boss views.
- The hook does not draw. A phone boss view must render the flash, the explosion animation and the popups, and call `flash()` on tap unless `usePhaseLook(...).state` is `'out'`.
- Call `useBattleEmotes` once, in BattleScreen, and pass `emotes` and `sendEmote` down. `getOwnPosition` returns screen pixels. Render `message` as React text only (T-66-12).

## Known Stubs

None.

## Self-Check: PASSED

The five created files exist and commits 87b80471 and b620dd67 are in the log.
