/**
 * CombatManager Domain
 *
 * Manages battle mechanics, health tracking, and revival systems.
 * Owns the lifecycle of combat encounters, boss state, and player combat states.
 *
 * Responsibilities:
 * - Initialize and manage combat encounters
 * - Track boss HP, enrage states, and attack patterns
 * - Track player HP, downed states, and ghost mode
 * - Manage threat-based boss targeting
 * - Handle revival channeling and interruption
 * - Emit combat:* events for cross-domain coordination
 */

import { ScopedEventBus } from '../events';
import type {
  SessionPlayerLeftPayload,
  SessionLobbyDestroyedPayload,
  EstimationVoteCastPayload,
  EstimationFullConsensusReachedPayload,
  MinionState,
} from '../events';
import { TeamType, AvatarClass, AVATAR_CLASSES } from '../../shared/gameEvents';
import { CLASS_ABILITY_CONFIGS, CRIT_DAMAGE_MULTIPLIER } from '../../shared/abilityTypes';
import {
  CombatNotActiveError,
  PlayerNotInCombatError,
  RevivalNotAllowedError,
  NotHealerClassError,
  PlayerSilencedError,
} from '../errors/CombatErrors';
import { BossAI, getBossTypeFromSprite, getBossBehavior } from './boss-ai';
import { applyDrain, landsInWindow, phaseOutAt, pickDebuffTargets, type PhaseOutState } from './boss-ai/mechanics';
import { computeBossMaxHp, expectedRoundMsFor } from './bossHp';
import { gameLogger } from '../logger';
import type { AttackPattern, BossType, BossPhaseNumber, ThreatEntry as BossAIThreatEntry } from './boss-ai';
import type { LandingEffect, PhaseOutConfig } from './boss-ai/types';

/** What boss mechanics need from outside CombatManager (Phase 59 D-23). */
export interface BossMechanicDeps {
  /** The boss is phased out for `remainingMs` more of a `durationMs` window. */
  setPhasedOut: (lobbyId: string, remainingMs: number, durationMs: number) => void;
  clearPhasedOut: (lobbyId: string) => void;
  /** Puts a pattern's landing effects on one player, unless they dodge. */
  applyLanding: (lobbyId: string, playerId: string, effects: readonly LandingEffect[]) => void;
  isSilenced: (lobbyId: string, playerId: string) => boolean;
  /** Percent taken off the player's own hits; 0 when not drained. */
  getDrainPercent: (lobbyId: string, playerId: string) => number;
  /** Ends every debuff a boss put on the lobby's players. */
  clearDebuffs: (lobbyId: string) => void;
}

/**
 * Dependencies required by CombatManager
 */
export interface CombatManagerDeps {
  eventBus: ScopedEventBus;
  getPlayerTeam?: (lobbyId: string, playerId: string) => TeamType | null;
  getPlayerClass?: (lobbyId: string, playerId: string) => AvatarClass | null;
  classMasteryManager?: {
    getMasteryMultiplier: (lobbyId: string, playerId: string, avatarClass: AvatarClass | null) => number;
    getUnlockedAbilities: (lobbyId: string, playerId: string, avatarClass: AvatarClass | null) => string[];
  };
  progressionManager?: {
    getPlayerLevel: (lobbyId: string, playerId: string) => number;
  };
  damageInterceptor?: (
    lobbyId: string,
    playerId: string,
    damage: number,
    applyFn: (lobbyId: string, playerId: string, damage: number) => void
  ) => void;
  /** Injected random source for fight-path rolls (D-17). Defaults to Math.random; the simulator passes a seeded one. */
  rng?: () => number;
  /** D-01: crit chance percent (0-100) for this player right now (Eagle Eye). Default 0 -> never crit. */
  getCritChance?: (lobbyId: string, playerId: string) => number;
  /** D-06: percent added to the boss attack interval right now (Aura of Dread). Default 0. */
  getAttackSlowPercent?: (lobbyId: string) => number;
  /** Phase 60 D-01: percent added to players' hits while the boss is exposed. Default 0. */
  getExposedPercent?: (lobbyId: string) => number;
  /** Required by any boss with a phaseOut or onLand entry. */
  mechanics?: BossMechanicDeps;
}

// =============================================================================
// State Types
// =============================================================================

/**
 * Player combat state enum
 */
type PlayerCombatState = 'fighting' | 'downed' | 'ghost';

/**
 * Threat table entry for boss targeting
 * Using BossAI ThreatEntry type for consistency
 */
type ThreatEntry = BossAIThreatEntry;

/**
 * Player combat state tracking
 */
export interface PlayerCombat {
  playerId: string;
  hp: number;
  maxHp: number;
  isDowned: boolean;
  downedAt?: number;
  downTimerHandle?: NodeJS.Timeout;
  hasBeenRevived: boolean;
  combatState: PlayerCombatState;
  position?: { x: number; y: number };
}

/**
 * Boss combat state tracking
 */
interface BossCombat {
  bossId: string;
  bossName: string;
  bossType: BossType;        // NEW: the boss type identifier
  hp: number;
  maxHp: number;
  isEnraged: boolean;        // KEEP for backward compat, but phase tracked by BossAI
  currentPhase: BossPhaseNumber;  // NEW: current HP phase (1, 2, 3)
  attackTimerHandle?: NodeJS.Timeout;
  /** Warned attacks still in the air; phase 3 can have more than one. */
  landingTimers: Set<NodeJS.Timeout>;
  lastAttackAt: number;
  threatTable: Map<string, ThreatEntry>;
  /** Set once by markBossDefeated so combat:boss_defeated is emitted exactly once per boss. */
  defeatEmitted?: boolean;
}

/**
 * Revival session for channel-based revival tracking
 */
interface RevivalSession {
  reviverId: string;
  targetId: string;
  lobbyId: string;
  startedAt: number;
  channelDurationMs: number;
  intervalHandle: NodeJS.Timeout;
  /** Last emitted progress bucket (Math.floor(elapsed / PROGRESS_EMIT_INTERVAL_MS)); -1 means no emit yet. Phase 45-04. */
  lastProgressBucket: number;
}

/**
 * Lobby combat state
 */
export interface LobbyCombatState {
  lobbyId: string;
  boss?: BossCombat;
  players: Map<string, PlayerCombat>;
  minions: Map<string, MinionState>;
  minionAttackIntervalHandle?: NodeJS.Timeout;
  battleModifier: number;
  /** When the first vote put a player into battle (boss attack and modifier loops start then). */
  battleStartTime?: number;
  /** When the clock that boss mechanics are timed from started. */
  mechanicsStartTime?: number;
  /** While the boss is being introduced it does nothing and nobody is hurt until this time (D-15). */
  holdUntil?: number;
  /** The one timer that announces a phasing boss's warning, window and return. */
  phaseOutTimerHandle?: NodeJS.Timeout;
  /** The last phase-out state announced. */
  phaseOutAnnounced?: PhaseOutState;
  /** Set when the team attack cuts a window short: the boss stays solid until then. */
  phaseOutEndedUntil?: number;
  /** When combat was initialized for this ticket, i.e. when the voting round began. */
  roundStartTime: number;
  modifierIntervalHandle?: NodeJS.Timeout;
  ticketIndex: number;
  countdownActive: boolean;
  countdownStartedAt?: number;
  countdownIntervalHandle?: NodeJS.Timeout;
  /** The team attack between the countdown's end and its hit. */
  teamAttackHandle?: NodeJS.Timeout;
  /** D-21: set by stopAttackLoops; blocks loop re-arming and in-flight boss/minion damage for this combat state. */
  loopsStopped?: boolean;
  /** D-10: boss HP healed by minions and spectator click-heals this ticket (capped at 10% of max HP). */
  healedThisRound: number;
  /** D-11: damage minions have dealt to players in the current minion interval (lobby-wide cap). */
  minionDamageThisInterval: number;
}

// =============================================================================
// CombatManager Class
// =============================================================================

/**
 * CombatManager manages combat encounters and battle mechanics
 */
export class CombatManager {
  // State Maps
  private combatStates = new Map<string, LobbyCombatState>();
  private revivalSessions = new Map<string, RevivalSession>();
  private bossAIs = new Map<string, BossAI>();

  // HP and damage tuning
  private readonly PLAYER_MAX_HP = 100;
  private readonly HEAL_AMOUNT = 25;    // Click-to-heal amount

  // Timing
  private readonly BATTLE_ENTRY_TRANSITION_MS = 1500;
  private readonly DOWN_TIMER_MS = 10000;           // 10 seconds
  private readonly REVIVAL_CHANNEL_DURATION_MS = 2500;
  private readonly REVIVAL_HP_SHARE = 0.5;
  /** Phase 45-04: throttle combat:revival_progress to every 500ms (5 emits per channel). */
  private readonly REVIVAL_PROGRESS_EMIT_INTERVAL_MS = 500;
  private readonly REVIVAL_DISTANCE_THRESHOLD = 10;
  private readonly MODIFIER_INTERVAL_MS = 10000;
  private readonly MODIFIER_INCREMENT = 0.1;

  // Boss attack timing
  private readonly BOSS_ATTACK_BASE_INTERVAL_MS = 5000;
  private readonly BOSS_ATTACK_ENRAGED_INTERVAL_MS = 3000;
  private readonly BOSS_ATTACK_VARIANCE = 0.3;      // ±30%
  private readonly BOSS_INITIAL_ATTACK_DELAY_MS = 3000;

  // Level-based difficulty scaling
  private readonly LEVEL_DAMAGE_SCALING = 0.05;   // +5% damage per average level
  private readonly PHASE_3_ATTACK_INTERVAL_MS = 2000; // Faster attacks in phase 3 (enrage)

  // Healer classes that can revive — derived from AVATAR_CLASSES registry (role === 'healer')
  private readonly HEALER_CLASSES: AvatarClass[] = (
    Object.entries(AVATAR_CLASSES) as [AvatarClass, typeof AVATAR_CLASSES[AvatarClass]][]
  ).filter(([, def]) => def.role === 'healer').map(([cls]) => cls);

  // Countdown constants
  private readonly COUNTDOWN_DURATION_SECONDS = 10;
  private readonly MAX_MULTIPLIER = 3.0;
  private readonly MIN_MULTIPLIER = 1.5;

  // Minion constants
  private readonly MINION_BASE_HP = 50;
  private readonly MINION_HP_SCALE_PER_VOTER = 10;
  private readonly MINION_ATTACK_DAMAGE = 15;
  private readonly MINION_BOSS_HEAL = 25;
  private readonly MINION_ATTACK_INTERVAL_MS = 4000;
  /** D-10: spectator-sourced boss healing per round, as a fraction of boss max HP. */
  private readonly MINION_HEAL_CAP_FRACTION = 0.10;
  /** D-11: lower clamp of the voters-per-spectator damage ratio. */
  private readonly MINION_DAMAGE_RATIO_MIN = 0.4;
  private readonly MINION_RESPAWN_MIN_MS = 15000;
  private readonly MINION_RESPAWN_MAX_MS = 30000;

