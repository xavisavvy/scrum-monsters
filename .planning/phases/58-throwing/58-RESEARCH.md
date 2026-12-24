# Phase 58: Throwing - Research

**Researched:** 2026-12-24
**Domain:** Server-authoritative cosmetic socket events, DOM animation over the Simple round table
**Confidence:** HIGH for the code facts, MEDIUM for UI and animation design, LOW for tuning numbers (need a playtest)

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

#### Throw controls
- **D-01:** **Tap a seat, then pick an item.** The seat's full-name popover (Phase 57-19) gains a row of four item buttons under the name. There is no item tray and no "armed item" mode.
- **D-02:** The popover **closes after a throw**, so the arc and splat are visible. Throwing again means tapping the seat again.
- **D-03:** When throwing isn't possible right now, the item buttons are **shown but greyed out with a short reason** (for example "Still voting" or "Vote first to throw"). **An opt-out never produces a reason or a greyed-out button**: it must look like any other player.
- **D-04:** **One-time hint:** the first time a player has voted and is waiting, a small line says something like "Waiting? Tap a teammate to throw something." It goes away after their first throw and isn't shown again on that browser.

#### When and how often
- **D-05:** Throwing is **open while voted players wait** for the reveal, and **open again during discussion** once the cards have finished flipping. It is closed during the reveal countdown and the flip (THROW-02).
- **D-06:** **Cooldown: about 2 seconds per thrower.** Keep it as a named constant for tuning after a playtest.
- **D-07:** **Hit limit: 5 hits on one player in 10 seconds**, across all throwers. Also a named constant.
- **D-08:** **A refused throw looks like a miss, to the thrower only.** The item flies past the target and off the table. This covers both the hit limit and an opted-out target. Nobody else sees anything.

#### Items and splats
- **D-09:** Four items: **tomato, pie, snowball, mug**. Each leaves its own mark: red splat, cream, snow puff, ale splash. Unlimited, no inventory.
- **D-10:** Splats land **on the avatar only**, at a slightly different spot each time. They never cover the card, the name or the vote.
- **D-11:** A splat stays **about 4 seconds**: about 3 solid, then a 1-second fade.
- **D-12:** **Sound:** one soft splat on landing, following the existing volume and mute controls, with a cap on overlapping sounds. Needs one new short sound file.
- **D-13:** **Art:** small pixel-art items and splats that match the class sprites. **The user approves the art before it is merged** (human checkpoint).
- **D-14:** The avatar gives a **small wobble** when hit. The wobble never moves the player's card or their hand of cards.
- **D-15:** **Reduced motion: splat only.** No flight and no wobble; the splat just appears and disappears. Respect both the OS setting and the in-app Animations "Reduced" choice.

#### Class moves (THROW-08)
- **D-16:** A player's class can **dodge or block an incoming throw with a short cosmetic move**. A blocked throw leaves no splat. It gives no XP, does no damage and changes nothing else.
- **D-17:** **Unlock:** after voting on **about 3 tickets in this session**, or straight away for a player already at Expert or Master mastery in that class. Expert alone is not enough as the rule: it needs 1,000 class XP, a Simple ticket gives at most about 60, and progress isn't saved while production has sign-in off.
- **D-18:** **Automatic, by chance.** An unlocked player blocks **about 1 throw in 4**, a little more often at higher mastery. There is no button and no timing input, so it doesn't pull people away from estimating.
- **D-19:** **One move per class that works on every item, plus a few special pairs.** The user accepted this draft as the starting point; details may shift with the art, which the user approves (D-13):

  | Class | Move (any item) |
  |---|---|
  | Warrior | bashes it away with a shield |
  | Paladin | holy shield flashes, the item bounces off |
  | Oathbreaker | dark smite burns it to ash |
  | Cleric | prays, the item fades into light |
  | Bard | plays a chord, the item dances past |
  | Ranger | shoots it out of the air |
  | Rogue | shadow-steps aside |
  | Sorcerer | fireball burns it up |
  | Wizard | blinks it away with magic |
  | Monk | palm-strikes it aside |

  | Special pair | Move |
  |---|---|
  | Monk + mug | catches it and drinks it |
  | Bard + pie | catches it and takes a bite |
  | Sorcerer + snowball | melts it into a puddle |
  | Ranger + tomato | pins it with an arrow |

#### Opt-out, host switch and summary
D-20 to D-23 are Claude's recommended answers. The user replied to those questions with the class-moves idea, was told these answers would be used unless changed, and did not object.
- **D-20:** **Opt-out:** a "Let others throw things at me" switch in the settings popover, beside volume and animations. On by default, changeable at any time, remembered on that browser. Opted-out players can still throw.
- **D-21:** **Privacy:** the game never says who opted out, in the UI or in data sent to other clients. Someone who throws at the same player many times could still guess; that is accepted.
- **D-22:** **Host switch:** a lobby setting **and** a control in the host bar at the table, so throwing can be stopped mid-game. Host and co-hosts can use it. On by default, remembered with the host's other lobby settings.
- **D-23:** **Summary:** one playful title card, such as "Tomato Magnet: Sam, hit 14 times". Ties share it. It is hidden if nobody was hit. Other players' counts are not listed.
- **D-24:** **Only hits count** towards the title. Blocked and refused throws don't.

#### Carried forward (already locked)
- No throws at yourself or at players still voting. Spectators can throw from the bench (THROW-06) but have not voted, so they can't be targets.
- Phase 57 D-02/D-35: positions come from server-assigned seats. A client sends only the target and the item, never coordinates.
- Phase 57 D-33: the host's `PlayerActionsMenu` stays separate from the seat popover.
- Phase 56 D-23: "host" means host and co-hosts (`canPerform('lobby_settings')`).
- Research: no new runtime dependencies, no physics engine, DOM and framer-motion only.

