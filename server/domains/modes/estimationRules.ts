/**
 * Per-mode estimation rules (Phase 57).
 *
 * "When does a round reveal" lives behind the game-mode seam so Simple and
 * Battle can differ without branches inside EstimationManager.
 */
import type { Lobby } from '../../../shared/gameEvents';

export interface EstimationRules {
  /** D-22/D-23: what happens when every expected voter has voted. */
  readonly revealOnCompletion: 'immediate' | 'countdown' | 'never';
  /** D-23: length of the auto-reveal countdown. */
  readonly revealCountdownMs: number;
  /** Pitfall 6: whether the 75% majority rule can complete a round. */
  readonly majorityRule: boolean;
  /** D-24: a disconnected voter still blocks completion for this long. */
  readonly reconnectGraceMs: number;
  /** D-27: whether the hidden timeout reveals when the voting timer is off. */
  readonly timeoutRevealsWhenTimerOff: boolean;
  /** D-12/D-13: whether the break vote is available (consumed by 57-09). */
  readonly allowsBreakVote: boolean;
  /** D-29: whether a split round may be finalized to any deck value (57-09). */
  readonly finalizeSplitToAnyDeckValue: boolean;
  /** D-31: whether moving to Spectators clears the player's vote (57-09). */
  readonly clearVoteOnTeamSwitch: boolean;
}

/** D-23 */
export const SIMPLE_REVEAL_COUNTDOWN_MS = 3000;
/** D-24 (UI-SPEC "Reconnect grace: 15 seconds") */
export const SIMPLE_RECONNECT_GRACE_MS = 15_000;

export const BATTLE_ESTIMATION_RULES: EstimationRules = {
  revealOnCompletion: 'immediate',
  revealCountdownMs: 0,
  majorityRule: true,
  reconnectGraceMs: 0,
  timeoutRevealsWhenTimerOff: true,
  allowsBreakVote: false,
  finalizeSplitToAnyDeckValue: false,
  clearVoteOnTeamSwitch: false,
};

export function simpleEstimationRules(lobby: Pick<Lobby, 'estimationSettings'>): EstimationRules {
  return {
    revealOnCompletion: lobby.estimationSettings?.autoReveal === true ? 'countdown' : 'never',
    revealCountdownMs: SIMPLE_REVEAL_COUNTDOWN_MS,
    majorityRule: false,
    reconnectGraceMs: SIMPLE_RECONNECT_GRACE_MS,
    timeoutRevealsWhenTimerOff: false,
    allowsBreakVote: true,
    finalizeSplitToAnyDeckValue: true,
    clearVoteOnTeamSwitch: true,
  };
}
