# Phase 63: Per-team Consensus - Pattern Map

**Mapped:** 2026-12-16
**Files analyzed:** 14 (1 new source + 1 new test file + 1 new stats test + 11 modified)
**Analogs found:** 14 / 14 (every file is a modification of, or sits beside, an existing file)

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|-------------------|------|-----------|----------------|---------------|
| `shared/teamConsensus.ts` (NEW) | utility (pure fn) | transform | `computeTeamScores` in `server/domains/EstimationManager.ts` L115-150 | exact (port) |
| `shared/teamConsensus.test.ts` (NEW) | test | transform | `shared/estimationScore.test.ts` + `computeDiscussionAgreement` describe in `server/domains/EstimationManager.test.ts` L735-770 | role-match |
| `server/domains/EstimationManager.ts` | service | request-response + timer | self (`computeDiscussionAgreement` L164, `closeTicket` L248, `hostFinalize` L447) | self |
| `server/websocket.handlers.ts` (`handleFinalizeEstimate`, `FINALIZE_REJECTIONS`) | controller | request-response | self L369-405 | self |
| `server/websocket.ts` (L1280 `on('finalize_estimate')`) | route | request-response | self | self |
| `shared/gameEvents.ts` (`finalize_estimate` L353, `CompletedTicket` L143-155, `discussion_ended` L473) | model (types) | n/a | self | self |
| `shared/socket-schemas.ts` (`FinalizeEstimatePayloadSchema` L450) | model (zod) | request-response | self; other optional-field payload schemas in same file | self |
| `server/teamStatsManager.ts` (L45, L200) | service | batch/transform | self | self |
| `server/teamStatsManager.test.ts` (NEW) | test | transform | static-method tests elsewhere in `server/*.test.ts`; use `makeLobby` from `EstimationManager.test.ts` L23-50 | role-match |
| `client/src/components/game/Discussion.tsx` | component | event-driven (store-fed) | self L75-125 | self |
| `client/src/components/game/endScreens/TicketResultRow.tsx` | component | transform | self L90-150 | self |
| `client/src/components/game/endScreens/VictoryScreen.tsx` | component | transform | self (Dev/QA tiles L84-93) | self |
| `client/src/components/game/endScreens/formatResults.ts` | utility | transform | self | self (likely no change) |
| Tests: `EstimationManager.test.ts`, `gameState.discussionFinalize.test.ts`, `estimation.consensus.characterization.test.ts`, `estimation.characterization.test.ts`, `coHostPermissions.test.ts`, `Discussion.test.tsx`, end-screen tests, `socket-schemas.test.ts` | test | n/a | self | self |

## Pattern Assignments

### `shared/teamConsensus.ts` (utility, transform) - NEW

**Analog:** `server/domains/EstimationManager.ts` `computeTeamScores` L115-150. This is the rule to port. "?" voters are ignored for agreement, and a team with no number votes is skipped.

**Core rule to preserve** (L118-142):
```typescript
const developerPlayers = lobby.players.filter(p => p.team === 'developers' && p.currentScore !== undefined);
...
const devScoreValues = Object.values(teamScores.developers).filter((s): s is number => typeof s === 'number');
const devConsensus = devScoreValues.length > 0 && devScoreValues.every(s => s === devScoreValues[0]);
...
const roundConsensus =
  (devVoted || qaVoted) && (!devVoted || devConsensus) && (!qaVoted || qaConsensus);
```

New statuses `agreed | split | unsure | skipped | absent` come from RESEARCH Pattern 1 and its code sketch (RESEARCH L337-352). Do not edit `computeTeamScores`. It drives `roundConsensus` and the rewards (ESTM-03).

**Import conventions for `shared/`:** modules import siblings with relative paths (`./gameEvents`, as in `shared/estimationScore.test.ts` L2). They must not import from `server/` or `client/`. The client uses the `@shared/...` alias and the server uses relative paths.

`isValidEstimationScore` lives in `shared/gameEvents.ts` L671. `hostFinalize` uses it for the deck check; the helper itself does not need it.

---

### `server/domains/EstimationManager.ts` (service)

**Analog:** itself. Edit these three functions in place and keep their surrounding structure.

**`computeDiscussionAgreement` (L164-193).** Delete L168-171 and L173-190 (cross-team equality at L182). Keep the roster filter at L165-167:
```typescript
// D-16: with a roster, players who joined after the reveal neither vote nor make a team exist.
const players = roster ? lobby.players.filter(p => roster.has(p.id)) : lobby.players;
```
Then call the shared helper on `players`. `teamsAgree = allParticipatingAgreed(...)`. `agreedScore` becomes the sum, `undefined` when not agreed. Keep returning `teamScores` and `teamConsensus`, because `DiscussionAgreement` (L152-157) is consumed elsewhere.

