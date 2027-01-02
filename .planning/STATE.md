---
gsd_state_version: 1.0
milestone: v6.1
milestone_name: Simple Mode & Content Expansion
status: executing
stopped_at: Phase 60 planned, 19 plans
last_updated: "2027-01-01T01:10:11.512Z"
last_activity: 2027-01-01 -- Phase 60 execution started
progress:
  total_phases: 16
  completed_phases: 13
  total_plans: 207
  completed_plans: 188
  percent: 81
---

# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-12-12)

**Core value:** Focused estimation that doesn't bore people — voting distraction-free, waiting fun
**Current focus:** Phase 60 — New Class & Combat Items

## Current Position

Phase: 60 (New Class & Combat Items) — EXECUTING
Plan: 1 of 19
Status: Executing Phase 60
Progress: [██████████] 96%
Last activity: 2027-01-01 -- Phase 60 execution started

## Performance Metrics

**Velocity (all shipped milestones):**

- Total plans completed: 304 (1 deferred)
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

None. All 11 todos from the 2026-12-14 playtest were completed in Phases 55.1 and 63.

### Blockers/Concerns

- Phase 39: tutorial hint positioning on 3D/R3F elements and on mobile (D-pad overlap) was never device-tested
- Phase 41: in-process reconnectTokens Map is wiped on server restart; Redis-backed persistence would shorten post-restart re-auth

### Roadmap Evolution

- Phase 68 added (2027-01-01): Masculine & Feminine Class Art. Both versions of all 11 classes and a way to pick one; from a user request during the Phase 60 art step.
- Phase 67 added (2026-12-27): Simple Table on Phones. Voting needs scrolling and the table is mostly hidden sideways; from Phase 66 walkthrough Stop 12.
- Phase 66 added (2026-12-26): Mobile Screens. The battle screen is not usable on a phone; from Phase 59 walkthrough Stop 8.
- Phase 65 added (2026-12-26): Link Previews. Shared links and invites unfurl with an engaging image; from a user request.
- Phase 64 added (2026-12-25): Kick Disconnected Players. The host can remove an offline player from the lobby; from a user request with a screenshot of the Simple table's player menu.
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

Last session: 2026-12-31T12:06:32.481Z
Stopped at: Phase 60 planned, 19 plans
Resume file: .planning/phases/60-new-class-combat-items/60-01-PLAN.md
Next action: Execute Phase 60

---
*State initialized: 2026-02-11*
*Last updated: 2026-12-11 — v6.1 roadmap created*
