import { create } from 'zustand';
import { subscribeWithSelector } from 'zustand/middleware';
import { toast } from 'sonner';
import { CLASS_ABILITY_CONFIGS } from '@shared/abilityTypes';
import { MasteryTier, ClassMasteryXPCurve, MASTERY_TIERS } from '@shared/classMasteryTypes';
import { isSimpleMode } from '@shared/gameMode';
import { useGameState } from './useGameState';

/** "Artificer: Weak Point unlocked", with every ability gained between the two tiers. */
function promotionDetails(avatarClass: string, oldTier: string, newTier: string): string {
  const xp = (tier: string) => MASTERY_TIERS[tier as MasteryTier]?.xpRequired ?? 0;
  const abilities = CLASS_ABILITY_CONFIGS[avatarClass as keyof typeof CLASS_ABILITY_CONFIGS];
  const gained = [abilities?.ability_1, abilities?.ability_2]
    .filter(ability => ability && xp(ability.tier) > xp(oldTier) && xp(ability.tier) <= xp(newTier))
    .map(ability => ability!.name);
  const name = avatarClass.charAt(0).toUpperCase() + avatarClass.slice(1);
  return gained.length ? `${name}: ${gained.join(' and ')} unlocked` : name;
}

interface ClassMasteryState {
  // Per-class mastery data: avatarClass → { classXP, currentTier }
  masteryData: Record<string, { classXP: number; currentTier: MasteryTier }>;

  // Actions
  handleXPAwarded: (data: { playerId: string; avatarClass: string; amount: number; source: string; newTotal: number }) => void;
  handleTierUp: (data: { playerId: string; avatarClass: string; oldTier: string; newTier: string }) => void;
  handleSync: (data: { playerId: string; masteryData: Record<string, { classXP: number; currentTier: string }> }) => void;
  reset: () => void;

  // Computed helpers
  getMasteryForClass: (avatarClass: string) => { classXP: number; currentTier: MasteryTier } | null;
  getProgressToNextTier: (avatarClass: string) => { current: number; needed: number; percentage: number; currentTier: MasteryTier; nextTier: MasteryTier | null };
}

// Instance of the XP curve calculator
const xpCurve = new ClassMasteryXPCurve();

export const useClassMastery = create<ClassMasteryState>()(
  subscribeWithSelector((set, get) => ({
    // Initial state
    masteryData: {},

    // Actions
    handleXPAwarded: (data) => {
      const { masteryData } = get();

      // Update masteryData[avatarClass].classXP to newTotal
      const currentTier = xpCurve.calculateTier(data.newTotal);

      set({
        masteryData: {
          ...masteryData,
          [data.avatarClass]: {
            classXP: data.newTotal,
            currentTier,
          },
        },
      });
    },

    handleTierUp: (data) => {
      // Simple has no abilities, so a promotion would mean nothing there.
      const lobby = useGameState.getState().currentLobby;
      if (lobby && isSimpleMode(lobby)) return;
      toast.success(`Promoted to ${data.newTier}!`, {
        id: 'mastery-tier-up',
        description: promotionDetails(data.avatarClass, data.oldTier, data.newTier),
        duration: 4000,
      });
    },

    handleSync: (data) => {
      // Replace entire masteryData with synced data
      const syncedMasteryData: Record<string, { classXP: number; currentTier: MasteryTier }> = {};

      Object.entries(data.masteryData).forEach(([avatarClass, masteryInfo]) => {
        syncedMasteryData[avatarClass] = {
          classXP: masteryInfo.classXP,
          currentTier: masteryInfo.currentTier as MasteryTier,
        };
      });

      set({ masteryData: syncedMasteryData });
    },

    reset: () => {
      set({
        masteryData: {},
      });
    },

    // Computed helpers
    getMasteryForClass: (avatarClass: string) => {
      const { masteryData } = get();
      return masteryData[avatarClass] || null;
    },

    getProgressToNextTier: (avatarClass: string) => {
      const { masteryData } = get();
      const classData = masteryData[avatarClass];

      if (!classData) {
        // No data for this class yet - return default Novice state
        return {
          current: 0,
          needed: 1000, // Expert threshold
          percentage: 0,
          currentTier: 'Novice' as MasteryTier,
          nextTier: 'Expert' as MasteryTier,
        };
      }

      return xpCurve.getProgressToNextTier(classData.classXP);
    },
  }))
);