**`closeTicket` (L248-327).** Signature goes from `(lobbyId, finalEstimate?: number)` to `(lobbyId, picks?)`. Keep these parts exactly:
- The guard at L251.
- The "never close without points" guard (L255-260), which now checks that every participating team has a value.
- `this.clearCountdown(lobbyId)` at L267.
- The commit-phase-before-side-effects ordering (L290-299). WR-01 exactly-once tests pin it.
- The three separate try/catch wrappers (L303-324), unchanged.

Replace L262-265 and the `teamBreakdown` literal (L275-285):
```typescript
teamBreakdown: {
  developers: { participated: devTeamExists && devScoreValues.length > 0, consensusScore: teamConsensus.developers.score },
  qa: { ... },
},
```
with `{ participated: v.X !== undefined, present: status !== 'absent', consensusScore: v.X }`. Derive `present` from the roster, not `lobby.teams` (RESEARCH A3). `reason` (L301) becomes `picks applied ? 'host_finalized' : 'consensus'`. The `finalEstimate` field in the `discussion_ended` emit (L304) stays and is now the sum.

**`advanceNow` (L434-441).** The gate `agreement?.agreedScore === undefined` stays as is.

**`hostFinalize` (L447-467).** Keep the check order and the result-union style:
```typescript
if (!lobby || lobby.gamePhase !== 'discussion') return { ok: false, reason: 'not_in_discussion' };
if (!canPerform(lobby, playerId, 'run_round')) return { ok: false, reason: 'not_host' };
```
Replace the union-of-voted-numbers check (L452-462) with a per-team loop:
- `split`: the pick must be in `votedValues`, else `invalid_estimate`. A missing pick gives `pick_required`.
- `unsure`: `isValidEstimationScore(pick, lobby.estimationSettings)`, else `not_on_deck`. A missing pick gives `pick_required`.
- `agreed`, `skipped`, `absent`: a pick that differs from the locked value gives `team_locked`.

Then `this.clearCountdown(lobbyId); if (!this.closeTicket(lobbyId, picks)) return {ok:false, reason:'not_in_discussion'}`. Extend the `HostFinalizeResult` reason union with `pick_required | team_locked`.

`evaluateDiscussion` (L386-405) and the countdown (L407-431) need no logic change. They key off `agreement.teamsAgree`.

---

### `server/websocket.handlers.ts` `handleFinalizeEstimate` (controller, request-response)

**Analog:** itself, L369-405.

**Rejection table** (L369-375, `as const`, indexed by `result.reason`, so TypeScript forces exhaustiveness once the reason union grows):
```typescript
const FINALIZE_REJECTIONS = {
  not_in_discussion: 'The estimate can only be finalized during team discussion.',
  not_host: 'Only the host can finalize the estimate.',
  invalid_estimate: 'Pick one of the values your team voted for.',
  not_on_deck: 'Pick a value from the estimation deck.',
} as const;
```
Add `pick_required` and `team_locked` as static strings with no ids or lobby code (comment at L369).

**Handler skeleton to keep** (L378-404): not-in-lobby check via `emitGameError`, a `try` around `hostFinalize`, `emitGameError(socket, FINALIZE_REJECTIONS[result.reason], { event: 'finalize_estimate', reason: 'rejected' })`, and an internal-error catch. Change:
- `data: { estimate: number }` to `FinalizeEstimatePayload` (already exported at `shared/socket-schemas.ts` L618).
- `hostFinalize(lobbyId, playerId, data.estimate)` to pass the picks.
- The log at L400 `{ lobbyId, estimate: data.estimate }` to log the picks.

**`server/websocket.ts` L1280:**
```typescript
on('finalize_estimate', (data: { estimate: number }) => {
  handleFinalizeEstimate(socket, data, { estimationManager });
});
```
Change the annotation to `FinalizeEstimatePayload`.

---

### `shared/socket-schemas.ts` and `shared/gameEvents.ts` (contract)

**Analog:** the current schema (L450-452):
```typescript
export const FinalizeEstimatePayloadSchema = z.object({
  estimate: z.number(),
});
```
Target (RESEARCH Pattern 2): `z.object({ developers: z.number().optional(), qa: z.number().optional() })`. The registry entry at L742 (`finalize_estimate: FinalizeEstimatePayloadSchema`) and the type export at L618 stay as they are.

