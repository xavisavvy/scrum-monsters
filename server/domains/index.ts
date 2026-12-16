/**
 * Domain Manager Barrel Export
 *
 * Central export point for all domain managers and their dependencies.
 * Provides shared infrastructure (eventBus) and domain manager instances.
 */

import { ScopedEventBus } from '../events';
import { LobbyEventSequencer, createClientEventEmitter, ClientEventEmitter } from '../events';
import { SessionManager } from './SessionManager';
import { CombatManager } from './CombatManager';
import { EffectStore } from './EffectStore';
import { LobbySpellLog } from './LobbySpellLog';
import { createDamageInterceptor, wireCombatEffects } from './combatEffects';
import { ProgressionManager } from './ProgressionManager';
import { ClassMasteryManager } from './ClassMasteryManager';
import { AbilityManager } from './AbilityManager';
import { ComboManager } from './ComboManager';
import { ItemManager } from './ItemManager';
import { StatsTracker } from './StatsTracker';
import { EstimationManager } from './EstimationManager';
import { createBossFromTickets, initializeCombatForTicket } from '../bossFactory';
import { Server } from 'socket.io';
import type { GamePhase, ServerToClientEvents, TeamType } from '../../shared/gameEvents';
import { storage } from '../storage';

// Create shared event bus instance
const eventBus = new ScopedEventBus();

// Create sequencer for event ordering
const lobbyEventSequencer = new LobbyEventSequencer();

// Player-to-User ID mapping for XP persistence
const playerUserIdMap = new Map<string, number>();

// ClientEventEmitter will be initialized when io is available
let clientEventEmitter: ClientEventEmitter | null = null;

// Function to initialize ClientEventEmitter (called from websocket.ts after io is created)
export function initializeClientEventEmitter(io: Server): ClientEventEmitter {
  if (clientEventEmitter) {
    return clientEventEmitter;
  }

  clientEventEmitter = createClientEventEmitter({
    io,
    eventBus,
    sequencer: lobbyEventSequencer,
    getEffectsSnapshot: (lobbyId) => effectStore.snapshot(lobbyId),
    getLobbySpellSnapshot: (lobbyId) => lobbySpellLog.snapshot(lobbyId),
    getSessionSummaries: (lobbyId) => statsTracker.getAllSessionSummaries(lobbyId),
  });

  return clientEventEmitter;
}

// Getter for clientEventEmitter (throws if not initialized)
export function getClientEventEmitter(): ClientEventEmitter {
  if (!clientEventEmitter) {
    throw new Error('ClientEventEmitter not initialized. Call initializeClientEventEmitter first.');
  }
  return clientEventEmitter;
}

// Create domain manager instances with shared eventBus
const sessionManager = new SessionManager({ eventBus });
/**
 * Players on a voting team with a vote on the current ticket ('?' included).
 * Read when a ticket closes, before the next level clears the votes.
 */
