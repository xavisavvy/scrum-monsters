/**
 * Ability System Type Definitions
 *
 * Defines types and constants for class-specific abilities with cooldowns.
 * Extends ClassAbilityDef from classMasteryTypes.ts with gameplay mechanics.
 */

import type { AvatarClass } from './gameEvents';
import type { ClassAbilityDef } from './classMasteryTypes';

/**
 * Buff type narrows the kind of buff an ability applies.
 * Derived from the actual buffType values in CLASS_ABILITY_CONFIGS — no extras.
 */
export type BuffType = 'damage_boost' | 'crit_boost' | 'dodge' | 'cooldown_reduction';

/**
 * Debuff type narrows the kind of debuff an ability applies.
 * Derived from the actual debuffType values in CLASS_ABILITY_CONFIGS.
 */
export type DebuffType = 'attack_slow';

/** Every kind of active effect the EffectStore tracks (player buffs, summed shield, boss debuffs). */
export type ActiveEffectType = BuffType | 'shield' | DebuffType;

/** D-01: a critical hit deals this multiple of the normal damage. */
export const CRIT_DAMAGE_MULTIPLIER = 2;

/** Fallback duration for a buff/debuff that defines no durationMs (today's literal in domains/index.ts). */
export const DEFAULT_BUFF_DURATION_MS = 10000;

/** D-08: each shield layer carries its own 15s timer. */
export const DEFAULT_SHIELD_DURATION_MS = 15000;

/** D-09: shield-layer source key for the Shield item (one layer per source). */
export const ITEM_SHIELD_SOURCE = 'item:shield';

/**
 * Effect type categorizes what an ability does mechanically
 */
export type AbilityEffectType =
  | 'damage'   // Deal damage to boss
  | 'heal'     // Restore HP to allies
  | 'buff'     // Increase ally stats temporarily
  | 'debuff'   // Decrease enemy stats temporarily
  | 'taunt'    // Force boss targeting
  | 'shield';  // Damage reduction/invulnerability

/**
 * Target type defines who/what the ability affects
 */
export type AbilityTargetType =
  | 'self'     // Only caster
  | 'single'   // One ally (lowest HP) or boss
  | 'party'    // All allies
  | 'boss';    // Boss only

/**
 * Complete ability definition with cooldown and effect mechanics
 * Extends ClassAbilityDef from classMasteryTypes.ts
 */
export interface AbilityDefinition extends ClassAbilityDef {
  cooldownMs: number;           // Cooldown duration in milliseconds
  effectType: AbilityEffectType; // What the ability does
  targetType: AbilityTargetType; // Who/what it affects
  power: number;                 // Damage/heal amount or buff strength
  buffType?: BuffType;           // Buff kind (narrowed from bare string)
  debuffType?: DebuffType;       // Debuff kind (narrowed from bare string)
  durationMs?: number;           // Active duration of the buff/debuff in ms (distinct from cooldownMs)
}

/**
 * Complete ability configurations for all 10 classes
 * Each class has exactly 2 abilities (ability_1, ability_2)
 */