### Claude's Discretion

- Exact constants for D-06, D-07, D-11, D-17 and D-18, as named values that are easy to tune.
- The cap on splats and items in flight for the whole table, and what Low quality drops first.
- Whether an item still in the air when the countdown starts lands or disappears.
- Whether a blocked throw counts towards the hit limit (suggested: no, since it leaves no splat).
- Who counts as "has voted" in discussion after a timer expiry. THROW-01 says both players must have voted; keep to that unless it plays badly.
- How spectators on the bench throw, using the same seat popover.
- Exact copy for the reasons, hint, switches and summary title.

### Deferred Ideas (OUT OF SCOPE)

- More throwable types (already in REQUIREMENTS "Future Requirements").
- More special class-and-item pairs beyond the four in D-19, up to the full 40.
- A player-triggered block button or a timed tap to block (considered and not chosen, D-18).
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| THROW-01 | A player who has voted can throw an item at another player who has voted; it arcs across the table and leaves a splat that fades | §1 event contract, §5 eligibility, §8 animation layer |
| THROW-02 | Refused during countdown and reveal, at yourself, and at players still voting | §5 server throw window |
| THROW-03 | Server rate limits (cooldown, per-target cap); no XP or damage | §2, ThrowManager pattern, §6 |
| THROW-04 | Opt-out; throws at them are silently refused | §2, §3 |
| THROW-05 | Host can turn throwing off in Simple mode | §4 |
| THROW-06 | Spectators can throw at eligible players | §5, §8 (bench anchor) |
| THROW-07 | Summary shows who was thrown at most (that session only) | §7 |
| THROW-08 | Unlocked players sometimes block with a cosmetic class move | §6, §10 |
</phase_requirements>

## Summary

No new packages are needed. The phase is one new server class (`ThrowManager`), two client events, two server events, a DOM overlay on the Simple table, a few small settings changes and some pixel art.

Four findings change the plan compared with the milestone research and the CONTEXT code pointers:

1. **Send throw events unsequenced.** The sequenced bridge buffers the last 100 events per lobby and replays them on a gap. Throws would push real state events out of that buffer and could replay as a burst.
2. **Keep the opt-out out of the `Lobby` object.** Store it in `ThrowManager` and have the client send it with its own event after every `lobby_sync`. There is then nothing to strip from any lobby payload.
3. **Do not put per-player hit counts in `SessionSummary`.** The summary payload sends every player's record to every client. Send only the computed title (names and count).
4. **The server has no "flip finished" notion.** Reveal goes straight from `battle` to `discussion`. `ThrowManager` needs its own post-reveal delay (about 1500 ms).

**Primary recommendation:** A server `ThrowManager` with injected `now` and `rng` decides every throw (silent drop, private miss, broadcast blocked, broadcast hit); the client runs a small timer-driven store and one overlay, and never changes `TableSeat` props.

## Project Constraints (from CLAUDE.md)

- The retired app name must not appear in code, config or `.planning/`. `npm run lint:names` enforces it.
- New events: interface in `shared/gameEvents.ts`, handler on the server, emit/listen on the client.
- State changes broadcast scoped fine-grained events.
- Vitest with happy-dom; tests sit beside source. `npm run check` for types, `npm run lint`.
- Conventional Commits. PR title scopes are limited to auth/game/ui/api/db/infra/deps/ci (from project memory).
- Push to `main` auto-deploys to production. No schema change is needed here.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary | Rationale |
|---|---|---|---|
| Throw validation, limits, block roll, hit tally | API / server (`ThrowManager`) | - | Outcomes feed a shared stat; clients cannot be trusted |
| Flight, splat, wobble, class move, sound | Browser | - | Cosmetic and transient |
| Opt-out preference | Browser (localStorage) | Server memory | Browser remembers; server enforces |
| Host switch | Server (`estimationSettings`) | Browser preset storage | Reuses the settings path |
| "Most thrown at" title | Server | Browser display | Keeps per-player counts off the wire |

## Standard Stack

| Library | Installed | Use |
|---|---|---|
| framer-motion | 15.0.2 [VERIFIED: `node_modules`] | Arc, splat fade |
| @radix-ui/react-popover | ^1.3.2 [VERIFIED: package.json] | Existing seat popover |
| zustand | ^5.1.0 | Transient throw store |
| zod | existing | Payload schemas |
| vitest 5.1.2 / @playwright/test 1.65.2 | existing | Tests |

**Installation:** none.

## Package Legitimacy Audit

Not applicable: this phase installs no packages. `slopcheck` was not run.

---

## 1. Event contract, end to end

### Files a new client event must touch [VERIFIED: code]

| # | File | What |
|---|------|------|
| 1 | `shared/gameEvents.ts` (`ClientToServerEvents`, ~L320) | Signature |
| 2 | `shared/socket-schemas.ts` | Payload schema plus entry in `ClientEventSchemas` (L714-768). `satisfies Record<keyof ClientToServerEvents, …>` makes a missing entry a type error |
| 3 | `shared/socket-schemas.test.ts:6` | Hard-coded count "exactly 50 entries". Two new events make it 52 |
| 4 | `server/websocket.ts` | Register with the `on(...)` wrapper (L289-347). Put the body in a new `server/websocket.throwHandlers.ts`, like `websocket.hostHandlers.ts` |
| 5 | `server/domains/ThrowManager.ts` (new) + `server/domains/index.ts` | Construct and wire it |
| 6 | `shared/clientEventSchemas.contract.test.ts` | Add valid and invalid payload rows (the no-arg list is unaffected) |

What `on(...)` does, in order [VERIFIED: `server/websocket.ts:289-347`]: metrics count, `WS_RATE_LIMITS` check (emits a `game_error` toast, skipped under `NODE_ENV=test`), zod validation (toast on failure), lobby activity stamp, Simple-mode combat guard, try/catch.

