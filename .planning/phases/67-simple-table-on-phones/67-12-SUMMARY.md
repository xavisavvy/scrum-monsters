---
phase: 67-simple-table-on-phones
plan: 12
subsystem: testing
tags: [e2e, layout]
requires:
  - "67-11: PhoneSimple and the browser helpers botSpecs, castVote, revealCards, tapsCount"
provides:
  - "e2e/helpers/simple-measure.ts: opens a Simple game on phones and checks the screen at every UI-SPEC size"
  - "Nine wide specs, simple*.spec.ts"
affects: [67-13, 67-14]
tech-stack:
  added: []
  patterns: ["a test can read, hold back and add to a page's game connection (SimplePhone.wire)"]
key-files:
  created:
    - e2e/phone-wide/simple-viewers.spec.ts
    - e2e/phone-wide/simple-results.spec.ts
    - e2e/phone-wide/simple-teams.spec.ts
    - e2e/phone-wide/simple-expiry.spec.ts
    - e2e/phone-wide/simple-moves.spec.ts
    - e2e/phone-wide/simple-taps.spec.ts
    - e2e/phone-wide/simple-connection.spec.ts
  modified:
    - e2e/helpers/simple-measure.ts
    - e2e/phone-wide/simple.spec.ts
    - e2e/phone-wide/simple-16.spec.ts
key-decisions:
  - "The connection icon is tested with the server's restart notice, the only time it shows on this screen"
requirements-completed: []
completed: 2026-12-30
---

# Phase 67 Plan 12: Measuring the Phone's Simple Screen Summary

**The phone's Simple screen fits in Chromium at all eight UI-SPEC sizes, in the states listed below. No bug was found, so no client code changed.**

C1 to C4 are measured here but not marked complete: plan 13 and the walkthrough follow.

## Commits

| Task | Commit message | Content |
|------|----------------|---------|
| 1 | 0af717b7 test(game): measure the phone's Simple screen with 8 and 16 voters | Helper, simple, simple-16 |
| 2 | e62cc43a test(game): measure the phone's Simple screen for every viewer and result | viewers, results, teams, expiry |
| 3 | 2332b785 test(game): check turning, the reveal, secrecy and connection on phones | moves, taps, connection |

## Results

| Part | Run 1 | Run 2 |
|------|-------|-------|
| simple | 48 s | 45 s |
| simple-16 | 49 s | 47 s |
| simple-viewers | 60 s | 56 s |
| simple-results | 57 s | 54 s |
| simple-teams | 68 s | 63 s |
| simple-moves | 81 s | 76 s |
| simple-taps | 44 s | 45 s |
| simple-connection | 39 s | 37 s |
| simple-expiry | 90 s | 88 s |

- All nine parts passed in both runs, without retries. **The two runs overlapped by mistake**, so up to six browsers were open instead of three. They are two full passes, but not strictly one after the other.
- `simple-teams` changed slightly afterwards (a 15 minute timer, for the widest header) and passed once more, alone, in 62 s.
- `npm run check` and `npm run lint:names` pass. Lint: 0 errors, 75 warnings, as before. The unit suite passed in the commit hooks.
- Desktop comparison: "desktop is unchanged", run `2026-12-30T07-07-32-346Z-53148`.

**Do the checks notice faults?** `simple.spec.ts` plants a 40px seat and a name outside its seat, and finds exactly those two. Three faults put into the client for one run, then taken out, were found too: no room for the connection icon, a different table height for voters after the reveal, and no double tap guard on Cast Vote.

## What covers UI-SPEC checks 2 and 3

All eight sizes unless noted. "Host" is a host who votes.

