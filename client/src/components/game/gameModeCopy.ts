import type { GameMode } from '@shared/gameMode';

/**
 * Leaf module: per-mode copy with no component imports, so GameModeBadge,
 * GameModeToggle and the dialogs can share it without an import cycle.
 */

/** Copy for each game mode (UI-SPEC Copywriting, D-12). */
export const GAME_MODE_LABELS: Record<GameMode, string> = {
  battle: '⚔️ Battle',
  simple: '🃏 Simple',
};

export const GAME_MODE_HINTS: Record<GameMode, string> = {
  battle: 'Fight bosses as you estimate.',
  simple: 'No boss: just estimate together.',
};

/**
 * D-25: the lobby start button text. The Battle string is byte-identical to
 * the pre-phase text because e2e specs click "Begin Battle".
 */
export function getStartButtonLabel(mode: GameMode, ticketCount: number): string {
  const verb = mode === 'simple' ? 'Start Estimating!' : 'Begin Battle!';
  return `${verb} (${ticketCount} ticket${ticketCount !== 1 ? 's' : ''})`;
}
