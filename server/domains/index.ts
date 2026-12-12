/**
 * Domain Manager Barrel Export
 *
 * Central export point for all domain managers and their dependencies.
 * Provides shared infrastructure (eventBus) and domain manager instances.
 */

import { ScopedEventBus } from '../events';
import type { DomainEventMap } from '../events';
import { LobbyEventSequencer, createClientEventEmitter, ClientEventEmitter } from '../events';
import { BuffType } from '../../shared/abilityTypes';
import { SessionManager } from './SessionManager';
import { CombatManager } from './CombatManager';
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
    sequencer: lobbyEventSequencer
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
  // Shield absorption interceptor (replaces the former module-scope monkey-patch).
  // Routes all damage through reduceShield so buff-granted shields are honoured.
  damageInterceptor: (lobbyId: string, playerId: string, damage: number, applyFn) => {
    const remainingDamage = reduceShield(lobbyId, playerId, damage);
    if (remainingDamage <= 0) {
      // Shield fully absorbed the damage
      eventBus.emit('combat:shield_absorbed', {
        lobbyId,
        playerId,
        absorbed: damage,
        shieldRemaining: getShieldAbsorption(lobbyId, playerId),
      });
      return;
    }
    if (remainingDamage < damage) {
      // Partial absorption
      eventBus.emit('combat:shield_absorbed', {
        lobbyId,
        playerId,
        absorbed: damage - remainingDamage,
        shieldRemaining: getShieldAbsorption(lobbyId, playerId),
      });
    }
    applyFn(lobbyId, playerId, remainingDamage);
  },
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
});

// =============================================================================
// Active Buff Tracking (damage_boost, shield, + stored-only: crit_boost, dodge, cooldown_reduction)
// and Active Debuff Tracking (attack_slow — stored; no consumer yet, see deferred-ideas)
// =============================================================================

interface ActiveBuff {
  playerId: string;
  lobbyId: string;
  buffType: BuffType | 'shield'; // widened: crit_boost/dodge/cooldown_reduction stored but no consumer yet
  value: number; // damage_boost: multiplier value, shield: remaining absorption HP
  expiresAt: number; // Date.now() + durationMs
  timeoutHandle: NodeJS.Timeout;
}

// Module-level state
const activeBuffs = new Map<string, ActiveBuff[]>(); // key: `${lobbyId}:${playerId}`

function getBuffKey(lobbyId: string, playerId: string) {
  return `${lobbyId}:${playerId}`;
}

function addBuff(lobbyId: string, playerId: string, buff: Omit<ActiveBuff, 'timeoutHandle'>) {
  const key = getBuffKey(lobbyId, playerId);
  const buffs = activeBuffs.get(key) ?? [];
  // Shields keep whichever is bigger: a weaker shield (Divine Intervention's 30 on top of a
  // fresh Holy Shield's 40) must not shrink the one already up. Equal or bigger replaces it.
  if (buff.buffType === 'shield') {
    const current = buffs.find(b => b.buffType === 'shield' && b.expiresAt > Date.now());
    if (current && current.value > buff.value) return;
  }
  // Remove existing buff of same type (refresh, don't stack). Clear its expiry timer too,
  // or it would remove the refreshed buff when the old one was due to end.
  const filtered = buffs.filter(b => {
    if (b.buffType !== buff.buffType) return true;
    clearTimeout(b.timeoutHandle);
    return false;
  });
  const handle = setTimeout(() => removeBuff(lobbyId, playerId, buff.buffType), buff.expiresAt - Date.now());
  filtered.push({ ...buff, timeoutHandle: handle });
  activeBuffs.set(key, filtered);
}

function removeBuff(lobbyId: string, playerId: string, buffType: string) {
  const key = getBuffKey(lobbyId, playerId);
  const buffs = activeBuffs.get(key);
  if (!buffs) return;
  const remaining = buffs.filter(b => {
    if (b.buffType === buffType) {
      clearTimeout(b.timeoutHandle);
      return false;
    }
    return true;
  });
  if (remaining.length === 0) activeBuffs.delete(key);
  else activeBuffs.set(key, remaining);
}

