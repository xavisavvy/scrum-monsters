import { GAME_MODES, getGameMode, type GameMode } from '@shared/gameMode';
import { useGameState } from '@/lib/stores/useGameState';
import { GameModeToggle } from './GameModeToggle';

/** Copy for each game mode (UI-SPEC Copywriting, D-12). */
export const GAME_MODE_LABELS: Record<GameMode, string> = {
  battle: '⚔️ Battle',
  simple: '🃏 Simple',
};

export const GAME_MODE_HINTS: Record<GameMode, string> = {
  battle: 'Fight bosses as you estimate.',
  simple: 'No boss: just estimate together.',
};

/** Keep the mode order exported next to the copy so UI loops agree. */
export const GAME_MODE_ORDER: readonly GameMode[] = GAME_MODES;

/**
 * D-25: the lobby start button text. The Battle string is byte-identical to
 * the pre-phase text because e2e specs click "Begin Battle".
 */
export function getStartButtonLabel(mode: GameMode, ticketCount: number): string {
  const verb = mode === 'simple' ? 'Start Estimating!' : 'Begin Battle!';
  return `${verb} (${ticketCount} ticket${ticketCount !== 1 ? 's' : ''})`;
}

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
