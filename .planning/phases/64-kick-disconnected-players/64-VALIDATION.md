---
phase: 64
slug: kick-disconnected-players
status: draft
nyquist_compliant: true
wave_0_complete: false
created: 2026-12-29
---

# Phase 64 - Validation Strategy

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest (happy-dom; server socket tests use the node environment), Playwright |
| **Quick run command** | `npx cross-env NODE_ENV=test vitest run <touched test files>` |
| **Full suite command** | `npm test && npm run check && npm run lint && npm run lint:names` |
| **Browser command** | `node scripts/e2e/run.mjs <spec>` |
| **Estimated runtime** | quick about 10 s, full about 2 min |

## Sampling Rate

- After every task commit: quick run on touched files and `npm run check`
- After every wave: full suite
- Before verify-work: full suite and the browser spec, then a visual walkthrough

## Verification Map

| Criterion | Secure behavior | Test type | Where |
|-----------|-----------------|-----------|-------|
| SC1, D-01, D-02 menu contents for every viewer and target | Client only hides; server decides | component | `PlayerActionsMenu.test.tsx`, `SimpleTable.test.tsx` |
| D-07 Offline label, and rows for offline players without a vote | - | component | `Discussion.test.tsx`, `PhoneDiscussion.test.tsx`, `PhoneLobby.test.tsx` |
| SC2 gone from lists, vote and agreement recounted | - | integration | `server/websocket.removePlayer.test.ts` (new) |
| SC3, D-04 refusals: online target, no permission, co-host against host or co-host, self, Battle fight, other lobby | Actor and lobby from `socket.data` only | unit | `SessionManager.removeOffline.test.ts` (new), `websocket.hostHandlers.test.ts` |
| SC4 both orders, never half | Check and removal in one synchronous call | integration, real sockets | `server/websocket.removePlayer.test.ts` |
| D-05 hero, team, seat restored once; no role, no vote | Account guard; never recorded on leave or expiry | unit | `SessionManager.removeOffline.test.ts` |
| D-06 one screen, no toast, no join before Rejoin | `removed` only for a validly signed token | component, browser | `pages/GamePage.removed.test.tsx` (new), browser spec |
| D-08 one note, only for a manual removal | Names rendered as text | component | `GamePage.removed.test.tsx` |
| Phone fit at 375x667 and 667x375 | - | browser | browser spec |

## Wave 0 Requirements

- [ ] `server/domains/SessionManager.removeOffline.test.ts`
- [ ] `server/websocket.removePlayer.test.ts`
- [ ] `client/src/pages/GamePage.removed.test.tsx`
- [ ] a browser spec for remove and rejoin

Each is written in the same plan as the code it tests.

## Manual-Only Verifications

| Behavior | Why Manual | Test Instructions |
|----------|------------|-------------------|
| The screens read and look right on desktop and phone | Taste | Visual walkthrough with screenshots, "Stop N of M" |
