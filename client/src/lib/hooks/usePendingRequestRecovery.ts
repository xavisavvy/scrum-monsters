import { useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { useWebSocket } from '@/lib/stores/useWebSocket';

/** How long a join or create request may go unanswered before the form unlocks. */
export const PENDING_REQUEST_TIMEOUT_MS = 10_000;

export const NO_RESPONSE_MESSAGE = "The server didn't respond. Check your connection and try again.";

/**
 * While `pending` is true, unlock the form if the server rejects the request
 * or never answers.
 *
 * The join screens (LobbyJoin, RoomJoin) set a "Joining..." flag and waited for
 * lobby_joined / lobby_created. When the server answered with game_error
 * instead (e.g. "Lobby not found"), nothing on those routes listened for it:
 * GamePage owns the only toast handler and is not mounted there. The button
 * stayed disabled forever with no message (UAT bug #5).
 *
 * Success is still handled by the caller, which navigates away on
 * lobby_joined / lobby_created and unmounts this hook.
 */
export function usePendingRequestRecovery(
  pending: boolean,
  reset: () => void,
  timeoutMs: number = PENDING_REQUEST_TIMEOUT_MS,
): void {
  const { socket } = useWebSocket();
  const resetRef = useRef(reset);
  resetRef.current = reset;

  useEffect(() => {
    if (!pending) return;

    const fail = (message: string) => {
      resetRef.current();
      toast.error(message, { id: 'pending-request-error' });
    };

    const handleGameError = ({ message }: { message: string }) => fail(message);
    socket?.on('game_error', handleGameError);
    const timer = setTimeout(() => fail(NO_RESPONSE_MESSAGE), timeoutMs);

    return () => {
      socket?.off('game_error', handleGameError);
      clearTimeout(timer);
    };
  }, [pending, socket, timeoutMs]);
}
