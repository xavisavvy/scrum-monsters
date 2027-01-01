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
export type DebuffType = 'attack_slow' | 'exposed';

/** Debuffs a boss puts on players. */
export type PlayerDebuffType = 'silenced' | 'drained';

/** Effects that sit on the boss. 'phased_out' is the boss's own, so it stays out of DebuffType. */
export type BossEffectType = DebuffType | 'phased_out';

/** Every kind of active effect the EffectStore tracks (player buffs and debuffs, summed shield, boss effects). */
export type ActiveEffectType = BuffType | 'shield' | PlayerDebuffType | BossEffectType;

/** D-01: a critical hit deals this multiple of the normal damage. */
export const CRIT_DAMAGE_MULTIPLIER = 2;

/** Fallback duration for a buff/debuff that defines no durationMs (today's literal in domains/index.ts). */
export const DEFAULT_BUFF_DURATION_MS = 10000;

/** D-08: each shield layer carries its own 15s timer. */
export const DEFAULT_SHIELD_DURATION_MS = 15000;

/** D-09: shield-layer source key for the Shield item (one layer per source). */
export const ITEM_SHIELD_SOURCE = 'item:shield';

/** Buff source key for item buffs (one entry per source, strongest applies; review WR-04). */
export const ITEM_BUFF_SOURCE = 'item:buff';

/**
 * Effect type categorizes what an ability does mechanically
 */
export type AbilityEffectType =
  | 'damage'   // Deal damage to boss
  | 'heal'     // Restore HP to allies
  | 'buff'     // Increase ally stats temporarily
  | 'debuff'   // Decrease enemy stats temporarily
  | 'taunt'    // Force boss targeting
  | 'shield'   // Flat HP absorb layer with its own timer
  | 'supply';  // Hand out random items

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
  /**
   * Strength of the effect. Units depend on effectType/buffType/debuffType:
   * - damage / heal / shield: HP
   * - damage_boost: percent extra damage
   * - crit_boost: percent crit chance (a crit deals CRIT_DAMAGE_MULTIPLIER x damage)
   * - dodge: percent chance to dodge each incoming hit
   * - cooldown_reduction: percent shorter for cooldowns started while active
   * - attack_slow: percent added to the boss attack interval (D-06)
   * - exposed: percent extra damage the boss takes
   * - supply: number of items handed out
   */
  power: number;
  buffType?: BuffType;           // Buff kind (narrowed from bare string)
  debuffType?: DebuffType;       // Debuff kind (narrowed from bare string)
  durationMs?: number;           // Active duration of the buff/debuff in ms (distinct from cooldownMs)
}

/** An ability definition before its description is generated (D-15). */
export type AbilityDefinitionInput = Omit<AbilityDefinition, 'description'>;

function formatSeconds(ms: number): string {
  return `${(Math.round(ms / 100) / 10).toString().replace(/\.0$/, '')}s`;
}

