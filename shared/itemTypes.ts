/**
 * Item System Type Definitions
 *
 * Defines types and constants for session-scoped combat consumables.
 * Items are temporary inventory that exists only during a game session.
 */

import type { PlayerDebuffType } from './abilityTypes';

/**
 * Available item types in the game
 */
export type ItemType =
  | 'heal_potion'
  | 'damage_boost'
  | 'shield'
  | 'bomb'
  | 'revive_token'
  | 'cold_brew'
  | 'cleanse';

/**
 * Item definition with effect mechanics
 */
export interface ItemDefinition {
  id: ItemType;
  name: string;
  /** The short effect shown on buttons and rows, 25 characters at most. */
  description: string;
  effectType: 'heal' | 'buff' | 'shield' | 'damage' | 'revive' | 'cooldown_reset' | 'cleanse';
  /** heal, shield, damage: HP. buff: damage multiplier. revive: percent of max HP. */
  power: number;
  durationMs: number | null;
  /** Relative odds of a random drop (D-15). */
  dropWeight: number;
}

const HEAL_POTION_HP = 30;
const DAMAGE_BOOST_MULTIPLIER = 1.5;
const DAMAGE_BOOST_MS = 10000;
const SHIELD_HP = 50;
const SHIELD_MS = 15000;
const BOMB_DAMAGE = 100;
const REVIVE_TOKEN_HP_PERCENT = 50;

/**
 * Complete item configurations. The order here is the order items are shown in
 * everywhere (ITEM_ORDER), and every entry can drop.
 */
export const ITEM_DEFINITIONS: Record<ItemType, ItemDefinition> = {
  heal_potion: {
    id: 'heal_potion',
    name: 'Heal Potion',
    description: `Restores ${HEAL_POTION_HP} HP`,
    effectType: 'heal',
    power: HEAL_POTION_HP,
    durationMs: null, // Instant effect
    dropWeight: 2,
  },
  damage_boost: {
    id: 'damage_boost',
    name: 'Damage Boost',
    description: `+${Math.round((DAMAGE_BOOST_MULTIPLIER - 1) * 100)}% damage for ${DAMAGE_BOOST_MS / 1000}s`,
    effectType: 'buff',
    power: DAMAGE_BOOST_MULTIPLIER,
    durationMs: DAMAGE_BOOST_MS,
    dropWeight: 2,
  },
  shield: {
    id: 'shield',
    name: 'Shield Charm',
    description: `Blocks ${SHIELD_HP} damage for ${SHIELD_MS / 1000}s`,
    effectType: 'shield',
    power: SHIELD_HP, // Damage absorbed
    durationMs: SHIELD_MS,
    dropWeight: 2,
  },
  bomb: {
    id: 'bomb',
    name: 'Bomb',
    description: `Hits the boss for ${BOMB_DAMAGE}`,
    effectType: 'damage',
    power: BOMB_DAMAGE,
    durationMs: null,
    dropWeight: 2,
  },
  revive_token: {
    id: 'revive_token',
    name: 'Revive Token',
    description: 'Revives a downed ally',
    effectType: 'revive',
    power: REVIVE_TOKEN_HP_PERCENT,
    durationMs: null,
    dropWeight: 1,
  },
  cold_brew: {
    id: 'cold_brew',
    name: 'Cold Brew',
    description: 'Resets ability cooldowns',
    effectType: 'cooldown_reset',
    power: 0,
    durationMs: null,
    dropWeight: 2,
  },
  cleanse: {
    id: 'cleanse',
    name: 'Cleanse',
    description: 'Ends silence and Drained',
    effectType: 'cleanse',
    power: 0,
    durationMs: null,
    dropWeight: 1,
  },
};

/** Every item, in display order. */
export const ITEM_ORDER: readonly ItemType[] = Object.keys(ITEM_DEFINITIONS) as ItemType[];

/**
 * Player item inventory (tracks count per item type)
 */
export type ItemInventory = Map<ItemType, number>;

/**
 * Maximum items of each type a player can hold
 */
export const MAX_ITEMS_PER_TYPE = 5;

// =============================================================================
// Event Payload Interfaces
// =============================================================================

/**
 * Emitted when a player is awarded an item
 */
export interface ItemAwardedPayload {
  lobbyId: string;
  playerId: string;
  itemType: ItemType;
  newCount: number;
  /** Set when another player gave the item. */
  fromPlayerId?: string;
}

/**
 * Emitted when a player uses an item
 */
export interface ItemUsedPayload {
  lobbyId: string;
  playerId: string;
  itemType: ItemType;
  remainingCount: number;
}

/**
 * Emitted when an item effect is applied
 */
export interface ItemEffectAppliedPayload {
  lobbyId: string;
  playerId: string;
  itemType: ItemType;
  effectType: string;
  value: number;
  durationMs: number | null;
  targetIds: string[];
  /** Debuffs a Cleanse removed. */
  removed?: PlayerDebuffType[];
}

// =============================================================================
// Helper Functions
// =============================================================================

/**
 * Get item definition by type
 */
export function getItemDefinition(itemType: ItemType): ItemDefinition {
  return ITEM_DEFINITIONS[itemType];
}

/**
 * Pick a random item by drop weight (D-15).
 * @param rng returns a number in [0, 1)
 * @param allowed the items to pick among, not empty
 */
export function selectRandomItemType(
  rng: () => number = Math.random,
  allowed: readonly ItemType[] = ITEM_ORDER,
): ItemType {
  const total = allowed.reduce((sum, type) => sum + ITEM_DEFINITIONS[type].dropWeight, 0);
  let roll = rng() * total;
  for (const type of allowed) {
    roll -= ITEM_DEFINITIONS[type].dropWeight;
    if (roll < 0) return type;
  }
  return allowed[allowed.length - 1]; // rounding
}
