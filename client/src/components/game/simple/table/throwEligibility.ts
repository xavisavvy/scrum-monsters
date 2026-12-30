/**
 * Who can throw at whom (Phase 58: D-03, D-05, D-22, D-27). Pure: the picker
 * and the hint share this.
 *
 * There is deliberately no input for another player's preference or for how
 * often the target was hit, so no reason can ever reveal either (D-21).
 */
import type { Lobby, Player } from '@shared/gameEvents';

/** A first vote cast during discussion sets currentScore only. */
export function hasVoted(p: Pick<Player, 'hasSubmittedScore' | 'currentScore'>): boolean {
  return p.hasSubmittedScore || p.currentScore !== undefined;
}

export interface ThrowReasonInput {
  lobby: Lobby;
  /**
   * viewer and target must BOTH be entries of lobby.players. Do not pass
   * useGameState.currentPlayer: votes never update its hasSubmittedScore
   * (see selectOwnHasSubmitted in useGameState.tsx).
   */
  viewer: Player;
  target: Player;
  flipLocked: boolean;
  coolingDown: boolean;
}

/** Why the items are greyed out, or null when ready. The first match wins (UI-SPEC Surface 1). */
export function getThrowReason({
  lobby,
  viewer,
  target,
  flipLocked,
  coolingDown,
}: ThrowReasonInput): string | null {
  if (lobby.estimationSettings?.throwingEnabled === false) return 'Throwing is off';
  // The client keeps the countdown after an automatic reveal, so it counts in battle only.
  const counting = lobby.gamePhase === 'battle' && !!lobby.revealCountdown;
  const open = lobby.gamePhase === 'battle' || lobby.gamePhase === 'discussion';
  if (counting || flipLocked || !open) return 'Cards flipping';
  if (viewer.team !== 'spectators' && !hasVoted(viewer)) return 'Vote to throw';
  if (lobby.offlinePlayerIds?.includes(target.id)) return 'Away';
  if (!hasVoted(target)) return 'Still voting';
  if (coolingDown) return 'One moment…';
  return null;
}
