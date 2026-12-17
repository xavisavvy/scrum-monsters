---
phase: 63
slug: per-team-consensus
status: verified
threats_open: 0
asvs_level: 1
created: 2026-12-16
---

# Phase 63 — Security

> Per-phase security contract: threat register, accepted risks, and audit trail.
> Verified against the implemented code on `main` (after the walkthrough fixes 7d39e23 and ee51866). Register authored at plan time; 48 threats.

---

## Trust Boundaries

| Boundary | Description | Data Crossing |
|----------|-------------|---------------|
| client -> server (`finalize_estimate`) | Untrusted host/co-host picks pass the `on()` gateway (rate limit + strict zod) then `hostFinalize` re-validates against server state | `{developers?, qa?, storyPoints?}` numbers |
| client -> server (`update_discussion_vote`, `change_own_team`, disconnect/leave) | Any member can re-vote, switch team or drop during discussion; each triggers server-side re-evaluation | vote score, team |
| server timers -> lobby state | Discussion countdown, team-attack safety timer close tickets without a client request | none (internal) |
| server -> client (`estimation:discussion_status`, `system:full_state`, `session:phase_changed.completedTickets`) | Per-team statuses/voted values and ticket results broadcast to the lobby room | vote values (discussion phase only), ticket titles/points |
| published contract (`specs/asyncapi.yaml`) -> third-party clients | Spec is what outside code trusts about payload shapes | payload schemas |

---

## Threat Register

Status key: closed = mitigation found in code (and test where the plan names one). Evidence paths relative to repo root.

