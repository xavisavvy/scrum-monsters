import {
  Eye, Flame, Footprints, Hand, Heart, Hourglass, ListMusic, Music, Shield, ShieldAlert,
  ShieldPlus, Skull, Sunrise, Sword, Swords, Wand2, Wind, Zap, ChevronsUp, ScanSearch, PackagePlus,
  type LucideIcon,
} from 'lucide-react';

/** The ids of CLASS_ABILITY_CONFIGS; the test checks that none is missing. */
export type AbilityId =
  | 'warrior_shield_bash' | 'warrior_berserker_rage'
  | 'paladin_holy_shield' | 'paladin_divine_intervention'
  | 'oathbreaker_dark_smite' | 'oathbreaker_aura_of_dread'
  | 'cleric_greater_heal' | 'cleric_resurrection'
  | 'bard_inspire' | 'bard_ballad_of_heroes'
  | 'ranger_volley' | 'ranger_eagle_eye'
  | 'rogue_backstab' | 'rogue_shadow_step'
  | 'sorcerer_fireball' | 'sorcerer_meteor_strike'
  | 'wizard_arcane_missile' | 'wizard_time_warp'
  | 'monk_flurry_of_blows' | 'monk_inner_peace'
  | 'artificer_weak_point' | 'artificer_supply_drop';

/** One icon per ability, for the round buttons of phones (UI-SPEC icon table). */
export const ABILITY_ICONS: Record<AbilityId, LucideIcon> = {
  warrior_shield_bash: ShieldAlert,
  warrior_berserker_rage: Flame,
  paladin_holy_shield: Shield,
  paladin_divine_intervention: ShieldPlus,
  oathbreaker_dark_smite: Sword,
  oathbreaker_aura_of_dread: Skull,
  cleric_greater_heal: Heart,
  cleric_resurrection: Sunrise,
  bard_inspire: Music,
  bard_ballad_of_heroes: ListMusic,
  ranger_volley: ChevronsUp,
  ranger_eagle_eye: Eye,
  rogue_backstab: Swords,
  rogue_shadow_step: Footprints,
  sorcerer_fireball: Flame,
  sorcerer_meteor_strike: Zap,
  wizard_arcane_missile: Wand2,
  wizard_time_warp: Hourglass,
  monk_flurry_of_blows: Hand,
  monk_inner_peace: Wind,
  artificer_weak_point: ScanSearch,
  artificer_supply_drop: PackagePlus,
};
