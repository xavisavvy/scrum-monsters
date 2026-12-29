---
phase: 66
slug: mobile-screens
status: approved
nyquist_compliant: true
wave_0_complete: false
created: 2026-12-27
---

# Phase 66 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution. Source: 66-RESEARCH.md, Validation Architecture.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest with happy-dom (no layout); Playwright for every size and overlap claim |
| **Config file** | `vitest.config.ts`, `playwright.config.ts` |
| **Quick run command** | `npx vitest run <touched test files>` |
| **Full suite command** | `npm test && npm run check && npm run lint && npm run lint:names` |
| **Phone check** | `node scripts/e2e/run.mjs e2e/phone-layout.spec.ts` |
| **Estimated runtime** | ~40 seconds for the full Vitest suite, measured 2026-12-27; phone check under 3 minutes (target) |

---

## Sampling Rate

- **After every task commit:** touched test files and `npm run check`
- **After every plan wave:** full suite, plus the phone check once it exists
- **Before `/gsd:verify-work`:** full suite, E2E green in CI, the wide local run (all bosses, all states), then the real-phone walkthrough
- **Max feedback latency:** 60 seconds, except browser checks

---

## Per-Task Verification Map

The status column was not updated during the build. Each plan's results are in its SUMMARY file, and the final run is in 66-28-SUMMARY.md.

