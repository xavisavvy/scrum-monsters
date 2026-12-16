---
status: complete
phase: 63-per-team-consensus
source: [63-VERIFICATION.md]
started: 2026-12-16T18:23:08Z
updated: 2026-12-16T18:51:00Z
---

## Current Test

[testing complete: browser walkthrough with the user, see 63-WALKTHROUGH.md]

## Tests

### 1. Agreement at reveal auto-advances after the team attack (SC-1, D-17)
expected: In a two-team lobby with Auto Advance on, Dev votes 5,5 and QA votes 8. After the reveal the team attack hits this ticket's boss first, and the ticket closes by itself about 15 s after the reveal as "Dev 5 + QA 8 = 13". With Auto Advance off, the screen reads "Every team agreed. The host can advance." and the ticket waits for the host.
result: pass: Dev 5,5 + QA 8 with Auto Advance on: the attack landed first and the ticket closed about 15.5 s after the reveal as "Dev 5 + QA 8 = 13 Story Points". With Auto Advance off (Dev 3,3 + QA 5) Discussion read "Every team agreed. The host can advance."

### 2. Single host pick when no team took part (D-16)
expected: After the reveal, every voter leaves or moves to Spectators while a roster member who never voted stays on a team. The host sees a single "Ticket" row, and picking 5 closes the ticket as "Dev N/A + QA N/A = 5 Story Points".
result: pass: SM-3 showed the single "Ticket" row; picking 5 closed it as "Dev N/A + QA N/A = 5 Story Points".

### 3. Host can close a discussion that everyone left (D-16, fix 1671d2c)
expected: After the reveal, every Developer and QA player moves to Spectators or leaves. The host still sees a single "Ticket" row reading "No team is taking part in this ticket. Pick one value for the ticket:", and picking a value closes the ticket with that value as the total.
result: pass: SM-4, both voters moved to Spectators after the reveal; the host still got the "Ticket" row and closed the ticket at 8 (victory total 21).

## Summary

total: 3
passed: 3
issues: 0
pending: 0
skipped: 0
blocked: 0

## Gaps
