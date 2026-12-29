---
phase: 66-mobile-screens
plan: 27
subsystem: client
tags: [client, cleanup, e2e]
requires:
  - phase: 66-26
    provides: the phone battle switched on
provides:
  - desktop battle without the branches only a phone could reach
  - e2e/phone-wide/bosses.spec.ts, all seven bosses
  - phoneCopy scan of every component a phone screen mounts
affects: [66-28]
key-files:
  created:
    - e2e/phone-wide/bosses.spec.ts
    - client/src/test/phoneCopy.test.ts
    - e2e/helpers/simple-measure.ts
    - e2e/phone-wide/simple-16.spec.ts
  modified:
    - client/src/components/game/PlayerController.tsx
    - client/src/components/game/BossDisplay.tsx
    - client/src/components/game/BossStatusStrip.tsx
    - client/src/components/game/BattleScreen.tsx
    - client/src/styles/mobile.css
    - e2e/new-bosses.spec.ts
    - e2e/phone-wide/simple.spec.ts
requirements-completed: []
completed: 2026-12-27
---

# Phase 66 Plan 27: Phone leftovers and the wide check Summary

The code only the old phone battle could reach is gone, all seven bosses pass the phone checks, and the wide run is green with no part over 90 seconds.

## Commits

- `013883b0` refactor(66-27): remove the code only the old phone battle could reach
- `70450069` test(66-27): keep the voting round open for the whole silence wait
- `5138231d` test(66-27): check all seven bosses and every line of the phone checks

## Removed tests and where each case is covered now

| Removed | Covered by |
|---|---|
| PlayerController: SPECIAL half of the silenced Cleric case | `phone/ActionButtons.test.tsx` "locks a silenced Cleric out of Heal party and the abilities" |
| PlayerController: disabled look of the SPECIAL button, Cleric only | same test, and "leaves a silenced Warrior the special attack" |
| PlayerController: a disabled mobile button is marked and does nothing | moved to `MobileControls.test.tsx` "marks only the locked button, and still lets a held one go" |
| BossDisplay: short phone title | `PhoneBossArea.test.tsx` (the phone names the boss itself); `BossDisplay.test.tsx` now asserts the full name |
| BossStatusStrip: portrait phone and covered-until-voted cases | no code left to cover; phones have `phone/VotePanel` |

## Checks that must pass (UI-SPEC)

Specs are in `e2e/phone-wide/` unless a path is given.

| Line | Spec | Test |
|---|---|---|
| Four sizes, notched ones with safe areas | every wide spec through `PHONE_SIZES` | e.g. voting "fibonacci: voting, a turn of the phone, ..." |
| 375x548 and 667x325 for voting, voted, discussion | voting, actions, discussion | "fibonacci: ...", "six buttons after voting, at every phone size", "a split, 16 players: ..." |
| Checks 1 to 10 (the checker itself) | `e2e/phone-layout.spec.ts` | "each of the ten checks reports its own planted fault and nothing else" |
| State: avatar | avatar | "avatar screen at {size}" |
| State: lobby tabs, host and player, 0 and 2 tickets | lobby | "host and player, without tickets and with two" |
| State: voting, Fibonacci and T-shirt, 200 characters | voting | "fibonacci: ...", "t-shirt sizes" |
| State: voted | voting, actions | "fibonacci: ...", "six buttons after voting, ..." |
| State: spectator | voting, actions | "spectator", "a spectator gets no buttons" |
| State: countdown | voting | "countdown: the last 30 seconds" |
| State: special warning | bosses, battle-shell | "{boss}: voting, voted and its warnings at every phone size", "the boss area holds its size at every phone size and state" |
| State: downed, as downed and as Bard with 3 down | revive | "tags, list and your own banner fit at every size" |
| State: discussion, 16 players, four roles; split, all ?, no team | discussion | "a split, 16 players: ...", "all unsure, 16 players: host and voter", "no team, 16 players: host and voter" |
| State: Limit Break | discussion | "Limit Break counts inside the boss box" |
| State: ticket complete, victory, session ended | end-screens | "battle: ticket complete and victory", "battle: session ended", "simple: ticket complete and victory" |
| State: Simple table | simple, simple-16 | "simple table with 8 voters", "simple table with 16 voters" |
| Players 1, 4, 8, 32 in the hero line | heroes | "the line holds 1, 4, 8 and 32 players" |
| Turning keeps the picked value | voting, discussion | "fibonacci: ...", "a split, 16 players: ..." |
| Turning keeps the open lobby tab | lobby | "turning the phone, the dialogs, a failed copy and the start button" |
| A tap on a vote button, bar or ability never shoots; a tap in the sprite box does | combat, voting, actions | "a tap on the boss attacks, a tap anywhere else does not", "fibonacci: ...", "six buttons after voting, ..." |
| Revive works from any place in the line | `phone/HeroLine.test.tsx` (new), revive | "revives from any place in the line, each tap for its own hero"; "a tap revives through the real server, ..." |
| A refused revive shows Revive again after 3s | revive | "a tap revives through the real server, a refusal says so, ..." |
| An Out hero has no button | `phone/HeroLine.test.tsx` (new) | "gives an Out hero no Revive button, in the line or in the list" |
| A sprite box tap in reveal or discussion does nothing | combat | "a tap on the boss attacks, a tap anywhere else does not" |
| A warning moves nothing by 1px | bosses, battle-shell | "{boss}: voting, voted and its warnings ...", "the boss area holds its size ..." |
| Abandon Quest needs the confirm | menu, end-screens | "the menu button, the dialogs, emotes, toasts and abandoning", "battle: abandoning from the menu" |
| Desktop 1280x720 lobby, battle, results unchanged | `scripts/e2e/desktop-check.mjs --compare` | 0 differences |
| Phone hero position on desktop | heroes | "desktop screens draw phone heroes low and near the middle" |

