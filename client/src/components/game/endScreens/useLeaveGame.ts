import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { useWebSocket } from '@/lib/stores/useWebSocket';
import { useGameState } from '@/lib/stores/useGameState';
import { clearSession } from '@/lib/utils/sessionStorage';

/** Where a player lands after leaving the game. */
export const LEAVE_GAME_DESTINATION = '/';

/**
 * Non-host leave flow (D-07): emit leave_lobby once, drop every reconnect
 * artifact, navigate home, and clear the game store only after the game page
 * has unmounted so its auto-join effect never re-joins a null lobby.
 */
export function useLeaveGame(): { leave: () => void; leaving: boolean } {
  const { emit } = useWebSocket();
  const navigate = useNavigate();
  const [leaving, setLeaving] = useState(false);
  const leavingRef = useRef(false);

  useEffect(() => {
    return () => {
      if (leavingRef.current) {
        useGameState.getState().clearAll();
      }
    };
  }, []);

  const leave = useCallback(() => {
    if (leavingRef.current) return;
    leavingRef.current = true;
    setLeaving(true);
    emit('leave_lobby');
    clearSession();
    useWebSocket.setState({ lastLobbySnapshot: null });
    navigate(LEAVE_GAME_DESTINATION, { replace: true });
  }, [emit, navigate]);

  return { leave, leaving };
}