function getDamageMultiplier(lobbyId: string, playerId: string): number {
  const key = getBuffKey(lobbyId, playerId);
  const buffs = activeBuffs.get(key);
  if (!buffs) return 1.0;
  const boost = buffs.find(b => b.buffType === 'damage_boost' && b.expiresAt > Date.now());
  return boost ? boost.value : 1.0;
}

function getShieldAbsorption(lobbyId: string, playerId: string): number {
  const key = getBuffKey(lobbyId, playerId);
  const buffs = activeBuffs.get(key);
  if (!buffs) return 0;
  const shield = buffs.find(b => b.buffType === 'shield' && b.expiresAt > Date.now());
  return shield ? shield.value : 0;
}

function reduceShield(lobbyId: string, playerId: string, damage: number): number {
  const key = getBuffKey(lobbyId, playerId);
  const buffs = activeBuffs.get(key);
  if (!buffs) return damage;
  const shield = buffs.find(b => b.buffType === 'shield' && b.expiresAt > Date.now());
  if (!shield) return damage;
  const absorbed = Math.min(shield.value, damage);
  shield.value -= absorbed;
  if (shield.value <= 0) removeBuff(lobbyId, playerId, 'shield');
  return damage - absorbed; // remaining damage after absorption
}

function cleanupBuffs(lobbyId: string) {
  for (const [key, buffs] of activeBuffs) {
    if (key.startsWith(lobbyId + ':')) {
      for (const b of buffs) clearTimeout(b.timeoutHandle);
      activeBuffs.delete(key);
    }
  }
}

// =============================================================================
// Active Debuff Tracking (boss-targeted; separate from player buffs to avoid
// polluting the narrowly-typed ActiveBuff.buffType with debuff categories)
// =============================================================================

interface ActiveDebuff {
  lobbyId: string;
  playerId: string; // caster
  debuffType: string;
  value: number;
  expiresAt: number;
  timeoutHandle: NodeJS.Timeout;
}

// key: `${lobbyId}` — boss debuffs are lobby-scoped (one boss per lobby)
const activeDebuffs = new Map<string, ActiveDebuff[]>();

function addDebuff(
  lobbyId: string,
  playerId: string,
  debuffType: string,
  value: number,
  durationMs: number,
) {
  const existing = activeDebuffs.get(lobbyId) ?? [];
  // Remove existing debuff of same type (refresh, don't stack)
  const filtered = existing.filter(d => d.debuffType !== debuffType);
  const expiresAt = Date.now() + durationMs;
  const handle = setTimeout(() => {
    const debuffs = activeDebuffs.get(lobbyId);
    if (!debuffs) return;
    const remaining = debuffs.filter(d => d.debuffType !== debuffType);
    if (remaining.length === 0) activeDebuffs.delete(lobbyId);
    else activeDebuffs.set(lobbyId, remaining);
  }, durationMs);
  filtered.push({ lobbyId, playerId, debuffType, value, expiresAt, timeoutHandle: handle });
  activeDebuffs.set(lobbyId, filtered);
}

function cleanupDebuffs(lobbyId: string) {
  const debuffs = activeDebuffs.get(lobbyId);
  if (debuffs) {
    for (const d of debuffs) clearTimeout(d.timeoutHandle);
    activeDebuffs.delete(lobbyId);
  }
}

// =============================================================================
// Shared heal helper
// =============================================================================

/**
 * Shared heal loop — applies HP-clamped healing to each target and emits
 * combat:player_healed for targets with actualHeal > 0.
 * Called by both item:effect_applied and ability:effect_applied heal branches
 * so the logic is never duplicated.
 */