export const CLASS_ABILITY_CONFIGS: Record<AvatarClass, {
  ability_1: AbilityDefinition;
  ability_2: AbilityDefinition;
}> = {
  // ========== TANK CLASSES ==========
  warrior: {
    ability_1: {
      id: 'warrior_shield_bash',
      name: 'Shield Bash',
      description: 'Stun and damage combination attack',
      tier: 'Expert',
      cooldownMs: 15000,           // 15 seconds
      effectType: 'damage',
      targetType: 'boss',
      power: 80,                   // Moderate damage
    },
    ability_2: {
      id: 'warrior_berserker_rage',
      name: 'Berserker Rage',
      description: 'Massive damage boost for limited time',
      tier: 'Master',
      cooldownMs: 30000,           // 30 seconds
      effectType: 'buff',
      targetType: 'self',
      power: 50,                   // +50% damage for duration
      buffType: 'damage_boost',
      durationMs: 10000,           // 10 second active buff duration
    },
  },

  paladin: {
    ability_1: {
      id: 'paladin_holy_shield',
      name: 'Holy Shield',
      description: 'Damage reduction for increased survivability',
      tier: 'Expert',
      cooldownMs: 20000,           // 20 seconds
      effectType: 'shield',
      targetType: 'self',
      power: 40,                   // flat 40 HP absorb shield on self (not a % reduction)
    },
    ability_2: {
      id: 'paladin_divine_intervention',
      name: 'Divine Intervention',
      description: 'Party invulnerability shield',
      tier: 'Master',
      cooldownMs: 45000,           // 45 seconds (very powerful)
      effectType: 'shield',
      targetType: 'party',
      power: 30,                   // flat 30 HP absorb shield on each party member (not a %)
    },
  },

  oathbreaker: {
    ability_1: {
      id: 'oathbreaker_dark_smite',
      name: 'Dark Smite',
      description: 'Life steal attack that heals self',
      tier: 'Expert',
      cooldownMs: 12000,           // 12 seconds
      effectType: 'damage',        // Damage with self-heal (handled specially)
      targetType: 'boss',
      power: 70,                   // Moderate damage + heal
    },
    ability_2: {
      id: 'oathbreaker_aura_of_dread',
      name: 'Aura of Dread',
      description: 'Enemy debuff that weakens opponents',
      tier: 'Master',
      cooldownMs: 25000,           // 25 seconds
      effectType: 'debuff',
      targetType: 'boss',
      power: 0,
      debuffType: 'attack_slow',   // Reduces boss attack speed
      durationMs: 8000,            // 8 second active debuff duration
    },
  },

  // ========== HEALER CLASSES ==========
  cleric: {
    ability_1: {
      id: 'cleric_greater_heal',
      name: 'Greater Heal',
      description: 'Enhanced healing with increased power',
      tier: 'Expert',
      cooldownMs: 12000,           // 12 seconds
      effectType: 'heal',
      targetType: 'single',        // Lowest HP ally
      power: 50,                   // Strong single-target heal
    },
    ability_2: {
      id: 'cleric_resurrection',
      name: 'Resurrection',
      description: 'Instant revive without channeling',
      tier: 'Master',
      cooldownMs: 45000,           // 45 seconds (powerful utility)
      effectType: 'heal',
      targetType: 'single',        // One downed ally
      power: 50,                   // Revive at 50% HP
    },
  },

  bard: {
    ability_1: {
      id: 'bard_inspire',
      name: 'Inspire',
      description: 'Team damage buff to boost party DPS',
      tier: 'Expert',
      cooldownMs: 20000,           // 20 seconds
      effectType: 'buff',
      targetType: 'party',
      power: 30,                   // +30% damage to party
      buffType: 'damage_boost',
      durationMs: 10000,           // 10 second active buff duration
    },
    ability_2: {
      id: 'bard_ballad_of_heroes',
      name: 'Ballad of Heroes',
      description: 'Team heal over time effect',
      tier: 'Master',
      cooldownMs: 30000,           // 30 seconds
      effectType: 'heal',
      targetType: 'party',
      power: 25,                   // Party-wide heal
    },
  },

  // ========== DPS CLASSES ==========
  ranger: {
    ability_1: {
      id: 'ranger_volley',
      name: 'Volley',
      description: 'Multi-target shot that damages multiple enemies',
      tier: 'Expert',
      cooldownMs: 10000,           // 10 seconds
      effectType: 'damage',
      targetType: 'boss',
      power: 90,                   // Solid damage
    },
    ability_2: {
      id: 'ranger_eagle_eye',
      name: 'Eagle Eye',
      description: 'Critical hit bonus for increased damage',
      tier: 'Master',
      cooldownMs: 20000,           // 20 seconds
      effectType: 'buff',
      targetType: 'self',
      power: 40,                   // +40% crit chance
      buffType: 'crit_boost',
      durationMs: 10000,           // 10 second active buff duration
    },
  },

  rogue: {
    ability_1: {
      id: 'rogue_backstab',
      name: 'Backstab',
      description: 'Bonus damage from stealth positioning',
      tier: 'Expert',
      cooldownMs: 8000,            // 8 seconds (quick for sustained DPS)
      effectType: 'damage',
      targetType: 'boss',
      power: 120,                  // High burst damage
    },
    ability_2: {
      id: 'rogue_shadow_step',
      name: 'Shadow Step',
      description: 'Dodge incoming attacks with quick movement',
      tier: 'Master',
      cooldownMs: 25000,           // 25 seconds
      effectType: 'buff',
      targetType: 'self',
      power: 0,                    // Dodge buff (no numeric value)
      buffType: 'dodge',
      durationMs: 10000,           // 10 second active buff duration
    },
  },

  sorcerer: {
    ability_1: {
      id: 'sorcerer_fireball',
      name: 'Fireball',
      description: 'Area of effect damage spell',
      tier: 'Expert',
      cooldownMs: 10000,           // 10 seconds
      effectType: 'damage',
      targetType: 'boss',
      power: 100,                  // High burst damage
    },
    ability_2: {
      id: 'sorcerer_meteor_strike',
      name: 'Meteor Strike',
      description: 'Massive single-target damage',
      tier: 'Master',
      cooldownMs: 25000,           // 25 seconds
      effectType: 'damage',
      targetType: 'boss',
      power: 200,                  // Very high damage, long cooldown
    },
  },

  wizard: {
    ability_1: {
      id: 'wizard_arcane_missile',
      name: 'Arcane Missile',
      description: 'Guaranteed hit with reliable damage',
      tier: 'Expert',
      cooldownMs: 8000,            // 8 seconds
      effectType: 'damage',
      targetType: 'boss',
      power: 85,                   // Reliable damage
    },
    ability_2: {
      id: 'wizard_time_warp',
      name: 'Time Warp',
      description: 'Cooldown reduction for faster ability usage',
      tier: 'Master',
      cooldownMs: 35000,           // 35 seconds (powerful utility)
      effectType: 'buff',
      targetType: 'party',
      power: 0,                    // Cooldown reduction (special effect)
      buffType: 'cooldown_reduction',
      durationMs: 10000,           // 10 second active buff duration
    },
  },

  monk: {
    ability_1: {
      id: 'monk_flurry_of_blows',
      name: 'Flurry of Blows',
      description: 'Rapid sequence of attacks',
      tier: 'Expert',
      cooldownMs: 10000,           // 10 seconds
      effectType: 'damage',
      targetType: 'boss',
      power: 110,                  // High sustained DPS
    },
    ability_2: {
      id: 'monk_inner_peace',
      name: 'Inner Peace',
      description: 'Self-heal combined with damage boost',
      tier: 'Master',
      cooldownMs: 20000,           // 20 seconds
      effectType: 'heal',          // Hybrid ability
      targetType: 'self',
      power: 40,                   // Self-heal amount
    },
  },
};

