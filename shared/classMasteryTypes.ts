/**
 * Class Mastery System Type Definitions
 *
 * Defines types and constants for the per-class XP and mastery tier system.
 * Players gain class-specific XP for actions performed while playing each class.
 */

import { AvatarClass } from './gameEvents';
import type { XPSource } from './progressionTypes';
import { CLASS_ABILITY_CONFIGS } from './abilityTypes';

/**
 * Mastery tier levels for each class
 */
export type MasteryTier = 'Novice' | 'Expert' | 'Master';

/**
 * Configuration for a mastery tier
 */
export interface MasteryTierConfig {
  tier: MasteryTier;
  xpRequired: number;
  statMultiplier: number;
  abilitiesUnlocked: string[];
}

/**
 * Mastery tier configurations
 * - Novice: Starting tier, no bonuses
 * - Expert: 10% stat boost, first class ability
 * - Master: 20% stat boost, both class abilities
 */
export const MASTERY_TIERS: Record<MasteryTier, MasteryTierConfig> = {
  Novice: {
    tier: 'Novice',
    xpRequired: 0,
    statMultiplier: 1.0,
    abilitiesUnlocked: [],
  },
  Expert: {
    tier: 'Expert',
    xpRequired: 1000,
    statMultiplier: 1.1,
    abilitiesUnlocked: ['class_ability_1'],
  },
  Master: {
    tier: 'Master',
    xpRequired: 5000,
    statMultiplier: 1.2,
    abilitiesUnlocked: ['class_ability_1', 'class_ability_2'],
  },
} as const;

/**
 * Class XP rates per action type
 * Uses same rates as global XP for 1:1 parity with ProgressionManager
 */
export const CLASS_XP_RATES = {
  vote: 10,
  boss_damage: 2,
  consensus: 50,
  revival: 30,
} as const;

/**
 * Class ability definition
 */
export interface ClassAbilityDef {
  id: string;
  name: string;
  description: string;
  tier: MasteryTier;
}

function pickAbilityDef({ id, name, description, tier }: ClassAbilityDef): ClassAbilityDef {
  return { id, name, description, tier };
}

/**
 * Class-specific abilities unlocked at Expert and Master tiers.
 * Derived from CLASS_ABILITY_CONFIGS so the two registries can never disagree (Phase 54 D-15).
 */
export const CLASS_ABILITIES: Record<AvatarClass, { ability_1: ClassAbilityDef; ability_2: ClassAbilityDef }> =
  Object.fromEntries(
    Object.entries(CLASS_ABILITY_CONFIGS).map(([cls, defs]) => [
      cls,
      {
        ability_1: pickAbilityDef(defs.ability_1),
        ability_2: pickAbilityDef(defs.ability_2),
      },
    ]),
  ) as Record<AvatarClass, { ability_1: ClassAbilityDef; ability_2: ClassAbilityDef }>;

/**
 * ClassMasteryXPCurve handles tier calculations based on class XP
 */
export class ClassMasteryXPCurve {
  /**
   * Calculate the mastery tier for a given class XP total
   * @param classXP Total XP earned for this class
   * @returns Current mastery tier
   */
  calculateTier(classXP: number): MasteryTier {
    if (classXP >= MASTERY_TIERS.Master.xpRequired) {
      return 'Master';
    } else if (classXP >= MASTERY_TIERS.Expert.xpRequired) {
      return 'Expert';
    }
    return 'Novice';
  }

  /**
   * Get stat multiplier for a given class XP total
   * @param classXP Total XP earned for this class
   * @returns Stat multiplier (1.0, 1.1, or 1.2)
   */
  getTierMultiplier(classXP: number): number {
    const tier = this.calculateTier(classXP);
    return MASTERY_TIERS[tier].statMultiplier;
  }

  /**
   * Get unlocked abilities for a given class XP total
   * @param classXP Total XP earned for this class
   * @returns Array of unlocked ability IDs
   */
  getUnlockedAbilities(classXP: number): string[] {
    const tier = this.calculateTier(classXP);
    return MASTERY_TIERS[tier].abilitiesUnlocked;
  }

  /**
   * Calculate progress toward next tier
   * @param classXP Total XP earned for this class
   * @returns Object with current progress, XP needed, percentage, and tier info
   */
  getProgressToNextTier(classXP: number): {
    current: number;
    needed: number;
    percentage: number;
    currentTier: MasteryTier;
    nextTier: MasteryTier | null;
  } {
    const currentTier = this.calculateTier(classXP);

    // Determine next tier
    let nextTier: MasteryTier | null = null;
    let currentTierStart = 0;
    let nextTierXP = 0;

    if (currentTier === 'Novice') {
      nextTier = 'Expert';
      currentTierStart = MASTERY_TIERS.Novice.xpRequired;
      nextTierXP = MASTERY_TIERS.Expert.xpRequired;
    } else if (currentTier === 'Expert') {
      nextTier = 'Master';
      currentTierStart = MASTERY_TIERS.Expert.xpRequired;
      nextTierXP = MASTERY_TIERS.Master.xpRequired;
    } else {
      // Master tier - already at max
      return {
        current: classXP - MASTERY_TIERS.Master.xpRequired,
        needed: 0,
        percentage: 100,
        currentTier,
        nextTier: null,
      };
    }

    const current = classXP - currentTierStart;
    const needed = nextTierXP - currentTierStart;
    const percentage = needed > 0 ? Math.floor((current / needed) * 100) : 0;

    return {
      current,
      needed,
      percentage,
      currentTier,
      nextTier,
    };
  }
}

// =============================================================================
// Event Payload Interfaces
// =============================================================================

/**
 * Emitted when class XP is awarded to a player
 */
/** XP sources for class mastery: gameplay sources plus the dev-only tier grant */
export type ClassXPSource = XPSource | 'dev_grant';

export interface ClassMasteryXPAwardedPayload {
  lobbyId: string;
  playerId: string;
  avatarClass: AvatarClass;
  amount: number;
  source: ClassXPSource;
  newTotal: number;
}

/**
 * Emitted when a player's mastery tier increases for a class
 */
export interface ClassMasteryTierUpPayload {
  lobbyId: string;
  playerId: string;
  avatarClass: AvatarClass;
  oldTier: MasteryTier;
  newTier: MasteryTier;
}

/**
 * Payload for syncing class mastery data to client
 */
export interface ClassMasterySyncPayload {
  lobbyId: string;
  playerId: string;
  masteryData: Record<string, { classXP: number; currentTier: MasteryTier }>;
}