- Do **not** add `throw_item` to `WS_RATE_LIMITS` (toast). This overrides the milestone ARCHITECTURE doc.
- Do **not** add it to `COMBAT_ONLY_EVENTS` (`shared/gameMode.ts:38`), which blocks in Simple.

### Files a new server event must touch [VERIFIED: code]

| # | File | What |
|---|------|------|
| 1 | `shared/gameEvents.ts` (`ServerToClientEvents`) | Signature, without `Sequenced<>` |
| 2 | `server/events/eventTypes.ts` (`DomainEventMap`, ~L479) | `simple:item_thrown` domain payload |
| 3 | `server/events/ClientEventEmitter.ts` | Listener, a new `emitTransient()` (plain `io.to(lobbyId).emit`, no seq, no buffer), and an entry in `_BRIDGE_COVERAGE` (L727). `_BRIDGE_COVERAGE` only checks that listed names exist in `ServerToClientEvents`; nothing forces a new entry |
| 4 | `client/src/lib/socket/eventHandlers.ts` | Plain `socket.on` for both events, **plus explicit `socket.off` in `teardownEventHandlers`** (L920+). The MAINT-09 test (`eventHandlers.test.ts:659`) checks on/off parity |

The private miss event needs rows 1 and 4 only; the handler calls `socket.emit` directly.

### Reconnect replay [VERIFIED: code]

- A token reconnect or join gets `system:full_state`, which sets `lastSeq` to the current seq and clears pending events (`useEventSync.ts` `handleFullStateRefresh`). Old sequenced events do **not** replay on a normal reconnect.
- They **do** replay on a gap while connected: `request_missed_events` returns every buffered event after `lastSeq` (`LobbyEventSequencer.ts:81-107`, buffer size 100), and the client re-dispatches them through the handlers. A sequenced throw would animate again, late.
- Throw volume would also shrink the buffer's time window, forcing more full-state refreshes.

**Decision for the plan:** emit unsequenced. The client bookkeeper ignores payloads with no numeric `seq` (`noteDelivered`), so nothing else changes. Precedent: `player_projectile_fired`, `lobby_emote`, `combat:effects_snapshot`.

A second burst source: a hidden tab pauses `requestAnimationFrame`, so queued animations would all play on return, and sound would play in the background. The client must **drop incoming throws while `document.hidden`** [ASSUMED: standard browser throttling behaviour].

## 2. Private outcomes

One-socket sends are ordinary: `socket.emit(...)` in the handler (`lobby_sync`, `reconnect_response`, `system:missed_events`) [VERIFIED]. Unsequenced one-socket events have precedent (`lobby:spell_snapshot`, `combat:effects_snapshot`). Do not use `emitFineGrained`: it broadcasts and consumes a lobby seq, and a one-socket seq would create a gap for everyone else.

```ts
'simple:throw_missed': (data: { targetId: string; throwableId: ThrowableId }) => void; // no reason, ever
```

Rules:
- Opted-out and hit-limit refusals must produce the identical payload through the identical code path.
- Ineligible throws (self, unvoted, wrong phase, cooldown, host switched off) are **silently dropped**. The client already greys these out, so they are only races. A miss is reserved for D-08's two cases.
- Check eligibility **before** opt-out, so an opted-out player who has not voted behaves like anyone else.
- No optimistic animation: the thrower waits for the server's answer, so hit, block and miss look the same until it arrives.

## 3. Opt-out flag

**Recommended (satisfies the privacy rule by construction):**

- Browser: a small persisted store, key `scrum-monsters-throw-prefs` = `{ allowThrows, hintDismissed }`, patterned on `qualitySettings.ts` (try/catch around localStorage).
- New client event `set_throw_preference: { allowThrows: boolean }`.
- Send it from the `lobby_sync` listener in `client/src/lib/stores/useWebSocket.tsx` (~L231) and on toggle. `lobby_sync` is emitted on create (`websocket.handlers.ts:94`), join including duplicate join (`websocket.ts`, `join_lobby`), and token reconnect (`websocket.handlers.ts:191`), so one hook covers every path [VERIFIED].
- Server: `ThrowManager` keeps `Set<playerId>` of opted-out players. Clear on `session:player_left` (emitted by `removePlayer`, `SessionManager.ts:560`) and `session:lobby_destroyed`.
- A stale same-name rejoin gets a new player id; the resend on `lobby_sync` covers it. A new joiner has not voted, so there is no window in which they can be hit before the preference arrives.

Why not a `Player` field: it would ride every full-lobby payload. The paths that carry players to clients are `lobby_created`, `lobby_sync`, `lobby_joined`, `player_joined`, `battle_started`, `quest_abandoned`, `session:game_reset` (`websocket.handlers.ts:616`, sends the raw lobby), `system:full_state`, `reconnect_response`, `session:tickets_updated` (no players), and the Redis cache (`gameState.ts:49`). `redactLobbyForWire` returns the lobby **unchanged** outside `battle`/`scoring` (`ClientEventEmitter.ts:47`), so stripping there alone would leak in discussion. Avoid the whole problem.

No change to join/create schemas and no change to `redactLobbyForWire`. Add a real-socket contract test (pattern: `server/voteSecrecy.contract.test.ts`, which records every event with `onAny`) asserting that no other client's payload contains `allowThrows` or any miss event.

The toggle belongs in the `variant === 'full'` block of `SettingsPopover.tsx`, which the Simple screen reaches through `MusicControls` [VERIFIED].

## 4. Host switch mid-game

**Use `estimationSettings.throwingEnabled?: boolean`** (treat `!== false` as on) and the existing `update_estimation_settings` event.