/**
 * Helper function to get ability config by class and ability ID
 * @param avatarClass The player's class
 * @param abilityId The ability ID to look up
 * @returns AbilityDefinition or null if not found
 */
export function getAbilityConfig(
  avatarClass: AvatarClass,
  abilityId: string
): AbilityDefinition | null {
  const classAbilities = CLASS_ABILITY_CONFIGS[avatarClass];
  if (!classAbilities) return null;

  if (classAbilities.ability_1.id === abilityId) {
    return classAbilities.ability_1;
  }
  if (classAbilities.ability_2.id === abilityId) {
    return classAbilities.ability_2;
  }

  return null;
}

// =============================================================================
// Event Payload Interfaces
// =============================================================================

/**
 * Emitted when a player uses an ability
 */
export interface AbilityUsedPayload {
  lobbyId: string;
  playerId: string;
  abilityId: string;
  abilityName: string;
  effectType: AbilityEffectType;
  targetType: AbilityTargetType;
}

/**
 * Emitted when a cooldown starts for an ability
 */
export interface AbilityCooldownStartedPayload {
  lobbyId: string;
  playerId: string;
  abilityId: string;
  durationMs: number;
  expiresAt: number;
}

/**
 * Emitted when an ability effect is applied
 */
export interface AbilityEffectAppliedPayload {
  lobbyId: string;
  playerId: string;
  abilityId: string;
  effectType: AbilityEffectType;
  targetIds: string[];          // Player IDs or 'boss'
  value: number;                // Damage/heal amount or buff power
  buffType?: BuffType;          // Populated for buff abilities
  debuffType?: DebuffType;      // Populated for debuff abilities
  durationMs?: number;          // Active duration of the buff/debuff in ms
}
