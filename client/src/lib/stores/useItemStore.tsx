import { create } from 'zustand';
import { useEffect } from 'react';
import { useWebSocket } from './useWebSocket';
import { useGameState } from './useGameState';
import { ItemType, ITEM_DEFINITIONS } from '@shared/itemTypes';

/**
 * Item display information for UI rendering
 */
interface ItemDisplayInfo {
  name: string;
  icon: string;
  /** Tailwind text class for the count. */
  color: string;
  /** Tailwind border class. */
  borderColor: string;
  /** The same colour, for inline styles. */
  hex: string;
  description: string;
}

/**
 * Item store state
 */
interface ItemStoreState {
  inventory: Map<ItemType, number>; // Current player's items
  pendingItem: string | null; // Optimistic UI to prevent spam

  // Actions
  handleItemAwarded: (data: { playerId: string; itemType: string; newCount: number; seq: number; timestamp: number }) => void;
  handleItemUsed: (data: { playerId: string; itemType: string; remainingCount: number; seq: number; timestamp: number }) => void;
  handleItemEffectApplied: (data: { playerId: string; itemType: string; effectType: string; value: number; seq: number; timestamp: number }) => void;
  useItem: (itemType: ItemType) => void;
  resetInventory: () => void;
}

/**
 * Get display information for an item type
 */
export function getItemDisplayInfo(itemType: ItemType): ItemDisplayInfo {
  const def = ITEM_DEFINITIONS[itemType];

  const displayInfo: Record<ItemType, Omit<ItemDisplayInfo, 'name' | 'description'>> = {
    heal_potion: {
      icon: '💚', // Green heart
      color: 'text-[#4ADE80]',
      borderColor: 'border-[#4ADE80]',
      hex: '#4ADE80',
    },
    damage_boost: {
      icon: '⚔️', // Sword
      color: 'text-[#F87171]',
      borderColor: 'border-[#F87171]',
      hex: '#F87171',
    },
    shield: {
      icon: '🛡️', // Shield
      color: 'text-[#60A5FA]',
      borderColor: 'border-[#60A5FA]',
      hex: '#60A5FA',
    },
    bomb: {
      icon: '💣', // Bomb
      color: 'text-[#FB923C]',
      borderColor: 'border-[#FB923C]',
      hex: '#FB923C',
    },
    revive_token: {
      icon: '🕊️', // Dove
      color: 'text-[#FACC15]',
      borderColor: 'border-[#FACC15]',
      hex: '#FACC15',
    },
    cold_brew: {
      icon: '🥤', // Cup with straw
      color: 'text-[#E7D3B8]',
      borderColor: 'border-[#E7D3B8]',
      hex: '#E7D3B8',
    },
    cleanse: {
      icon: '🧼', // Soap
      color: 'text-[#F0ABFC]',
      borderColor: 'border-[#F0ABFC]',
      hex: '#F0ABFC',
    },
  };

  return {
    name: def.name,
    description: def.description,
    ...displayInfo[itemType],
  };
}

/**
 * Zustand store for player item inventory
 */
export const useItemStore = create<ItemStoreState>((set, get) => ({
  // Initial state
  inventory: new Map(),
  pendingItem: null,

  // Actions
  handleItemAwarded: (data) => {
    const { playerId, itemType, newCount } = data;
    const currentPlayer = useGameState.getState().currentPlayer;

    if (currentPlayer && playerId === currentPlayer.id) {
      const newInventory = new Map(get().inventory);
      newInventory.set(itemType as ItemType, newCount);
      set({ inventory: newInventory });
    }
  },

  handleItemUsed: (data) => {
    const { playerId, itemType, remainingCount } = data;
    const currentPlayer = useGameState.getState().currentPlayer;

    if (currentPlayer && playerId === currentPlayer.id) {
      const newInventory = new Map(get().inventory);
      if (remainingCount === 0) {
        newInventory.delete(itemType as ItemType);
      } else {
        newInventory.set(itemType as ItemType, remainingCount);
      }
      set({ inventory: newInventory, pendingItem: null });
    }
  },

  handleItemEffectApplied: (data) => {
    // Optional: trigger visual feedback based on effectType
    // For now, just clear pending state when effect lands
    const currentPlayer = useGameState.getState().currentPlayer;
    if (currentPlayer && data.playerId === currentPlayer.id) {
      set({ pendingItem: null });
    }
  },

  useItem: (itemType: ItemType) => {
    const socket = useWebSocket.getState().socket;
    if (!socket) return;

    const count = get().inventory.get(itemType) ?? 0;
    if (count === 0) return;
    if (get().pendingItem) return; // Already using an item

    // Set pending for optimistic UI
    set({ pendingItem: itemType });

    // Emit to server
    socket.emit('use_item', { itemType });
  },

  resetInventory: () => {
    set({ inventory: new Map(), pendingItem: null });
  },
}));

/**
 * Hook to sync item events from server.
 * Called once in GamePage: items are awarded when a ticket closes, which is
 * also when BattleScreen remounts, so the listener must outlive it.
 */
export function useItemSync() {
  const socket = useWebSocket(state => state.socket);
  // Select the actions only, so inventory changes don't re-render the caller.
  const handleItemAwarded = useItemStore(state => state.handleItemAwarded);
  const handleItemUsed = useItemStore(state => state.handleItemUsed);
  const handleItemEffectApplied = useItemStore(state => state.handleItemEffectApplied);

  useEffect(() => {
    if (!socket) return;

    // Listen for item events
    socket.on('item:awarded', handleItemAwarded);
    socket.on('item:used', handleItemUsed);
    socket.on('item:effect_applied', handleItemEffectApplied);

    return () => {
      socket.off('item:awarded', handleItemAwarded);
      socket.off('item:used', handleItemUsed);
      socket.off('item:effect_applied', handleItemEffectApplied);
    };
  }, [socket, handleItemAwarded, handleItemUsed, handleItemEffectApplied]);
}