## Results

- `phone-wide.mjs --jobs 4`: 26 parts passed, none marked long, 249s.
- `run.mjs` (all specs): 78 passed, 94 skipped (the wide specs skip themselves there).
- `run.mjs e2e/phone-layout.spec.ts` with 1 worker: 4 passed, 18s including the server.
- `desktop-check.mjs --compare`: desktop is unchanged.
- Full Vitest (pre-commit): 277 files, 4477 passed, 3 skipped. `check`, `lint` (0 errors), `lint:names`, `build`: clean.
- 1000x500 without touch, voting: byte-identical PNG at the reference commit 614460e6, at the base 326ca6a5 and after.
- `git grep useIsMobile` in PlayerController.tsx and BossDisplay.tsx: nothing.
- phoneCopy mutations: `Click or press ESC` on phones, and a new `Click here` component imported by PhoneBar, both fail it.

## The silence test that failed once (e2e/new-bosses.spec.ts)

The Lich's silence is one of several patterns (weight 10 of 55, never twice running), it attacks about every 5s, and it picks 1 of the 2 fighters at random. The host has voted and the bot never does, so after the 3 minute round timer the server reveals and stops the attacks: the rest of the 420s wait could never succeed. Chance of no silence on the host was about 1.6% per size, about 8% per five sizes. The test now uses a 10 minute round, which brings it to about 1 in 19,000 per size. It is not zero, because the patterns are random; making the host the only possible target would have lost the long-name warning. What it checks is unchanged. No game bug.

## Deviations from Plan

1. **[Rule 1]** `BattleScreen.tsx` (not in the list): the hidden-until-voted panel and the small screen auto-expand could only happen on a phone, so they went too.
2. **[Rule 2]** `PhoneLobby.test.tsx` and `MobileControls.test.tsx`: tests the phoneCopy entries and the moved case need.
3. `HeroLine.test.tsx`: two tests for lines of the table that had none.
4. **[Rule 3]** `simple.spec.ts` was marked long (94s with 4 parts at once). Its body moved to `e2e/helpers/simple-measure.ts`, with 8 voters in `simple.spec.ts` and 16 in the new `simple-16.spec.ts` (53s and 56s). Nothing it checks changed.
5. `e2e/new-bosses.spec.ts`: the silence fix, asked for with this plan.

## Screenshots

Every state of the wide run was looked at once at 375x667 and 667x375. No phone layout change was needed.

Two things to know, neither changed:

- `lairs/golem_temple-lair.png` has a second golem painted into it, with a red ring under it. On phones it shows to the right of the boss (667x375, voted) and can read as a second boss or a boss warning. It is the art, so it needs a new picture.
- Sideways, an emote bubble from behind `+N` reaches over the vote panel for 3.5s. It takes no taps (noted in 66-22).

## Notes for later plans

- The `MobileControls` wrapper is no longer used by app code; the lobby uses only its D-pad and action pad.
- DEBT-06 for desktop stays open. Tablets and short windows without touch still use the desktop battle.

## Self-Check: PASSED