- `updateEstimationSettings` only locks `autoReveal` outside the lobby; every other field is accepted mid-game (`SessionManager.ts:989-1005`) [VERIFIED].
- It **replaces** the object. The host bar must send `{ ...current, scaleType: current?.scaleType ?? 'fibonacci', throwingEnabled }`, as `LobbySettingsDialog.tsx` does.
- Others hear it via `session:settings_updated { estimationSettings }`, already merged by `eventHandlers.ts:263-274`. No new event.
- Permission is `lobby_settings`, which includes co-hosts.

Required edits, each silently drops the flag if missed:
1. `EstimationSettings` type (`gameEvents.ts:157`).
2. `EstimationSettingsSchema` (`socket-schemas.ts:147`): zod strips unknown keys. Use `z.boolean().optional()`.
3. `LobbySettingsStorage.validateSettings` (`lobbySettingsStorage.ts`): it rebuilds the object field by field.
4. `LobbySettingsDialog.tsx` "Simple mode" block (~L241). The auto-reveal box there is disabled outside the lobby; the new box only needs `canEdit`.
5. `SimpleHostBar.tsx`: a toggle button, and save the preset with `LobbySettingsStorage.updateEstimationSettings` (as `Lobby.tsx:944` does).

Pitfall: the host bar already holds up to three buttons in discussion. A fourth can wrap to a second row on a 320px phone and break the layout assertions in `e2e/simple-table.spec.ts:119-180`. Prefer a small icon-sized toggle.

## 5. When a throw is allowed

Live Simple phases are `battle` → `discussion` → `next_level` | `victory`. `revealRound` sets `discussion` directly (`EstimationManager.ts:730`); `'reveal'` and `'scoring'` are never assigned by the server [VERIFIED: every `gamePhase =` in `server/`].

| State | Test on the server | Throws |
|---|---|---|
| Voting, waiting for others or for the host | `gamePhase === 'battle' && !lobby.revealCountdown` | Open |
| Auto-reveal countdown | `lobby.revealCountdown` set (`EstimationManager.ts:866`) | Closed; reopens if cancelled |
| Flip | `discussion` and `now - revealedAt < 1500` | Closed |
| Discussion | `discussion` after the delay | Open |
| `next_level`, `victory`, `lobby` | anything else | Closed |

- `revealedAt`: `ThrowManager` records it on `session:phase_changed` with `newPhase === 'discussion'`. No `EstimationManager` change.
- Flip length: delay `300 + rank * min(40, 600/n)` ms plus a 0.4 s turn (`tableGeometry.getFlipDelayMs`, `SeatCard.tsx`), so at most about 1.3 s. 1500 ms covers it. The client uses the same constant, started when it sees `discussion`.
- "Has voted": `player.hasSubmittedScore` and `team !== 'spectators'` (target), or thrower is a spectator or has voted.
- Timer expiry: non-voters have `hasSubmittedScore === false`, so they cannot be targets or throwers. A vote cast in discussion sets it true (`updateDiscussionVote`, L470-471), which makes them eligible. That matches THROW-01 with no special case.
- **Client trap:** `estimation:discussion_vote_updated` and `votes_revealed` only set `currentScore` on the client, not `hasSubmittedScore` (`eventHandlers.ts:334-425`). Client eligibility must be `hasSubmittedScore || currentScore !== undefined`.
- New round: `beginRound` clears votes. Joined mid-ticket: unvoted, so ineligible automatically.
- Item in the air when the countdown starts (discretion): let it land. The server already decided and counted it, the flight is under 1 s, and the splat stays on the avatar.
- Offline targets (`lobby.offlinePlayerIds`): recommend silent drop on the server and a greyed "Away" reason on the client (discretion; being offline is already public). Otherwise hits pile up on someone who is not there.

## 6. Unlock counting (D-17) and mastery

- `estimation:vote_cast` fires only on the first vote of a round (`castVote`, `EstimationManager.ts:813-835`). Changing a vote does not re-fire it, and discussion re-votes never emit it [VERIFIED].
- It **can** fire twice for one ticket: in Simple, a mid-round team change clears the vote (`handleTeamChanged`, L1064-1081), and voting again is a new "first vote". So count a `Set<ticketId>` per player, not events.
- The payload has no `ticketId`. Listeners run synchronously, so read `getLobby(lobbyId).currentTicket.id` in the handler.
- Reset together with stats: `statsTracker.resetSession(lobby.id)` at `server/gameState.ts:286` (new game). Add `throwManager.resetSession(lobby.id)` beside it.
- Mastery: `classMasteryManager.getMasteryTier(lobbyId, playerId, player.avatarClass)` (`ClassMasteryManager.ts:246`). Read the class at throw time; `select_avatar` has no phase guard.
- Testing Master locally: `dev_grant_class_xp` already exists (development/test only).

Suggested constants: unlock at 3 distinct tickets (including the current one once voted); block chance Novice 0.25, Expert 0.30, Master 0.35 [ASSUMED: tuning]. A blocked throw does **not** count toward the hit limit.

## 7. Session summary

- `StatsTracker.handlePhaseChange` emits `stats:session_complete` on `victory`/`game_over`; the bridge sends `stats:session_summary { summaries }` to everyone (`ClientEventEmitter.ts:594`). `sendFullState` re-sends it on reload (L698-707) [VERIFIED].
- **No migration.** `SessionSummary` is in-memory; `persistStat` writes only named columns. Nothing in `shared/schema.ts` needs to change.
- **Do not add `timesHit` to `SessionSummary`.** All records go to all clients, which would list everyone's counts (against D-23) and show an opted-out player at zero (weakens D-21). Also, Battle's `BattleReport` reads this type.
- Instead add an optional sibling field `throwTitle?: { names: string[]; count: number }` to the `stats:session_summary` payload, filled from `throwManager.getTitle(lobbyId)`. Touch: `gameEvents.ts` (~L655), both emit sites (inject `getThrowTitle` next to `getSessionSummaries`, `domains/index.ts:51`), `eventHandlers.ts:291`, `useGameState` (`setSessionSummaries` L370 and the reset ~L397).
- Departed players: store `{ name, count }` in the tally at hit time, so the name survives leaving. A player who returns by name (not by token) gets a new id and a split count; accept that.
- `SimpleReport` returns `null` when the **viewer** has no summary (`SimpleReport.tsx:13`), which includes spectators who never voted. The title card must render independently of that check.
- The summary only exists after the last ticket (`victory`). "End Session" mid-way calls `abandonQuest`, which goes straight to the lobby, so no title is ever shown then. See Open Questions.