| Threat ID | Category | Component | Disposition | Mitigation / Evidence | Status |
|-----------|----------|-----------|-------------|-----------------------|--------|
| T-63-01 | Tampering | resolveTeamValues | mitigate | `shared/teamConsensus.ts` `resolveTeamValues`: `locked` kind takes `statuses[team].value`, ignoring `picks`. Test `shared/teamConsensus.test.ts:119` "locked team ignores a forged pick (T-63-01)" | closed |
| T-63-02 | Tampering | resolveTeamValues / getPickKind | mitigate | `resolveTeamValues` only reads `picks` for `voted`/`deck`; `none` teams produce no value. Test `teamConsensus.test.ts:123` "none teams ignore picks (T-63-02)" | closed |
| T-63-03 | Denial of Service | getPickKind / no-deadlock | mitigate | SUPERSEDED by D-16 (63-10); property re-verified: `getPickKind` returns `none` for skipped, but `needsTicketPick` (all teams skipped/absent) lets the host close via `storyPoints`: `EstimationManager.ts:536-547` (ticket_pick_required / not_on_deck checks, `closeTicket({storyPoints})`); `closeTicket` readiness via `isFinalizeReady` `:266`. Tests `EstimationManager.test.ts:1311, 1329, 1340, 1352` | closed |
| T-63-04 | Information Disclosure | shared module | accept | Logged in Accepted Risks (AR-63-01). Rationale still true: pure math, no ids | closed |
| T-63-05 | Tampering | teamStatsManager totals | accept | Logged (AR-63-02). `completedTickets` only written by `closeTicket` (`EstimationManager.ts:300`) after validation | closed |
| T-63-06 | Denial of Service | empty completedTickets | mitigate | `server/teamStatsManager.ts:17,188` `lobby.completedTickets?.at(-1)`; empty-list test `teamStatsManager.test.ts:70` | closed |
| T-63-07 | Elevation of Privilege | hostFinalize | mitigate | `EstimationManager.ts:533` `canPerform(lobby, playerId, 'run_round')` after phase check; playerId from `socket.data.playerId` (`websocket.handlers.ts:389-392`); `server/coHostPermissions.test.ts:88` parametrised host/co-host/player/removed | closed |
| T-63-08 | Tampering | hostFinalize locked team | mitigate | `EstimationManager.ts:553-555` differing pick on `locked` -> `team_locked`; `resolveTeamValues` also ignores. Test `EstimationManager.test.ts:1257` | closed |
| T-63-09 | Tampering | split/deck picks | mitigate | `EstimationManager.ts:558-567`: split pick must be in `votedValues` (`invalid_estimate`); deck pick `isValidEstimationScore` (`not_on_deck`); `isValidEstimationScore` rejects non-finite/off-scale (`shared/gameEvents.ts:699`) | closed |
| T-63-10 | Tampering | picks for skipped/absent teams | mitigate | Post-63-10 code: `kind === 'none'` with any pick -> `team_locked` (`EstimationManager.ts:556-557`); skipped now maps to `none` in `getPickKind`; reveal roster excludes post-reveal joiners (`:686`, `computeDiscussionAgreement` roster filter). Tests `EstimationManager.test.ts:1300, 1395` | closed |
| T-63-11 | Denial of Service | closeTicket | mitigate | `EstimationManager.ts:266-278` returns false (no state change) unless `isFinalizeReady` and `storyPoints !== undefined` | closed |
| T-63-12 | Tampering | double close | mitigate | `closeTicket` guards `gamePhase !== 'discussion'` (`:262`) and commits phase (`:303-312`) before emits (`:319+`). Test `EstimationManager.test.ts:1435` (WR-01) | closed |
| T-63-13 | Information Disclosure | refusal reasons | accept | Logged (AR-63-03). Reasons are static enum strings (`websocket.handlers.ts:371-380`) | closed |
| T-63-14 | Tampering / XSS | TicketResultRow text | mitigate | No `dangerouslySetInnerHTML` in Discussion/discussion/endScreens (grep clean; guard test `endScreens/noEndScreensInBattle.test.ts:41`); `isSafeJiraBaseUrl` kept (`TicketResultRow.tsx:2,18`) | closed |
| T-63-15 | Tampering | client-side totals | mitigate | `TicketResultRow.tsx:96,183` render `ticket.storyPoints`; no re-sum in endScreens (grep for `reduce` clean) | closed |
| T-63-16 | Denial of Service | malformed/old tickets | mitigate | `TicketResultRow.tsx:91` `?.present !== false`, optional chaining on `teamBreakdown` (`:109,157,191`) | closed |
| T-63-17 | Tampering | TeamFinalizePanel picks | transfer | Authority is server: `hostFinalize` `team_locked`/`invalid_estimate`/`not_on_deck` (`EstimationManager.ts:553-567`) exists and is tested. Client also filters picks (`TeamFinalizePanel.tsx:63-64`) | closed |
| T-63-18 | Repudiation / UX | Finalize label | mitigate | `TeamFinalizePanel.tsx:67-76` uses shared `resolveTeamValues`/`sumTeamValues`/`isFinalizeReady` | closed |
| T-63-19 | Elevation of Privilege | panel visibility | transfer | Client gate `Discussion.tsx:49,133,164` (`useCanPerform('run_round')`); authoritative server `canPerform` at `EstimationManager.ts:533` | closed |
| T-63-20 | Spoofing | finalize_estimate payload | mitigate | Strict schema `shared/socket-schemas.ts:452-456` (`.strict()`); handler copies only 3 keys, identity from `socket.data` (`websocket.handlers.ts:389-403`). Test `socket-schemas.test.ts:131-138` (`playerId` rejected) | closed |
| T-63-21 | Elevation of Privilege | handleFinalizeEstimate | mitigate | `hostFinalize` -> `canPerform` before any pick check (`EstimationManager.ts:533`); `coHostPermissions.test.ts:88` | closed |
| T-63-22 | Tampering | picks values | mitigate | zod 4.6.7 `z.number()` + tests rejecting NaN/Infinity/strings (`socket-schemas.test.ts:129-137`); server enforcement `EstimationManager.ts:536-567` | closed |
| T-63-23 | Information Disclosure | refusal messages | mitigate | `FINALIZE_REJECTIONS` static strings (`websocket.handlers.ts:371-380`); tests `gameState.discussionFinalize.test.ts:181,192,203,213` assert no lobbyId in emitted error | closed |
| T-63-24 | Denial of Service | finalize spam | mitigate | `on()` gateway rate limiter `websocket.ts:320` (`rateLimiter.allow`), `finalize_estimate` registered via `on()` at `:1280` | closed |
| T-63-25 | Tampering | stale clients `{estimate}` | accept | Logged (AR-63-04). Strict schema rejects it (`socket-schemas.test.ts:131`) | closed |
| T-63-26 | Elevation of Privilege | host controls visibility | transfer | Client gate `Discussion.tsx:133,164`; server `canPerform('run_round')` in `hostFinalize` (`EstimationManager.ts:533`) and `advancePhaseNow` (`websocket.ts:1075`) | closed |
| T-63-27 | Tampering | client/server rule drift | mitigate | `Discussion.tsx:13` imports `@shared/teamConsensus`; no local `computeTeam*` function remains (grep clean) | closed |
| T-63-28 | Tampering | payload shape | mitigate | Panel emits only picks/`storyPoints` (`TeamFinalizePanel.tsx:92-98`); server strict schema rejects anything else | closed |
| T-63-29 | Denial of Service | Advance Now while not agreed | mitigate | Client `Discussion.tsx:136` `disabled={!allAgreed}`; server `advanceNow` returns false when `agreedScore === undefined` (`EstimationManager.ts:517-518`); `closeTicket` readiness check also refuses | closed |
| T-63-30 | Tampering | reward double-grant on re-eval | mitigate | `evaluateDiscussion` (`:452-480`) emits only `discussion_status`, no reward event; `full_consensus_reached` only in `revealRound` (`:691`); `discussion_ended` only in `closeTicket` (`:319`) behind phase-first commit. Tests `estimation.consensus.characterization.test.ts:183+` (consensus once), `EstimationManager.test.ts:1674-1688` (discussion_ended once) | closed |
| T-63-31 | Denial of Service | team-switch spam restarting countdowns | mitigate | `evaluateDiscussion` `:472` starts only if `!consensusCountdown?.isActive && !awaitingTeamAttack`; clears only on lost agreement `:479`; `startCountdown` interval roundId-guarded `:492-496` | closed |
| T-63-32 | Denial of Service | exceptions in new timer/listener paths | mitigate | `guard(...)` wraps: team attack started `:374`, safety timer `:383`, resolved `:408`, reveal agreement check `:728`, discussion re-check `:859`, countdown tick `:492`; `guard` catches `:349-355` | closed |
| T-63-33 | Elevation of Privilege | non-host forcing a close | accept | Logged (AR-63-05). Still true: auto-close requires `estimationSettings.autoAdvance` and agreement (`EstimationManager.ts:465`) | closed |
| T-63-34 | Information Disclosure | votedValues before reveal | mitigate | `evaluateDiscussion` returns null unless `gamePhase === 'discussion'` (`:452`); `discussionStatus` cleared in `beginRound` (`:239`) and on phase change away (`:626`). Only emitted/stored at `:461`. Tests `EstimationManager.test.ts:1828-1847` | closed |
| T-63-35 | Tampering | client/server status drift | mitigate | `Discussion.tsx:87-90` uses published statuses when `ticketId` matches, local computation only as fallback; `eventHandlers.ts:384-387` stores published status | closed |
| T-63-36 | Spoofing | forged discussion_status from client | accept | Logged (AR-63-06). `discussion_status` is server-to-client only (`ClientEventEmitter.ts:202`; not in `ClientEventSchemas`); `hostFinalize` re-derives statuses | closed |
| T-63-37 | Denial of Service | event volume on team-switch spam | accept | Logged (AR-63-07). `change_own_team` goes through `on()` gateway (`websocket.ts:556`) | closed |
| T-63-38 | Tampering | team attack on next ticket / after victory (D-17) | mitigate | `EstimationManager.ts:472` countdown blocked while `awaitingTeamAttack`; set in `handleTeamAttackStarted` `:379`, wired in `server/domains/index.ts:348-355`. Test `EstimationManager.test.ts:1537, 1674` | closed |
| T-63-39 | Denial of Service | auto-advance held forever | mitigate | `TEAM_ATTACK_SAFETY_MS = 20_000` (`:109`) timer armed `:381-385`, roundId-guarded `:389-394`, cleared in `handleTeamAttackResolved` `:409`, `beginRound` `:225`, `handlePhaseChanged` `:629`, `cleanupLobby` `:654`. Test `EstimationManager.test.ts:1625` | closed |
| T-63-40 | Tampering | stale team attack after Advance Now | accept | Logged (AR-63-08). Still true: `beginRound` (`:224`) and `handlePhaseChanged` (`:629`) clear `awaitingTeamAttack` | closed |
| T-63-44 | Tampering | spec drift from runtime schema | mitigate | `specs/asyncapi.yaml:2137-2150` `additionalProperties: false` + `developers`/`qa`/`storyPoints` numbers, matching `socket-schemas.ts:452`; `npm run lint:asyncapi-spec` (spectral) in `.github/workflows/api-contracts.yml:45` | closed |
| T-63-45 | Information Disclosure | documenting discussion_status | accept | Logged (AR-63-09). Spec says discussion-phase only (`asyncapi.yaml:1051`) | closed |
| T-63-46 | Tampering | finalize_estimate payload shape | mitigate | Strict schema with `storyPoints` (`socket-schemas.ts:452-456`); handler copies three keys (`websocket.handlers.ts:403`); tests `socket-schemas.test.ts:124-137` | closed |
| T-63-47 | Tampering | smuggling ticket value past agreement | mitigate | `hostFinalize`: `ticket_pick_not_allowed` when any team participates (`:549`); team picks refused in no-participation case (`:539`, `team_locked`); `closeTicket` derives value from `finalizeStoryPoints` on server statuses (`:274`). Tests `EstimationManager.test.ts:1311, 1340, 1352` | closed |
| T-63-48 | Tampering | off-deck ticket value | mitigate | `EstimationManager.ts:542-544` `isValidEstimationScore(ticketPick, ...)` -> `not_on_deck` | closed |
| T-63-49 | Elevation of Privilege | non-host finalizing | mitigate | `canPerform` at `:533` precedes all pick logic; `coHostPermissions.test.ts:88` | closed |
| T-63-50 | Information Disclosure | rejection messages | mitigate | `ticket_pick_required` / `ticket_pick_not_allowed` static strings in `FINALIZE_REJECTIONS` (`websocket.handlers.ts:378-379`); typed `as const` map keyed on result reason | closed |
| T-63-51 | Repudiation | who finalized what | accept | Logged (AR-63-10). `socketLogger.info({ lobbyId, picks }, ...)` at `websocket.handlers.ts:409` includes storyPoints | closed |