const getVoters = (lobbyId: string): string[] => {
  const lobby = sessionManager.getLobby(lobbyId);
  if (!lobby) return [];
  return lobby.players
    .filter(p => (p.team === 'developers' || p.team === 'qa') && p.currentScore !== undefined)
    .map(p => p.id);
};
const classMasteryManager = new ClassMasteryManager({
  eventBus,
  getPlayerClass: (lobbyId: string, playerId: string) => {
    const lobby = sessionManager.getLobby(lobbyId);
    if (!lobby) return null;
    const player = lobby.players.find(p => p.id === playerId);
    return player?.avatar ?? null;
  },
  getVoters,
  storage,
  getUserId: (lobbyId: string, playerId: string) => {
    return playerUserIdMap.get(playerId);
  },
});
// Active buffs, layered shields and boss debuffs. Built before CombatManager: the damage
// interceptor receives it eagerly.
const effectStore = new EffectStore({ eventBus });
// Buff-relevant lobby emotes, replayed to rejoining sockets (S4). Clears itself via eventBus.
const lobbySpellLog = new LobbySpellLog({ eventBus });
const combatManager = new CombatManager({
  eventBus,
  // Provide team lookup callback
  getPlayerTeam: (lobbyId: string, playerId: string) => {
    const lobby = sessionManager.getLobby(lobbyId);
    if (!lobby) return null;
    const player = lobby.players.find(p => p.id === playerId);
    return player?.team ?? null;
  },
  // Provide class lookup callback
  getPlayerClass: (lobbyId: string, playerId: string) => {
    const lobby = sessionManager.getLobby(lobbyId);
    if (!lobby) return null;
    const player = lobby.players.find(p => p.id === playerId);
    return player?.avatar ?? null;
  },
  // Provide class mastery manager dependency
  classMasteryManager: {
    getMasteryMultiplier: (lobbyId: string, playerId: string, avatarClass) => {
      if (!avatarClass) return 1.0;
      return classMasteryManager.getMasteryMultiplier(lobbyId, playerId, avatarClass);
    },
    getUnlockedAbilities: (lobbyId: string, playerId: string, avatarClass) => {
      if (!avatarClass) return [];
      return classMasteryManager.getUnlockedAbilities(lobbyId, playerId, avatarClass);
    },
  },
  // Provide progression manager dependency for level-based difficulty scaling
  progressionManager: {
    getPlayerLevel: (lobbyId: string, playerId: string) => {
      return progressionManager.getPlayerLevel(lobbyId, playerId);
    },
  },
  // Production keeps Math.random for gameplay rolls (no rng injected).
  getCritChance: (lobbyId, playerId) => effectStore.getCritChance(lobbyId, playerId),
  getAttackSlowPercent: (lobbyId) => effectStore.getAttackSlowPercent(lobbyId),
  // Dodge -> layered shields -> HP (D-04, D-08); see combatEffects.ts.
  damageInterceptor: createDamageInterceptor({
    eventBus,
    getDodgeChance: (lobbyId, playerId) => effectStore.getDodgeChance(lobbyId, playerId),
    shields: effectStore,
  }),
});
const progressionManager = new ProgressionManager({
  eventBus,
  getActivePlayers: (lobbyId: string) => {
    const lobby = sessionManager.getLobby(lobbyId);
    if (!lobby) return null;
    return lobby.players.map(p => p.id);
  },
  getVoters,
  storage,
  getUserId: (lobbyId: string, playerId: string) => {
    return playerUserIdMap.get(playerId);
  },
});

/** Fine-grained emit that quietly no-ops until setupWebSocket has created the emitter (unit tests). */
function emitToLobbyIfReady(
  lobbyId: string,
  event: keyof ServerToClientEvents,
  data: Record<string, unknown>,
): void {
  if (!clientEventEmitter) return;
  clientEventEmitter.emitFineGrained(lobbyId, event, data);
}

function countActiveParticipants(lobby: { players: { team: string }[] }): number {
  return Math.max(1, lobby.players.filter(p => p.team === 'developers' || p.team === 'qa').length);
}

const estimationManager = new EstimationManager({
  eventBus,
  getLobby: (id) => sessionManager.getLobby(id),
  getPlayerLobby: (id) => sessionManager.getPlayerLobby(id),
  emitToLobby: emitToLobbyIfReady,
  combat: { stopAttackLoops: (id) => combatManager.stopAttackLoops(id) },
  isPlayerDisconnected: (id) => sessionManager.isPlayerDisconnected(id),
  battle: {
    // Round start: first boss (or a missing one) + live combat for the ticket.
    onRoundBegin: (lobby, ticketIndex) => {
      // D-22: the spectator damage/heal modifier counts from the current ticket's start.
      lobby.battleModifier = 0;
      lobby.battleStartTime = Date.now();
      if (ticketIndex === 0 || !lobby.boss) {
        lobby.boss = createBossFromTickets(lobby.tickets.slice(ticketIndex), countActiveParticipants(lobby));
      }
      initializeCombatForTicket(lobby, ticketIndex, combatManager);
    },
    // Ticket close: defeat the boss; pre-create the next one when a ticket remains.
    onTicketClosed: (lobby, { hasNext }) => {
      if (lobby.boss) {
        lobby.boss.currentHealth = 0;
        lobby.boss.defeated = true;
      }
      if (hasNext) {
        lobby.boss = createBossFromTickets(
          lobby.tickets.slice(lobby.completedTickets.length),
          countActiveParticipants(lobby),
        );
      }
    },
  },
});