## 8. Client animation layer

### Mounting

- `ThrowLayer`: a child of the `data-testid="simple-table"` root in `SimpleTable.tsx` (make it `relative`), a sibling of the oval and of `SpectatorBench`. `absolute inset-0 overflow-hidden pointer-events-none`, `aria-hidden`. It reads its own store, so seats never re-render.
- `overflow-hidden` matters: a miss flying "off the table" must not create horizontal scroll at 320px.
- Stacking: the layer sits inside the screen's `z-20` context, below the sticky host bar (`z-30`); the popover is portalled to `body` at `z-[200]`.

### Start and end points

Measure at throw time; do not compute from `tableGeometry` percentages, which do not cover the bench.

- Target: `root.querySelector('[data-player-id="ID"] [data-testid="seat-avatar-box"]')`. The `data-player-id` wrapper already exists (`display: contents`).
- Spectator thrower: add `data-throw-anchor={id}` to the bench sprite in `SpectatorBench.tsx`. If the anchor is missing, start from the bottom centre.
- Coordinates = `elementRect - rootRect`, which is unaffected by page scroll.
- The UI-SPEC's "no layout from DOM measurement" governs seat placement, not this overlay.
- Inject the measure function so tests work (happy-dom rects are zero).

### Splat and wobble without new seat props

- **Splat:** `createPortal` into the target's `seat-avatar-box`. It then follows the seat through rotation or resize, is clipped by the box's `overflow-hidden`, and so cannot cover the card, name or vote (D-10). Give the box `position: relative`. Drop the entry if the element is gone.
- **Wobble:** call `element.animate?.([...rotate keyframes], { duration: 300 })` on `seat-avatar-box`. `seat-bob` animates the parent span, so the two transforms do not collide, and the card is a sibling that never moves (D-14). `?.` because happy-dom may lack Web Animations [ASSUMED].

### Lifecycle

Drive it with `setTimeout` in the store (flight → splat → gone), not `onAnimationComplete`: deterministic with fake timers and safe in hidden tabs. Clear the store when `SimpleScreen` unmounts, and ignore events while it is not mounted.

### framer-motion 15

- Keyframe arrays with `times` (same length as the keyframes) and a per-segment `ease` array [CITED: motion.dev/docs/react-transitions; the page shows the per-segment form by example only].
- `AnimatePresence` needs a stable unique `key` on direct children and the condition inside it [CITED: motion.dev/docs/react-animate-presence]. Use the server `throwId`.
- Reduced motion = `useReducedMotion() || useQuality(s => s.animations) === 'reduced'`. Reduced: no flight, no wobble, splat appears and is removed; a miss shows nothing moving, so give the thrower a brief static "Missed" text instead (discretion, otherwise the miss is invisible).

### Picker and popover

- `TableSeat` already controls `nameOpen`. Add a `ThrowPicker` rendered **inside** `PopoverContent` (via a `children`/`actions` prop on `PlayerNameplate`). It mounts only while open, so its store reads do not affect memoisation. `onThrown` calls `setNameOpen(false)` (D-02).
- `SpectatorBench` passes no actions. The thrower's own seat passes none.
- Popover content is `max-w-[min(80vw,320px)]`; four 44px buttons fit at 320px.
- The popover opens from the avatar span (28px on phones) or the nameplate (18px tall), below the UI-SPEC's 44px target. Consider a transparent hit area on the avatar. Do not move the click to the seat container, which would also catch the card and host actions.
- D-04 hint: shown when voting, own vote in, throwing on, and not dismissed; set `hintDismissed` on the first throw.

### Suggested copy (discretion)

Reasons: "Vote first to throw", "Still voting", "Cards are flipping", "Throwing is off", "Reloading", "Away". Settings: "Let others throw things at me". Host: "Throwing on/off". Title card: "Tomato Magnet: Sam, hit 14 times" (ties: "Sam and Ana, hit 9 times each").

## 9. Caps and performance

Arrivals are bounded by the 2 s cooldown and 5 hits per 10 s per target. Add a lobby-wide token bucket (capacity 16, refill 8/s, silent) so 30 throwers, or a script that rejoins to reset cooldowns, cannot flood clients. At 8/s with a 4 s splat there are at most about 32 splats and 5 items in flight.

Proposed caps, added to `QualityBudget` so the `Record<QualityLevel, …>` stays complete [ASSUMED: all numbers]:

| Level | In flight | Splats on the table | Per avatar |
|---|---|---|---|
| Low | 4 | 8 | 2 |
| Medium | 8 | 16 | 3 |
| High | 12 | 24 | 3 |

Over the cap, drop the oldest splat; skip the flight (show the splat only) rather than lose the event.

Note: `animations` **defaults to `reduced` when the effective level is `low`** (`qualitySettings.ts` `derive`) [VERIFIED]. So Low users get splat-only unless they picked "Full". For Low + Full drop, in order: tumble rotation, wobble, class-move particles. Sound stays.