`shared/gameEvents.ts` L353 `finalize_estimate: (data: { estimate: number }) => void;` becomes `(data: { developers?: number; qa?: number }) => void;`.

`CompletedTicket` (L143-155): add `present?: boolean` to each team entry. It is optional so old fixtures compile; consumers treat `undefined` as present.
```typescript
developers: { participated: boolean; consensusScore?: number };
```

Run `shared/clientEventSchemas.contract.test.ts` and `shared/socket-schemas.test.ts` after the change. Land the type and schema changes first (Wave 0), so downstream tasks type-check.

---

### `server/teamStatsManager.ts` (service)

**Analog:** itself. The path is dead in live play (RESEARCH Pitfall 1), but D-02 and D-03 still require the change.

Current code to change:
- L45-47: `if (lobby.currentTicket?.storyPoints) { teamStats.totalStoryPoints += lobby.currentTicket.storyPoints; }`. Source it from `lobby.completedTickets.at(-1)?.storyPoints`, because `currentTicket` has already advanced and `JiraTicket.storyPoints` is never set.
- ~L200: `const finalScore = lobby.currentTicket?.storyPoints || 0;`. Use `closed.teamBreakdown[team].consensusScore ?? 0` (D-03, per-team value).

Do not wire `trackPlayerPerformance` (Phase 62 owns the dead-code sweep).

**New `server/teamStatsManager.test.ts`:** call the static methods directly. No live path exists to drive them.

---

### `client/src/components/game/Discussion.tsx` (component)

**Analog:** itself, L75-125.

**Block to delete** (L85-99): the local `devScores`/`qaScores`/`devConsensus`/`qaConsensus`/`hasConsensus` and `uniqueVotedValues`. This is the duplicate of the server rule that drifted into cross-team equality at L96-99.

**Existing code to keep and reuse** (L106-118, the deck-option builder for the all-"?" case):
```typescript
getScoringOptions(currentLobby.estimationSettings).map((option) => ({
  label: getScoreDisplayText(option, currentLobby.estimationSettings),
  estimate: toSubmittedScore(option, currentLobby.estimationSettings) as number,
}))
  .filter(({ estimate }) => isValidEstimationScore(estimate, currentLobby.estimationSettings));
```
Use it for `unsure` team rows. Split team rows use `teams[t].votedValues`.

**Keep:**
- The `withVotes` / `sortByVote` card helpers (L75-82) and the `currentLobby.teams.*` card lists.
- The visible text `Advance Now (Host)` exactly. `e2e/helpers/solo-battle.ts` L97 selects `getByRole('button', {name: 'Advance Now (Host)'})`.
- `min-h-[44px]` touch targets.

Build everything else from RESEARCH Pattern 4 and the label sketch at RESEARCH L371-378. Local pick state is `{developers?: number; qa?: number}` and is cleared when a team's status or `votedValues` changes. Emit only picks for split/unsure teams. Per Pitfall 7, derive statuses from the same source as the card list (`teams.*` arrays or `players`).

---

### `client/src/components/game/endScreens/TicketResultRow.tsx` (component)

**Analog:** itself. Detail variant L103-119, compact variant L120-150.

**Existing "Final Score" line to replace** (D-11):
```tsx
<div className="flex gap-4 justify-center mt-3">
  <TeamBlock team="developers" breakdown={dev} size="detail" />
  <TeamBlock team="qa" breakdown={qa} size="detail" />
</div>
<div className="mt-3 text-sm">
  <span className="text-gray-400">Final Score: </span>
  <span className="text-yellow-400 font-bold">{ticket.storyPoints}</span>
  <span className="text-gray-400"> Story Points</span>
</div>
```
- Skip a `TeamBlock` when `breakdown?.present === false` (D-15). Do this in both the detail and compact variants.
- The replacement line reads "Dev 5 + QA 8 = 13 Story Points". The number stays yellow-accent, matching the current `text-yellow-400 font-bold` span. The total comes from `ticket.storyPoints`; never re-sum it on the client.
- Compact big number (L142 `{ticket.storyPoints}`) is already the sum.

`VictoryScreen.tsx`: hide a team's tile when no ticket has that team `present !== false`, and fix the `grid-cols-2` so a single tile looks right. The totals already use `sumStoryPoints`.

