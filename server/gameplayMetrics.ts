/**
 * Records gameplay metrics from the domain event bus: damage dealt, bosses
 * defeated and games completed.
 *
 * Votes and consensus are NOT recorded here. Real votes arrive through the
 * submit_score path in gameState.ts, which never emits estimation:vote_cast or
 * the consensus events on this bus, so they are recorded where they happen
 * (EstimationManager.castVote / revealRound).
 */
import type { EventBus } from './events/EventBus.js';
import { recordBossDefeated, recordDamage, recordGameCompletion } from './metrics.js';

const registeredBuses = new WeakSet<EventBus>();

export function registerGameplayMetrics(eventBus: EventBus): void {
  // One subscription per bus for the life of the process, however many times
  // the socket server is set up (tests set it up repeatedly).
  if (registeredBuses.has(eventBus)) return;
  registeredBuses.add(eventBus);

  // Lobbies whose current boss has already been counted as defeated. Attacks
  // on a boss at 0 HP re-emit combat:boss_defeated, so count it once and reset
  // when the next battle sets up a new boss.
  const bossDefeatedIn = new Set<string>();
  // Lobbies whose game has already been counted as completed, until they
  // start over (play again) or close.
  const gameCompletedIn = new Set<string>();

  eventBus.on('combat:boss_damaged', ({ damage }) => {
    recordDamage(damage);
  });

  eventBus.on('combat:boss_defeated', ({ lobbyId }) => {
    if (bossDefeatedIn.has(lobbyId)) return;
    bossDefeatedIn.add(lobbyId);
    recordBossDefeated();
  });

  eventBus.on('combat:battle_initialized', ({ lobbyId }) => {
    bossDefeatedIn.delete(lobbyId);
  });

  eventBus.on('session:phase_changed', ({ lobbyId, newPhase }) => {
    if (newPhase !== 'victory' && newPhase !== 'game_over') {
      gameCompletedIn.delete(lobbyId);
      return;
    }
    if (gameCompletedIn.has(lobbyId)) return;
    gameCompletedIn.add(lobbyId);
    recordGameCompletion(newPhase === 'victory');
  });

  eventBus.on('session:lobby_destroyed', ({ lobbyId }) => {
    bossDefeatedIn.delete(lobbyId);
    gameCompletedIn.delete(lobbyId);
  });
}