| Voters | Viewer | States | File, test |
|--------|--------|--------|------------|
| 3 | Host | voting, voted, agreed; 375x667 and 667x375 | simple-teams, "three voters" |
| 4 and 4 | Host | voting, voted, reopened, everyone in, split, picked, agreed | simple, "a round with 8 voters" |
| 4 and 4 | Host | break voted, no estimate, a team without votes, picked from the list | simple-results, "a question mark..." |
| 4 and 4 | Host | doubling scale: voting, voted, picked, reopened in discussion, after a late joiner | simple-results, "the doubling scale..." |
| 4 and 4 | Host, voter, spectator | no team takes part; the host also with a number picked | simple-expiry |
| 4 and 4 | Host, voter, spectator | time is up | simple-expiry |
| 4 and 4 | Voter | voting, voted, reopened, everyone in, discussion, reopened in discussion | simple-viewers, "a round..." |
| 4 and 4 | Spectator, watching host | voting, everyone in, discussion | simple-viewers, "a round..." |
| 4 and 4 | Voter, spectator, watching host | countdown | simple-viewers, "the countdown..." |
| 5 and 4 | Voter who joined late | discussion | simple-viewers, "a round..." |
| 8 and 8 | Host | voting, voted, discussion | simple-16 |
| 14 and 2 | Host | voting, voted, discussion | simple-16 |
| 16 and 0 | Host | T-shirt sizes: voting, voted, discussion, picked | simple-teams, "16 Developers..." |
| 16 and 16 | Host | voting, voted, discussion; panels at 375x667 and 667x375 | simple-teams, "16 and 16..." |

Check 5 is in simple-16, 6 and 7 in simple-moves, 9 in simple-taps. Check 8 belongs to plan 13.

## Questions from plan 11, answered

- **`Time's up. Cards revealed.` and `Pick the ticket's number` sideways:** they do take three lines at 667 and 640 wide. The letters fill the 44px row exactly, and touch and cover nothing. It looks tight.
- **Connection icon:** a phone that is offline never shows it, because the app replaces the game with "Connecting to Server...". It shows only when the server announces a restart, for the two seconds before the connections close. The test sends the page that notice, with a longer delay. The icon covers nothing, and the buttons beside it keep 44px and their full text. The test also checks the offline page and the return to the round.

## Not covered

- The countdown for a host who votes.
- With 8 and 8, 14 and 2, 16 and 0, and 16 and 16: reopened cards, everyone in as a state of its own, and any viewer but the host.
- The agreed result for a voter or a spectator.
- The red timer of the last 30 seconds.
- 360x560, which the UI-SPEC names for the "+3" case but not in its list of sizes.
- Throws, Firefox (plan 13), Safari and a real phone.

## For the walkthrough

- Do the three-line status texts sideways look all right?
- After a reload or a lost connection the voted line reads `Your vote is in`, as the UI-SPEC says.
- Still open from plan 11, unchanged: names that break inside a word, names cut in pairs, two-line voted texts, the half-empty side with 14 and 2.

No number or text of the UI-SPEC needs to change because of these checks.

## For plan 13

- `openSimpleGame` starts a round with exact teams, timer, scale and other phones. `joinSimple(..., { midRound: true })` joins a running round. `expectFits` and `expectPanelFits` measure.
- These helpers set the lobby up through the dev server's modules (`emitFrom`), so they need `npm run dev`, not a production build.
- On a busy machine the game lowers its quality by itself, which stops motion. Motion tests should set quality to High first.
- Turning slides the buttons to their new width. `turnTo` waits for that.

## Deviations from Plan

- **The timer cannot end a round in which nobody voted.** The server starts it again (`EstimationManager`, "no votes yet"). "No team takes part" is now reached by the only voter leaving after the reveal. `Time's up. Cards revealed.` is checked in a round with some votes.
- Three more files than planned, to keep parts short: simple-teams, simple-taps, simple-connection.
- The ended session stays in `simple.spec.ts`, because `end-screens.spec.ts` covers it only for Battle.
- The ticket panel is scrolled to its end by script, not by a finger.

## Known Stubs

None.

## Self-Check: PASSED

The files and the three commits exist. No picture or throwaway script is in the repo.
