import { getGameMode } from '@shared/gameMode';
import { useGameState } from '@/lib/stores/useGameState';
import { GameModeToggle } from './GameModeToggle';
import { GAME_MODE_HINTS, GAME_MODE_LABELS } from './gameModeCopy';

/** Badge plus one-line hint, visible to every player (D-12). */
export function GameModeBadge({ showHint = true }: { showHint?: boolean } = {}) {
  const mode = useGameState((s) => getGameMode(s.currentLobby));
  return (
    <>
      <span
        role="status"
        aria-label={`Game mode: ${mode === 'simple' ? 'Simple' : 'Battle'}`}
        className="inline-flex items-center gap-1 rounded border px-2 py-1 bg-gray-800 border-gray-600 text-white text-xs font-bold"
      >
        {GAME_MODE_LABELS[mode]}
      </span>
      {showHint && <span className="text-xs text-gray-400">{GAME_MODE_HINTS[mode]}</span>}
    </>
  );
}

/** Lobby header row: badge and hint for all, toggle for lobby_settings holders. */
export function LobbyGameModeBar() {
  const gamePhase = useGameState((s) => s.currentLobby?.gamePhase);
  return (
    <div
      className="flex flex-wrap items-center justify-center gap-2 mt-1"
      data-testid="lobby-game-mode"
    >
      <GameModeBadge />
      <GameModeToggle className="w-full sm:w-auto" disabled={gamePhase !== 'lobby'} />
    </div>
  );
}