/** D-15: the player-facing effect text, built only from the definition's numbers. */
export function describeAbility(def: AbilityDefinitionInput): string {
  const { power, targetType } = def;
  switch (def.effectType) {
    case 'damage':
      return `Deals ${power} damage to the boss`;
    case 'heal':
      if (targetType === 'party') return `Heals every fighting ally for ${power} HP`;
      if (targetType === 'self') return `Heals you for ${power} HP`;
      return `Heals the lowest-HP fighting ally for ${power} HP`;
    case 'buff': {
      const s = formatSeconds(def.durationMs ?? DEFAULT_BUFF_DURATION_MS);
      const party = targetType === 'party';
      switch (def.buffType) {
        case 'damage_boost':
          return party
            ? `+${power}% damage for every fighting ally for ${s}`
            : `+${power}% damage for ${s}`;
        case 'crit_boost':
          return `${power}% chance per hit to crit for ${CRIT_DAMAGE_MULTIPLIER}x damage for ${s}`;
        case 'dodge':
          return `${power}% chance to dodge each hit for ${s}`;
        case 'cooldown_reduction':
          return party
            ? `Cooldowns started in the next ${s} are ${power}% shorter for every fighting ally`
            : `Cooldowns started in the next ${s} are ${power}% shorter`;
        default:
          return `Buff of ${power} for ${s}`;
      }
    }
    case 'shield': {
      const s = formatSeconds(def.durationMs ?? DEFAULT_SHIELD_DURATION_MS);
      return targetType === 'party'
        ? `Gives every fighting ally a shield that absorbs ${power} damage for ${s}, stacks with other shields`
        : `Absorbs ${power} damage for ${s}, stacks with other shields`;
    }
    case 'debuff': {
      const s = formatSeconds(def.durationMs ?? DEFAULT_BUFF_DURATION_MS);
      switch (def.debuffType) {
        case 'exposed':
          return `The boss takes ${power}% more damage for ${s}. The team attack is not boosted.`;
        default:
          return `Boss waits ${power}% longer between attacks for ${s}`;
      }
    }
    case 'taunt':
      return 'Makes the boss focus on you';
    case 'supply':
      // One item goes to the caster, the rest to one ally each.
      return `Gives ${power} random items. You get one, and so do the ${power - 1} allies holding the fewest.`;
  }
}

/**
 * Raw ability numbers for all 11 classes (descriptions are generated from them).
 * Each class has exactly 2 abilities (ability_1, ability_2)
 */
