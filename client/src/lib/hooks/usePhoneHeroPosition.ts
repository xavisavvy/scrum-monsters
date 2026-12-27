import { useEffect } from 'react';
import { phoneHeroSpot } from '@/components/game/phone/phoneArena';
import { useGameState } from '@/lib/stores/useGameState';
import { useWebSocket } from '@/lib/stores/useWebSocket';

/**
 * A phone screen maps badly onto the shared world, so a phone does not convert
 * its own screen position: in battle it sends one fixed spot, which is where
 * desktop players see its hero. Sent on entering, after a reconnect and when
 * your place in lobby.players changes.
 */
export function usePhoneHeroPosition(): void {
  const emit = useWebSocket(s => s.emit);
  const socket = useWebSocket(s => s.socket);
  const inBattle = useGameState(s => s.currentLobby?.gamePhase === 'battle');
  const index = useGameState(s => s.currentLobby?.players.findIndex(p => p.id === s.currentPlayer?.id) ?? -1);

  useEffect(() => {
    if (!inBattle || index < 0) return;
    emit('player_pos', phoneHeroSpot(index));
  }, [emit, inBattle, index]);

  useEffect(() => {
    if (!socket || !inBattle || index < 0) return;
    const resend = ({ result }: { result: string }) => {
      if (result === 'success') emit('player_pos', phoneHeroSpot(index));
    };
    socket.on('reconnect_response', resend);
    return () => {
      socket.off('reconnect_response', resend);
    };
  }, [socket, emit, inBattle, index]);
}
