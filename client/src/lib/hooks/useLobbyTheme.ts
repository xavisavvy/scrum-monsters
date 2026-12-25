import { useEffect } from 'react';
import { useAudio } from '@/lib/stores/useAudio';

/**
 * D-07: the tavern/lobby track. Lobby.tsx uses it for the lobby phase; GamePage
 * uses it through Simple rounds and their end screens so the track does not
 * restart per phase. Does nothing while inactive.
 *
 * The two callers can overlap: React may run the leaving screen's cleanup after
 * the next screen has started its track. So the cleanup names its own element.
 */
export function useLobbyTheme(active: boolean): void {
  const setLobbyMusic = useAudio((s) => s.setLobbyMusic);
  const playLobbyMusic = useAudio((s) => s.playLobbyMusic);
  const stopLobbyMusic = useAudio((s) => s.stopLobbyMusic);

  useEffect(() => {
    if (!active) return;
    const lobbyAudio = new Audio('/sounds/lobby-theme.mp3');
    lobbyAudio.preload = 'auto';
    setLobbyMusic(lobbyAudio);
    playLobbyMusic();
    return () => {
      stopLobbyMusic(lobbyAudio);
    };
  }, [active, setLobbyMusic, playLobbyMusic, stopLobbyMusic]);
}