const ABILITY_DEFINITIONS: Record<AvatarClass, {
  ability_1: AbilityDefinitionInput;
  ability_2: AbilityDefinitionInput;
}> = {
  // ========== TANK CLASSES ==========
  warrior: {
    ability_1: {
      id: 'warrior_shield_bash',
      name: 'Shield Bash',
      tier: 'Expert',
      cooldownMs: 15000,           // 15 seconds
      effectType: 'damage',
      targetType: 'boss',
      power: 80,                   // Moderate damage
    },
    ability_2: {
      id: 'warrior_berserker_rage',
      name: 'Berserker Rage',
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
      tier: 'Expert',
      cooldownMs: 20000,           // 20 seconds
      effectType: 'shield',
      targetType: 'self',
      power: 40,                   // flat 40 HP absorb shield on self (not a % reduction)
      durationMs: DEFAULT_SHIELD_DURATION_MS, // each shield layer's own timer (D-08)
    },
    ability_2: {
      id: 'paladin_divine_intervention',
      name: 'Divine Intervention',
      tier: 'Master',
      cooldownMs: 45000,           // 45 seconds (very powerful)
      effectType: 'shield',
      targetType: 'party',
      power: 30,                   // flat 30 HP absorb shield on each party member (not a %)
      durationMs: DEFAULT_SHIELD_DURATION_MS, // each shield layer's own timer (D-08)
    },
  },

  oathbreaker: {
    ability_1: {
      id: 'oathbreaker_dark_smite',
      name: 'Dark Smite',
      tier: 'Expert',
      cooldownMs: 12000,           // 12 seconds
      effectType: 'damage',        // Damage with self-heal (handled specially)
      targetType: 'boss',
      power: 70,                   // Moderate damage + heal
    },
    ability_2: {
      id: 'oathbreaker_aura_of_dread',
      name: 'Aura of Dread',
      tier: 'Master',
      cooldownMs: 25000,           // 25 seconds
      effectType: 'debuff',
      targetType: 'boss',
      power: 40,                   // +40% added to the boss attack interval (D-06)
      debuffType: 'attack_slow',   // Reduces boss attack speed
      durationMs: 8000,            // 8 second active debuff duration
    },
  },

  // ========== HEALER CLASSES ==========
  cleric: {
    ability_1: {
      id: 'cleric_greater_heal',
      name: 'Greater Heal',
      tier: 'Expert',
      cooldownMs: 12000,           // 12 seconds
      effectType: 'heal',
      targetType: 'single',        // Lowest HP ally
      power: 50,                   // Strong single-target heal
    },
    ability_2: {
      id: 'cleric_resurrection',
      name: 'Resurrection',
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
      tier: 'Expert',
      cooldownMs: 10000,           // 10 seconds
      effectType: 'damage',
      targetType: 'boss',
      power: 90,                   // Solid damage
    },
    ability_2: {
      id: 'ranger_eagle_eye',
      name: 'Eagle Eye',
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
      tier: 'Expert',
      cooldownMs: 8000,            // 8 seconds (quick for sustained DPS)
      effectType: 'damage',
      targetType: 'boss',
      power: 120,                  // High burst damage
    },
    ability_2: {
      id: 'rogue_shadow_step',
      name: 'Shadow Step',
      tier: 'Master',
      cooldownMs: 25000,           // 25 seconds
      effectType: 'buff',
      targetType: 'self',
      power: 50,                   // 50% chance to dodge each incoming hit (D-03)
      buffType: 'dodge',
      durationMs: 10000,           // 10 second active buff duration
    },
  },

  sorcerer: {
    ability_1: {
      id: 'sorcerer_fireball',
      name: 'Fireball',
      tier: 'Expert',
      cooldownMs: 10000,           // 10 seconds
      effectType: 'damage',
      targetType: 'boss',
      power: 100,                  // High burst damage
    },
    ability_2: {
      id: 'sorcerer_meteor_strike',
      name: 'Meteor Strike',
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
      tier: 'Expert',
      cooldownMs: 8000,            // 8 seconds
      effectType: 'damage',
      targetType: 'boss',
      power: 85,                   // Reliable damage
    },
    ability_2: {
      id: 'wizard_time_warp',
      name: 'Time Warp',
      tier: 'Master',
      cooldownMs: 35000,           // 35 seconds (powerful utility)
      effectType: 'buff',
      targetType: 'party',
      power: 30,                   // cooldowns started while active are 30% shorter (D-05)
      buffType: 'cooldown_reduction',
      durationMs: 10000,           // 10 second active buff duration
    },
  },

  monk: {
    ability_1: {
      id: 'monk_flurry_of_blows',
      name: 'Flurry of Blows',
      tier: 'Expert',
      cooldownMs: 10000,           // 10 seconds
      effectType: 'damage',
      targetType: 'boss',
      power: 110,                  // High sustained DPS
    },
    ability_2: {
      id: 'monk_inner_peace',
      name: 'Inner Peace',
      tier: 'Master',
      cooldownMs: 20000,           // 20 seconds
      effectType: 'heal',          // Hybrid ability
      targetType: 'self',
      power: 40,                   // Self-heal amount
    },
  },

  artificer: {
    ability_1: {
      id: 'artificer_weak_point',
      name: 'Weak Point',
      tier: 'Expert',
      cooldownMs: 20000,           // 20 seconds
      effectType: 'debuff',
      targetType: 'boss',
      power: 25,                   // +25% damage taken (D-02)
      debuffType: 'exposed',
      durationMs: 8000,            // 8 second active debuff duration
    },
    ability_2: {
      id: 'artificer_supply_drop',
      name: 'Supply Drop',
      tier: 'Master',
      cooldownMs: 60000,           // 60 seconds (D-03)
      effectType: 'supply',
      targetType: 'party',
      power: 3,                    // items handed out (D-04)
    },
  },
};

/**
 * Complete ability configurations for all 11 classes, with descriptions
 * generated from each definition's numbers (D-15).
 */
export const CLASS_ABILITY_CONFIGS = Object.fromEntries(
  Object.entries(ABILITY_DEFINITIONS).map(([cls, defs]) => [
    cls,
    {
      ability_1: { ...defs.ability_1, description: describeAbility(defs.ability_1) },
      ability_2: { ...defs.ability_2, description: describeAbility(defs.ability_2) },
    },
  ]),
) as Record<AvatarClass, { ability_1: AbilityDefinition; ability_2: AbilityDefinition }>;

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
 * Emitted when one player's running ability cooldowns are finished early
 */
export interface AbilityCooldownsResetPayload {
  lobbyId: string;
  playerId: string;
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
