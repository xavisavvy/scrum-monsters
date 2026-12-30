import { useGameState } from '@/lib/stores/useGameState';
import { useWebSocket } from '@/lib/stores/useWebSocket';
import { useCanPerform } from '@/lib/permissions';
import { canRemovePlayer, isCoHost, removalAllowedNow } from '@shared/permissions';

/** The actions that ask first. Each is also the name of the event it sends. */
export type PlayerQuestion = 'transfer_host' | 'remove_co_host' | 'remove_player';

export interface PlayerActions {
  /** Make host, Make co-host, Remove co-host. */
  canManage: boolean;
  /** Remove from game: offline target, allowed viewer, allowed phase. */
  canRemove: boolean;
  targetIsCoHost: boolean;
  targetOffline: boolean;
  /** In the lobby and online. */
  backOnline: boolean;
  isSelf: boolean;
  send: (event: PlayerQuestion | 'add_co_host') => void;
}

/**
 * What the viewer may do to a player, for the desktop menu and the phone's
 * panel. Only for display: the server checks the same rules again. Every
 * selector returns a primitive, so boss and vote updates do not render the caller.
 */
export function usePlayerActions(playerId: string): PlayerActions {
  const mayManage = useCanPerform('manage_co_hosts');
  const isSelf = useGameState((s) => s.currentPlayer?.id === playerId);
  const targetIsCoHost = useGameState((s) => isCoHost(s.currentLobby, playerId));
  const targetOffline = useGameState((s) => !!s.currentLobby?.offlinePlayerIds?.includes(playerId));
  // canRemovePlayer already refuses the viewer's own id.
  const mayRemove = useGameState(
    (s) =>
      removalAllowedNow(s.currentLobby) &&
      canRemovePlayer(s.currentLobby, s.currentPlayer?.id, playerId),
  );
  const inLobby = useGameState((s) => !!s.currentLobby?.players.some((p) => p.id === playerId));
  const { emit } = useWebSocket();

  return {
    canManage: mayManage && !isSelf,
    canRemove: targetOffline && mayRemove,
    targetIsCoHost,
    targetOffline,
    backOnline: inLobby && !targetOffline,
    isSelf,
    send: (event) => emit(event, { targetPlayerId: playerId }),
  };
}