  // Dependencies
  private readonly eventBus: ScopedEventBus;
  private readonly getPlayerTeam?: (lobbyId: string, playerId: string) => TeamType | null;
  private readonly getPlayerClass?: (lobbyId: string, playerId: string) => AvatarClass | null;
  private readonly classMasteryManager: CombatManagerDeps['classMasteryManager'];
  private readonly progressionManager: CombatManagerDeps['progressionManager'];
  private readonly damageInterceptor: NonNullable<CombatManagerDeps['damageInterceptor']>;
  private readonly rng: () => number;
  private readonly getCritChance?: (lobbyId: string, playerId: string) => number;
  private readonly getAttackSlowPercent?: (lobbyId: string) => number;
  private readonly getExposedPercent?: (lobbyId: string) => number;
  private readonly mechanics?: BossMechanicDeps;

  constructor(deps: CombatManagerDeps) {
    this.eventBus = deps.eventBus;
    this.rng = deps.rng ?? (() => Math.random());
    this.getCritChance = deps.getCritChance;
    this.getAttackSlowPercent = deps.getAttackSlowPercent;
    this.getExposedPercent = deps.getExposedPercent;
    this.mechanics = deps.mechanics;
    this.getPlayerTeam = deps.getPlayerTeam;
    this.getPlayerClass = deps.getPlayerClass;
    this.classMasteryManager = deps.classMasteryManager;
    this.progressionManager = deps.progressionManager;
    this.damageInterceptor = deps.damageInterceptor ??
      ((lobbyId, playerId, damage, applyFn) => { applyFn(lobbyId, playerId, damage); });

    // Subscribe to cross-domain events
    this.eventBus.on('estimation:vote_cast', this.handleVoteCast.bind(this));
    this.eventBus.on('session:player_left', this.handlePlayerLeft.bind(this));
    this.eventBus.on('session:player_joined', ({ lobbyId, playerId, team }) => {
      if (team !== 'spectators') this.addPlayerToFight(lobbyId, playerId);
    });
    this.eventBus.on('session:team_changed', ({ lobbyId, playerId, oldTeam, newTeam }) => {
      if (oldTeam !== 'spectators' || newTeam === 'spectators') return;
      this.handleSpectatorSwitchToVoter(lobbyId, playerId);
      this.addPlayerToFight(lobbyId, playerId);
    });
    this.eventBus.on('session:lobby_destroyed', this.handleLobbyDestroyed.bind(this));
    this.eventBus.on(
      'estimation:full_consensus_reached',
      this.handleFullConsensus.bind(this)
    );
  }

  // =============================================================================
  // Countdown Methods
  // =============================================================================

  /**
   * Calculate damage multiplier based on remaining countdown time
   * Linear interpolation from MAX_MULTIPLIER at 10s to MIN_MULTIPLIER at 0s
   */
  private calculateCountdownMultiplier(remainingSeconds: number): number {
    const t = remainingSeconds / this.COUNTDOWN_DURATION_SECONDS;
    return this.MIN_MULTIPLIER + (this.MAX_MULTIPLIER - this.MIN_MULTIPLIER) * t;
  }

  /**
   * Start the countdown timer when all players have voted
   */
  public startCountdown(lobbyId: string): void {
    const combatState = this.combatStates.get(lobbyId);
    if (!combatState || combatState.countdownActive) return;

    combatState.countdownActive = true;
    combatState.countdownStartedAt = Date.now();

    this.eventBus.emit('combat:countdown_started', {
      lobbyId,
      durationSeconds: this.COUNTDOWN_DURATION_SECONDS,
      startedAt: combatState.countdownStartedAt,
    });

    // Start tick interval (every 1 second)
    combatState.countdownIntervalHandle = setInterval(() => {
      this.tickCountdown(lobbyId);
    }, 1000);
  }

  /**
   * Process countdown tick - emit remaining time and multiplier
   */
  private tickCountdown(lobbyId: string): void {
    const combatState = this.combatStates.get(lobbyId);
    if (!combatState || !combatState.countdownActive) return;

    const elapsed = Math.floor(
      (Date.now() - combatState.countdownStartedAt!) / 1000
    );
    const remaining = this.COUNTDOWN_DURATION_SECONDS - elapsed;
    const multiplier = this.calculateCountdownMultiplier(remaining);

    if (remaining <= 0) {
      // Countdown complete
      this.completeCountdown(lobbyId, multiplier);
    } else {
      this.eventBus.emit('combat:countdown_tick', {
        lobbyId,
        remainingSeconds: remaining,
        multiplier,
      });
    }
  }

  /**
   * Complete the countdown - clear interval and emit complete event
   */
  private completeCountdown(lobbyId: string, finalMultiplier: number): void {
    const combatState = this.combatStates.get(lobbyId);
    if (!combatState) return;

    // Clear interval
    if (combatState.countdownIntervalHandle) {
      clearInterval(combatState.countdownIntervalHandle);
      combatState.countdownIntervalHandle = undefined;
    }

    combatState.countdownActive = false;

    this.eventBus.emit('combat:countdown_complete', {
      lobbyId,
      finalMultiplier,
    });

    // Apply team attack damage after brief delay for animation
    combatState.teamAttackHandle = setTimeout(() => {
      combatState.teamAttackHandle = undefined;
      this.applyTeamAttack(lobbyId, finalMultiplier);
    }, 500);
  }

  /**
   * Drop a running countdown and its pending hit, without an event. Not part of
   * stopAttackLoops: that also runs at the reveal, which the countdown outlives.
   */
  cancelTeamAttack(lobbyId: string): void {
    const combatState = this.combatStates.get(lobbyId);
    if (!combatState) return;
    clearInterval(combatState.countdownIntervalHandle);
    clearTimeout(combatState.teamAttackHandle);
    combatState.countdownIntervalHandle = undefined;
    combatState.teamAttackHandle = undefined;
    combatState.countdownActive = false;
  }

  /**
   * Handle full consensus event - triggers countdown
   */
  private handleFullConsensus(payload: EstimationFullConsensusReachedPayload): void {
    const { lobbyId } = payload;
    this.startCountdown(lobbyId);
  }

  // =============================================================================
  // Cross-Domain Event Handlers
  // =============================================================================

  /**
   * Handle vote cast event - triggers battle entry
   */
  private handleVoteCast(payload: EstimationVoteCastPayload): void {
    const { lobbyId, playerId } = payload;

    // Get combat state for lobby
    const combatState = this.combatStates.get(lobbyId);
    if (!combatState || !combatState.boss) {
      return; // Combat not initialized yet
    }

    // Check if player is in combat state
    const playerState = combatState.players.get(playerId);
    if (!playerState) {
      return; // Player not in combat
    }

    // Emit player entered battle event
    this.eventBus.emit('combat:player_entered_battle', {
      lobbyId,
      playerId,
      transitionDurationMs: this.BATTLE_ENTRY_TRANSITION_MS,
    });

    // If this is the first player entry, start combat loops
    if (combatState.battleStartTime === undefined) {
      combatState.battleStartTime = Date.now();
      // A vote during the boss introduction: the boss's own clocks wait for it to end.
      combatState.mechanicsStartTime = combatState.battleStartTime + this.remainingHoldMs(combatState);
      this.runPhaseOutCycle(lobbyId, combatState);

      // Start boss attack loop
      this.startBossAttackLoop(lobbyId);

      // Start modifier loop
      this.startModifierLoop(lobbyId);

      // Emit battle started event
      this.eventBus.emit('combat:battle_started', {
        lobbyId,
        bossId: combatState.boss.bossId,
      });
    }
  }

  /** A player entering the fight, at full HP. */
  private newFighter(playerId: string): PlayerCombat {
    return {
      playerId,
      hp: this.PLAYER_MAX_HP,
      maxHp: this.PLAYER_MAX_HP,
      isDowned: false,
      hasBeenRevived: false,
      combatState: 'fighting',
    };
  }

  /**
   * Adds someone who joined the lobby, or left the spectators, after the ticket's fight
   * began. Boss HP stays as it was set at the start of the ticket. A player who already
   * has a combat state keeps it, so switching teams back and forth never heals or revives.
   * Once voting is over (loops stopped, boss alive) they wait for the next ticket, so they
   * add nothing to a team attack on a round they took no part in.
   */
  private addPlayerToFight(lobbyId: string, playerId: string): void {
    const combatState = this.combatStates.get(lobbyId);
    if (!combatState?.boss || combatState.players.has(playerId)) return;
    if (combatState.loopsStopped && combatState.boss.hp > 0) return;

    const hadTarget = [...combatState.players.values()].some(p => p.combatState === 'fighting');
    const fighter = this.newFighter(playerId);
    combatState.players.set(playerId, fighter);
    this.eventBus.emit('combat:player_joined_fight', {
      lobbyId,
      playerId,
      hp: fighter.hp,
      maxHp: fighter.maxHp,
    });

    // The boss attack loop ends itself when nobody is left to hit, so start it again.
    if (!hadTarget && combatState.battleStartTime !== undefined) {
      clearTimeout(combatState.boss.attackTimerHandle);
      this.startBossAttackLoop(lobbyId);
    }
  }

  /**
   * Handle player left event - cleanup player from combat
   */
  private handlePlayerLeft(payload: SessionPlayerLeftPayload): void {
    const { lobbyId, playerId } = payload;

    // Get combat state
    const combatState = this.combatStates.get(lobbyId);
    if (!combatState) {
      return; // No combat for this lobby
    }

    // Cancel any revival sessions involving this player
    for (const [sessionKey, session] of this.revivalSessions) {
      if (session.reviverId === playerId || session.targetId === playerId) {
        this.cancelRevivalSession(sessionKey, 'player_left');
      }
    }

    // Remove player from combat state
    const playerState = combatState.players.get(playerId);
    if (playerState) {
      // Clear down timer if active
      if (playerState.downTimerHandle) {
        clearTimeout(playerState.downTimerHandle);
        playerState.downTimerHandle = undefined;
      }

      // Remove from threat table
      if (combatState.boss) {
        const bossAI = this.bossAIs.get(lobbyId);
        if (bossAI) {
          bossAI.cleanupPlayer(combatState.boss.threatTable, playerId);
        }
      }

      // Remove from players map
      combatState.players.delete(playerId);
    }
  }

  /**
   * Handle lobby destroyed event - cleanup all combat state
   */
  private handleLobbyDestroyed(payload: SessionLobbyDestroyedPayload): void {
    const { lobbyId } = payload;
    this.cleanupLobby(lobbyId);
  }

  // =============================================================================
  // Public Methods (stubs for now)
  // =============================================================================