| Task | Plan | Wave | Requirement | Test type | Command | Status |
|------|------|------|-------------|-----------|---------|--------|
| 66-01-1 | 01 | 1 | MOBL-05 | browser | `node scripts/e2e/forced-boss.mjs bug-hydra && node scripts/e2e/run.mjs e2e/battle.spec.ts && npx eslint scripts/e2e` | pending |
| 66-01-2 | 01 | 1 | MOBL-05 | browser | `node scripts/e2e/desktop-check.mjs --compare && node scripts/e2e/desktop-check.mjs --compare` | pending |
| 66-02-1 | 02 | 2 | MOBL-01, MOBL-02, MOBL-03, MOBL-04 | unit | `npm run check && npx eslint e2e` | pending |
| 66-02-2 | 02 | 2 | MOBL-01, MOBL-02, MOBL-03, MOBL-04 | browser | `node scripts/e2e/run.mjs e2e/phone-layout.spec.ts` | pending |
| 66-03-1 | 03 | 2 | MOBL-01, MOBL-05 | unit | `npx vitest run server/gameState.playerHp.test.ts server/gameState.startBattlePhase.test.ts server/websocket.handlers.test.ts server/integration server/domains/modes` | pending |
| 66-03-2 | 03 | 2 | MOBL-01, MOBL-05 | unit | `npx vitest run client/src/hooks/use-is-mobile.test.tsx client/src/components/game/PlayerController.test.tsx client/src/components/game/BossDisplay.test.tsx client/src/lib/stores/useAudio.streams.test.tsx && npm run check` | pending |
| 66-04-1 | 04 | 2 | MOBL-02, MOBL-05 | unit | `npx vitest run client/src/lib/hooks/useSpecialAttack.test.ts client/src/components/game/PlayerController.test.tsx client/src/test/battleRenderScope.test.tsx` | pending |
| 66-04-2 | 04 | 2 | MOBL-02, MOBL-05 | unit | `npx vitest run client/src/lib/hooks/useShots.test.ts client/src/components/game/PlayerController.test.tsx client/src/test/battleRenderScope.test.tsx` | pending |
| 66-04-3 | 04 | 2 | MOBL-02, MOBL-05 | unit | `npx vitest run client/src/lib/hooks client/src/components/game/PlayerController.test.tsx client/src/components/game/tabKeyOwnership.test.ts client/src/test/battleRenderScope.test.tsx && npm run check` | pending |
| 66-05-1 | 05 | 2 | MOBL-05 | unit | `npx vitest run client/src/lib/hooks/useVoteSubmission.test.ts client/src/components/game/ScoreSubmission.test.tsx client/src/components/game/simple client/src/test/battleRenderScope.test.tsx` | pending |
| 66-05-2 | 05 | 2 | MOBL-05 | unit | `npx vitest run client/src/lib/hooks/useDiscussion.test.ts client/src/components/game/Discussion.test.tsx client/src/components/game/discussion client/src/components/game/jiraLinkGuard.test.ts client/src/components/game/simple` | pending |
| 66-05-3 | 05 | 2 | MOBL-05 | unit | `npx vitest run client/src/lib/hooks/useVotingTimeLeft.test.ts client/src/components/game/TimerDisplay.test.tsx && npm run check` | pending |
| 66-06-1 | 06 | 2 | MOBL-02 | unit | `npx vitest run client/src/lib/hooks/useBossEffects.test.ts client/src/components/game/BossDisplay.test.tsx client/src/test/battleRenderScope.test.tsx` | pending |
| 66-06-2 | 06 | 2 | MOBL-02 | unit | `npx vitest run client/src/lib/hooks/useBattleEmotes.test.ts client/src/test/battleRenderScope.test.tsx client/src/components/game/abilityBarMounted.test.ts client/src/components/game/endScreens/noEndScreensInBattle.test.ts && npm run check` | pending |
| 66-07-1 | 07 | 2 | MOBL-01, MOBL-05 | unit | `npx vitest run client/src/components/game/phone/phoneLayout.test.ts client/src/test/retroCssReduced.test.ts && npm run check` | pending |
| 66-07-2 | 07 | 2 | MOBL-01, MOBL-05 | unit | `npx vitest run client/src/components/game/phone/GameMenu.test.tsx client/src/components/ui/SettingsPopover.test.tsx client/src/components/ui/MusicControls.test.tsx client/src/components/ui/dialog.test.tsx` | pending |
| 66-08-1 | 08 | 2 | MOBL-05 | unit | `npx vitest run client/src/components/game/PlayerChipName.test.tsx client/src/components/game/lobbyPermissions.static.test.ts client/src/components/game/canvasIndependence.test.ts client/src/components/game/jiraLinkGuard.test.ts client/src/lib/hooks && npm run check` | pending |
| 66-08-2 | 08 | 2 | MOBL-05 | unit | `npx vitest run client/src/components/game/MobileControls.test.tsx client/src/components/game/PlayerController.test.tsx && npm run check` | pending |
| 66-09-1 | 09 | 2 | MOBL-01, MOBL-05 | unit | `npx vitest run client/src/components/ui client/src/App.sessionTeardown.test.tsx && npm run check` | pending |
| 66-10-1 | 10 | 3 | MOBL-01, MOBL-02, MOBL-03, MOBL-04 | unit | `npm run check && npx eslint client/src/components/game/phone` | pending |
| 66-10-2 | 10 | 3 | MOBL-01, MOBL-02, MOBL-03, MOBL-04 | unit | `npx vitest run client/src/components/game/phone/PhoneBattle.test.tsx && npm run check` | pending |
| 66-11-1 | 11 | 3 | MOBL-01, MOBL-05 | unit | `npx vitest run client/src/components/game/phone/PhoneLobby.test.tsx client/src/components/game/LobbySettingsDialog client/src/components/game/PlayerActionsMenu.test.tsx && npm run check` | pending |
| 66-11-2 | 11 | 3 | MOBL-01, MOBL-05 | unit | `npx vitest run client/src/components/game client/src/lib/hooks && npm run check` | pending |
| 66-11-3 | 11 | 3 | MOBL-01, MOBL-05 | browser | `node scripts/e2e/phone-wide.mjs lobby` | pending |
| 66-12-1 | 12 | 3 | MOBL-01, MOBL-05 | unit | `npx vitest run client/src/components/game/AvatarSelection client/src/components/game/phone && npm run check` | pending |
| 66-12-2 | 12 | 3 | MOBL-01, MOBL-05 | browser | `node scripts/e2e/phone-wide.mjs avatar` | pending |
| 66-13-1 | 13 | 3 | MOBL-01, MOBL-05 | unit | `npx vitest run client/src/components/game/endScreens client/src/components/game/simple && npm run check` | pending |
| 66-13-2 | 13 | 3 | MOBL-01, MOBL-05 | browser | `node scripts/e2e/phone-wide.mjs end-screens` | pending |
| 66-14-1 | 14 | 4 | MOBL-01, MOBL-02, MOBL-03, MOBL-04 | unit | `npx vitest run client/src/components/game/phone/PhoneBossArea.test.tsx client/src/components/game/phone/WarningLine.test.tsx` | pending |
| 66-14-2 | 14 | 4 | MOBL-01, MOBL-02, MOBL-03, MOBL-04 | browser | `npx vitest run client/src/components/game/phone client/src/test/battleRenderScope.test.tsx client/src/components/game/abilityBarMounted.test.ts client/src/components/game/endScreens/noEndScreensInBattle.test.ts && node scripts/e2e/phone-wide.mjs battle-shell` | pending |
| 66-15-1 | 15 | 4 | MOBL-01, MOBL-05 | unit | `npx vitest run client/src/components/game/phone/VotePanel.test.tsx` | pending |
| 66-15-2 | 15 | 4 | MOBL-01, MOBL-05 | unit | `npx vitest run client/src/components/game/phone/VotedLine.test.tsx client/src/components/game/phone/TicketDetails.test.tsx client/src/components/game/jiraLinkGuard.test.ts client/src/lib/voteSecrecy.contract.test.ts` | pending |
| 66-16-1 | 16 | 4 | MOBL-01, MOBL-02 | unit | `npx vitest run client/src/components/game/phone/heroLineSlots.test.ts` | pending |
| 66-16-2 | 16 | 4 | MOBL-01, MOBL-02 | unit | `npx vitest run client/src/components/game/phone/HeroLine.test.tsx client/src/components/game/PlayerCharacter.test.tsx && npm run check` | pending |
| 66-16-3 | 16 | 4 | MOBL-01, MOBL-02 | unit | `npx vitest run client/src/lib/hooks/usePhoneHeroPosition.test.ts client/src/components/game/phone/HeroLine.test.tsx && npm run check` | pending |
| 66-17-1 | 17 | 4 | MOBL-02, MOBL-05 | unit | `npx vitest run client/src/components/game/phone/PhoneCombat.test.tsx client/src/lib/hooks` | pending |
| 66-17-2 | 17 | 4 | MOBL-02, MOBL-05 | unit | `npx vitest run client/src/components/game/phone/EmoteBubbles.test.tsx && npm run check` | pending |
| 66-18-1 | 18 | 4 | MOBL-01, MOBL-03, MOBL-04 | unit | `npx vitest run client/src/components/game/phone/abilityIcons.test.ts client/src/components/game/AbilityBar.test.tsx && npm run check` | pending |
| 66-18-2 | 18 | 4 | MOBL-01, MOBL-03, MOBL-04 | unit | `npx vitest run client/src/components/game/phone/ActionButtons.test.tsx client/src/lib/hooks/useSpecialAttack.test.ts` | pending |
| 66-19-1 | 19 | 4 | MOBL-01, MOBL-02, MOBL-04, MOBL-05 | unit | `npx vitest run client/src/components/game/phone/BattleMenu.test.tsx client/src/components/game/AbandonQuestModal.test.tsx` | pending |
| 66-19-2 | 19 | 4 | MOBL-01, MOBL-02, MOBL-04, MOBL-05 | unit | `npx vitest run client/src/components/game/phone/PhoneBar.test.tsx client/src/components/game/XPBar.test.tsx client/src/components/game/PlayerHUD.test.tsx client/src/components/game/FloatingXP.test.tsx client/src/components/game/LevelUpCelebration.test.tsx && npm run check` | pending |
| 66-20-1 | 20 | 4 | MOBL-01, MOBL-02, MOBL-05 | unit | `npx vitest run client/src/components/game/phone/LimitBreak.test.tsx client/src/components/game/ComboNotification.test.tsx client/src/test/battleRenderScope.test.tsx` | pending |
| 66-20-2 | 20 | 4 | MOBL-01, MOBL-02, MOBL-05 | unit | `npx vitest run client/src/components/game/phone/PhoneDiscussion.test.tsx client/src/components/game/discussion client/src/components/game/Discussion.test.tsx && npm run check` | pending |
| 66-21-1 | 21 | 4 | MOBL-01, MOBL-05 | unit | `npx vitest run client/src/components/game/TavernScene.test.tsx client/src/components/game/TavernScene.contextLoss.test.tsx client/src/components/game/canvasIndependence.test.ts client/src/components/game/phone/PhoneLobby.test.tsx && npm run check` | pending |
| 66-21-2 | 21 | 4 | MOBL-01, MOBL-05 | unit | `npx vitest run client/src/lib/hooks/useLobbyChangeCues.test.ts client/src/components/game && npm run check` | pending |
| 66-21-3 | 21 | 4 | MOBL-01, MOBL-05 | browser | `node scripts/e2e/run.mjs e2e/phone-layout.spec.ts e2e/overlays.spec.ts e2e/simple-table.spec.ts e2e/simple-throw.spec.ts && node scripts/e2e/phone-wide.mjs lobby tavern` | pending |
| 66-22-1 | 22 | 5 | MOBL-01, MOBL-02, MOBL-03, MOBL-05 | browser | `node scripts/e2e/phone-wide.mjs voting` | pending |
| 66-22-2 | 22 | 5 | MOBL-01, MOBL-02, MOBL-03, MOBL-05 | browser | `node scripts/e2e/phone-wide.mjs heroes` | pending |
| 66-22-3 | 22 | 5 | MOBL-01, MOBL-02, MOBL-03, MOBL-05 | browser | `node scripts/e2e/phone-wide.mjs combat` | pending |
| 66-23-1 | 23 | 5 | MOBL-01, MOBL-05 | browser | `E2E_PHONE_REPORT=test-results/simple-violations.json node scripts/e2e/phone-wide.mjs simple && node -e "const r=JSON.parse(require('fs').readFileSync('test-results/simple-violations.json','utf8'));const s=new Set(r.map(x=>x.state)),z=new Set(r.map(x=>x.size));if(s.size!==7\|\|z.size!==4\|\|r.length<28\|\|r.some(x=>!Array.isArray(x.violations)\|\|!(x.checked>0)))process.exit(1)"` | pending |
| 66-23-2 | 23 | 5 | MOBL-01, MOBL-05 | browser | `npx vitest run client/src/components/game/simple && node scripts/e2e/phone-wide.mjs simple` | pending |
| 66-24-1 | 24 | 6 | MOBL-01, MOBL-02, MOBL-03, MOBL-04, MOBL-05 | browser | `node scripts/e2e/phone-wide.mjs actions` | pending |
| 66-24-2 | 24 | 6 | MOBL-01, MOBL-02, MOBL-03, MOBL-04, MOBL-05 | browser | `node scripts/e2e/phone-wide.mjs menu` | pending |
| 66-24-3 | 24 | 6 | MOBL-01, MOBL-02, MOBL-03, MOBL-04, MOBL-05 | browser | `node scripts/e2e/phone-wide.mjs discussion` | pending |
| 66-25-1 | 25 | 7 | MOBL-01, MOBL-02, MOBL-05 | unit | `npx vitest run client/src/lib/hooks/useReviveByTap.test.ts && npm run check` | pending |
| 66-25-2 | 25 | 7 | MOBL-01, MOBL-02, MOBL-05 | unit | `npx vitest run client/src/components/game/phone client/src/components/game/DownedOverlay.test.tsx client/src/components/game/PlayerController.test.tsx` | pending |
| 66-25-3 | 25 | 7 | MOBL-01, MOBL-02, MOBL-05 | browser | `node scripts/e2e/phone-wide.mjs revive` | pending |
| 66-26-1 | 26 | 8 | MOBL-01, MOBL-02, MOBL-03, MOBL-04, MOBL-05 | unit | `npm test && npm run check && npm run lint` | pending |
| 66-26-2 | 26 | 8 | MOBL-01, MOBL-02, MOBL-03, MOBL-04, MOBL-05 | browser | `node scripts/e2e/run.mjs e2e/phone-layout.spec.ts e2e/overlays.spec.ts` | pending |
| 66-26-3 | 26 | 8 | MOBL-01, MOBL-02, MOBL-03, MOBL-04, MOBL-05 | browser | `node scripts/e2e/forced-boss.mjs && node scripts/e2e/phone-wide.mjs && node scripts/e2e/run.mjs` | pending |
| 66-27-1 | 27 | 9 | MOBL-01, MOBL-02, MOBL-03, MOBL-04, MOBL-05 | unit | `npm test && npm run check && npm run lint` | pending |
| 66-27-2 | 27 | 9 | MOBL-01, MOBL-02, MOBL-03, MOBL-04, MOBL-05 | browser | `node scripts/e2e/phone-wide.mjs --jobs 4` | pending |
| 66-28-1 | 28 | 10 | MOBL-01, MOBL-02, MOBL-03, MOBL-04, MOBL-05 | unit | `node -e "const t=require('fs').readFileSync('.planning/phases/66-mobile-screens/66-WALKTHROUGH.md','utf8');for(let i=1;i<=22;i++){const d='D-'+String(i).padStart(2,'0');if(!t.includes(d)){console.error('missing '+d);process.exit(1)}}"` | pending |
| 66-28-2 | 28 | 10 | MOBL-01, MOBL-02, MOBL-03, MOBL-04, MOBL-05 | browser | `node scripts/e2e/phone-wide.mjs --jobs 4 && node scripts/e2e/desktop-check.mjs --compare` | pending |
| 66-28-3 | 28 | 10 | MOBL-01, MOBL-02, MOBL-03, MOBL-04, MOBL-05 | unit | `npm test && npm run check && npm run lint && npm run lint:names` | pending |

---

## Wave 0 Requirements

- [ ] Desktop 1280x720 reference pictures, taken before any source change
- [ ] `e2e/helpers/layout-checks.ts` and `e2e/phone-layout.spec.ts`
- [ ] Failing server test for combat state left over between tickets
- [ ] `openLobbyTab` test helper

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Comfortable on a real phone, upright and sideways | MOBL-05 | Thumb reach, browser bars and notch differ from emulation | UI-SPEC "Needs a real phone", in a walkthrough headed "Stop N of M" |
| Tavern D-pad held sideways | MOBL-05, FIX-09 | FIX-09 asks for a device | Open the Tavern tab sideways and walk |

---

**Approval:** plans checked 2026-12-27
