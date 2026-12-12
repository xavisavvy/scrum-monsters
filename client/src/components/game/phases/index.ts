import { Lobby, Boss, Player } from '@shared/gameEvents';

/**
 * Base interface that all phase components must implement.
 */
export interface PhaseComponentProps {
  lobby: Lobby;
  currentPlayer?: Player;
  boss?: Boss;
  onBossAttack?: () => void;
  onPlayerPositionsUpdate?: (positions: Record<string, { x: number, y: number }>) => void;
  sidebarCollapsed: boolean;
  onToggleSidebar: () => void;
  emit: (...args: [event: string, ...rest: unknown[]]) => void;
  isTransitioning?: boolean;
}

// The live app renders phases from BattleScreen; only the game-over screen
// still comes from this folder. The unused registry/renderer tree and its
// phase components were removed with v6.0 audit INT-5.
export { PhaseContainer } from './PhaseContainer';
export { GameOverPhase } from './GameOverPhase';