`formatResults.ts`: no code change. `formatTicketResult` (L9-14) already prints `consensusScore ?? 'N/A'` and `ticket.storyPoints`, and `sumTeamStoryPoints` (L26-35) keeps summing `consensusScore` where `participated` is true. The format is byte-pinned by D-13.

**Fixtures:** make `storyPoints` consistent with the team scores (sum). The existing fixtures use e.g. `storyPoints: 5` with dev 5 / qa 3.

---

### Tests to update deliberately (comment each with D-xx)

**Analog:** `server/domains/EstimationManager.test.ts` `computeDiscussionAgreement` block L735-770. It uses `makeLobby({ dev1, dev2, qa })` (L23-50), which you should reuse.

Cases that flip:
- L743-746 "both teams exist but disagree" (5/5 vs 3): `teamsAgree` becomes true under D-04. Re-assert it, add a D-04 comment, and add a split-team case that stays false.
- L763-767 "no teams means no agreement": the helper uses `players`, not `lobby.teams`. Remove the players instead of only emptying `lobby.teams`.
- The `closeTicket` and `Advance Now` blocks: 5/5 now records 10 (RESEARCH Pitfall 3 lists the lines).
- `gameState.discussionFinalize.test.ts` L208-212 flips under D-12 (one team with no vote now closes with the other team's value).
- `Discussion.test.tsx` L68-170 finalize blocks get rewritten.
- The old D-22 "undefined for a split team" tests at `EstimationManager.test.ts` L822-860 are superseded by D-07 (the host's pick becomes `consensusScore`).

Do not delete cases. Keep `estimation.consensus.characterization.test.ts` green for ESTM-03 (rewards fire exactly once), updating only `storyPoints` values and the finalize helper.

---

## Shared Patterns

### Server owns the rule, client mirrors it
**Source:** new `shared/teamConsensus.ts`, called from `computeDiscussionAgreement`, `closeTicket`, `hostFinalize` and `Discussion.tsx`.
**Apply to:** every site that decides "is this team agreed". No second copy, and no new wire event (statuses are a pure function of `players[].currentScore`, already synced by `estimation:votes_revealed` and `estimation:discussion_vote_updated`).

### Zod gateway validation
**Source:** `shared/socket-schemas.ts` L450 and the registry at L742. The payload is validated at the `on()` gateway in `server/websocket.ts` before the handler runs.
**Apply to:** the finalize payload. The server must still re-check everything (voted-set membership, `isValidEstimationScore`, locked teams).

### Permission check
**Source:** `server/domains/EstimationManager.ts` L450 `canPerform(lobby, playerId, 'run_round')`. Co-hosts are covered, and the identity comes from `socket.data.playerId`, never the payload.

### Error reporting to the host
**Source:** `server/websocket.handlers.ts` L369-405. Static strings only, `emitGameError(socket, msg, { event, reason })`, and no ids.

### Exactly-once close
**Source:** `closeTicket` L267-324. Commit the phase, then run each side effect in its own try/catch. Rewards stay in `revealRound` (`roundConsensus`). Add none at discussion agreement.

### Imports and aliases
- Client: `@/...` for `client/src`, `@shared/...` for `shared`.
- Server and shared: relative imports.
- Tests sit beside the source (`*.test.ts` / `*.test.tsx`). Run one file with `npx cross-env NODE_ENV=test vitest run <file>`.

### Commit and PR conventions
Conventional Commits. PR title scopes are limited to `auth/game/ui/api/db/infra/deps/ci` (use `game` for server and shared, `ui` for client). `npm run lint:names` must stay green.

## No Analog Found

| File | Role | Data Flow | Reason |
|------|------|-----------|--------|
| (none) | | | The new shared helper ports `computeTeamScores`. The new tests follow existing test styles. |

Note: there is no existing `server/teamStatsManager.test.ts`, so the new test has no direct sibling. Use the `makeLobby` fixture style from `EstimationManager.test.ts`.

## Metadata

**Analog search scope:** `server/domains/`, `server/*.ts`, `shared/`, `client/src/components/game/` and `endScreens/`.
**Files read directly:** `EstimationManager.ts` L105-504, handlers L360-410, `websocket.ts` L1272-1284, `socket-schemas.ts`, `gameEvents.ts` L143-156, `Discussion.tsx` L75-125, `TicketResultRow.tsx` L90-150, `formatResults.ts` L1-40, `teamStatsManager.ts` L35-55 and L190-210, `EstimationManager.test.ts` L735-770. Line numbers for files not re-read come from 63-RESEARCH.md.
**Pattern extraction date:** 2026-12-16
