# Phase 63 walkthrough: live checks

- **Reviewed:** the three live checks in `63-HUMAN-UAT.md` (reveal-time agreement with the team attack, single host pick when nobody voted, closing a discussion everyone left).
- **Date:** 2026-12-16
- **Server:** `dev-inmemory` preview (`http://localhost:5002`, in-memory storage, no database).
- **Code at:** `c7d9bac` (includes the stuck-discussion fix `1671d2c`).
- **Players:** the host ("Host", Warrior) in the browser pane, on Spectators. Three socket bots joined from a scratch script: `dev1` and `dev2` on Developers, `qa1` on QA. The bots vote and change teams on command.
- **Lobby:** `4QTP63` "Phase 63 walkthrough", Fibonacci deck, 15-minute timer, Auto Advance on for ticket 1. Tickets: SM-1 Agree at reveal, SM-2 Auto-advance off, SM-3 Nobody voted, SM-4 Everyone left.

## Dev-data setup

None. Storage is in memory; the lobby disappears when the dev server stops. Nothing to undo.

## Stops

| # | Screen | How to reach | Feedback | Outcome |
|---|--------|--------------|----------|---------|
| 1 | Discussion right after the reveal, both teams agreed (Dev 5, QA 8), Auto Advance on | SM-1: bots vote dev1 5, dev2 5, qa1 8 | None. Open copy points: the setting still says "(5s countdown)"; "Auto-advancing soon..." shows no seconds while it waits for the attack | No change |
| 2 | Ticket result for SM-1 | Auto-advance closes SM-1 about 15.5 s after the reveal | None | No change |
| 3 | Discussion, both teams agreed (Dev 3, QA 5), Auto Advance off | Abandon the quest, remove SM-1, turn Auto Advance off, begin again; bots vote dev1 3, dev2 3, qa1 5. Needed a page reload, see Notes | Proceed; fix the sync bug after the walkthrough. Copy point: "Every team agreed" is not in a live region | Sync bug fix pending (after walkthrough) |
| 4 | Discussion with no team taking part: single "Ticket" pick | Host advances SM-2 ("Dev 3 + QA 5 = 8"), Next Ticket (needed a reload, same bug), dev1 votes 5, host Force Reveal, dev1 moves to Spectators | Copy points: "Advance Now unlocks when every team agrees" can never happen here; the panel lead "Nobody voted on this ticket" is wrong when voters left (Stop 5); the value buttons have no group label | Picked 5: result "Dev N/A + QA N/A = 5 Story Points" (UAT 2 pass) |
| 5 | Discussion after everyone who voted left, then the victory screen | SM-4: dev2 votes 5, qa1 votes 8 (auto reveal), then both move to Spectators; host picks 8 and finalizes | Display point: SM-4's row in the battle summary shows a "Team Estimates:" label with nothing under it (both teams absent) | Closed at 8 (UAT 3 pass); victory total 21 |

## Notes

- Server timing for SM-1 (from the bots' event log): votes and reveal at 18:35:06.6; the team attack countdown started at the same moment; the discussion status was re-sent at 18:35:17.1 when the attack resolved and the 5 s countdown began; the ticket closed at 18:35:22.1. About 15.5 s from reveal to close, which matches D-17.

- **Auto Advance can't be changed mid-quest.** Lobby Settings only appears in the lobby, so I abandoned the quest (tickets are kept, completed tickets are cleared), removed SM-1, turned Auto Advance off and began again with 3 tickets.
- **Pre-existing sync bug found at Stop 3 (not Phase 63).** After the restart the host's screen stayed on voting ("0 / 2", "0 / 1") while the server had revealed the votes and opened discussion. Cause: `bossFactory` calls `combat.cleanupLobby` on every battle start, `CombatManager.cleanupLobby` emits `combat:cleanup_complete`, and `ClientEventEmitter` answers that with `sequencer.cleanup(lobbyId)`, so the lobby's event counter restarts at 1. Clients that already hold a higher `lastSeq` drop every new event as a duplicate (`useEventSync.sequenceEvent`, `seq <= lastSeq`) until the counter passes their old value. A headless repro (host plus three bots, abandon, restart) showed the host's stream go 15 -> 1 at the first battle start and 49 -> 1 at the restart. On a first battle this only hides the early vote_cast events (lobby seqs are few); after an abandon or a game restart the whole round freezes. `bossFactory`'s cleanup is already on origin/main, so production has it. A page reload resyncs through `system:full_state`.
- The freeze also happens on **Next Ticket**: each ticket gets a new boss (SM-3 is a "Deadline Dragon"), `bossFactory` runs again, and the counter resets. So in a multi-ticket game every ticket after the first can freeze the screen of anyone whose count is already higher. Reloaded again to reach Stop 4.
- Victory screen: "Total Objectives: 3 • Total Story Points: 21" (8 + 5 + 8). The team tiles read Developers 3, QA 5: only SM-2 had team values, SM-3 and SM-4 count only toward the total.
- The bots were stopped at the end. The lobby lives only in the dev server's memory.

## Outcome

All three live checks in `63-HUMAN-UAT.md` passed. The event-counter reset and the copy and display points from stops 1, 3, 4 and 5 were fixed afterwards (see Follow-up fixes).

## Follow-up fixes (user 2026-12-16: "Fix it plus copy")

- **Event-counter reset: fixed in `ee51866`.** `ClientEventEmitter` no longer resets the lobby sequencer on `combat:cleanup_complete`; only `session:lobby_destroyed` does. Regression test in `ClientEventEmitter.test.ts` (seq stays 1, 2, 3 across a cleanup). The headless repro (host plus 3 bots: battle, abandon, restart) now shows 91 contiguous sequenced events, where it showed 15→1 and 49→1 before.
- **Copy and display points: fixed in `7d39e23`.**
  - Stop 1: the Auto Advance setting reads "(5s countdown, after the team attack)" and takes the length from the lobby's countdown setting. Checked in the preview.
  - Stop 3: the agreement line is in a polite live region (`role="status"`).
  - Stop 4: with no team taking part, the hint under Advance Now reads "No team is taking part. Finalize the ticket below."; the finalize lead says "No team is taking part in this ticket…" instead of "Nobody voted…"; the Ticket row now just says "Pick one value for the ticket:". The row already had `role="group"` with the label "Ticket value", so the deck buttons needed no change.
  - Stop 5: battle summary rows hide the "Team Estimates:" label (and the empty block in the detail view) when every team was absent.
- Not changed: "Consensus Reached! Auto-advancing soon..." still shows no seconds, because the client doesn't receive the countdown's remaining time.
- Checks: full suite 2318/2318 on both commits (pre-commit hook), `tsc` clean, ESLint 0 errors, `lint:names` clean. Nothing pushed.
