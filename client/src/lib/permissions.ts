import { useGameState } from '@/lib/stores/useGameState';
import { canPerform, isCoHost, type HostAction } from '@shared/permissions';

export type { HostAction } from '@shared/permissions';

// Derived from the live lobby (hostId / coHostIds), never currentPlayer.isHost,
// so a promotion that only updates the lobby is reflected immediately.
export function useCanPerform(action: HostAction): boolean {
  return useGameState((s) => canPerform(s.currentLobby, s.currentPlayer?.id, action));
}

export function useIsCoHost(): boolean {
  return useGameState((s) => isCoHost(s.currentLobby, s.currentPlayer?.id));
}

export function canPerformForCurrentPlayer(action: HostAction): boolean {
  const s = useGameState.getState();
  return canPerform(s.currentLobby, s.currentPlayer?.id, action);
}