  /**
   * Initialize combat state for a lobby
   */
  initializeCombat(lobbyId: string, players: Array<{id: string; team: TeamType}>, ticketIndex: number = 0, bossSprite?: string, opts?: { expectedRoundMs?: number; holdMs?: number }): void {
    // Filter out spectators for HP calculation
    const activePlayers = players.filter(p => p.team !== 'spectators');
    const activePlayerCount = activePlayers.length;

    // Determine boss type from sprite or use default
    let bossType: BossType = 'bug-hydra'; // Default
    if (bossSprite) {
      const typeFromSprite = getBossTypeFromSprite(bossSprite);
      if (typeFromSprite) {
        bossType = typeFromSprite;
      }
    }

    const behavior = getBossBehavior(bossType);
    if (!this.mechanics && (behavior.phaseOut || behavior.patterns.some(p => p.onLand))) {
      throw new Error(`Boss ${bossType} has a mechanic, but CombatManager has no mechanics dependency`);
    }

    // Create BossAI instance
    const bossAI = new BossAI(bossType, this.rng);
    this.bossAIs.set(lobbyId, bossAI);

    // D-09: boss HP scales with voters and the expected voting time (no ticket/level scaling)
    const bossMaxHp = computeBossMaxHp({
      classes: activePlayers.map(p => this.getPlayerClass?.(lobbyId, p.id) ?? null),
      expectedRoundMs: opts?.expectedRoundMs ?? expectedRoundMsFor(undefined),
      bossHpMultiplier: getBossBehavior(bossType).hpMultiplier,
      exposers: activePlayers.filter(p => this.canExposeBoss(lobbyId, p.id)).length,
    });

    // Create boss combat state
    const bossId = `boss-${lobbyId}-${Date.now()}`;
    const boss: BossCombat = {
      bossId,
      bossName: 'Boss',
      bossType,
      hp: bossMaxHp,
      maxHp: bossMaxHp,
      isEnraged: false,
      currentPhase: 1,
      landingTimers: new Set(),
      lastAttackAt: 0,
      threatTable: new Map(),
    };

    // Create player combat states (excluding spectators)
    const playerStates = new Map<string, PlayerCombat>();
    for (const player of activePlayers) {
      playerStates.set(player.id, this.newFighter(player.id));
    }

    // Initialize minions for spectators
    const spectators = players.filter(p => p.team === 'spectators');
    const voterCount = activePlayers.length;
    const minionMaxHp = this.MINION_BASE_HP + (voterCount * this.MINION_HP_SCALE_PER_VOTER);

    const minionStates = new Map<string, MinionState>();
    for (const spectator of spectators) {
      const minionState: MinionState = {
        playerId: spectator.id,
        hp: minionMaxHp,
        maxHp: minionMaxHp,
        isAlive: true,
      };
      minionStates.set(spectator.id, minionState);

      // Emit spawn event for each minion
      this.eventBus.emit('combat:minion_spawned', {
        lobbyId,
        playerId: spectator.id,
        avatar: 'warrior', // Would get from session in full implementation
        hp: minionMaxHp,
        maxHp: minionMaxHp,
      });
    }

    // Create lobby combat state
    const combatState: LobbyCombatState = {
      lobbyId,
      boss,
      players: playerStates,
      minions: minionStates,
      battleModifier: 1.0,
      roundStartTime: Date.now(),
      ...(opts?.holdMs ? { holdUntil: Date.now() + opts.holdMs } : {}),
      ticketIndex,
      countdownActive: false,
      healedThisRound: 0,
      minionDamageThisInterval: 0,
    };

    this.combatStates.set(lobbyId, combatState);

    // Emit battle initialized event
    this.eventBus.emit('combat:battle_initialized', {
      lobbyId,
      bossId,
      bossMaxHp,
    });

    // Start minion attack loop if there are spectators
    if (spectators.length > 0) {
      this.startMinionAttackLoop(lobbyId);
    }
  }

  /**
   * Spectator "attack": heals the boss instead of damaging it (v6.0 audit INT-3).
   * The heal used to touch only lobby.boss.currentHealth, so the next real hit,
   * computed from CombatManager's boss.hp, overwrote it. This is now the single
   * HP write and the single combat:boss_healed emit for spectator heals.
   * Clamped to maxHp; a heal of 0 (boss already full) emits nothing.
   */
  applySpectatorHealToBoss(lobbyId: string, amount: number): { healAmount: number; newHp: number } {
    const combatState = this.combatStates.get(lobbyId);
    if (!combatState || !combatState.boss) {
      throw new CombatNotActiveError(lobbyId);
    }

    const boss = combatState.boss;
    if (boss.hp <= 0) {
      return { healAmount: 0, newHp: boss.hp };
    }

    const healAmount = Math.max(
      0,
      Math.min(Math.floor(amount), boss.maxHp - boss.hp, this.remainingHealAllowance(combatState)),
    );
    if (healAmount > 0) {
      boss.hp += healAmount;
      combatState.healedThisRound += healAmount;
      this.eventBus.emit('combat:boss_healed', {
        lobbyId,
        healAmount,
        bossHealth: boss.hp,
      });
    }

    return { healAmount, newHp: boss.hp };
  }

  /**
   * Basic attack on boss (from attack_boss socket event via gameState.attackBoss delegate).
   * Single authoritative HP drain for basic attacks — replaces gameState.attackBoss HP write.
   * The combat:boss_damaged emit below is the ONLY combat:boss_damaged for basic attacks;
   * do NOT duplicate it elsewhere (the websocket.ts manual emit was removed — MAINT-05).
   * Also calls checkPhaseTransition so phase-2/enrage triggers correctly on basic attacks.
   * Previously named playerAttackBoss (MAINT-05).
   */
  applyBasicDamageToBoss(lobbyId: string, playerId: string): { damage: number; newHp: number; missed?: boolean } {
    // Get combat state
    const combatState = this.combatStates.get(lobbyId);
    if (!combatState || !combatState.boss) {
      throw new CombatNotActiveError(lobbyId);
    }

    // A boss already killed (e.g. by an ability) takes no more damage and is not defeated again.
    // Callers read newHp 0 to sync their projection.
    if (combatState.boss.hp <= 0) {
      return { damage: 0, newHp: 0 };
    }

    // Check player is in combat and fighting
    const playerState = combatState.players.get(playerId);
    if (!playerState || playerState.combatState !== 'fighting') {
      throw new PlayerNotInCombatError(playerId, playerState?.combatState);
    }

    if (this.missIfPhasedOut(lobbyId, playerId)) {
      return { damage: 0, newHp: combatState.boss.hp, missed: true };
    }

    // Get player class and mastery multiplier
    const playerClass = this.getPlayerClass?.(lobbyId, playerId) ?? null;
    const masteryMultiplier = this.classMasteryManager?.getMasteryMultiplier(lobbyId, playerId, playerClass) ?? 1.0;
    const baseDamage = this.getClassBaseDamage(playerClass, masteryMultiplier);
    const rawDamage = this.drained(lobbyId, playerId, Math.floor(baseDamage * combatState.battleModifier));
    // Phase 54 D-01/D-02: crit multiplies the base hit before the event is emitted
    const isCrit = this.rollCrit(lobbyId, playerId);
    const damage = this.exposed(lobbyId, isCrit ? rawDamage * CRIT_DAMAGE_MULTIPLIER : rawDamage);

    // Reduce boss HP
    const boss = combatState.boss;
    boss.hp = Math.max(0, boss.hp - damage);

    // Emit boss damaged event — canonical single emit for basic attacks (MAINT-05)
    this.eventBus.emit('combat:boss_damaged', {
      lobbyId,
      playerId,
      damage,
      bossHealth: boss.hp,
      ...(isCrit ? { isCrit: true } : {}),
    });

    // Check for HP phase transition and record threat via BossAI
    const bossAI = this.bossAIs.get(lobbyId);
    if (bossAI) {
      // Record threat via BossAI
      bossAI.recordThreat(boss.threatTable, playerId, 'damage', damage);

      // Check for phase transition
      const phaseResult = bossAI.checkPhaseTransition(boss.hp, boss.maxHp);
      if (phaseResult.transitioned) {
        boss.currentPhase = phaseResult.newPhase;

        // Still set isEnraged for backward compat at phase 2+
        if (phaseResult.newPhase >= 2) {
          boss.isEnraged = true;
        }

        this.eventBus.emit('combat:boss_phase_transition', {
          lobbyId,
          newPhase: phaseResult.newPhase,
          previousPhase: phaseResult.newPhase - 1,
          message: phaseResult.message ?? 'The boss grows more powerful!',
          bossType: boss.bossType,
        });

        // Also emit enraged for backward compat
        if (phaseResult.newPhase === 2) {
          this.eventBus.emit('combat:boss_enraged', {
            lobbyId,
            message: phaseResult.message ?? 'The boss has become enraged!',
          });
        }
      }
    }

    // Check for boss defeat (one-shot: a damage-boost bonus hit may already have announced it)
    this.markBossDefeated(lobbyId, combatState);

    return { damage, newHp: boss.hp };
  }

  /**
   * Get base damage for a class
   * @param avatarClass The player's class
   * @param masteryMultiplier Mastery damage multiplier (1.0 Novice, 1.1 Expert, 1.2 Master)
   */
  private getClassBaseDamage(avatarClass: AvatarClass | null | undefined, masteryMultiplier: number = 1.0): number {
    // Registry-driven lookup — single source of truth in AVATAR_CLASSES.
    // Falls back to 20 (standard DPS) for null/undefined/unknown class, matching the old switch default.
    const baseDamage = avatarClass != null ? (AVATAR_CLASSES[avatarClass]?.baseDamage ?? 20) : 20;
    return Math.floor(baseDamage * masteryMultiplier);
  }

  /**
   * Apply team attack damage when countdown completes
   * Calculates combined player damage multiplied by countdown multiplier
   */
  private applyTeamAttack(lobbyId: string, multiplier: number): void {
    const combatState = this.combatStates.get(lobbyId);
    if (!combatState || !combatState.boss) return;

    // Calculate base team damage (sum of all fighting player base damages with mastery multipliers)
    let baseDamage = 0;
    for (const player of combatState.players.values()) {
      if (player.combatState === 'fighting') {
        const playerClass = this.getPlayerClass?.(lobbyId, player.playerId) ?? null;
        const masteryMultiplier = this.classMasteryManager?.getMasteryMultiplier(lobbyId, player.playerId, playerClass) ?? 1.0;
        baseDamage += this.getClassBaseDamage(playerClass, masteryMultiplier);
      }
    }

    // D-05: the team attack always lands, and brings a phased-out boss back.
    this.endPhaseOutWindow(lobbyId, combatState);

    // Apply multiplier and battle modifier
    const totalDamage = Math.floor(baseDamage * multiplier * combatState.battleModifier);

    // A boss already dead takes no team-attack damage, but the battle still completes below.
    if (combatState.boss.hp > 0) {
      // Apply damage to boss
      combatState.boss.hp = Math.max(0, combatState.boss.hp - totalDamage);

      // Emit team attack event
      this.eventBus.emit('combat:team_attack', {
        lobbyId,
        damage: totalDamage,
        multiplier,
        targetBossId: combatState.boss.bossId,
        newBossHp: combatState.boss.hp,
      });

      // Check for boss defeat
      this.markBossDefeated(lobbyId, combatState);
    }

    // Battle complete - emit event to transition to discussion phase
    this.handleBattleComplete(lobbyId);
  }

