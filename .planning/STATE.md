---
gsd_state_version: 1.0
milestone: v6.1
milestone_name: Simple Mode & Content Expansion
status: executing
stopped_at: Completed 57-19-PLAN.md (gap walkthrough passed; full-name popover added)
last_updated: "2026-12-20T19:30:00.000Z"
last_activity: 2026-12-20
progress:
  total_phases: 12
  completed_phases: 6
  total_plans: 103
  completed_plans: 103
  percent: 50
---

# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-12-12)

**Core value:** Focused estimation that doesn't bore people — voting distraction-free, waiting fun
**Current focus:** Phase 57 — Simple Mode Round Table

## Current Position

Phase: 57 (Simple Mode Round Table) — EXECUTING
Plan: 19 of 19
Status: Re-verifying after gap closure
Progress: [██████████] 99%
Last activity: 2026-12-20

## Performance Metrics

**Velocity (all shipped milestones):**

- Total plans completed: 265 (1 deferred)
- Total milestones shipped: 10

**By Milestone:**

| Milestone | Phases | Plans | Status | Shipped |
|-----------|--------|-------|--------|---------|
| v1.0 Domain Separation | 1-6 | 30 | Complete | 2026-02-02 |
| v1.2 SDLC Best Practices | 7-14 | 21 | Complete | 2026-02-03 |
| v1.3 Game Progression | 15-20 | 28 | Complete | 2026-02-11 |
| v2.0 UI Redesign & Mobile | 21-25 | 23 | Complete | 2026-02-19 |
| v3.0 Production Optimization | 26-29 | 9 | Complete | 2026-02-20 |
| v3.1 Tech Debt Cleanup | 30-31 | 3/4 (1 deferred) | Complete | 2026-02-24 |
| v4.0 Hosting & Deployment | 32-36 | 14 | Complete | 2026-03-11 |
| v5.0 UX & Onboarding | 37-46 | 27 | Complete | 2026-06-17 |
| v6.0 Maintainability & Extensibility | 47-52 | 26 | Complete | 2026-12-11 |
| v6.1 Simple Mode & Content Expansion | 53-62 | TBD | In progress | - |
| Phase 53 P05 | 25m | 3 tasks | 20 files |
| Phase 53 P12 | 25m | 2 tasks | 9 files |
| Phase 55 P07 | 20min | 3 tasks | 10 files |
| Phase 63 P07 | 15min | 2 tasks | 3 files |
| Phase 57 P02 | 15min | 2 tasks | 5 files |
| Phase 57 P03 | 20min | 3 tasks | 22 files |
| Phase 57 P12 | 15.5h | 2 tasks | 13 files |

## Accumulated Context

### Decisions

All decisions are logged in PROJECT.md Key Decisions. Per-plan decisions for v5.0 and v6.0 are in the phase SUMMARY files and the milestone archives.

- [Phase 53-05]: revealRound moves to discussion before any wire emit and guards each emit; emitToLobbyIfReady no-ops without an emitter
- [Phase 53]: [53-12] lint:estimation gate splits git output on CRLF; comment lines and estimation-gate-ok markers exempt
- [Phase 55]: 55-07: end screens routed top-level from GamePage; phases/ deleted
- [Phase 57]: 57-12: landscape screens use the wide round-table oval down to 576 px; layout picked by shape, not width alone
- [Phase 57]: 57-12: phone oval height cap is 60svh so the table holds still when the address bar hides
- [Phase 57]: 57-12: SIMPLE-11 left open; the 32-voter table still overlaps (gap closure)
- [Phase 57]: 57-19: stool rows below the oval accepted in place of an outer ring; seat taps open a full-name popover

### Pending Todos

- **[HIGH] 2026-12-14: Stop the game choking weaker machines (FPS cap, quality settings, projectile budget) (area: ui)** — `.planning/todos/pending/2026-12-14-performance-on-weak-machines.md`
- 2026-12-14: Re-sync active spell effects when a player rejoins a lobby (area: game) — `.planning/todos/pending/2026-12-14-resync-active-effects-on-lobby-rejoin.md`
- 2026-12-14: Smooth lobby movement when walking and jumping together (area: ui) — `.planning/todos/pending/2026-12-14-smooth-lobby-walk-plus-jump-movement.md`
- 2026-12-14: Fix haste/slow afterimages that stay on screen after jumping or flying (area: ui) — `.planning/todos/pending/2026-12-14-afterimages-stuck-after-airborne-haste-slow.md`
- 2026-12-14: Make it clear what the discussion Finalize buttons set (area: ui) — `.planning/todos/pending/2026-12-14-clarify-discussion-finalize-buttons.md`
- 2026-12-14: Make boss HP visibly drop during battle (HP scale and heal balance) (area: game) — `.planning/todos/pending/2026-12-14-boss-hp-bar-barely-moves.md`
- 2026-12-14: Rebalance spectator minion damage (many players downed) (area: game) — `.planning/todos/pending/2026-12-14-spectator-minion-damage-too-high.md`
- 2026-12-14: Investigate WebGL context losses (13 unrecovered in one game) (area: ui) — `.planning/todos/pending/2026-12-14-webgl-context-loss-in-live-game.md`
- 2026-12-14: Log the reason whenever the server sends game_error (area: api) — `.planning/todos/pending/2026-12-14-log-game-error-reasons.md`
- 2026-12-14: Add a saved volume control and default it to 75% (area: ui) — `.planning/todos/pending/2026-12-14-volume-control-setting.md`
- 2026-12-14: Let hosts promote another player to host and add co-hosts (area: game) — `.planning/todos/pending/2026-12-14-host-transfer-and-co-hosts.md`

### Blockers/Concerns

- Phase 39: tutorial hint positioning on 3D/R3F elements and on mobile (D-pad overlap) was never device-tested
- Phase 41: in-process reconnectTokens Map is wiped on server restart; Redis-backed persistence would shorten post-restart re-auth

### Roadmap Evolution

- Phase 63 added (2026-12-12): Per-team Consensus. Developers and QA estimate separately; from the Phase 53 walkthrough. Spec in `.planning/phases/53-estimation-extraction-per-ticket-timeout/deferred-items.md`.
- Phase 55.1 inserted after Phase 55: Live Playtest Fixes: 10 todos from the 2026-12-14 live prod game (HIGH: performance on weak machines). The Finalize-buttons todo goes to Phase 63. (URGENT)

## Deferred Items

Items acknowledged and deferred at milestone close on 2026-12-11:

| Category | Item | Status |
|----------|------|--------|
| debug | dual-boss-hp-model | boss_hp_resolved; revive_blocked_by_separate_bug |
| verification | Phase 33 (33-VERIFICATION.md) | gaps_found |
| verification | Phase 35 (35-VERIFICATION.md) | human_needed |

All three predate v6.0 (v4.0 phases and a 2026-10-24 debug session). Revival moved into CombatManager in Phase 50, so the debug note's revive blocker may already be gone; recheck before reopening.

## Session Continuity

Last session: 2026-12-20T19:30:00.000Z
Stopped at: Completed 57-19-PLAN.md (gap walkthrough passed; full-name popover added)
Resume file: None
Next action: Re-verify phase 57 (gap closure 57-13..57-19 done), then mark it complete

---
*State initialized: 2026-02-11*
*Last updated: 2026-12-11 — v6.1 roadmap created*