const abilityManager = new AbilityManager({
  eventBus,
  getCooldownReductionPercent: (lobbyId, playerId) => effectStore.getCooldownReductionPercent(lobbyId, playerId),
  combatManager: {
    getCombatState: (lobbyId: string) => combatManager.getCombatState(lobbyId),
    canUseClassAbility: (lobbyId: string, playerId: string, abilityId: string) =>
      combatManager.canUseClassAbility(lobbyId, playerId, abilityId),
  },
  getPlayerClass: (lobbyId: string, playerId: string) => {
    const lobby = sessionManager.getLobby(lobbyId);
    if (!lobby) return null;
    const player = lobby.players.find(p => p.id === playerId);
    return player?.avatar ?? null;
  },
});

const comboManager = new ComboManager({
  eventBus,
  combatManager: {
    applyComboMultiplier: (lobbyId: string, comboId: string, damage: number) =>
      combatManager.applyComboMultiplier(lobbyId, comboId, damage),
  },
  getPlayerClass: (lobbyId: string, playerId: string) => {
    const lobby = sessionManager.getLobby(lobbyId);
    if (!lobby) return null;
    const player = lobby.players.find(p => p.id === playerId);
    return player?.avatar ?? null;
  },
  // When this ticket's voting started; gameState sets it when a round begins.
  getVotingStartTime: (lobbyId: string) =>
    sessionManager.getLobby(lobbyId)?.votingStartedAt ?? null,
});

const itemManager = new ItemManager({
  eventBus,
  combatManager: {
    getCombatState: (lobbyId: string) => combatManager.getCombatState(lobbyId),
  },
  getPlayerClass: (lobbyId: string, playerId: string) => {
    const lobby = sessionManager.getLobby(lobbyId);
    if (!lobby) return null;
    const player = lobby.players.find(p => p.id === playerId);
    return player?.avatar ?? null;
  },
});

const statsTracker = new StatsTracker({
  eventBus,
  storage,
  getUserId: (lobbyId: string, playerId: string) => {
    return playerUserIdMap.get(playerId);
  },
  getDownedPlayerIds: (lobbyId: string) => {
    const combat = combatManager.getCombatState(lobbyId);
    if (!combat) return [];
    return [...combat.players.values()]
      .filter((p) => p.combatState === 'downed')
      .map((p) => p.playerId);
  },
});

// =============================================================================
// wireDomains factory (MAINT-03)
//
// Extracts the 9 module-scope eventBus.on(...) registrations into a factory
// that returns { dispose() } for teardown-safe test usage.
//
// Combat effect state lives in the EffectStore passed via the context; the item,
// damage-boost and ability effect hooks are registered by wireCombatEffects.
// =============================================================================

export interface WireDomainsContext {
  eventBus: ScopedEventBus;
  abilityManager: AbilityManager;
  comboManager: ComboManager;
  itemManager: ItemManager;
  combatManager: CombatManager;
  statsTracker: StatsTracker;
  sessionManager: SessionManager;
  estimationManager: EstimationManager;
  effectStore: EffectStore;
}