  /**
   * The single place combat:boss_defeated is emitted. One-shot per boss: a damage-boost
   * bonus hit runs inside the original hit's combat:boss_damaged emit, so both the nested
   * and the outer damage path reach their defeat check (review CR-01). Also stops the boss
   * attack loops so an already-telegraphed hit cannot land after the kill (WR-01).
   */
  private markBossDefeated(lobbyId: string, combatState: LobbyCombatState): void {
    const boss = combatState.boss;
    if (!boss || boss.hp > 0 || boss.defeatEmitted) return;
    boss.defeatEmitted = true;
    if (this.combatStates.get(lobbyId) === combatState) {
      this.stopAttackLoops(lobbyId);
    }
    this.eventBus.emit('combat:boss_defeated', {
      lobbyId,
      bossId: boss.bossId,
    });
  }

  /**
   * Stop boss attack, modifier, minion and phase-out loops for the lobby's current combat
   * state (D-21). Leaves the countdown, boss HP, players, down timers and revival sessions
   * untouched. The only events it can emit end a live phase-out or a player's boss debuff.
   * Idempotent.
   */
  stopAttackLoops(lobbyId: string): void {
    const combatState = this.combatStates.get(lobbyId);
    if (!combatState) return;

    if (combatState.boss?.attackTimerHandle) {
      clearTimeout(combatState.boss.attackTimerHandle);
      combatState.boss.attackTimerHandle = undefined;
    }
    if (combatState.boss) {
      this.clearLandingTimers(combatState.boss);
    }
    if (combatState.modifierIntervalHandle) {
      clearTimeout(combatState.modifierIntervalHandle);
      combatState.modifierIntervalHandle = undefined;
    }
    if (combatState.minionAttackIntervalHandle) {
      clearTimeout(combatState.minionAttackIntervalHandle);
      combatState.minionAttackIntervalHandle = undefined;
    }
    this.stopPhaseOutCycle(lobbyId, combatState);
    // A boss's debuffs end with its fight. Player buffs and shields are not touched.
    this.mechanics?.clearDebuffs(lobbyId);
    if (!combatState.loopsStopped && combatState.boss) {
      const boss = combatState.boss;
      const spectators = combatState.minions.size;
      gameLogger.info({
        lobbyId,
        bossType: boss.bossType,
        bossHpFraction: boss.maxHp > 0 ? Math.round((boss.hp / boss.maxHp) * 1000) / 1000 : 0,
        voters: combatState.players.size,
        spectators,
        // Round length (from round start) and time since the first vote, when the boss
        // starts attacking. elapsedMs used to hold only the latter, which read 850 ms for a
        // 138 s round in which nobody voted until the end (walkthrough Stop 4).
        roundMs: Date.now() - combatState.roundStartTime,
        sinceFirstVoteMs: combatState.battleStartTime !== undefined ? Date.now() - combatState.battleStartTime : 0,
      }, 'battle ended: boss hp fraction');
    }
    combatState.loopsStopped = true;
  }

  /**
   * Handle battle completion - clear timers and emit event for discussion phase
   */
  private handleBattleComplete(lobbyId: string): void {
    const combatState = this.combatStates.get(lobbyId);
    if (!combatState) return;

    this.stopAttackLoops(lobbyId);

    // Ends the countdown. Nothing in estimation acts on it: gameState drives
    // discussion (see battleCompleteNoDiscussion.test.ts).
    this.eventBus.emit('combat:battle_complete', { lobbyId });
  }

  /**
   * Start boss attack loop (recursive setTimeout)
   */
  startBossAttackLoop(lobbyId: string): void {
    const combatState = this.combatStates.get(lobbyId);
    if (!combatState || !combatState.boss || combatState.loopsStopped) {
      return; // Combat not active or loops stopped
    }

    // Schedule first attack after grace period, counted from the end of any boss introduction
    const attackHandle = setTimeout(() => {
      this.performBossAttack(lobbyId);
    }, this.remainingHoldMs(combatState) + this.BOSS_INITIAL_ATTACK_DELAY_MS);

    combatState.boss.attackTimerHandle = attackHandle;
  }

  /**
   * Start battle modifier loop - increments every 10 seconds
   */
  startModifierLoop(lobbyId: string): void {
    const combatState = this.combatStates.get(lobbyId);
    if (!combatState || combatState.loopsStopped) {
      return; // Combat not active or loops stopped
    }

    // Increment modifier and emit event
    const incrementModifier = () => {
      const state = this.combatStates.get(lobbyId);
      if (!state || state.loopsStopped || !state.boss || state.boss.hp <= 0) {
        return; // Combat ended or boss defeated
      }

      // Increment modifier
      state.battleModifier += this.MODIFIER_INCREMENT;

      // Emit modifier updated event
      this.eventBus.emit('combat:modifier_updated', {
        lobbyId,
        modifier: state.battleModifier,
      });

      // Schedule next increment
      state.modifierIntervalHandle = setTimeout(incrementModifier, this.MODIFIER_INTERVAL_MS) as NodeJS.Timeout;
    };

    // Start first increment after interval
    combatState.modifierIntervalHandle = setTimeout(incrementModifier, this.MODIFIER_INTERVAL_MS) as NodeJS.Timeout;
  }

  /**
   * Start minion attack loop - minions perform actions every 4 seconds
   */
  private startMinionAttackLoop(lobbyId: string): void {
    const combatState = this.combatStates.get(lobbyId);
    if (!combatState || combatState.loopsStopped) return;

    const performMinionActions = () => {
      const state = this.combatStates.get(lobbyId);
      if (!state || state.loopsStopped || !state.boss || state.boss.hp <= 0) return;

      // D-11: the lobby-wide damage cap applies per interval
      state.minionDamageThisInterval = 0;

      // Get alive minions
      const aliveMinions = Array.from(state.minions.values()).filter(m => m.isAlive);
      if (aliveMinions.length === 0) {
        // No minions alive, reschedule check
        state.minionAttackIntervalHandle = setTimeout(
          performMinionActions,
          this.MINION_ATTACK_INTERVAL_MS
        );
        return;
      }

      // Each alive minion performs an action
      for (const minion of aliveMinions) {
        this.performMinionAction(lobbyId, minion.playerId);
      }

      // Schedule next round
      state.minionAttackIntervalHandle = setTimeout(
        performMinionActions,
        this.MINION_ATTACK_INTERVAL_MS
      );
    };

    // Start after initial delay, counted from the end of any boss introduction
    combatState.minionAttackIntervalHandle = setTimeout(
      performMinionActions,
      this.remainingHoldMs(combatState) + this.MINION_ATTACK_INTERVAL_MS
    );
  }

  /** D-10: boss HP spectators may still heal this round (>= 0). */
  private remainingHealAllowance(state: LobbyCombatState): number {
    if (!state.boss) return 0;
    const cap = Math.floor(state.boss.maxHp * this.MINION_HEAL_CAP_FRACTION);
    return Math.max(0, cap - state.healedThisRound);
  }

  /** D-11: per-hit minion damage, weaker when spectators outnumber voters. */
  private minionHitDamage(state: LobbyCombatState): number {
    const voters = state.players.size;
    const spectators = Math.max(1, state.minions.size);
    const ratio = Math.min(1, Math.max(this.MINION_DAMAGE_RATIO_MIN, voters / (2 * spectators)));
    return Math.max(1, Math.round(this.MINION_ATTACK_DAMAGE * ratio));
  }

  /** D-11: lobby-wide minion damage allowed per interval. */
  private minionDamageCapPerInterval(state: LobbyCombatState): number {
    return Math.max(this.MINION_ATTACK_DAMAGE, 2 * state.players.size);
  }

  /**
   * Perform a single minion action (attack player, heal boss, or debuff)
   * Action weights: 50% attack, 30% heal boss, 20% debuff
   */
  private performMinionAction(lobbyId: string, minionPlayerId: string): void {
    const combatState = this.combatStates.get(lobbyId);
    if (!combatState || !combatState.boss) return;

    const minion = combatState.minions.get(minionPlayerId);
    if (!minion || !minion.isAlive) return;

    // Action weights: 50% attack, 30% heal boss, 20% debuff
    const roll = this.rng();

    if (roll < 0.5) {
      // Attack random fighting player
      const fightingPlayers = Array.from(combatState.players.values())
        .filter(p => p.combatState === 'fighting');
      if (fightingPlayers.length > 0) {
        const target = fightingPlayers[
          Math.floor(this.rng() * fightingPlayers.length)
        ];
        // D-04: silent, since nobody pressed anything. Checked after both rolls, so
        // the random stream is the same whether or not the hit goes through.
        if (this.isPhasedOut(lobbyId)) return;
        const dmg = this.minionHitDamage(combatState);
        if (combatState.minionDamageThisInterval + dmg <= this.minionDamageCapPerInterval(combatState)) {
          combatState.minionDamageThisInterval += dmg;
          this.applyDamageToPlayer(lobbyId, target.playerId, dmg);
          this.eventBus.emit('combat:minion_attack', {
            lobbyId,
            minionPlayerId,
            targetId: target.playerId,
            damage: dmg,
            attackType: 'attack',
          });
        }
      }
    } else if (roll < 0.8) {
      // Heal boss
      const healAmount = Math.min(
        this.MINION_BOSS_HEAL,
        combatState.boss.maxHp - combatState.boss.hp,
        this.remainingHealAllowance(combatState)
      );
      if (healAmount > 0) {
        combatState.boss.hp += healAmount;
        combatState.healedThisRound += healAmount;
        this.eventBus.emit('combat:minion_heal_boss', {
          lobbyId,
          minionPlayerId,
          healAmount,
          newBossHp: combatState.boss.hp,
        });
      }
    } else {
      // Debuff - emit event for visual effect, no mechanical damage
      const fightingPlayers = Array.from(combatState.players.values())
        .filter(p => p.combatState === 'fighting');
      if (fightingPlayers.length > 0) {
        const target = fightingPlayers[
          Math.floor(this.rng() * fightingPlayers.length)
        ];
        this.eventBus.emit('combat:minion_attack', {
          lobbyId,
          minionPlayerId,
          targetId: target.playerId,
          damage: 0,
          attackType: 'debuff',
        });
      }
    }
  }

  /**
   * Player attacks a minion
   * Returns damage dealt (0 if minion dead or not found)
   */
  public playerAttackMinion(lobbyId: string, playerId: string, minionPlayerId: string): number {
    const combatState = this.combatStates.get(lobbyId);
    if (!combatState || !combatState.boss) {
      throw new CombatNotActiveError(lobbyId);
    }

    // Check player is fighting
    const playerState = combatState.players.get(playerId);
    if (!playerState || playerState.combatState !== 'fighting') {
      throw new PlayerNotInCombatError(playerId, playerState?.combatState);
    }

    // Check minion exists and is alive
    const minion = combatState.minions.get(minionPlayerId);
    if (!minion || !minion.isAlive) {
      return 0;
    }

    // Calculate damage (use player's base damage with mastery multiplier)
    const playerClass = this.getPlayerClass?.(lobbyId, playerId) ?? null;
    const masteryMultiplier = this.classMasteryManager?.getMasteryMultiplier(lobbyId, playerId, playerClass) ?? 1.0;
    const baseDamage = this.getClassBaseDamage(playerClass, masteryMultiplier);
    const damage = this.drained(lobbyId, playerId, Math.floor(baseDamage * combatState.battleModifier));

    // Apply damage
    minion.hp = Math.max(0, minion.hp - damage);

    this.eventBus.emit('combat:minion_damaged', {
      lobbyId,
      playerId: minionPlayerId,
      damage,
      newHp: minion.hp,
      attackerId: playerId,
    });

    // Check if minion killed
    if (minion.hp <= 0) {
      this.killMinion(lobbyId, minionPlayerId, playerId);
    }

    return damage;
  }

