import { useCallback, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { useWebSocket } from '@/lib/stores/useWebSocket';
import { useGameState } from '@/lib/stores/useGameState';
import { clearSession } from '@/lib/utils/sessionStorage';

/** Where a player lands after leaving the game. */
export const LEAVE_GAME_DESTINATION = '/';

/**
 * Non-host leave flow (D-07): emit leave_lobby once, drop every reconnect
 * artifact and navigate home.
 *
 * WR-06: if the socket is disconnected, leave_lobby cannot be sent (the
 * useWebSocket emit wrapper drops it, and a buffered emit would arrive on a
 * new server socket that no longer knows the player). The server then still
 * holds the player for its disconnect grace period, so the stored session
 * (reconnect token, snapshot, last lobby) is kept rather than destroyed: the
 * player can still rejoin from the menu, and if they don't the server removes
 * them when the grace period ends, exactly as for a closed tab. Only the
 * in-memory snapshot is cleared, so the next connect does not auto-reconnect.
 *
 * The store sets `isLeavingLobby` before anything else (WR-01). GamePage's
 * auto-join effect returns early while it is set, and GamePage itself clears
 * the store when it unmounts. That way the order of unmounts no longer
 * matters: a phase change that unmounts this hook's host while the route
 * navigation is still pending cannot re-join the lobby.
 */
export function useLeaveGame(): { leave: () => void; leaving: boolean } {
  const { emit } = useWebSocket();
  const navigate = useNavigate();
  const [leaving, setLeaving] = useState(false);
  const leavingRef = useRef(false);

  const leave = useCallback(() => {
    if (leavingRef.current) return;
    leavingRef.current = true;
    setLeaving(true);
    useGameState.getState().setLeavingLobby(true);
    if (useWebSocket.getState().socket?.connected) {
      emit('leave_lobby');
      clearSession();
    }
    useWebSocket.setState({ lastLobbySnapshot: null });
    navigate(LEAVE_GAME_DESTINATION, { replace: true });
  }, [emit, navigate]);

  return { leave, leaving };
}
