---
phase: 55
slug: victory-phase-screens
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-12-13
---

# Phase 55 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution. Derived from `55-RESEARCH.md` §Validation Architecture.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest (happy-dom, `@testing-library/react`); Playwright 1.65 for e2e and geometry |
| **Config file** | `vitest.config.ts`, `playwright.config.ts` |
| **Quick run command** | `npx vitest run client/src/components/game/endScreens` |
| **Full suite command** | `npm test && npm run check && npm run lint && npm run lint:names` |
| **E2E command** | `npx playwright test e2e/battle.spec.ts e2e/endScreens.spec.ts --project=chromium` |
| **Estimated runtime** | ~15s quick, ~3 min full, ~2 min e2e |

---

## Sampling Rate

- **After every task commit:** Run the quick run command, plus the test files of any file touched outside `endScreens/`.
- **After every plan wave:** Run `npm test && npm run check`.
- **Before `/gsd:verify-work`:** The full suite command and the e2e command must be green.
- **Max feedback latency:** 30 seconds (quick run).

---

## Per-Task Verification Map

Task IDs map to `{plan}-T{task}` in the 55-0N-PLAN.md files.

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 55-01-T1 | 55-01 | 1 | D-08 copy text and feedback | — | N/A | unit (fake timers, mocked clipboard) | `npx vitest run client/src/components/game/endScreens/formatResults.test.ts client/src/components/game/endScreens/useCopyFeedback.test.tsx` | ❌ W0 | ⬜ pending |
| 55-01-T2 | 55-01 | 1 | FLOW-09 / SC3 (shared row, D-04) | T-55-XSS, T-55-TAB | Ticket text rendered as React text; Jira link only for http(s) base URLs and keeps `rel="noopener noreferrer"` | unit | `npx vitest run client/src/components/game/endScreens/TicketResultRow.test.tsx` | ❌ W0 | ⬜ pending |
| 55-02-T1 | 55-02 | 1 | FLOW-08 scroll root, D-06 bar, D-17, D-18, D-19 | — | N/A | unit | `npx vitest run client/src/components/game/endScreens/EndScreenShell.test.tsx` | ❌ W0 | ⬜ pending |
| 55-02-T2 | 55-02 | 1 | D-07 Leave Game | T-55-SESSION | `leave_lobby` emitted once; reconnect token, snapshot and last-lobby cleared; no re-join | unit (router harness + mocked emit) | `npx vitest run client/src/components/game/endScreens/useLeaveGame.test.tsx` | ❌ W0 | ⬜ pending |
| 55-03-T1 | 55-03 | 1 | SC3 (Battle unchanged), INT-5 | — | N/A | unit | `npx vitest run client/src/components/game/endScreens/battleSlots.test.tsx` | ❌ W0 | ⬜ pending |
| 55-03-T2 | 55-03 | 1 | SC3 (Battle defeat slots), D-05 | — | Image src only from fixed map | unit | `npx vitest run client/src/components/game/endScreens/battleSlots.test.tsx` | ❌ W0 | ⬜ pending |
| 55-04-T1 | 55-04 | 2 | FLOW-09 neutral core, D-13 | — | N/A | unit | `npx vitest run client/src/components/game/endScreens/TicketCompleteScreen.test.tsx` | ❌ W0 | ⬜ pending |
| 55-04-T2 | 55-04 | 2 | D-06 / D-14 button sets and emits | T-55-AC | Host-only buttons are UI-only; server checks stay authoritative | unit | `npx vitest run client/src/components/game/endScreens/TicketCompleteScreen.test.tsx` | ❌ W0 | ⬜ pending |
| 55-05-T1 | 55-05 | 2 | FLOW-08 / SC2 (collapsed list), D-09, D-10, D-12 | — | N/A | unit | `npx vitest run client/src/components/game/endScreens/VictoryScreen.test.tsx` | ❌ W0 | ⬜ pending |
| 55-05-T2 | 55-05 | 2 | D-06, D-07, D-08, D-11 (25 tickets) | T-55-AC, T-55-SESSION | Host-only UI; leave clears session | unit | `npx vitest run client/src/components/game/endScreens/VictoryScreen.test.tsx` | ❌ W0 | ⬜ pending |
| 55-06-T1 | 55-06 | 2 | FLOW-09 neutral core, D-05, D-15 | T-55-XSS | Current Objective rendered as text, safe link | unit | `npx vitest run client/src/components/game/endScreens/GameOverScreen.test.tsx` | ❌ W0 | ⬜ pending |
| 55-06-T2 | 55-06 | 2 | D-06, D-07 | T-55-AC, T-55-SESSION | Host-only UI; leave clears session | unit | `npx vitest run client/src/components/game/endScreens/GameOverScreen.test.tsx` | ❌ W0 | ⬜ pending |
| 55-07-T1 | 55-07 | 3 | FLOW-08 / SC1 routing, D-02, D-03 | — | N/A | unit | `npx vitest run client/src/pages/GamePage.routing.test.tsx` | ❌ W0 | ⬜ pending |
| 55-07-T2 | 55-07 | 3 | FLOW-08 / SC1 (no end screens in BattleScreen), D-18, regression guards | — | No raw HTML in end-screen files | unit (disk-read guard) | `npx vitest run client/src/components/game/endScreens/noEndScreensInBattle.test.ts client/src/components/game/abilityBarMounted.test.ts client/src/components/game/tabKeyOwnership.test.ts client/src/lib/socket/eventHandlers.test.ts` | ❌ W0 | ⬜ pending |
| 55-07-T3 | 55-07 | 3 | D-16 HUD | T-55-AC | N/A | unit | `npx vitest run client/src/components/game/PlayerHUD.test.tsx` | ❌ W0 | ⬜ pending |
| 55-08-T1 | 55-08 | 4 | FLOW-08 / SC1 + SC2 (800x600, 844x390) | — | No test-only store hook | e2e geometry | `npx playwright test e2e/battle.spec.ts e2e/endScreens.spec.ts --project=chromium` | ❌ W0 | ⬜ pending |
| 55-08-T2 | 55-08 | 4 | Phase gate | — | N/A | static + unit | `npm test && npm run check && npm run lint && npm run lint:names` | ✅ | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `client/src/components/game/endScreens/*.test.tsx` — new tests listed above, created with each new component
- [ ] `client/src/pages/GamePage.routing.test.tsx` — GamePage has no test today; needs mocks for `useWebSocket`, router and lazy components
- [ ] `client/src/components/game/PlayerHUD.test.tsx` — none exists
- [ ] `e2e/endScreens.spec.ts` — new geometry spec; reuses `seedTutorialSeen`/`startSoloBattle` from `e2e/battle.spec.ts` (extract to `e2e/helpers/` if shared)
- [ ] Replace the skipped stubs in `e2e/visual/victory.visual.spec.ts`; skipped stubs must not claim coverage

No new framework installs.

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Battle mode looks unchanged apart from the agreed layout changes | SC3 | Visual judgement; there are no visual baselines for these screens | Post-work browser walkthrough: play a 2-ticket solo session, check the ticket-complete, victory and game-over screens against the UI-SPEC |
| Phone landscape feel (notch insets, sticky bar on a real device) | FLOW-08 / D-11 | Emulation covers geometry, not a real device's safe areas | Open a victory screen on a phone in landscape; the sticky bar sits above the home indicator |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 30s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