  /**
   * Kill a minion and schedule respawn
   */
  private killMinion(lobbyId: string, minionPlayerId: string, killerId: string): void {
    const combatState = this.combatStates.get(lobbyId);
    if (!combatState) return;

    const minion = combatState.minions.get(minionPlayerId);
    if (!minion) return;

    const respawnDelay = this.MINION_RESPAWN_MIN_MS +
      this.rng() * (this.MINION_RESPAWN_MAX_MS - this.MINION_RESPAWN_MIN_MS);

    minion.isAlive = false;
    minion.hp = 0;
    minion.respawnAt = Date.now() + respawnDelay;

    this.eventBus.emit('combat:minion_killed', {
      lobbyId,
      playerId: minionPlayerId,
      killerId,
      respawnInSeconds: Math.floor(respawnDelay / 1000),
    });

    // Schedule respawn
    setTimeout(() => {
      this.respawnMinion(lobbyId, minionPlayerId);
    }, respawnDelay);
  }

  /**
   * Respawn a killed minion if still a spectator
   */
  private respawnMinion(lobbyId: string, minionPlayerId: string): void {
    const combatState = this.combatStates.get(lobbyId);
    if (!combatState || !combatState.boss || combatState.boss.hp <= 0) return;

    const minion = combatState.minions.get(minionPlayerId);
    if (!minion) return;

    // Check if player is still a spectator (they may have switched teams)
    const team = this.getPlayerTeam?.(lobbyId, minionPlayerId);
    if (team !== 'spectators') {
      // Player switched teams, don't respawn
      combatState.minions.delete(minionPlayerId);
      return;
    }

    // Respawn with full HP
    minion.hp = minion.maxHp;
    minion.isAlive = true;
    minion.respawnAt = undefined;

    this.eventBus.emit('combat:minion_spawned', {
      lobbyId,
      playerId: minionPlayerId,
      avatar: 'warrior', // Would get from session in full implementation
      hp: minion.hp,
      maxHp: minion.maxHp,
    });
  }

  /**
   * Perform a boss attack and schedule the next one
   */
  private performBossAttack(lobbyId: string): void {
    const combatState = this.combatStates.get(lobbyId);
    const bossAI = this.bossAIs.get(lobbyId);
    if (!combatState || combatState.loopsStopped || !combatState.boss || !bossAI) {
      return; // Combat ended, stopped or not initialized
    }

    const boss = combatState.boss;

    // Stop if boss is defeated
    if (boss.hp <= 0) {
      return;
    }

    // Build battle context
    const context = {
      bossHp: boss.hp,
      bossMaxHp: boss.maxHp,
      currentPhase: boss.currentPhase,
      playerCount: combatState.players.size,
      fightingPlayerCount: Array.from(combatState.players.values())
        .filter(p => p.combatState === 'fighting').length,
      timeSinceBattleStart: combatState.battleStartTime !== undefined
        ? Date.now() - combatState.battleStartTime : 0,
    };

    // Get alive fighting player IDs
    const alivePlayers = Array.from(combatState.players.values())
      .filter(p => p.combatState === 'fighting')
      .map(p => p.playerId);

    if (alivePlayers.length === 0) {
      return; // No targets available
    }

    // D-04: a phasing boss starts nothing during its warning or window.
    if (!this.canBossAttack(lobbyId)) {
      this.scheduleNextAttack(lobbyId);
      return;
    }

    // Select action from BossAI
    const action = bossAI.selectNextAction(context, boss.threatTable, alivePlayers);
    if (!action) {
      return; // No action selected
    }

    const { pattern, targetPlayerIds } = action;

    // Nor an attack that would arrive inside the window.
    const phasing = this.livePhaseOut(combatState);
    if (phasing && landsInWindow(phasing.cfg, phasing.elapsedMs, pattern.telegraphDurationMs)) {
      this.scheduleNextAttack(lobbyId);
      return;
    }

    // D-07: a silence picks its own targets, so someone can always still act.
    let targets = targetPlayerIds;
    if (pattern.onLand?.some(effect => effect.kind === 'silence')) {
      targets = pickDebuffTargets(
        alivePlayers,
        new Set(alivePlayers.filter(id => this.mechanics?.isSilenced(lobbyId, id))),
        pattern.targetCount ?? 1,
        this.rng,
      );
      if (targets.length === 0) {
        this.scheduleNextAttack(lobbyId);
        return;
      }
    }

    // Calculate damage with level scaling
    let averageLevel = 1;
    if (this.progressionManager) {
      const levels = alivePlayers.map(id => this.progressionManager!.getPlayerLevel(lobbyId, id));
      const totalLevels = levels.reduce((a, b) => a + b, 0);
      averageLevel = Math.max(1, Math.floor(totalLevels / levels.length));
    }
    const levelDamageMultiplier = 1 + ((averageLevel - 1) * this.LEVEL_DAMAGE_SCALING);
    const scaledDamage = Math.floor(pattern.baseDamage * levelDamageMultiplier);

    // Handle telegraphing
    if (pattern.telegraphDurationMs > 0) {
      // Emit telegraph event
      this.eventBus.emit('combat:boss_telegraph', {
        lobbyId,
        targetId: targets.length === 1 ? targets[0] : undefined,
        attackType: pattern.attackType,
        message: pattern.telegraphMessage,
        delayMs: pattern.telegraphDurationMs,
        visualEffect: pattern.visualEffect,
        bossType: boss.bossType,
        ...this.debuffWarning(pattern, targets),
      });

      // Land the attack after the telegraph delay
      const landing = setTimeout(() => {
        boss.landingTimers.delete(landing);
        this.landPattern(lobbyId, combatState, pattern, targets, scaledDamage);
      }, pattern.telegraphDurationMs);
      boss.landingTimers.add(landing);
    } else {
      // Instant attack (no telegraph)
      this.landPattern(lobbyId, combatState, pattern, targets, scaledDamage);
    }

    // Update last attack time
    boss.lastAttackAt = Date.now();

    // Schedule next attack
    this.scheduleNextAttack(lobbyId);
  }

  /**
   * The single place a boss attack lands, warned or instant (D-23).
   */
  private landPattern(
    lobbyId: string,
    combatState: LobbyCombatState,
    pattern: AttackPattern,
    targetPlayerIds: string[],
    scaledDamage: number,
  ): void {
    if (this.combatStates.get(lobbyId) !== combatState || combatState.loopsStopped || !combatState.boss || combatState.boss.hp <= 0) return;
    if (this.isPhasedOut(lobbyId)) return;

    for (const targetId of targetPlayerIds) {
      // A target may have left during the telegraph. Throwing here would be an
      // uncaughtException, which exits the server and ends every lobby.
      if (!combatState.players.has(targetId)) continue;
      if (scaledDamage > 0) {
        this.applyDamageToPlayer(lobbyId, targetId, scaledDamage);
      }
      if (pattern.onLand) {
        this.applyLandingEffects(lobbyId, combatState, targetId, pattern.onLand);
      }
    }
  }

  /** The extra warning fields of a pattern with landing effects; none for any other. */
  private debuffWarning(pattern: AttackPattern, targetIds: string[]) {
    const effects = pattern.onLand;
    if (!effects?.length) return {};
    // A pattern with both is announced as a silence, the one that changes what you can do.
    const main = effects.find(effect => effect.kind === 'silence') ?? effects[0];
    return {
      kind: main.kind,
      targetIds,
      effectDurationMs: main.durationMs,
      ...(main.kind === 'drain' ? { effectPercent: main.percent } : {}),
    };
  }

  /**
   * Debuffs one target of a landing attack, if they are still fighting. The silence limit
   * (D-07) is checked again here, one target at a time: players may have left, gone down
   * or been silenced since the warning.
   */
  private applyLandingEffects(
    lobbyId: string,
    combatState: LobbyCombatState,
    targetId: string,
    effects: LandingEffect[],
  ): void {
    if (combatState.loopsStopped || combatState.players.get(targetId)?.combatState !== 'fighting') return;

    const fighting = [...combatState.players.values()]
      .filter(p => p.combatState === 'fighting')
      .map(p => p.playerId);
    const isSilenced = (id: string) => this.mechanics?.isSilenced(lobbyId, id) === true;
    const canSilence = !isSilenced(targetId) &&
      (fighting.length < 2 || fighting.some(id => id !== targetId && !isSilenced(id)));

    this.mechanics?.applyLanding(
      lobbyId,
      targetId,
      effects.filter(effect => effect.kind !== 'silence' || canSilence),
    );
  }

  /** Cancel every warned attack that has not landed yet. */
  private clearLandingTimers(boss: BossCombat): void {
    for (const landing of boss.landingTimers) {
      clearTimeout(landing);
    }
    boss.landingTimers.clear();
  }

  /**
   * Schedule next boss attack with variable timing
   */
  private scheduleNextAttack(lobbyId: string): void {
    const combatState = this.combatStates.get(lobbyId);
    if (!combatState || combatState.loopsStopped || !combatState.boss) {
      return;
    }

    const boss = combatState.boss;

    // Check if boss is defeated
    if (boss.hp <= 0) {
      return;
    }

    // Phase-based attack intervals:
    // Phase 1: base (5000ms), Phase 2: enraged (3000ms), Phase 3: frantic (2000ms)
    let baseInterval: number;
    switch (boss.currentPhase) {
      case 3:
        baseInterval = this.PHASE_3_ATTACK_INTERVAL_MS;
        break;
      case 2:
        baseInterval = this.BOSS_ATTACK_ENRAGED_INTERVAL_MS;
        break;
      default:
        baseInterval = this.BOSS_ATTACK_BASE_INTERVAL_MS;
        break;
    }

    // Apply variance: ±30%
    const variance = (this.rng() * 2 - 1) * this.BOSS_ATTACK_VARIANCE; // Range: -0.3 to +0.3
    // Aura of Dread (D-06): power is the percent ADDED to the interval. Sampled when the next
    // attack is scheduled, so a cast mid-wait applies from the following attack; the first attack
    // after battle start (BOSS_INITIAL_ATTACK_DELAY_MS) is never slowed. Telegraph durations are untouched.
    const slowPct = Math.max(0, this.getAttackSlowPercent?.(lobbyId) ?? 0);
    const interval = Math.floor(baseInterval * (1 + slowPct / 100) * (1 + variance));

    // Schedule next attack
    const attackHandle = setTimeout(() => {
      this.performBossAttack(lobbyId);
    }, interval);

    boss.attackTimerHandle = attackHandle;
  }

