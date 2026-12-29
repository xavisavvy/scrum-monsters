import type { Lobby } from './gameEvents';

/** One nudge per lobby in this time, whoever sends it. */
export const NUDGE_COOLDOWN_MS = 10_000;

export type NudgeReason = 'ready' | 'vote';

export interface NudgeState {
  reason: NudgeReason;
  /** Players online who can still act, done or not. */
  total: number;
  /** Those who haven't readied up, or haven't voted. */
  waitingIds: string[];
}

type NudgeLobby = Pick<Lobby, 'gamePhase' | 'players' | 'offlinePlayerIds'>;

/** Who the team is waiting for: ready marks in the lobby, votes in a round. Null in other phases. */
export function nudgeState(lobby: NudgeLobby | null | undefined): NudgeState | null {
  if (!lobby) return null;
  const online = (lobby.players ?? []).filter((p) => !lobby.offlinePlayerIds?.includes(p.id));
  if (lobby.gamePhase === 'lobby') {
    return { reason: 'ready', total: online.length, waitingIds: online.filter((p) => !p.isReady).map((p) => p.id) };
  }
  if (lobby.gamePhase === 'battle') {
    const voters = online.filter((p) => p.team !== 'spectators');
    return {
      reason: 'vote',
      total: voters.length,
      waitingIds: voters.filter((p) => !p.hasSubmittedScore).map((p) => p.id),
    };
  }
  return null;
}
