---
status: partial
phase: 56-game-mode-flag-profile
source: [56-VERIFICATION.md]
started: 2026-12-18T09:05:00Z
updated: 2026-12-18T09:05:00Z
---

## Current Test

[awaiting human testing]

## Tests

### 1. Mode switch with two browsers
expected: Host switches Battle/Simple from the header toggle and from Lobby Settings. Badge and hint update for everyone, a toast appears for all players ("{Host} switched to Simple mode"), Ready flags clear, and the start button reads "Start Estimating! (N tickets)" in Simple.
result: [pending]

### 2. Simple game through 3+ tickets, desktop and phone width (portrait and landscape)
expected: No boss, no combat HUD, no D-pad; deck and voter list usable with 44px targets; tavern music continues (not battle music); victory screen shows estimation stats only.
result: [pending]

### 3. Reconnect in Simple mode (mid-lobby and mid-round)
expected: Badge and screen still show Simple after reload/reconnect.
result: [pending]

### 4. Simple discussion phase as host (review WR-04)
expected: Duplicate "Advance Now" / "Finalize Estimate" host buttons and duplicate ticket card look acceptable, or get logged as an issue.
result: [pending]

## Summary

total: 4
passed: 0
issues: 0
pending: 4
skipped: 0
blocked: 0

## Gaps