  /**
   * A spectator's attack on a player (attack_player). It misses while the boss is phased
   * out (D-04) or being introduced (D-15): false, and the spectator is shown the miss.
   */
  applySpectatorAttack(lobbyId: string, attackerId: string, targetId: string, damage: number): boolean {
    if (this.isHeld(lobbyId)) {
      this.eventBus.emit('combat:attack_missed', { lobbyId, playerId: attackerId });
      return false;
    }
    if (this.missIfPhasedOut(lobbyId, attackerId)) return false;
    this.applyDamageToPlayer(lobbyId, targetId, damage);
    return true;
  }

  /**
   * Apply damage to a player, routing through the damageInterceptor dependency.
   * The interceptor (default: pass-through) may modify, reduce, or absorb the
   * damage before calling applyFn, which delegates to applyDamageToPlayerRaw.
   */
  applyDamageToPlayer(lobbyId: string, playerId: string, damage: number): void {
    this.damageInterceptor(lobbyId, playerId, damage,
      (l, p, d) => this.applyDamageToPlayerRaw(l, p, d));
  }

  /**
   * Apply damage to a player and handle down state (raw implementation).
   * Called by applyDamageToPlayer via the damageInterceptor — do NOT call
   * this directly from attack paths; always call applyDamageToPlayer so
   * shield absorption and other interceptors are honoured.
   */
  private applyDamageToPlayerRaw(lobbyId: string, playerId: string, damage: number): void {
    // Get combat state
    const combatState = this.combatStates.get(lobbyId);
    if (!combatState) {
      throw new CombatNotActiveError(lobbyId);
    }

    // Get player state
    const playerState = combatState.players.get(playerId);
    if (!playerState) {
      throw new PlayerNotInCombatError(playerId);
    }

    // Reduce HP, capped at 0
    const oldHp = playerState.hp;
    playerState.hp = Math.max(0, playerState.hp - damage);

    // Emit player damaged event
    this.eventBus.emit('combat:player_damaged', {
      lobbyId,
      playerId,
      damage,
      playerHealth: playerState.hp,
    });

    // Check if player was channeling revival - damage interrupts
    for (const [sessionKey, session] of this.revivalSessions) {
      if (session.reviverId === playerId) {
        this.cancelRevivalSession(sessionKey, 'took_damage');
        break;
      }
    }

    // Check if player is downed
    if (playerState.hp === 0 && oldHp > 0) {
      this.downPlayer(lobbyId, playerId);
    }
  }

  /**
   * Transition player to downed state with 10-second timer
   */
  downPlayer(lobbyId: string, playerId: string): void {
    const combatState = this.combatStates.get(lobbyId);
    if (!combatState) {
      return; // Combat ended
    }

    const playerState = combatState.players.get(playerId);
    if (!playerState) {
      return; // Player not in combat
    }

    // Transition to downed
    playerState.combatState = 'downed';
    playerState.isDowned = true;
    playerState.downedAt = Date.now();

    // Emit downed event
    this.eventBus.emit('combat:player_downed', {
      lobbyId,
      playerId,
      countdownSeconds: this.DOWN_TIMER_MS / 1000,
    });

    // Start 10-second timer
    const timerHandle = setTimeout(() => {
      this.permanentlyDownPlayer(lobbyId, playerId);
    }, this.DOWN_TIMER_MS);

    playerState.downTimerHandle = timerHandle;
  }

  /**
   * Permanently down a player (transition to ghost)
   */
  permanentlyDownPlayer(lobbyId: string, playerId: string): void {
    const combatState = this.combatStates.get(lobbyId);
    if (!combatState) {
      return; // Combat ended
    }

    const playerState = combatState.players.get(playerId);
    if (!playerState) {
      return; // Player not in combat
    }

    // Clear timer handle
    if (playerState.downTimerHandle) {
      clearTimeout(playerState.downTimerHandle);
      playerState.downTimerHandle = undefined;
    }

    // Transition to ghost
    playerState.combatState = 'ghost';

    // Emit permanent down event
    this.eventBus.emit('combat:player_permanently_downed', {
      lobbyId,
      playerId,
      message: `${playerId} has become a ghost`,
    });

    // Cancel any revival sessions targeting this player
    for (const [sessionKey, session] of this.revivalSessions) {
      if (session.targetId === playerId) {
        this.cancelRevivalSession(sessionKey, 'permanent_down');
      }
    }
  }

  /**
   * Player heals a teammate (healer-only)
   */
  playerHealTeammate(lobbyId: string, healerId: string, targetId: string): void {
    // Get combat state
    const combatState = this.combatStates.get(lobbyId);
    if (!combatState) {
      throw new CombatNotActiveError(lobbyId);
    }

    // Get healer state
    const healerState = combatState.players.get(healerId);
    if (!healerState) {
      throw new PlayerNotInCombatError(healerId);
    }

    // Check healer is fighting
    if (healerState.combatState !== 'fighting') {
      throw new PlayerNotInCombatError(healerId, healerState.combatState);
    }

    // Validate healer class
    if (this.getPlayerClass) {
      const healerClass = this.getPlayerClass(lobbyId, healerId);
      if (!healerClass || !this.HEALER_CLASSES.includes(healerClass)) {
        throw new NotHealerClassError(healerId, healerClass ?? 'unknown');
      }
    }

    // Get target state
    const targetState = combatState.players.get(targetId);
    if (!targetState) {
      throw new PlayerNotInCombatError(targetId);
    }

    // Check target is fighting
    if (targetState.combatState !== 'fighting') {
      throw new PlayerNotInCombatError(targetId, targetState.combatState);
    }

    // Heal target, capped at maxHp
    const oldHp = targetState.hp;
    targetState.hp = Math.min(targetState.maxHp, targetState.hp + this.HEAL_AMOUNT);
    const actualHealAmount = targetState.hp - oldHp;

    // Emit healed event
    this.eventBus.emit('combat:player_healed', {
      lobbyId,
      playerId: targetId,
      healerId,
      healAmount: actualHealAmount,
      newHealth: targetState.hp,
    });

    // Record healing threat
    const bossAI = this.bossAIs.get(lobbyId);
    if (bossAI && combatState.boss) {
      bossAI.recordThreat(combatState.boss.threatTable, healerId, 'healing', actualHealAmount);
    }
  }

  /**
   * Cleric party heal + revive (the cleric's Q / `heal_party`). Heals every
   * in-combat player (non-spectators) for 50% of max HP and revives any DOWNED
   * (not ghost) teammate, operating on the authoritative CombatManager player
   * state.
   *
   * BUGFIX: the previous path (gameState.healParty) read `lobby.playerCombatStates`,
   * which combat damage NEVER updates (CombatManager owns combat HP/downed state and
   * doesn't sync back). So a cleric's heal saw everyone at full HP and never revived
   * a downed teammate — "Q did nothing". Routing through CombatManager fixes that.
   */
  healParty(lobbyId: string, healerId: string): void {
    const combatState = this.combatStates.get(lobbyId);
    if (!combatState) {
      throw new CombatNotActiveError(lobbyId);
    }

    const healerState = combatState.players.get(healerId);
    if (!healerState || healerState.combatState !== 'fighting') {
      throw new PlayerNotInCombatError(healerId, healerState?.combatState);
    }

    // heal_party is the cleric's ability — validate the caller is a cleric.
    if (this.getPlayerClass) {
      const healerClass = this.getPlayerClass(lobbyId, healerId);
      if (healerClass !== 'cleric') {
        throw new NotHealerClassError(healerId, healerClass ?? 'unknown');
      }
    }
    // D-08: checked before anyone is healed or revived.
    if (this.mechanics?.isSilenced(lobbyId, healerId)) {
      throw new PlayerSilencedError(healerId);
    }

    for (const [pid, ps] of combatState.players) {
      // Ghosts are permanently down — a party heal doesn't touch them.
      if (ps.combatState === 'ghost') continue;

      const wasDowned = ps.combatState === 'downed';
      const oldHp = ps.hp;
      ps.hp = Math.min(ps.maxHp, ps.hp + Math.floor(ps.maxHp * 0.5));

      if (wasDowned && ps.hp > 0) {
        // Revive: cancel the down→ghost timer and restore to fighting.
        if (ps.downTimerHandle) {
          clearTimeout(ps.downTimerHandle);
          ps.downTimerHandle = undefined;
        }
        ps.combatState = 'fighting';
        ps.isDowned = false;
        ps.hasBeenRevived = true;
        this.eventBus.emit('combat:player_revived', {
          lobbyId,
          playerId: pid,
          reviverId: healerId,
          newHp: ps.hp,
        });
      }

      if (ps.hp > oldHp) {
        this.eventBus.emit('combat:player_healed', {
          lobbyId,
          playerId: pid,
          healerId,
          healAmount: ps.hp - oldHp,
          newHealth: ps.hp,
        });
      }
    }

    const bossAI = this.bossAIs.get(lobbyId);
    if (bossAI && combatState.boss) {
      bossAI.recordThreat(combatState.boss.threatTable, healerId, 'healing', 1);
    }
  }

  /**
   * Start revival channel for downed player
   */
  startRevival(lobbyId: string, reviverId: string, targetId: string): boolean {
    // Get combat state
    const combatState = this.combatStates.get(lobbyId);
    if (!combatState) {
      return false;
    }

    // Get reviver state
    const reviverState = combatState.players.get(reviverId);
    if (!reviverState) {
      return false;
    }

    // Check reviver is fighting
    if (reviverState.combatState !== 'fighting') {
      return false;
    }

    // Validate reviver is healer class
    if (this.getPlayerClass) {
      const reviverClass = this.getPlayerClass(lobbyId, reviverId);
      if (!reviverClass || !this.HEALER_CLASSES.includes(reviverClass)) {
        throw new RevivalNotAllowedError(
          `Player ${reviverId} with class ${reviverClass ?? 'unknown'} cannot revive (must be healer)`
        );
      }
    }

    // Get target state
    const targetState = combatState.players.get(targetId);
    if (!targetState) {
      return false;
    }

    // Check target is downed (not fighting or ghost)
    if (targetState.combatState !== 'downed') {
      return false;
    }

    // Check target hasn't been revived yet (one revive per fight)
    if (targetState.hasBeenRevived) {
      return false;
    }

    // Check if target is already being revived
    const sessionKey = `${reviverId}:${targetId}`;
    const existingSession = Array.from(this.revivalSessions.values()).find(
      session => session.targetId === targetId
    );
    if (existingSession) {
      return false; // Target already being revived by someone
    }

    // Create revival session
    const session: RevivalSession = {
      reviverId,
      targetId,
      lobbyId,
      startedAt: Date.now(),
      channelDurationMs: this.REVIVAL_CHANNEL_DURATION_MS,
      intervalHandle: setInterval(() => {
        this.tickRevival(sessionKey);
      }, 100) as NodeJS.Timeout,
      lastProgressBucket: -1,
    };

    this.revivalSessions.set(sessionKey, session);

    // Emit revival started event
    this.eventBus.emit('combat:revival_started', {
      lobbyId,
      reviverId,
      targetId,
      durationMs: this.REVIVAL_CHANNEL_DURATION_MS,
    });

    return true;
  }

