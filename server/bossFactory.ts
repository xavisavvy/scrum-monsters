/**
 * Boss factory (Phase 53, plan 09).
 *
 * Boss creation and per-ticket combat initialisation, moved out of gameState.ts
 * so server/domains/index.ts can implement the EstimationManager battle seam
 * without importing gameState (cycle). Standalone: imports neither gameState
 * nor domains/index.
 */

import { randomBytes } from 'crypto';
import type { Boss, JiraTicket, Lobby } from '../shared/gameEvents.js';
import type { CombatManager } from './domains/CombatManager.js';
import { BOSS_BEHAVIORS, pickBoss } from './domains/boss-ai/index.js';
import { resolveForcedBoss } from './devForceBoss.js';
import { expectedRoundMsFor } from './domains/bossHp.js';
import { gameLogger } from './logger.js';

function generateSecureId(): string {
  return randomBytes(8).toString('hex').substring(0, 13);
}

export interface CreateBossOptions {
  /** 1 for the session's first ticket. Bosses unlock by this number (D-12). */
  ticketNumber?: number;
  /** Sprite of the boss on the ticket before, so it isn't repeated (D-14). */
  previousSprite?: string;
  rng?: () => number;
}

export function createBossFromTickets(
  tickets: JiraTicket[],
  activeParticipants: number = 1,
  // Math.random is wrapped, not captured, so a stubbed one still applies.
  { ticketNumber = 1, previousSprite, rng = () => Math.random() }: CreateBossOptions = {},
): Boss {
  // Base health: 100 points per ticket
  const baseHealthPerTicket = 100;
  const baseHealth = tickets.length * baseHealthPerTicket;

  // Player scaling: Square root of participant count for balanced scaling
  // 1 player: 1x, 4 players: 2x, 9 players: 3x, 16 players: 4x
  const participantScaling = Math.sqrt(Math.max(1, activeParticipants));

  // Final scaled health (minimum 1x base health)
  const scaledHealth = Math.round(baseHealth * participantScaling);

  gameLogger.debug({ activeParticipants, participantScaling, scaledHealth }, 'Boss health scaling calculated');

  // Sprite, name, and description are authoritative on each BossBehavior.
  // A local override skips the pick, and with it availability, the gate and no-repeat.
  const forced = resolveForcedBoss(process.env);
  const selectedBoss = forced
    ? BOSS_BEHAVIORS[forced]
    : pickBoss({ ticketNumber, previousSprite, rng });

  const bossName = activeParticipants > 1
    ? `${selectedBoss.name} of ${tickets.length} Challenge${tickets.length > 1 ? 's' : ''} (${activeParticipants} Warriors)`
    : `${selectedBoss.name} of ${tickets.length} Challenge${tickets.length > 1 ? 's' : ''}`;

  return {
    id: generateSecureId(),
    name: bossName,
    maxHealth: scaledHealth,
    currentHealth: scaledHealth,
    phase: 1,
    maxPhases: tickets.length,
    sprite: selectedBoss.sprite,
    defeated: false,
  };
}

/**
 * Start live combat for a ticket and make the combat boss the single boss-HP
 * truth. CombatManager sizes the boss for the fight (computeBossMaxHp: voters x time-scaled damage); lobby.boss, which clients render, is created earlier by
 * createBossFromTickets with a much smaller estimation-only number. Copying the
 * combat HP onto lobby.boss here, before it is sent to clients, keeps the HP
 * bar's current and max values from one model (the dual-boss-HP bug showed
 * combat HP over the estimation max, e.g. 2145 / 173).
 */
export function initializeCombatForTicket(
  lobby: Lobby,
  ticketIndex: number,
  combat: Pick<CombatManager, 'cleanupLobby' | 'initializeCombat' | 'getCombatState'>,
  /** How long the boss waits before it acts, while it is being introduced (D-15). */
  { holdMs }: { holdMs?: number } = {},
): void {
  combat.cleanupLobby(lobby.id);
  const combatPlayers = lobby.players.map(p => ({ id: p.id, team: p.team }));
  combat.initializeCombat(lobby.id, combatPlayers, ticketIndex, lobby.boss?.sprite, {
    expectedRoundMs: expectedRoundMsFor(lobby.timerSettings),
    ...(holdMs ? { holdMs } : {}),
  });

  const combatBoss = combat.getCombatState(lobby.id)?.boss;
  if (lobby.boss && combatBoss) {
    lobby.boss.maxHealth = combatBoss.maxHp;
    lobby.boss.currentHealth = combatBoss.hp;
    // Fresh combat, live boss: clear any stale defeat flag on the projection.
    lobby.boss.defeated = combatBoss.hp <= 0;
  }
}
