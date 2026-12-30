---
phase: 67
slug: simple-table-on-phones
status: complete
nyquist_compliant: true
wave_0_complete: true
created: 2026-12-29
---

# Phase 67 - Validation Strategy

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest (happy-dom), Playwright (Chromium and Firefox in CI) |
| **Quick run command** | `npx vitest run client/src/components/game/simple client/src/components/game/PlayerActionsMenu.test.tsx` |
| **Full suite command** | `npm test`, `npm run check`, `npm run lint`, `npm run lint:names` (independent, run together) |
| **Browser command** | `node scripts/e2e/run.mjs <spec>`; wide phone run `node scripts/e2e/phone-wide.mjs <names> --jobs 3` |
| **Desktop unchanged** | `node scripts/e2e/desktop-check.mjs --compare` with this phase's own `DESKTOP_REF_DIR` |

## Sampling Rate

- After every task commit: quick run on touched files and `npm run check`
- After every wave: full suite
- From the assembly plan on: also the wide phone run
- Before verify-work: full suite, browser specs in both browsers, then the visual walkthrough and a real phone

## Verification Map

C1 to C5 are the roadmap's success criteria.

| What | Test type | Where |
|------|-----------|-------|
| C1 cards and Cast Vote on screen without scrolling, host too, at 375x667 and 667x375 | browser | `e2e/phone-wide/simple*.spec.ts`; small CI version in `e2e/simple-table.spec.ts` |
| C2 everyone at the table with 8 and 16, voting and revealed | unit, browser | `phoneSeatPlan.test.ts`; `e2e/phone-wide/simple-16.spec.ts` |
| C3 one-line ticket, full in one tap; unsafe Jira link stays text | unit, browser | `TicketPanel.test.tsx`; `simple.spec.ts` |
| C4 every seat at least 44px, with hero, name and card inside it | browser | `simple*.spec.ts` |
| C5 desktop unchanged | unit, browser | existing desktop tests unedited; `desktop-check.mjs --compare` |
| Seat order, gaps, one team, own seat, "+N" counts, name cutting | unit | `phoneSeatPlan.test.ts` |
| Picked card survives turning the phone and crossing 768px | browser, unit | `simple-moves.spec.ts`; `SimpleScreen.phone.test.tsx` |
| Unconfirmed first vote, changed vote, disconnected | unit | `useSimpleHand.test.tsx` |
| Host picks, totals, a team nobody voted in, the ticket's number | unit | `PhoneResults.test.tsx` |
| Panels: rows per role, back online, player leaves, double tap | unit, browser | `PlayerPanel.test.tsx`; `e2e/remove-offline-player.spec.ts` |
| Throws at "+N", spectator start, re-measuring | unit, browser | `ThrowLayer.phone.test.tsx`; `e2e/simple-throw.spec.ts` |
| No vote value in seats, "+N", lists or labels before the reveal | unit, browser | `PhoneTable.test.tsx`; `simple.spec.ts` |
| Table box equal before and after the reveal | browser | `simple.spec.ts` |

## Manual-Only Verifications

| Behavior | Why manual |
|----------|------------|
| Names are readable, thumb reach (C4, C5) | The user's judgement on a real phone |
| Notch, home bar, browser bars, native number list, Safari, VoiceOver | Not simulated by the browser tests |

## Wave 0

- Desktop captures of Simple (voting, voted, discussion, player popover) before any code changes
- A size stub for happy-dom, uneven teams for the bots, and an e2e helper that votes and waits out the double-tap guard
