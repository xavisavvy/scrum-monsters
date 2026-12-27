---
phase: 66-mobile-screens
plan: 15
subsystem: ui
tags: [client, phone, voting, ui]
requires:
  - phase: 66-05
    provides: useVoteSubmission, useVotingTimeLeft
  - phase: 66-10
    provides: PhoneBattle slots, phoneArena, grid variables
provides:
  - "VotePanel: ticket row, countdown, vote grid and Submit"
  - "VotedLine: the voted line, spectator and reveal texts"
  - "TicketDetails: ticket, team counts, YourButtons place and Force Reveal"
affects: [66-18, 66-22]
key-files:
  created:
    - client/src/components/game/phone/phone-vote.css
    - client/src/components/game/phone/VotePanel.test.tsx
    - client/src/components/game/phone/VotedLine.test.tsx
    - client/src/components/game/phone/TicketDetails.test.tsx
  modified:
    - client/src/components/game/phone/VotePanel.tsx
    - client/src/components/game/phone/VotedLine.tsx
    - client/src/components/game/phone/TicketDetails.tsx
    - client/src/components/game/jiraLinkGuard.test.ts
key-decisions:
  - "Only the ticket row reads the timer, so a tick renders no vote button"
  - "The voted line leaves you out of the missing count before the lobby has your vote"
  - "The Jira link is the ticket title, as on desktop"
requirements-completed: []
completed: 2026-12-27
---

# Phase 66 Plan 15: Phone Voting Summary

**The three voting slots of the phone battle are filled: the panel, the line it shrinks to and the ticket details.**

## Task Commits

1. Vote panel and countdown: `16437347`
2. Voted line and ticket details: `b8741c77`

## Verification

- Phone, Jira guard and vote secrecy tests pass. Full suite (pre-commit): 4229 passed, 3 skipped.
- `npm run check` clean. `npm run lint`: 0 errors, 70 warnings. `npm run lint:names` clean.
- `desktop-check.mjs --compare`: exit 0, 0 element differences in all nine states.
- Browser measurement of the panel is 66-22's job. The wave-wide browser specs were not run.

## Estimate Submitted toast

No change needed. `PhoneBattle` already calls `useVoteSubmission({ toast: false })`, and `useVoteSubmission.ts` is the only sender. Phones still see the toast until BattleScreen mounts `PhoneBattle`, because they render the desktop `ScoreSubmission` today.

## For later plans

- 66-18: `YourButtons` renders inside a `ui/dialog` body, only after you voted and not for spectators. It is inside `PhoneArenaContext`.
- 66-22: the countdown has `data-testid="vote-countdown"`. In reveal and scoring, `voted-line` is a `div`, not a button.

## Deviations from Plan

- The spectator line reads `Spectating, revealing` when nobody is left. The copy table has no row for this.
- A team with no members shows `No members` in place of the count.
- The commit trailer is `Claude Sonnet 5.6`, the model that ran.

## Known Stubs

`YourButtons` still returns null until 66-18.