export function wireDomains(ctx: WireDomainsContext): { dispose(): void } {
  const { eventBus: bus } = ctx;

  // Each listener stored in a named const so eventBus.off() can remove it
  // individually. The three session:lobby_destroyed listeners each get their
  // own named const (Pitfall 5: arrow functions produce new refs per call).

  // 1. Reset ability cooldowns when combat is initialized (new ticket)
  const onBattleInitAbility = (payload: { lobbyId: string }) => {
    ctx.abilityManager.resetCooldowns(payload.lobbyId);
  };
  bus.on('combat:battle_initialized', onBattleInitAbility);

  // 2. Cleanup ability state when lobby is destroyed
  const onLobbyDestroyedAbility = (payload: { lobbyId: string }) => {
    ctx.abilityManager.cleanupLobby(payload.lobbyId);
  };
  bus.on('session:lobby_destroyed', onLobbyDestroyedAbility);

  // 3. Reset combo state when combat is initialized (new ticket)
  const onBattleInitCombo = (payload: { lobbyId: string }) => {
    ctx.comboManager.resetCombos(payload.lobbyId);
  };
  bus.on('combat:battle_initialized', onBattleInitCombo);

  // 4. Cleanup combo state when lobby is destroyed
  const onLobbyDestroyedCombo = (payload: { lobbyId: string }) => {
    ctx.comboManager.cleanupLobby(payload.lobbyId);
  };
  bus.on('session:lobby_destroyed', onLobbyDestroyedCombo);

  // 5. Cleanup item state when lobby is destroyed
  const onLobbyDestroyedItems = (payload: { lobbyId: string }) => {
    ctx.itemManager.cleanupLobby(payload.lobbyId);
    ctx.effectStore.cleanupLobby(payload.lobbyId);
    ctx.statsTracker.cleanupLobby(payload.lobbyId);
  };
  bus.on('session:lobby_destroyed', onLobbyDestroyedItems);

  // 5b. Estimation round teardown (Phase 53 D-03)
  const onLobbyDestroyedEstimation = (payload: { lobbyId: string }) => {
    ctx.estimationManager.cleanupLobby(payload.lobbyId);
  };
  bus.on('session:lobby_destroyed', onLobbyDestroyedEstimation);
  const onPhaseChangedEstimation = (payload: { lobbyId: string; newPhase: GamePhase }) => {
    ctx.estimationManager.handlePhaseChanged(payload);
  };
  bus.on('session:phase_changed', onPhaseChangedEstimation);
  // D-18/D-19: leaving, disconnecting or moving to Spectators mid-round rechecks completion.
  const onPlayerLeftEstimation = (payload: { lobbyId: string; playerId: string }) => {
    ctx.estimationManager.handlePlayerLeft(payload);
  };
  bus.on('session:player_left', onPlayerLeftEstimation);
  const onTeamChangedEstimation = (payload: { lobbyId: string; playerId: string; oldTeam: TeamType; newTeam: TeamType }) => {
    ctx.estimationManager.handleTeamChanged(payload);
  };
  bus.on('session:team_changed', onTeamChangedEstimation);
  const onPlayerDisconnectedEstimation = (payload: { lobbyId: string; playerId: string }) => {
    ctx.estimationManager.handlePlayerDisconnected(payload);
  };
  bus.on('session:player_disconnected', onPlayerDisconnectedEstimation);

  // D-17: auto-advance at reveal waits for the consensus team attack.
  const onTeamAttackStartedEstimation = (payload: { lobbyId: string }) => {
    ctx.estimationManager.handleTeamAttackStarted(payload);
  };
  bus.on('combat:countdown_started', onTeamAttackStartedEstimation);
  const onTeamAttackResolvedEstimation = (payload: { lobbyId: string }) => {
    ctx.estimationManager.handleTeamAttackResolved(payload);
  };
  bus.on('combat:battle_complete', onTeamAttackResolvedEstimation);

  // 6. Award items on ticket completion (discussion_ended = ticket done)
  const onDiscussionEndedItems = (payload: { lobbyId: string }) => {
    const lobby = ctx.sessionManager.getLobby(payload.lobbyId);
    if (!lobby) return;
    // Award 1 random item to each player in the lobby
    for (const player of lobby.players) {
      if (player.team === 'spectators') continue; // Spectators don't get items
      ctx.itemManager.awardItem(payload.lobbyId, player.id);
    }
  };
  bus.on('estimation:discussion_ended', onDiscussionEndedItems);

  // 10. Keep lobby.boss.currentHealth (the copy system:full_state sends on a
  // reload or rejoin) in step with the combat boss, which owns HP. Only the
  // basic-attack path in gameState wrote it before, so ability hits, the
  // consensus team attack and minion heals left a rejoining player with a
  // stale bar (walkthrough Stop 4: 1968 shown after reload, 1593 live).
  const syncBossHpProjection = (payload: { lobbyId: string }) => {
    const lobby = ctx.sessionManager.getLobby(payload.lobbyId);
    const combatBoss = ctx.combatManager.getCombatState(payload.lobbyId)?.boss;
    if (!lobby?.boss || lobby.boss.defeated || !combatBoss) return;
    lobby.boss.currentHealth = combatBoss.hp;
  };
  const bossHpEvents = ['combat:boss_damaged', 'combat:boss_healed', 'combat:team_attack', 'combat:minion_heal_boss'] as const;
  for (const ev of bossHpEvents) bus.on(ev, syncBossHpProjection);

  // 7-9. Item effects, damage-boost bonus and ability effects live in combatEffects.ts (D-16)
  const combatEffects = wireCombatEffects({ eventBus: bus, combatManager: ctx.combatManager, effectStore: ctx.effectStore });

  return {
    dispose() {
      bus.off('combat:battle_initialized', onBattleInitAbility);
      bus.off('session:lobby_destroyed', onLobbyDestroyedAbility);
      bus.off('combat:battle_initialized', onBattleInitCombo);
      bus.off('session:lobby_destroyed', onLobbyDestroyedCombo);
      bus.off('session:lobby_destroyed', onLobbyDestroyedItems);
      bus.off('session:lobby_destroyed', onLobbyDestroyedEstimation);
      bus.off('session:phase_changed', onPhaseChangedEstimation);
      bus.off('session:player_left', onPlayerLeftEstimation);
      bus.off('session:team_changed', onTeamChangedEstimation);
      bus.off('session:player_disconnected', onPlayerDisconnectedEstimation);
      bus.off('combat:countdown_started', onTeamAttackStartedEstimation);
      bus.off('combat:battle_complete', onTeamAttackResolvedEstimation);
      bus.off('estimation:discussion_ended', onDiscussionEndedItems);
      for (const ev of bossHpEvents) bus.off(ev, syncBossHpProjection);
      combatEffects.dispose();
    },
  };
}

