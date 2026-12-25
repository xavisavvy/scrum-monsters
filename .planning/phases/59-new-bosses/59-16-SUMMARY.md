---
phase: 59-new-bosses
plan: 16
subsystem: testing
tags: [e2e, playwright, art-tooling, pillow, mobile-layout]

requires:
  - phase: 59-new-bosses
    provides: "boss card status row and phone strip (59-07), silence and drain UI (59-08), intro card (59-15), next-boss preload (b399f909)"
provides:
  - "Real-browser checks of Heisenbug and Meeting Lich at five screen sizes, run by one launcher"
  - "One-command art cleanup and one-command approval sheet"
  - "Seven fixes found by running the phase in a browser"
affects: [59 art approval, phone battle layout]

tech-stack:
  added: []
  patterns:
    - "Visibility is checked with elementFromPoint, not only with bounding boxes"

key-files:
  created:
    - e2e/new-bosses.spec.ts
    - scripts/e2e/forced-boss.mjs
    - scripts/art/prepare_boss_art.py
    - scripts/art/boss-approval-sheet.ts
    - server/vite.test.ts
  modified:
    - server/vite.ts
    - client/src/components/game/Lobby.tsx
    - client/src/components/game/BossDisplay.tsx
    - client/src/components/game/BossDisplay.test.tsx
    - client/src/components/game/BossStatusStrip.tsx
    - client/src/components/game/BattleScreen.tsx

key-decisions:
  - "The phone strip is drawn above the bottom HUD; on 667x375 there is no free space for it elsewhere"
  - "On screens 500px high or less the ability bar starts at 188px instead of 208px"

requirements-completed: [BOSS-07, BOSS-08, BOSS-10]

duration: 75min
completed: 2026-12-25
---

# Phase 59 Plan 16: Browser checks and art tools Summary

**Both new bosses pass real-browser checks from intro card to Victory line at five screen sizes, after seven fixes, and the art cleanup and approval sheet are each one command.**

## Performance

- **Duration:** about 75 min
- **Started:** 2026-12-25T11:55Z
- **Completed:** 2026-12-25T13:10Z
- **Tasks:** 2
- **Files changed:** 11

## Task Commits

1. **Task 1: browser checks and launcher** - `79c7d6c6` (test), with fixes `3f3eaf6f`, `00f3b6cf`, `8b9849b9`, `b003d480`, `8384f6f7`
2. **Task 2: art scripts** - `37e8aad3` (feat)

## Verification

- `node scripts/e2e/forced-boss.mjs`: exit 0. heisenbug 29 passed and 10 skipped, meeting-lich 27 passed and 12 skipped, bug-hydra 5 passed.
- Port 5015 held by another listener: the launcher exits 1 without running a test, and the listener stays up.
- After a pass, a forced failure (`--timeout=1500`) and Ctrl+C: nothing answers on 5015. The Ctrl+C check needed Ctrl+C re-enabled in the helper, because the tool shell hands down "ignore".
- Without `E2E_FORCED_BOSS`: 39 of 39 skipped. With `BASE_URL` set, `playwright.config.ts` starts no server.
- `npm test`: 235 files, 3975 passed, 3 skipped. `npm run check` and `npm run lint:names` clean. `npm run lint`: 0 errors, 70 warnings.
- Art scripts, with generated shapes: the cleanup gives 1024x1024 RGBA with a clear corner and a 1408x768 RGB lair; leftover magenta exits 1; an already transparent input is kept; the sheet holds all 14 victory lines and both intro texts. `package.json` is unchanged and no image was added.
- Card height, measured at `68cf8f5c` in a temporary worktree (since removed): 228, 196, 196, 228, 196px for 375x667, 768x1024, 1280x720, 667x375, 844x390.

## Deviations from Plan

### Auto-fixed Issues

1. **[Rule 3] The dev server exited when a browser logged an error.** Vite 8 turns `forwardConsole` on under an AI agent's environment, and the forwarded error reaches a logger that calls `process.exit(1)`. Fixed in `server/vite.ts` with a unit test. `3f3eaf6f`
2. **[Rule 1] A double click on the start button sent `start_battle` twice.** The second one raised an error toast over the intro card's title and X. Guarded in `Lobby.tsx`; covered by the browser check, no unit test. `00f3b6cf`
3. **[Rule 1] MISS popups began off screen at 667x375**, where the sprite starts above the top edge. `BossDisplay.tsx`, with a unit test. `8b9849b9`
4. **[Rule 1] The phone strip overlapped the item bar** at 375x667 and 667x375 when the boss name wraps. `BossStatusStrip.tsx`. `b003d480`
5. **[Rule 1] The phone strip was painted under the bottom HUD** at 667x375. Its boxes passed every check, so the spec now also asks what is drawn on top. It now sits above the HUD (z-index 101, where the UI-SPEC says 40). `b003d480`
6. **[Rule 1] A three-line strip ended 1px below the screen** at 667x375. Top is now capped. `b003d480`
7. **[Rule 1] The "Silenced Ns" caption was hidden under the HUD** at 667x375. The ability bar now starts 20px higher on short screens. `BattleScreen.tsx`. `8384f6f7`

### Spec and tooling differences

- The boss art doesn't exist yet. Layout runs serve SVG stand-ins (1024x1024 and 1408x768) through `page.route`; intro checks also run with the art missing.
- With a forced boss the next boss is the same sprite, so the preload check renames `nextBossSprite` in transit and asserts the server sent the real one. Art for the next boss is requested before Next Ticket.
- Next Ticket opens no card with a forced boss (one intro per game), so held Enter and double click are checked on Begin only.
- Where the card and panel cover the whole sprite (667x375), the attack is the Ctrl key.
- The launcher finds the Playwright CLI with `createRequire`, because a worktree has no `node_modules` of its own.
- The art check reads images with `python -I`, which needs `site.addsitedir` to find Pillow.

## Issues seen and not fixed

- **For the user:** at 667x375 the strip covers part of the HUD's "Battle Progress" while a warning or Phased out shows. The boss card reaches into the HUD there, so no free space exists.
- On short landscape phones the item bar is hidden behind the bottom HUD (it starts at 288px, the HUD at about 272px).
- On phones a long boss title wraps, so the card sits under the timer and settings, and the ability buttons cover part of the HP bar.
- The "Phase N of M" line uses the ticket count for M.
- On a portrait phone the rotate prompt opens while the intro card is still fading out, so both show for a moment.
- Until the lair art arrives, the lair's alt text shows in the top left corner behind the intro card.
- The Victory art is the existing per-phase portrait, though its alt text says "{boss} defeated".
- In one early run a held Enter card stayed 5.2s (limit 4.2s). It did not recur.

## Known Stubs

None in the code. The four boss and lair images are still to come from the user.

## Threat Flags

None. The launcher binds a development server on port 5015 and removes `DATABASE_URL`, `UPSTASH_*` and `AUTH0_*` from its environment.

## Self-Check: PASSED

All created files exist, and commits `3f3eaf6f`, `00f3b6cf`, `8b9849b9`, `b003d480`, `8384f6f7`, `79c7d6c6`, `37e8aad3` are on the branch.