**Measurement:** `scripts/perf/throttled-battle.ts` cannot measure this as is; its bots only move, fire `player_projectile` and attack in Battle (L98-160). Its `measureScene()` (L188+) and CPU throttle are reusable. Add a `simple-throw` scenario (or a sibling script): Simple lobby, host and bots vote with manual reveal, bots emit `throw_item` every 2 s; compare an idle table against a throwing table at `--cpu 4` with 12 and 32 players, on a production build. Suggested bar: p5 fps within 10% of idle [ASSUMED].

## 10. Class moves (THROW-08) and art

### Existing sprites [VERIFIED: files inspected]

Ten RGBA sheets, `client/public/images/sprites/{class}.png`, 1024x1024, 4x4 cells of 256px. `useSpriteAnimation` names only `idle`, `walk`, `attack` (row 3, col 1), `cast` (3,2), `death` (3,3). The poses are inconsistent between classes, so choose a cell per class rather than an animation name. `SpriteRenderer` also ignores its `size` prop.

Candidate cells (row, col, zero-based), visually checked; confirm at art approval:

| Class | Cell | What it shows | Added effect |
|---|---|---|---|
| Warrior | 3,2 | raised axe with sparks | shield (D-19 says shield; the sheet has an axe) |
| Paladin | 2,3 | glowing orb | holy flash, item bounces |
| Oathbreaker | 3,1 | red glowing blade | dark flame, ash |
| Cleric | 2,3 | kneeling with sparkles | light, fade out |
| Bard | 3,3 | music notes | item drifts past |
| Ranger | 3,2 | gesture pose (holds a sword, no bow) | drawn arrow |
| Rogue | idle | - | slide aside, fade |
| Sorcerer | 3,1 | purple flames | fire |
| Wizard | 3,2 | blue bolt | magic puff, blink |
| Monk | 2,2 | gold strike | item deflects |

Specials (mug, pie, snowball, tomato) reuse the class cell plus a consumed, puddle or pinned item fate.

**Structure:** `Record<AvatarClass, ClassMove>` plus `Partial<Record<`${AvatarClass}:${ThrowableId}`, ClassMove>>`, where `ClassMove = { cell, effect, itemFate }` and about six `itemFate` animations cover all fourteen. Phase 60's Artificer then fails the build until it has a move.

To show a cell, render a small `SpriteCell` (`backgroundSize: '400% 400%'`, `backgroundPosition: ${col*100/3}% ${row*100/3}%`, `imageRendering: pixelated`) in the same portal as the splat and set the underlying sprite `visibility: hidden` for about 700 ms. No `TableSeat` prop, no per-seat store read.

### Items, splats and effects

**Draw them as string grids in TypeScript, rendered as inline SVG** (`shape-rendering="crispEdges"`): a palette map plus rows such as `'..rrrr..'`. Items 12x12, splats 16x16, effects 16x16. No asset pipeline, no dependency, reviewable in a diff, type-checked through `Record<ThrowableId, …>`. Vary splats with position and rotation derived from a hash of `throwId`.

For the D-13 approval, add a small `tsx` script that writes an HTML contact sheet (all items, splats, effects, and each class cell with its effect) to a path given on the command line. Make approval a blocking `checkpoint:human-verify` before merge.

Existing effect art is not worth reusing: `images/effects/explosion-spritesheet.png` and `ExplosionAnimation.tsx` are boss-explosion sized, and `MagicEffect.tsx` is emoji particles.

## 11. Sound

- Sounds are `HTMLAudioElement`s created in `App.tsx:104-125` and stored in `useAudio`. `playHit` returns early at volume 0, clones the node and sets `scaled(base, effectiveVolume())` (`useAudio.tsx:264-279`) [VERIFIED]. Copy this as `playSplat`.
- Cap overlap with a counter: at most 3 live clones, decremented on `ended`, on `error` and on a rejected `play()`.
- Asset: synthesise it in the repo (seeded noise burst, low-pass, fast decay, about 0.25 s, 16-bit mono 22.05 kHz, around 11 KB WAV) with a Node script, and commit the script and `client/public/sounds/splat.wav`. Self-made, so no licence question, and no ffmpeg needed. The user should hear it at the art checkpoint.
- The npm `license-check` covers packages only, not assets.

## Architecture Patterns

### Flow

```
seat tap -> ThrowPicker -> throw_item {targetId, throwableId}
  -> on(): schema
  -> ThrowManager.attempt(socket.data.playerId, payload)
       Simple? switch on? window open? eligible?   no -> (nothing)
       thrower cooldown / lobby bucket             no -> (nothing)
       opted out or 5-in-10s                       -> 'miss'    -> socket.emit('simple:throw_missed')
       unlocked and rng() < chance                 -> 'blocked' -> eventBus simple:item_thrown
       else count hit                              -> 'hit'     -> eventBus simple:item_thrown
  -> ClientEventEmitter.emitTransient (no seq)
  -> client throw store (dropped if hidden) -> ThrowLayer flight -> portal splat or class move + sound
stats:session_summary { summaries, throwTitle }  <- getTitle()
```

### Server contract

```ts
'throw_item': (data: { targetId: string; throwableId: ThrowableId }) => void;
'set_throw_preference': (data: { allowThrows: boolean }) => void;

'simple:item_thrown': (data: {
  throwId: string; fromId: string; targetId: string; throwableId: ThrowableId;
  outcome: 'hit' | 'blocked'; blockerClass?: AvatarClass;
}) => void;

interface ThrowManagerDeps {
  eventBus: ScopedEventBus;
  getPlayerLobby: (playerId: string) => Lobby | null;
  getLobby: (lobbyId: string) => Lobby | null;
  getMasteryTier: (lobbyId: string, playerId: string, c: AvatarClass) => MasteryTier;
  now?: () => number;   // same pattern as EstimationManager / TokenBucket
  rng?: () => number;   // production Math.random
}
```