// =============================================================================
// Module-bottom production wiring call (return value discarded — same runtime
// behavior as the 9 inline eventBus.on(...) calls that were here before MAINT-03).
// =============================================================================
wireDomains({ eventBus, abilityManager, comboManager, itemManager, combatManager, statsTracker, sessionManager, estimationManager, effectStore });

// Export instances
export { eventBus, sessionManager, combatManager, progressionManager, classMasteryManager, abilityManager, comboManager, itemManager, statsTracker, estimationManager, effectStore, lobbySpellLog };

// Export player-user ID mapping helpers
export function registerPlayerUserId(playerId: string, userId: number): void {
  playerUserIdMap.set(playerId, userId);
}

export function getPlayerUserId(playerId: string): number | undefined {
  return playerUserIdMap.get(playerId);
}

// Export sequencer for testing if needed
export { lobbyEventSequencer };

// Re-export types
export type { SessionManager, SessionManagerDeps, CreateLobbyOptions } from './SessionManager';
export type { CombatManager, CombatManagerDeps } from './CombatManager';
export type { ProgressionManager, ProgressionManagerDeps } from './ProgressionManager';
export type { ClassMasteryManager, ClassMasteryManagerDeps } from './ClassMasteryManager';
export type { AbilityManager, AbilityManagerDeps } from './AbilityManager';
export type { ComboManager, ComboManagerDeps } from './ComboManager';
export type { ItemManager, ItemManagerDeps } from './ItemManager';
export type { StatsTracker, StatsTrackerDeps } from './StatsTracker';
export type { EstimationManager, EstimationManagerDeps } from './EstimationManager';
export type { EffectStore, EffectStoreDeps } from './EffectStore';
export type { LobbySpellLog } from './LobbySpellLog';

// Re-export errors
export * from '../errors/SessionErrors';
export * from '../errors/CombatErrors';

// Re-export boss-ai module
export { BossAI, getBossTypeFromSprite, getBossBehavior, BOSS_BEHAVIORS } from './boss-ai';
export type { BossType, BossPhaseNumber, AttackPattern, BossBehavior, BattleContext } from './boss-ai';