function applyHealEffect(
  lobbyId: string,
  targetIds: string[],
  value: number,
  healerId: string,
) {
  for (const targetId of targetIds) {
    const combatState = combatManager.getCombatState(lobbyId);
    if (!combatState) break;
    const targetState = combatState.players.get(targetId);
    if (targetState && targetState.combatState === 'fighting') {
      const oldHp = targetState.hp;
      targetState.hp = Math.min(targetState.maxHp, targetState.hp + value);
      const actualHeal = targetState.hp - oldHp;
      if (actualHeal > 0) {
        eventBus.emit('combat:player_healed', {
          lobbyId,
          playerId: targetId,
          healerId,
          healAmount: actualHeal,
          newHealth: targetState.hp,
        });
      }
    }
  }
}

// =============================================================================
// wireDomains factory (MAINT-03)
//
// Extracts the 9 module-scope eventBus.on(...) registrations into a factory
// that returns { dispose() } for teardown-safe test usage.
//
// IMPORTANT: defined INSIDE domains/index.ts so it closes over the
// module-private helpers (activeBuffs, activeDebuffs, reduceShield, addBuff,
// addDebuff, cleanupBuffs, cleanupDebuffs, getDamageMultiplier,
// getShieldAbsorption, applyHealEffect).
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
    cleanupBuffs(payload.lobbyId);
    cleanupDebuffs(payload.lobbyId);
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

  // 7. Apply item effects (mirrors ability:effect_applied pattern)
  const onItemEffectApplied = (payload: DomainEventMap['item:effect_applied']) => {
    if (payload.effectType === 'heal') {
      // Heal the player who used the item — delegate to shared helper
      applyHealEffect(payload.lobbyId, payload.targetIds, payload.value, payload.playerId);
    } else if (payload.effectType === 'buff') {
      // damage_boost: timed damage multiplier — items currently only grant damage_boost (correct for current item set)
      addBuff(payload.lobbyId, payload.playerId, {
        playerId: payload.playerId,
        lobbyId: payload.lobbyId,
        buffType: 'damage_boost',
        value: payload.value, // 1.5x multiplier
        expiresAt: Date.now() + (payload.durationMs ?? 10000),
      });
    } else if (payload.effectType === 'shield') {
      // shield: timed damage absorption buffer
      addBuff(payload.lobbyId, payload.playerId, {
        playerId: payload.playerId,
        lobbyId: payload.lobbyId,
        buffType: 'shield',
        value: payload.value, // 50 HP absorption
        expiresAt: Date.now() + (payload.durationMs ?? 15000),
      });
    }
  };
  bus.on('item:effect_applied', onItemEffectApplied);

  // 8. Hook damage_boost into boss damage (apply bonus damage on hit)
  // The bonus hit itself emits combat:boss_damaged (synchronously), so guard against
  // boosting the bonus: without it a x1.5 buff compounded (12 -> 12+6+3+1) and a large
  // multiplier recursed until the stack overflowed.
  let applyingBuffBonus = false;
  const onBossDamagedBuff = (payload: DomainEventMap['combat:boss_damaged']) => {
    if (applyingBuffBonus) return;
    // Skip combo damage (prefixed with 'combo:')
    if (payload.playerId.startsWith('combo:')) return;
    const multiplier = getDamageMultiplier(payload.lobbyId, payload.playerId);
    if (multiplier > 1.0) {
      const bonusDamage = Math.floor(payload.damage * (multiplier - 1.0));
      if (bonusDamage > 0) {
        applyingBuffBonus = true;
        try {
          ctx.combatManager.applyAbilityDamageToBoss(payload.lobbyId, payload.playerId, bonusDamage);
        } finally {
          applyingBuffBonus = false;
        }
      }
    }
  };
  bus.on('combat:boss_damaged', onBossDamagedBuff);

  // 9. Apply damage effects from abilities to boss HP
  const onAbilityEffectApplied = (payload: DomainEventMap['ability:effect_applied']) => {
    if (payload.effectType === 'damage') {
      // Apply damage to boss via CombatManager
      ctx.combatManager.applyAbilityDamageToBoss(payload.lobbyId, payload.playerId, payload.value);
    }

    if (payload.effectType === 'heal') {
      // Apply healing through shared helper (same logic as item:effect_applied heal branch)
      applyHealEffect(payload.lobbyId, payload.targetIds, payload.value, payload.playerId);
    }

    if (payload.effectType === 'buff') {
      // Apply a timed buff. Reads buffType from payload (NOT hardcoded — abilities can grant
      // different buff kinds unlike items which always grant damage_boost).
      //
      // damage_boost → consumer exists (getDamageMultiplier → combat:boss_damaged hook)
      // crit_boost   → TODO: consumer in future phase (stored only)
      // dodge        → TODO: consumer in future phase (stored only)
      // cooldown_reduction → TODO: consumer in future phase (stored only)
      //
      // An ability's power is a percentage (Inspire: 30 = +30% damage), but a damage_boost
      // buff stores a multiplier (items send 1.5), so convert. Party buffs go to every target.
      const buffType = payload.buffType ?? 'damage_boost';
      const value = buffType === 'damage_boost' ? 1 + payload.value / 100 : payload.value;
      const buffTargets = payload.targetIds?.length ? payload.targetIds : [payload.playerId];
      for (const targetId of buffTargets) {
        addBuff(payload.lobbyId, targetId, {
          playerId: targetId,
          lobbyId: payload.lobbyId,
          buffType,
          value,
          expiresAt: Date.now() + (payload.durationMs ?? 10000),
        });
      }
    }

    if (payload.effectType === 'shield') {
      // Apply a timed shield (mirroring item:effect_applied shield branch).
      // consumer exists: reduceShield → combatManager.damageInterceptor (MAINT-02)
      // Party shields (Divine Intervention) go to every target, not just the caster.
      const shieldTargets = payload.targetIds?.length ? payload.targetIds : [payload.playerId];
      for (const targetId of shieldTargets) {
        addBuff(payload.lobbyId, targetId, {
          playerId: targetId,
          lobbyId: payload.lobbyId,
          buffType: 'shield',
          value: payload.value,
          expiresAt: Date.now() + (payload.durationMs ?? 15000),
        });
      }
    }

    if (payload.effectType === 'debuff') {
      // Store boss-targeted debuff in a dedicated map (not activeBuffs) to avoid
      // polluting the player-buff map with boss-scoped state.
      // attack_slow → TODO: consumer in future phase (stored only)
      addDebuff(
        payload.lobbyId,
        payload.playerId,
        payload.debuffType ?? 'attack_slow',
        payload.value,
        payload.durationMs ?? 10000,
      );
    }

    if (payload.effectType === 'taunt') {
      // Massive threat boost (use 'damage' type for threat calculation)
      const bossAI = ctx.combatManager.getBossAI(payload.lobbyId);
      const combatState = ctx.combatManager.getCombatState(payload.lobbyId);
      if (bossAI && combatState?.boss?.threatTable) {
        bossAI.recordThreat(combatState.boss.threatTable, payload.playerId, 'damage', 500);
      }
    }
  };
  bus.on('ability:effect_applied', onAbilityEffectApplied);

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
      bus.off('estimation:discussion_ended', onDiscussionEndedItems);
      bus.off('item:effect_applied', onItemEffectApplied);
      bus.off('combat:boss_damaged', onBossDamagedBuff);
      bus.off('ability:effect_applied', onAbilityEffectApplied);
    },
  };
}

// =============================================================================
// Module-bottom production wiring call (return value discarded — same runtime
// behavior as the 9 inline eventBus.on(...) calls that were here before MAINT-03).
// =============================================================================
wireDomains({ eventBus, abilityManager, comboManager, itemManager, combatManager, statsTracker, sessionManager, estimationManager });

// Export instances
export { eventBus, sessionManager, combatManager, progressionManager, classMasteryManager, abilityManager, comboManager, itemManager, statsTracker, estimationManager };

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

// Re-export errors
export * from '../errors/SessionErrors';
export * from '../errors/CombatErrors';

// Re-export boss-ai module
export { BossAI, getBossTypeFromSprite, getBossBehavior, BOSS_BEHAVIORS } from './boss-ai';
export type { BossType, BossPhaseNumber, AttackPattern, BossBehavior, BattleContext } from './boss-ai';