`shared/throwableTypes.ts`: `THROWABLE_IDS = ['tomato','pie','snowball','mug'] as const` (used by `z.enum`) and `Record<ThrowableId, …>`. Put all limits in one `THROW_RULES` object there so client and server share them. Server cooldown slightly shorter than the client's (1800 vs 2000 ms) so latency jitter does not eat a legitimate throw [ASSUMED].

Add a per-socket flood limiter in front, like `projectileRelayThrottle.ts` (capacity 3, refill 2/s, silent, skipped in test).

### Anti-patterns

- Reusing `use_item`, `ItemManager`, `player_projectile`.
- Coordinates, hit results or a thrower id from the client.
- Store reads in `TableSeat`, or new per-seat props for throw state.
- Logging a refusal reason anywhere a client can see it.

## Don't Hand-Roll

| Problem | Use instead |
|---|---|
| Token bucket | `TokenBucket` / `SocketRateLimiter` (injectable `now`) |
| Host/co-host check | `canPerform(lobby, id, 'lobby_settings')` |
| Arc physics | framer-motion keyframes |
| Popover, focus handling | existing Radix popover |
| Volume and mute | `scaled()` / `effectiveVolume()` |

## Common Pitfalls

1. **Zod and the preset validator strip `throwingEnabled`.** The switch appears to work locally and never reaches anyone. Test the round trip.
2. **`estimationSettings` is replaced, not merged.** A host bar that sends only the flag resets scale and auto-reveal.
3. **Sequenced throw events** replay on gaps and crowd the buffer.
4. **Refusal check order** leaks the opt-out (see §2). Also never let a block roll happen for an opted-out target.
5. **Client "voted" check** using only `hasSubmittedScore` greys out discussion re-voters.
6. **Counting `vote_cast` events** instead of distinct tickets.
7. **Title hidden** for spectators if nested inside `SimpleReport`'s early return.
8. **Playwright runs with `reducedMotion: 'reduce'`** (`playwright.config.ts`), so e2e sees splat-only unless it calls `page.emulateMedia({ reducedMotion: 'no-preference' })`.
9. **Stale splats** replaying when the Simple screen remounts on the next ticket.
10. **Host bar wrapping** on narrow phones (see §4).

## Code Examples

```tsx
// Arc: x linear, y up then down. Source: motion.dev/docs/react-transitions
<motion.div
  className="absolute left-0 top-0"
  initial={{ x: from.x, y: from.y }}
  animate={{ x: to.x, y: [from.y, apexY, to.y] }}
  transition={{
    x: { duration: 0.65, ease: 'linear' },
    y: { duration: 0.65, times: [0, 0.5, 1], ease: ['easeOut', 'easeIn'] },
  }}
/>
```

```ts
// Refusal order inside ThrowManager.attempt
if (!eligible(lobby, thrower, target)) return { outcome: 'ignored' };
if (!takeCooldown(thrower.id)) return { outcome: 'ignored' };
if (optedOut.has(target.id) || hitsInWindow(target.id) >= THROW_RULES.hitLimit) return { outcome: 'miss' };
if (unlocked(lobby, target) && rng() < blockChance(lobby, target)) return { outcome: 'blocked' };
recordHit(lobby.id, target);
return { outcome: 'hit' };
```

Clamp the arc apex so it stays inside the overlay (top seats would otherwise clip).

## Runtime State Inventory

Omitted: not a rename or migration phase.

## Assumptions Log

| # | Claim | Section | Risk if wrong |
|---|---|---|---|
| A1 | Block chances 0.25/0.30/0.35, 1800 ms server cooldown, lobby bucket 16 + 8/s | 6, 9 | Feel only; named constants |
| A2 | Quality caps table and 10% p5 fps bar | 9 | Too many or too few splats; adjust after measuring |
| A3 | Hidden tabs would burst queued animations | 1 | Dropping while hidden is harmless either way |
| A4 | happy-dom lacks `element.animate` | 8 | None with optional call |
| A5 | A 1500 ms post-reveal delay feels right | 5 | One constant |

## Open Questions (RESOLVED)

1. **A session ended early shows no title.** `abandon_quest` returns to the lobby without a summary. Recommendation: accept (matches how the existing Simple summary works) and tell the user; showing it on End Session would be new scope. **RESOLVED:** D-25: the title shows only after a finished game.
2. **Offline targets.** Not covered by D-01 to D-24. Recommendation: greyed "Away", server drops silently. **RESOLVED:** D-27: greyed out as "Away"; the server drops the throw.
3. **Low quality means no flight by default** (existing coupling of Low to reduced animations). Recommendation: keep it. **RESOLVED:** D-26: Low keeps its reduced animations.
4. **Art details that differ from the sheets:** the warrior sprite has no shield and the ranger frames show a sword, not a bow. The effect overlay draws them; settle at art approval. **RESOLVED:** D-28 swaps the ranger and rogue art, so the ranger has a bow. The warrior's shield is drawn as effect art. Both are checked at the art approval (plan 58-09).
5. **Miss under reduced motion** would be invisible. Recommendation: a short "Missed" label for the thrower only. **RESOLVED:** UI-SPEC Surface 4: a pixel miss mark on the avatar, seen by the thrower only, instead of a "Missed" label.

## Environment Availability

| Dependency | Required by | Available | Version | Fallback |
|---|---|---|---|---|
| Node | tests, art and sound scripts | yes | 24.22.2 | - |
| Playwright | e2e, perf | yes (in package.json; browsers not probed) | ^1.65.2 | - |
| ffmpeg | not required (WAV is written directly) | yes | - | - |

No blocking gaps. No database or new service.

## Validation Architecture

### Test framework

