import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { RetroButton } from '@/components/ui/retro-button';
import { RetroCard } from '@/components/ui/retro-card';
import { useWebSocket } from '@/lib/stores/useWebSocket';
import { useGameState } from '@/lib/stores/useGameState';
import { PENDING_REQUEST_TIMEOUT_MS } from '@/lib/hooks/usePendingRequestRecovery';

interface RemovedScreenProps {
  lobbyId: string;
  playerName: string;
}

const SAFE_AREA_PADDING = {
  paddingTop: 'max(16px, env(safe-area-inset-top))',
  paddingRight: 'max(16px, env(safe-area-inset-right))',
  paddingBottom: 'max(16px, env(safe-area-inset-bottom))',
  paddingLeft: 'max(16px, env(safe-area-inset-left))',
};

/**
 * What a player removed while offline sees in place of the game (D-05, D-06).
 * Nothing joins the lobby again until Rejoin is pressed; the server's answer
 * then takes the screen away.
 */
export function RemovedScreen({ lobbyId, playerName }: Readonly<RemovedScreenProps>) {
  const socket = useWebSocket(s => s.socket);
  const emit = useWebSocket(s => s.emit);
  const abandonJoin = useWebSocket(s => s.abandonJoin);
  const navigate = useNavigate();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const rejoinRef = useRef<HTMLButtonElement>(null);

  // On arrival, and again once a failed try has unlocked the button.
  useEffect(() => {
    if (!pending) rejoinRef.current?.focus();
  }, [pending]);

  // The failure is said on this screen, so no toast (usePendingRequestRecovery shows one).
  useEffect(() => {
    if (!pending) return;
    const fail = () => {
      setPending(false);
      setFailed(true);
    };
    socket?.on('game_error', fail);
    const timer = setTimeout(fail, PENDING_REQUEST_TIMEOUT_MS);
    return () => {
      socket?.off('game_error', fail);
      clearTimeout(timer);
    };
  }, [pending, socket]);

  const rejoin = () => {
    if (!socket?.connected) {
      setFailed(true);
      return;
    }
    setFailed(false);
    setPending(true);
    emit('join_lobby', { lobbyId, playerName });
  };

  const backToMenu = () => {
    // A join that is unanswered, or given up on after the timeout, may still
    // get through. Leave as Leave Game does; GamePage then clears the store.
    if (pending || failed) {
      useGameState.getState().setLeavingLobby(true);
      abandonJoin();
    }
    navigate('/play');
  };

  return (
    <div className="h-[100dvh] overflow-y-auto" style={{ backgroundColor: '#1a1a2e' }}>
      <div className="flex min-h-full items-center justify-center" style={SAFE_AREA_PADDING}>
        <RetroCard className="w-full max-w-md">
          <h1 id="removed-title" className="mb-4 text-base font-bold leading-5">
            You were removed
          </h1>
          <p id="removed-text" className="mb-6 text-sm leading-normal">
            You were offline, so the host removed you from the game.
          </p>
          <RetroButton
            ref={rejoinRef}
            variant="primary"
            className="phone-primary phone-focus h-12 w-full"
            aria-describedby="removed-title removed-text"
            aria-busy={pending}
            disabled={pending}
            onClick={rejoin}
          >
            {pending ? 'Rejoining...' : 'Rejoin'}
          </RetroButton>
          <RetroButton
            variant="secondary"
            className="phone-focus mt-2 h-12 w-full"
            onClick={backToMenu}
          >
            Back to menu
          </RetroButton>
          {failed && (
            <p role="alert" className="mt-4 text-sm leading-normal">
              Couldn&apos;t rejoin. Check your connection and try again.
            </p>
          )}
        </RetroCard>
      </div>
    </div>
  );
}
