# Play-test: merged main before push (2026-12-11)

**Reviewed:** local `main` at `08da616`, before pushing. It merges `claude/angry-wilson-65aa28` into `435e365`:
- the discussion soft-lock fixes: Advance Now only on agreement; host finalize when nobody gave a number; no 0/89 cards; discussion timer removed;
- ticket-close item awards; consensus XP paid once;
- EstimationManager removed; the countdown and consensus ultimate kept.

**Setup:**
- **Server:** `dev-inmemory` (`npx cross-env NODE_ENV=development PORT=5002 tsx server/index.ts`), in-memory storage.
- **Players:** two tabs in the browser pane, Host (Warrior, Developers) and Guest (Paladin, QA).
- **Lobby:** three tickets, created through the UI.

**Dev-data setup:** none. In-memory storage only; stopping the server removes everything.

## Stops

| # | Screen | How to reach | Feedback | Outcome |
|---|---|---|---|---|
| 1 | Battle card picker | Ticket 1, battle phase | Pass. Deck is 1–55 plus ?, no 0 or 89 (lobby has no estimation settings) | No change |
| 2 | Consensus discussion | Ticket 1, both vote the same | Pass. No discussion timer; consensus XP paid once (60/100). Two pre-existing issues noted below | No change |
| 3 | Host finalizes, items awarded | Ticket 1, host finalizes | Pass for the ticket close (3 points recorded, Objective Complete). Items are invisible to players (pre-existing wiring, noted below) | No change |
| 4 | Split vote, Advance Now gated | Ticket 2, different votes | Pass. No Advance Now on a 5/8 split; host sees "Finalize with a voted value:" 5 and 8; Guest sees none. Host finalized at 8 | No change |
| 5 | All '?' votes, host finalize | Ticket 3, both vote '?' | Pass. "Nobody gave a number. Finalize with:" plus the whole deck (1–55, no 0/89/?); no Advance Now. Host finalized at 5; Victory shows Total Story Points 16 (3+8+5), no NaN | No change |

## Notes
- Stop 2 findings (all pre-existing, not from this merge):
  - The LIMIT BREAK countdown overlay and the consensus-ultimate notification never appear. `CountdownOverlay` and `ComboNotification` are mounted only in `client/src/components/game/phases/BattlePhase.tsx`, which is in the unmounted phases tree (audit INT-5). The server runs both: boss HP dropped from 2000 to 1625.
  - Discussion says "Consensus Reached! Auto-advancing soon..." even when the lobby's auto-advance setting is off, which it is for a lobby created from the menu. The server only auto-advances with `estimationSettings.autoAdvance` (`server/gameState.ts`). The copy dates from 2026-02 (`cf1ce65`).
- Stop 2 checks: Host XP 60/100 after the vote (10) and consensus (50), so consensus XP was paid once. No discussion timer on screen. No server errors.
- Stop 3 finding (pre-existing wiring, but it changes what this merge delivers): the server awards an item to each player when a ticket closes (seen as `item:awarded` in the headless run), but players never see it. `useItemSync()` (the client's `item:*` socket listener) and `<ItemBar />` are both mounted only in the unmounted `phases/BattlePhase.tsx`. So the new end-of-ticket items reach the server's inventory but not the screen, and the items can't be used.

## Outcome

All five stops passed, with no code changes. The merge (`08da616`) behaves as intended for the discussion fixes. Three pre-existing gaps limit what players see of the new rewards. All three trace to UI mounted only in the unmounted `client/src/components/game/phases/` tree (audit INT-5):
1. No LIMIT BREAK countdown overlay or consensus-ultimate notification (`CountdownOverlay`, `ComboNotification`).
2. End-of-ticket items are awarded on the server but never shown or usable (`useItemSync`, `ItemBar`).
3. "Auto-advancing soon..." shows even when auto-advance is off (`Discussion.tsx`).

A fourth, already known: the end-of-game stats card (`stats:session_summary`) has no live listener, so Victory shows no stats.