*Status: open · closed*
*Disposition: mitigate (implementation required) · accept (documented risk) · transfer (third-party)*

Note: the register has 48 threats (IDs T-63-01..T-63-51 minus the unused 41-43).

---

## Accepted Risks Log

| Risk ID | Threat Ref | Rationale | Accepted By | Date |
|---------|------------|-----------|-------------|------|
| AR-63-01 | T-63-04 | Shared module is pure math over votes clients already receive; no ids or secrets | plan 63-01 | 2026-12-16 |
| AR-63-02 | T-63-05 | Team stats read `CompletedTicket`, written only by validated `closeTicket`; not reachable from live play | plan 63-02 | 2026-12-16 |
| AR-63-03 | T-63-13 | Refusal reasons are enum strings mapped to static messages; no ids | plan 63-03 | 2026-12-16 |
| AR-63-04 | T-63-25 | Stale clients sending `{ estimate }` are rejected at the gateway; client and server ship in one deploy | plan 63-06 | 2026-12-16 |
| AR-63-05 | T-63-33 | No new client entry point; auto-close needs host-set `autoAdvance` plus real per-team agreement | plan 63-08 | 2026-12-16 |
| AR-63-06 | T-63-36 | `discussion_status` is server-to-client only; `hostFinalize` re-derives statuses regardless of UI | plan 63-09 | 2026-12-16 |
| AR-63-07 | T-63-37 | One small sequenced payload per evaluation; existing per-socket rate limit on `change_own_team` applies | plan 63-09 | 2026-12-16 |
| AR-63-08 | T-63-40 | User decision D-17: early Advance Now keeps prior behaviour; stale `battle_complete` ignored because `beginRound`/`handlePhaseChanged` clear the flag | plan 63-08 (user decision D-17) | 2026-12-16 |
| AR-63-09 | T-63-45 | `discussion_status` carries only per-team statuses and voted values that `votes_revealed` already discloses; discussion phase only | plan 63-11 | 2026-12-16 |
| AR-63-10 | T-63-51 | Existing info-level log now includes `storyPoints`; no further audit trail needed for a game | plan 63-10 | 2026-12-16 |

*Accepted risks do not resurface in future audit runs. No stated rationale was found to be factually false.*

---

## Unregistered Flags

None (SUMMARY threat flags all map to registered threats).

---

## Security Audit Trail

| Audit Date | Threats Total | Closed | Open | Run By |
|------------|---------------|--------|------|--------|
| 2026-12-16 | 48 | 48 | 0 | gsd-security-auditor (Claude) |

---

## Sign-Off

- [x] All threats have a disposition (mitigate / accept / transfer)
- [x] Accepted risks documented in Accepted Risks Log
- [x] `threats_open: 0` confirmed
- [x] `status: verified` set in frontmatter

**Approval:** verified 2026-12-16
