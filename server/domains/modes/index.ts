/**
 * Game mode profiles (Phase 56).
 *
 * The mode seam on top of Phase 53's `EstimationManagerDeps.battle`. All
 * mode-specific round/ticket behaviour lives in one `GameModeProfile` per mode.
 * In Simple, gamePhase 'battle' only means "round in progress".
 */
import type { Lobby } from '../../../shared/gameEvents';
import { getGameMode, type GameMode } from '../../../shared/gameMode';
import type { CombatManager } from '../CombatManager';
import { createBattleProfile } from './battleProfile';
import { createSimpleProfile } from './simpleProfile';
import type { EstimationRules } from './estimationRules';

export * from './estimationRules';

export interface ModeProfileDeps {
  combatManager: Pick<CombatManager, 'cleanupLobby' | 'initializeCombat' | 'getCombatState'>;
  countActiveParticipants: (lobby: { players: { team: string }[] }) => number;
}

export interface GameModeProfile {
  readonly id: GameMode;
  /** Whether lobbies in this mode run boss combat (and combos). */
  readonly usesCombat: boolean;
  /** Whether closing a ticket awards per-ticket items (D-19). */
  readonly awardsTicketItems: boolean;
  /** `introMs` asks for the round's clocks to start that much later (a boss introduction, D-15). */
  onRoundBegin(lobby: Lobby, ticketIndex: number): { introMs: number } | void;
  onTicketClosed(lobby: Lobby, info: { hasNext: boolean }): void;
  /** Reveal policy for rounds in this mode (Phase 57). */
  getEstimationRules(lobby: Lobby): EstimationRules;
}

/** Typed as a Record so a new GameMode without a profile is a tsc error. */
export function createModeProfiles(deps: ModeProfileDeps): Record<GameMode, GameModeProfile> {
  return {
    battle: createBattleProfile(deps),
    simple: createSimpleProfile(deps),
  };
}

export function selectModeProfile(
  profiles: Record<GameMode, GameModeProfile>,
  lobby: { gameMode?: GameMode } | null | undefined,
): GameModeProfile {
  return profiles[getGameMode(lobby)];
}