  /**
   * Tick a revival session to check for completion or interruption
   */
  private tickRevival(sessionKey: string): void {
    const session = this.revivalSessions.get(sessionKey);
    if (!session) {
      return; // Session already cancelled
    }

    const combatState = this.combatStates.get(session.lobbyId);
    if (!combatState) {
      // Combat ended
      this.cancelRevivalSession(sessionKey, 'combat_ended');
      return;
    }

    // Check if reviver still fighting
    const reviverState = combatState.players.get(session.reviverId);
    if (!reviverState || reviverState.combatState !== 'fighting') {
      // Reviver downed or left
      this.cancelRevivalSession(sessionKey, 'reviver_downed');
      return;
    }

    // Check if target still downed
    const targetState = combatState.players.get(session.targetId);
    if (!targetState || targetState.combatState !== 'downed') {
      // Target died, revived by someone else, or left
      this.cancelRevivalSession(sessionKey, 'target_state_changed');
      return;
    }

    // Check if channel duration reached
    const elapsed = Date.now() - session.startedAt;
    if (elapsed >= session.channelDurationMs) {
      this.completeRevival(sessionKey);
      return;
    }

    // Phase 45-04: emit combat:revival_progress at most once per PROGRESS_EMIT_INTERVAL_MS
    // (every 500ms — 5 emits across a 2500ms channel). Throttled by bucketing
    // elapsed time so the tick interval stays at 100ms (responsive to cancel
    // conditions) but wire traffic stays bounded.
    const bucket = Math.floor(elapsed / this.REVIVAL_PROGRESS_EMIT_INTERVAL_MS);
    if (bucket > session.lastProgressBucket) {
      session.lastProgressBucket = bucket;
      const percent = Math.min(100, Math.floor((elapsed / session.channelDurationMs) * 100));
      const remainingMs = Math.max(0, session.channelDurationMs - elapsed);
      this.eventBus.emit('combat:revival_progress', {
        lobbyId: session.lobbyId,
        reviverId: session.reviverId,
        targetId: session.targetId,
        percent,
        remainingMs,
      });
    }
  }

  /**
   * Complete a revival session
   */
  private completeRevival(sessionKey: string): void {
    const session = this.revivalSessions.get(sessionKey);
    if (!session) {
      return;
    }

    const combatState = this.combatStates.get(session.lobbyId);
    if (!combatState) {
      return;
    }

    const targetState = combatState.players.get(session.targetId);
    if (!targetState) {
      return;
    }

    // Clear interval
    clearInterval(session.intervalHandle);

    // Remove session
    this.revivalSessions.delete(sessionKey);

    this.revivePlayer(session.lobbyId, combatState, targetState, session.reviverId, this.REVIVAL_HP_SHARE);
  }

  /** Puts a downed player back in the fight. The channel and the Revive Token both end here. */
  private revivePlayer(
    lobbyId: string,
    combatState: LobbyCombatState,
    target: PlayerCombat,
    reviverId: string,
    hpShare: number,
  ): void {
    // Clear down timer (prevent ghost transition)
    if (target.downTimerHandle) {
      clearTimeout(target.downTimerHandle);
      target.downTimerHandle = undefined;
    }

    target.hp = Math.floor(target.maxHp * hpShare);
    target.combatState = 'fighting';
    target.isDowned = false;
    target.hasBeenRevived = true;

    this.eventBus.emit('combat:player_revived', {
      lobbyId,
      playerId: target.playerId,
      reviverId,
      newHp: target.hp,
    });

    // Record revival threat
    const bossAI = this.bossAIs.get(lobbyId);
    if (bossAI && combatState.boss) {
      bossAI.recordThreat(combatState.boss.threatTable, reviverId, 'revival', 1);
    }
  }

  /**
   * Who a Revive Token would bring back (Phase 60 D-11): the downed ally with the least time
   * left, ties by lobby order. Like the channel, it refuses anyone already revived this fight.
   */
  tokenReviveCandidate(
    lobbyId: string,
    userId: string,
  ): { targetId: string } | { refusal: 'nobody_down' | 'none_revivable' } {
    const players = this.combatStates.get(lobbyId)?.players.values() ?? [];
    // Someone who moved to Spectators while down is still in the combat state, but not in the fight.
    const down = Array.from(players).filter(
      p => p.playerId !== userId && p.combatState !== 'fighting' &&
        this.getPlayerTeam?.(lobbyId, p.playerId) !== 'spectators',
    );
    if (down.length === 0) return { refusal: 'nobody_down' };

    let next: PlayerCombat | undefined;
    for (const p of down) {
      if (p.combatState !== 'downed' || p.hasBeenRevived) continue;
      if (!next || (p.downedAt ?? 0) < (next.downedAt ?? 0)) next = p;
    }
    return next ? { targetId: next.playerId } : { refusal: 'none_revivable' };
  }

  /**
   * Bring that ally back at once. A channel on them is cancelled first.
   * @returns the revived player's id, or null when nobody can be revived
   */
  reviveByToken(lobbyId: string, userId: string): string | null {
    const candidate = this.tokenReviveCandidate(lobbyId, userId);
    const combatState = this.combatStates.get(lobbyId);
    if (!combatState || !('targetId' in candidate)) return null;
    const target = combatState.players.get(candidate.targetId);
    if (!target) return null;

    for (const [sessionKey, session] of this.revivalSessions) {
      if (session.lobbyId === lobbyId && session.targetId === target.playerId) {
        this.cancelRevivalSession(sessionKey, 'target_state_changed');
      }
    }

    this.revivePlayer(lobbyId, combatState, target, userId, this.REVIVAL_HP_SHARE);
    return target.playerId;
  }

  /**
   * Cancel a revival session
   */
  private cancelRevivalSession(sessionKey: string, reason: string): void {
    const session = this.revivalSessions.get(sessionKey);
    if (!session) {
      return;
    }

    // Clear interval
    clearInterval(session.intervalHandle);

    // Remove session
    this.revivalSessions.delete(sessionKey);

    // Emit cancellation event
    this.eventBus.emit('combat:revival_cancelled', {
      lobbyId: session.lobbyId,
      reviverId: session.reviverId,
      targetId: session.targetId,
      reason,
    });
  }

  /**
   * Cancel ongoing revival session (public interface for external cancellation)
   */
  cancelRevival(reviverId: string, reason: string): void {
    // Find session where player is reviver
    for (const [sessionKey, session] of this.revivalSessions) {
      if (session.reviverId === reviverId) {
        this.cancelRevivalSession(sessionKey, reason);
        break;
      }
    }
  }

  /**
   * Get current combat state for a lobby
   */
  getCombatState(lobbyId: string): LobbyCombatState | undefined {
    return this.combatStates.get(lobbyId);
  }

  /**
   * Check if a player can use a class-specific ability based on mastery tier
   * @param lobbyId Lobby identifier
   * @param playerId Player identifier
   * @param abilityId Ability ID to check
   * @returns True if player has unlocked the ability
   */
  public canUseClassAbility(lobbyId: string, playerId: string, abilityId: string): boolean {
    const playerClass = this.getPlayerClass?.(lobbyId, playerId);
    if (!playerClass || !this.classMasteryManager) return false;
    // Mastery tiers unlock ability *slots* ('class_ability_1' / 'class_ability_2'),
    // not ability ids like 'bard_inspire', so map the id to its slot first.
    const config = CLASS_ABILITY_CONFIGS[playerClass];
    const slot =
      config?.ability_1.id === abilityId ? 'class_ability_1' :
      config?.ability_2.id === abilityId ? 'class_ability_2' :
      null;
    if (!slot) return false;
    const unlockedAbilities = this.classMasteryManager.getUnlockedAbilities(lobbyId, playerId, playerClass);
    return unlockedAbilities.includes(slot);
  }

  /** Whether this player's class has an ability that exposes the boss, and they have unlocked it. */
  private canExposeBoss(lobbyId: string, playerId: string): boolean {
    const playerClass = this.getPlayerClass?.(lobbyId, playerId);
    const abilities = playerClass ? CLASS_ABILITY_CONFIGS[playerClass] : undefined;
    return Object.values(abilities ?? {}).some(
      a => a.debuffType === 'exposed' && this.canUseClassAbility(lobbyId, playerId, a.id),
    );
  }

  /**
   * Get BossAI instance for a lobby
   * @param lobbyId Lobby identifier
   * @returns BossAI instance or undefined
   */
  public getBossAI(lobbyId: string): BossAI | undefined {
    return this.bossAIs.get(lobbyId);
  }

  // =============================================================================
  // Phase-out (Phase 59)
  // =============================================================================

  /** Whether the boss is out right now: nothing hurts it, and it hurts nobody (D-01, D-04). */
  isPhasedOut(lobbyId: string): boolean {
    const phasing = this.livePhaseOut(this.combatStates.get(lobbyId));
    return !!phasing && phaseOutAt(phasing.cfg, phasing.elapsedMs).state === 'out';
  }

  /** Whether the boss is still being introduced, so nothing may hurt a player (D-15). */
  isHeld(lobbyId: string): boolean {
    const combatState = this.combatStates.get(lobbyId);
    return !!combatState && !combatState.loopsStopped && this.remainingHoldMs(combatState) > 0;
  }

  private remainingHoldMs(combatState: LobbyCombatState): number {
    return Math.max(0, (combatState.holdUntil ?? 0) - Date.now());
  }

  /** False while the boss is being introduced, and during a phasing boss's warning and window. */
  canBossAttack(lobbyId: string): boolean {
    if (this.isHeld(lobbyId)) return false;
    const phasing = this.livePhaseOut(this.combatStates.get(lobbyId));
    return !phasing || phaseOutAt(phasing.cfg, phasing.elapsedMs).state === 'solid';
  }

  /**
   * The cycle that applies right now, or undefined when the boss is simply solid: it
   * doesn't phase, the fight hasn't started or has stopped, or the team attack ended
   * this window.
   */
  private livePhaseOut(combatState?: LobbyCombatState): { cfg: PhaseOutConfig; elapsedMs: number } | undefined {
    if (!combatState?.boss || combatState.loopsStopped || combatState.mechanicsStartTime === undefined) return undefined;
    const cfg = getBossBehavior(combatState.boss.bossType).phaseOut;
    const now = Date.now();
    if (!cfg || now < (combatState.phaseOutEndedUntil ?? 0)) return undefined;
    return { cfg, elapsedMs: now - combatState.mechanicsStartTime };
  }

  /**
   * True when a hit on the boss misses. The clock alone decides, so a late timer can't
   * change it. Pass the player to show them the miss; combos have none.
   */
  private missIfPhasedOut(lobbyId: string, playerId?: string): boolean {
    if (!this.isPhasedOut(lobbyId)) return false;
    if (playerId !== undefined) {
      this.eventBus.emit('combat:attack_missed', { lobbyId, playerId });
    }
    return true;
  }