| Property | Value |
|---|---|
| Framework | Vitest 5.1.2 (happy-dom; `// @vitest-environment node` for socket tests), Playwright |
| Config | `vitest.config.ts`, `playwright.config.ts` |
| Quick run | `npx vitest run server/domains/ThrowManager.test.ts client/src/components/game/simple` |
| Full suite | `npm test && npm run check && npm run lint && npm run lint:names` |
| E2E | `npx playwright test e2e/simple-table.spec.ts --project=chromium` |

### Requirements to tests

| Req | Behaviour | Type | File (new unless noted) | Exists |
|---|---|---|---|---|
| 01 | eligible throw broadcasts; arc then splat; splat gone after 4 s | unit + component + e2e | `ThrowManager.test.ts`, `ThrowLayer.test.tsx`, `e2e/simple-table.spec.ts` (extend) | Wave 0 |
| 02 | self, unvoted, countdown, pre-1500 ms, wrong phase ignored; countdown cancel reopens | unit | `ThrowManager.test.ts` | Wave 0 |
| 03 | cooldown, 5-in-10 s, lobby cap with fake `now`; no XP/combat events emitted | unit + integration | `ThrowManager.test.ts`, `server/test/throwFlow.test.ts` | Wave 0 |
| 04 | miss to thrower only; identical payload for both causes; no leak on any client | real-socket contract | `server/throwPrivacy.contract.test.ts` | Wave 0 |
| 05 | switch off mid-game refuses; survives zod and preset storage; co-host allowed | unit | `socket-schemas.test.ts`, `lobbySettingsStorage` test, `SessionManager.estimationSettings.test.ts` (extend) | partly |
| 06 | unvoted spectator can throw, cannot be targeted | unit + component | `ThrowManager.test.ts`, `ThrowPicker.test.tsx` | Wave 0 |
| 07 | only hits counted; ties; departed name; reset on new game; spectator sees title | unit + component | `ThrowManager.test.ts`, `SimpleReport.test.tsx` (extend) | partly |
| 08 | 3 distinct tickets or Expert unlocks; `rng` 0 blocks, 0.99 hits; every class has a move | unit | `ThrowManager.test.ts`, `classMoves.test.ts` | Wave 0 |

Other coverage: `tablePrimitives.test.tsx` and `SimpleTable.test.tsx` (the latter mocks `TableSeat`) for picker wiring and to show a throw does not re-render seats; extend `e2e/a11y` or the axe test at `simple-table.spec.ts:317` with the popover open.

**Determinism:** inject `rng` and `now` into `ThrowManager` for unit tests. For real-socket and e2e tests, the first two tickets can never block unless a player is Expert, so hit paths are deterministic without any test hook. Do not add an environment variable that changes outcomes. Cover blocking in unit and component tests.

**Bots:** extend `Bot` in `e2e/helpers/simple-table.ts` with `throwAt(targetId, item)` (and expose the bot's `playerId`, which `connectBot` already captures as `botId`). Server integration tests can use `server/test/estimationHarness.ts`.

### Sampling rate
- Per task: the quick run for the touched files.
- Per wave: `npm test && npm run check`.
- Phase gate: full suite, the Simple table e2e, perf numbers recorded, art approved, real-phone walkthrough.

### Wave 0 gaps
- [ ] `server/domains/ThrowManager.test.ts`
- [ ] `server/throwPrivacy.contract.test.ts`
- [ ] `client/src/components/game/simple/table/ThrowLayer.test.tsx`, `ThrowPicker.test.tsx`
- [ ] bot `throwAt` helper

## Security Domain

| ASVS | Applies | Control |
|---|---|---|
| V2 Authentication | no | guests by design |
| V3 Session | yes | identity is `socket.data.playerId` only |
| V4 Access control | yes | host switch via `canPerform(..., 'lobby_settings')`; target must be in the thrower's lobby |
| V5 Validation | yes | zod: `z.enum(THROWABLE_IDS)`, `targetId` `z.string().min(1).max(64)` |
| V6 Cryptography | no | `randomBytes` for `throwId` is enough |

| Threat | STRIDE | Mitigation |
|---|---|---|
| Event flood | Denial of service | per-socket silent limiter, per-thrower cooldown, lobby bucket, client caps |
| Dogpiling one player | Harassment / DoS | 5 per 10 s, opt-out, host switch |
| Spoofed thrower | Spoofing | never read an id for the sender from the payload |
| Cross-lobby target | Elevation / tampering | look the target up inside the thrower's own lobby |
| Forged hit or title | Tampering | server decides outcome and tally |
| Opt-out disclosure | Information disclosure | not on `Lobby`; private miss without reason; no per-player counts; contract test |
| Cooldown reset by rejoining or many tabs | DoS | lobby bucket bounds total volume |
| Unbounded memory | DoS | clear maps on `session:player_left`, `lobby_destroyed`, `resetSession`; prune hit windows |
| XP farming | Tampering | `simple:item_thrown` has only the tally and the bridge as listeners |

Accepted: repeated throws at one player can reveal an opt-out (D-21).

## Sources

**Primary (code, HIGH):** `server/websocket.ts`, `websocket.handlers.ts`, `events/ClientEventEmitter.ts`, `events/LobbyEventSequencer.ts`, `domains/EstimationManager.ts`, `domains/StatsTracker.ts`, `domains/SessionManager.ts`, `domains/index.ts`, `gameState.ts`; `shared/gameEvents.ts`, `socket-schemas.ts`, `gameMode.ts`, `statsTypes.ts`, `classMasteryTypes.ts`; client table, settings, audio, sync and sprite files; e2e and perf scripts.

**Secondary (CITED, MEDIUM):** https://motion.dev/docs/react-transitions , https://motion.dev/docs/react-animate-presence

**Milestone research (not repeated):** `.planning/research/{FEATURES,PITFALLS,ARCHITECTURE,STACK}-simple-mode-content.md`

**Valid until:** about 30 days, or until the Simple table or the event bridge changes.
