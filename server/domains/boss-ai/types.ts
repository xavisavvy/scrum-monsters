/**
 * Boss AI Types
 *
 * Core type definitions for boss behavior system.
 * These types replace the simple boolean `isEnraged` flag with rich,
 * data-driven boss behavior patterns.
 */

import type { BossType } from '../../../shared/bossTypes';

// =============================================================================
// State Machine Types
// =============================================================================

/**
 * Boss state enum for explicit FSM
 * Replaces boolean state flags with explicit states
 */
export type BossState =
  | 'idle'             // Waiting between attacks
  | 'telegraphing'     // Warning before attack
  | 'attacking'        // Executing attack
  | 'recovering'       // Cooldown after attack
  | 'phase_transition'; // Transitioning to new HP phase

/**
 * Boss phase number based on HP percentage
 * Phase 1: 100-67% HP
 * Phase 2: 66-34% HP
 * Phase 3: 33-0% HP
 */
export type BossPhaseNumber = 1 | 2 | 3;

// =============================================================================
// Attack Pattern Types
// =============================================================================

/**
 * What an attack does to each target it lands on, beyond damage (D-23):
 * `silence` blocks abilities (D-08), `drain` lowers damage dealt by `percent` (D-09).
 */
export type LandingEffect =
  | { kind: 'silence'; durationMs: number }
  | { kind: 'drain'; percent: number; durationMs: number };

/**
 * Attack pattern definition
 * Data-driven approach to boss attacks
 */
export interface AttackPattern {
  id: string;
  name: string;
  phases: BossPhaseNumber[];     // Which HP phases this pattern is valid in
  weight: number;                // Relative probability (higher = more likely)
  telegraphMessage: string;
  telegraphDurationMs: number;   // 0 for instant (light attacks)
  visualEffect: 'charge' | 'glow' | 'shake' | 'particles' | 'none';
  attackType: 'light' | 'heavy' | 'special' | 'aoe';
  targetMode: 'highest_threat' | 'lowest_hp' | 'random' | 'all' | 'multi';
  targetCount?: number;          // For 'multi' mode
  baseDamage: number;            // Base damage before scaling
  /**
   * Effects applied to each target when the attack lands. Such a pattern has a
   * baseDamage of 0, so one hit never rolls dodge twice, and is warned.
   */
  onLand?: LandingEffect[];
}

// =============================================================================
// Boss Behavior Types
// =============================================================================

/**
 * A repeating window in which the boss can't be hit and doesn't attack (D-01, D-02).
 * Each period ends with `warnMs` of warning followed by `durationMs` out.
 */
export interface PhaseOutConfig {
  periodMs: number;
  warnMs: number;
  durationMs: number;
  /** Warning shown before each window. */
  message: string;
}

/**
 * Boss type enum, shared with the client
 */
export type { BossType };

/**
 * Boss behavior definition
 * Each boss type implements unique patterns
 */
export interface BossBehavior {
  bossType: BossType;
  name: string;
  sprite: string;
  description: string;
  patterns: AttackPattern[];
  phaseTransitionMessages: Record<BossPhaseNumber, string>;
  /**
   * Per-boss HP scale applied by CombatManager.initializeCombat (default 1).
   * Tuned by the Phase 54 simulator (D-21).
   */
  hpMultiplier?: number;
  /** Set on a boss that phases out. */
  phaseOut?: PhaseOutConfig;
  /**
   * First ticket of a session on which the boss can appear (default 1, D-12).
   * Above 1 also means the boss gets an intro card (D-15).
   */
  unlockTicket?: number;
  /** False keeps an unfinished boss out of the pick (default true). */
  available?: boolean;
}

// =============================================================================
// Battle Context Types
// =============================================================================

/**
 * Battle context for decision-making
 */
export interface BattleContext {
  bossHp: number;
  bossMaxHp: number;
  currentPhase: BossPhaseNumber;
  playerCount: number;
  fightingPlayerCount: number;
  timeSinceBattleStart: number;
}

// =============================================================================
// Boss Action Types
// =============================================================================

/**
 * Boss action result from pattern selection
 */
export interface BossAction {
  pattern: AttackPattern;
  targetPlayerIds: string[];
}

// =============================================================================
// Threat Table Types
// =============================================================================

/**
 * Threat table entry for enhanced targeting
 */
export interface ThreatEntry {
  playerId: string;
  threat: number;
  lastActionAt: number;
}