  /** Announces each change of state, then sleeps until the next one. */
  private runPhaseOutCycle(lobbyId: string, combatState: LobbyCombatState): void {
    const boss = combatState.boss;
    if (this.combatStates.get(lobbyId) !== combatState || combatState.loopsStopped || !boss || boss.hp <= 0) return;
    const cfg = getBossBehavior(boss.bossType).phaseOut;
    if (!cfg || combatState.mechanicsStartTime === undefined) return;

    const { state, remainingMs } = phaseOutAt(cfg, Date.now() - combatState.mechanicsStartTime);
    if (state !== (combatState.phaseOutAnnounced ?? 'solid')) {
      combatState.phaseOutAnnounced = state;
      if (state === 'warning') {
        this.eventBus.emit('combat:boss_telegraph', {
          lobbyId,
          kind: 'phase_out',
          message: cfg.message,
          delayMs: remainingMs,
          effectDurationMs: cfg.durationMs,
          bossType: boss.bossType,
        });
      } else if (state === 'out') {
        this.mechanics?.setPhasedOut(lobbyId, remainingMs, cfg.durationMs);
      } else {
        this.mechanics?.clearPhasedOut(lobbyId);
      }
    }

    combatState.phaseOutTimerHandle = setTimeout(() => {
      this.runPhaseOutCycle(lobbyId, combatState);
    }, remainingMs);
  }

  /** Stops the cycle and ends a window that is still showing. */
  private stopPhaseOutCycle(lobbyId: string, combatState: LobbyCombatState): void {
    if (combatState.phaseOutTimerHandle) {
      clearTimeout(combatState.phaseOutTimerHandle);
      combatState.phaseOutTimerHandle = undefined;
    }
    this.endPhaseOutEffect(lobbyId, combatState);
  }

  /** D-05: cuts the current window short. The boss stays solid for what was left of it. */
  private endPhaseOutWindow(lobbyId: string, combatState: LobbyCombatState): void {
    const phasing = this.livePhaseOut(combatState);
    if (phasing) {
      const { state, remainingMs } = phaseOutAt(phasing.cfg, phasing.elapsedMs);
      if (state === 'out') combatState.phaseOutEndedUntil = Date.now() + remainingMs;
    }
    this.endPhaseOutEffect(lobbyId, combatState);
  }

  private endPhaseOutEffect(lobbyId: string, combatState: LobbyCombatState): void {
    if (combatState.boss && getBossBehavior(combatState.boss.bossType).phaseOut) {
      this.mechanics?.clearPhasedOut(lobbyId);
    }
  }

  /** A player's own hit after any drain on them (D-09). Applied before the crit roll. */
  private drained(lobbyId: string, playerId: string, damage: number): number {
    const percent = this.mechanics?.getDrainPercent(lobbyId, playerId) ?? 0;
    return percent > 0 ? applyDrain(damage, percent) : damage;
  }

  /**
   * A hit on an exposed boss (Phase 60 D-01), after drain and crit. Each counted hit passes
   * through here once. The team attack, consensus_ultimate and the Damage Boost bonus don't.
   */
  private exposed(lobbyId: string, damage: number): number {
    const percent = this.getExposedPercent?.(lobbyId) ?? 0;
    return percent > 0 ? Math.floor((damage * (100 + percent)) / 100) : damage;
  }

  /** D-01: roll a crit for this player. Does not touch the rng when chance is 0. */
  private rollCrit(lobbyId: string, playerId: string): boolean {
    const pct = this.getCritChance?.(lobbyId, playerId) ?? 0;
    return pct > 0 && this.rng() * 100 < pct;
  }

  /**
   * Apply damage from class ability to boss
   * Handles threat tracking, phase transitions, and defeat checks
   * @param lobbyId Lobby identifier
   * @param playerId Player identifier
   * @param baseDamage Damage amount
   * @param opts canCrit: true only for an ability's own damage (hook #9); the damage-boost
   *   bonus hit (hook #8) and combo damage never crit (Phase 54 D-02). source: 'item' for an
   *   item's hit, which an exposed boss also takes more of.
   * @returns the damage dealt; 0 on a miss or a dead boss
   */
  public applyAbilityDamageToBoss(
    lobbyId: string,
    playerId: string,
    baseDamage: number,
    opts?: { canCrit?: boolean; source?: 'item' }
  ): number {
    const combatState = this.combatStates.get(lobbyId);
    // A dead boss takes no ability damage: no crit roll, no damage event, no threat (WR-02).
    if (!combatState?.boss || combatState.boss.hp <= 0) return 0;
    if (this.missIfPhasedOut(lobbyId, playerId)) return 0;

    // canCrit marks the ability's own hit, the only one here that a drain reduces (D-09):
    // the damage-boost bonus is worked out from a hit that was already reduced.
    const ownHit = opts?.canCrit === true;
    const rawDamage = ownHit ? this.drained(lobbyId, playerId, baseDamage) : baseDamage;
    const isCrit = ownHit && this.rollCrit(lobbyId, playerId);
    const critted = isCrit ? rawDamage * CRIT_DAMAGE_MULTIPLIER : rawDamage;
    // A call with neither is the damage-boost bonus, worked out from an already boosted hit.
    const damage = ownHit || opts?.source === 'item' ? this.exposed(lobbyId, critted) : critted;

    combatState.boss.hp = Math.max(0, combatState.boss.hp - damage);

    this.eventBus.emit('combat:boss_damaged', {
      lobbyId,
      playerId,
      damage,
      bossHealth: combatState.boss.hp,
      ...(isCrit ? { isCrit: true } : {}),
      ...(opts?.source ? { source: opts.source } : {}),
    });

    const bossAI = this.bossAIs.get(lobbyId);
    if (bossAI) {
      bossAI.recordThreat(combatState.boss.threatTable, playerId, 'damage', damage);
      // Check phase transition
      const phaseResult = bossAI.checkPhaseTransition(combatState.boss.hp, combatState.boss.maxHp);
      if (phaseResult.transitioned) {
        combatState.boss.currentPhase = phaseResult.newPhase;
        if (phaseResult.newPhase >= 2) combatState.boss.isEnraged = true;
        this.eventBus.emit('combat:boss_phase_transition', {
          lobbyId,
          newPhase: phaseResult.newPhase,
          previousPhase: phaseResult.newPhase - 1,
          message: phaseResult.message ?? 'The boss grows more powerful!',
          bossType: combatState.boss.bossType,
        });
      }
    }

    // Defeat check (one-shot; see markBossDefeated)
    this.markBossDefeated(lobbyId, combatState);
    return damage;
  }

  /**
   * A Bomb's hit (Phase 60 D-10), on the same path as other damage. A phased-out boss takes
   * nothing and shows no miss: the caller refuses the item and the player keeps it.
   * @returns the damage dealt; 0 on a phased-out or dead boss
   */
  applyItemDamageToBoss(lobbyId: string, playerId: string, damage: number): number {
    if (this.isPhasedOut(lobbyId)) return 0;
    return this.applyAbilityDamageToBoss(lobbyId, playerId, damage, { source: 'item' });
  }

  /**
   * Apply combo damage to boss and check for phase transitions
   * @param lobbyId Lobby identifier
   * @param comboId Combo identifier (for XP tracking with 'combo:' prefix)
   * @param damage Combo damage amount
   */
  public applyComboMultiplier(lobbyId: string, comboId: string, damage: number): { damage: number; missed: boolean } {
    const combatState = this.combatStates.get(lobbyId);
    if (!combatState?.boss || combatState.boss.hp <= 0) return { damage: 0, missed: false };
    if (this.missIfPhasedOut(lobbyId)) return { damage: 0, missed: true };

    // Phase 60 D-01: a vote's payoff doesn't depend on having an Artificer in the party.
    const dealt = comboId === 'consensus_ultimate' ? damage : this.exposed(lobbyId, damage);

    // Apply combo damage to boss
    combatState.boss.hp = Math.max(0, combatState.boss.hp - dealt);

    // Emit boss damaged event for XP tracking
    this.eventBus.emit('combat:boss_damaged', {
      lobbyId,
      playerId: 'combo:' + comboId, // Special prefix for combo damage source
      damage: dealt,
      bossHealth: combatState.boss.hp,
    });

    // Check boss phase transitions via BossAI
    const bossAI = this.bossAIs.get(lobbyId);
    if (bossAI) {
      const phaseResult = bossAI.checkPhaseTransition(combatState.boss.hp, combatState.boss.maxHp);
      if (phaseResult.transitioned) {
        combatState.boss.currentPhase = phaseResult.newPhase;
        if (phaseResult.newPhase >= 2) combatState.boss.isEnraged = true;
        this.eventBus.emit('combat:boss_phase_transition', {
          lobbyId,
          newPhase: phaseResult.newPhase,
          previousPhase: phaseResult.newPhase - 1,
          message: phaseResult.message ?? 'The boss grows more powerful!',
          bossType: combatState.boss.bossType,
        });
      }
    }

    // Check if boss defeated
    this.markBossDefeated(lobbyId, combatState);
    return { damage: dealt, missed: false };
  }

  /**
   * Handle when spectator switches to voting team
   * Kills their minion immediately with no respawn
   */
  public handleSpectatorSwitchToVoter(lobbyId: string, playerId: string): void {
    const combatState = this.combatStates.get(lobbyId);
    if (!combatState) return;

    const minion = combatState.minions.get(playerId);
    if (minion && minion.isAlive) {
      // Kill the minion immediately (dramatic team switch)
      minion.isAlive = false;
      minion.hp = 0;

      this.eventBus.emit('combat:minion_killed', {
        lobbyId,
        playerId,
        killerId: playerId, // Self-kill on team switch
        respawnInSeconds: 0, // No respawn
      });

      // Remove from minions map entirely (no respawn)
      combatState.minions.delete(playerId);
    }
  }

  /**
   * Clean up combat state when lobby is destroyed
   */
  cleanupLobby(lobbyId: string): void {
    const combatState = this.combatStates.get(lobbyId);

    if (combatState) {
      // Clear boss attack timer
      if (combatState.boss?.attackTimerHandle) {
        clearTimeout(combatState.boss.attackTimerHandle);
        combatState.boss.attackTimerHandle = undefined;
      }

      // Clear warned attacks still in the air
      if (combatState.boss) {
        this.clearLandingTimers(combatState.boss);
      }

      // Clear modifier interval
      if (combatState.modifierIntervalHandle) {
        clearTimeout(combatState.modifierIntervalHandle);
        combatState.modifierIntervalHandle = undefined;
      }

      this.stopPhaseOutCycle(lobbyId, combatState);
      this.mechanics?.clearDebuffs(lobbyId);

      // The next fight has its own state, so a late hit would land on the wrong boss.
      this.cancelTeamAttack(lobbyId);

      // Clear minion attack interval
      if (combatState.minionAttackIntervalHandle) {
        clearTimeout(combatState.minionAttackIntervalHandle);
        combatState.minionAttackIntervalHandle = undefined;
      }

      // Clear all player down timers
      for (const player of combatState.players.values()) {
        if (player.downTimerHandle) {
          clearTimeout(player.downTimerHandle);
          player.downTimerHandle = undefined;
        }
      }

      // Clear all revival sessions for this lobby
      for (const [sessionKey, session] of this.revivalSessions) {
        if (session.lobbyId === lobbyId) {
          clearInterval(session.intervalHandle);
          this.revivalSessions.delete(sessionKey);
        }
      }
    }

    this.combatStates.delete(lobbyId);
    this.bossAIs.delete(lobbyId);

    // Emit cleanup complete event
    this.eventBus.emit('combat:cleanup_complete', { lobbyId });
  }
}
