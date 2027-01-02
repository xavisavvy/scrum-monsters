import { create } from 'zustand';
import { useEffect } from 'react';
import { toast } from 'sonner';
import { useWebSocket } from './useWebSocket';
import { useGameState } from './useGameState';
import { ItemType, ITEM_DEFINITIONS, MAX_ITEMS_PER_TYPE } from '@shared/itemTypes';
import type { PlayerDebuffType } from '@shared/abilityTypes';

/** One toast id for the outcome of your own item, so repeats replace it. */
const ITEM_TOAST = { id: 'item', duration: 2500 };
const FAILED_SENTENCE = "Couldn't use the item. Try again.";
/** How long a use waits for the server's answer. */
const ANSWER_MS = 5000;
/** A Supply Drop's awards arrive as separate messages; this long after the last one they are all in. */
const GIFT_SETTLE_MS = 150;
/** The live region empties again, so the same gain can be read out a second time. */
const ANNOUNCEMENT_MS = 3000;

let answerTimer: ReturnType<typeof setTimeout> | undefined;
let giftTimer: ReturnType<typeof setTimeout> | undefined;
let announcementTimer: ReturnType<typeof setTimeout> | undefined;
/** The awards of your own Supply Drop, until its toast is shown. */
let gifts: Array<{ playerId: string; itemType: ItemType }> = [];

function playerName(id: string | undefined): string {
  const players = useGameState.getState().currentLobby?.players;
  return players?.find((p) => p.id === id)?.name ?? 'A teammate';
}

const itemName = (itemType: ItemType) => ITEM_DEFINITIONS[itemType]?.name ?? 'item';

/** What the caster of a Supply Drop reads, worded by who received how many. */
function supplyDropSentence(ownId: string): string {
  const own = gifts.filter((g) => g.playerId === ownId);
  const names = gifts.filter((g) => g.playerId !== ownId).map((g) => playerName(g.playerId));
  const allies = names.length === 2 ? `${names[0]} and ${names[1]} got one each` : `${names[0]} got one`;
  if (own.length === 0) return `Supply Drop: ${allies}`;
  const yours = own.length === 1 ? `a ${itemName(own[0].itemType)}` : `${own.length} items`;
  return names.length === 0 ? `Supply Drop: you got ${yours}` : `Supply Drop: you got ${yours}, and ${allies}`;
}

function cleanseSentence(removed: PlayerDebuffType[] = []): string | null {
  const silence = removed.includes('silenced');
  const drained = removed.includes('drained');
  if (silence && drained) return 'Silence and Drained removed';
  if (silence) return 'Silence removed';
  return drained ? 'Drained removed' : null;
}

/**
 * Whether the counts belong to a lobby you are no longer in. Nothing to a lobby
 * (a join or a reload) keeps them: the server may have sent them already.
 */
export function shouldResetInventory(previousLobbyId: string | undefined, lobbyId: string | undefined): boolean {
  return !!previousLobbyId && previousLobbyId !== lobbyId;
}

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
  /** The lobby the counts belong to; outlives the page, so another lobby clears them. */
  lobbyId: string | undefined;
  pendingItem: string | null; // Optimistic UI to prevent spam
  /** For a polite live region: the latest item you got, else empty. */
  announcement: string;

  // Actions
  handleItemAwarded: (data: { playerId: string; itemType: string; newCount: number; fromPlayerId?: string; seq: number; timestamp: number }) => void;
  handleItemUsed: (data: { playerId: string; itemType: string; remainingCount: number; seq: number; timestamp: number }) => void;
  handleItemEffectApplied: (data: { playerId: string; itemType: string; effectType: string; value: number; targetIds?: string[]; removed?: PlayerDebuffType[]; seq: number; timestamp: number }) => void;
  /** Replaces every count with the server's (sent on rejoin). */
  handleInventory: (counts: Partial<Record<ItemType, number>>, lobbyId?: string) => void;
  /** Clears the counts of a lobby you are no longer in. */
  enterLobby: (lobbyId: string | undefined) => void;
  /** Ends the wait for an answer. */
  clearPending: () => void;
  /** Ends the wait and says the item was not used. Nothing when none is waiting. */
  failPending: () => void;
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
  lobbyId: undefined,
  pendingItem: null,
  announcement: '',

  // Actions
  handleItemAwarded: (data) => {
    const { playerId, newCount, fromPlayerId } = data;
    const itemType = data.itemType as ItemType;
    const currentPlayer = useGameState.getState().currentPlayer;
    if (!currentPlayer) return;
    const yours = playerId === currentPlayer.id;

    // Your own Supply Drop: the whole lobby gets each award, so collect them all.
    if (fromPlayerId === currentPlayer.id) {
      gifts.push({ playerId, itemType });
      clearTimeout(giftTimer);
      giftTimer = setTimeout(() => {
        toast.success(supplyDropSentence(currentPlayer.id), { id: 'item-supply', duration: 2500 });
        gifts = [];
      }, GIFT_SETTLE_MS);
    }

    if (!yours) return;

    const rose = newCount > (get().inventory.get(itemType) ?? 0);
    const newInventory = new Map(get().inventory);
    newInventory.set(itemType, newCount);
    set({ inventory: newInventory });

    if (fromPlayerId) {
      // A gift's toast is read out, so no second announcement.
      if (fromPlayerId !== currentPlayer.id) {
        toast.success(`${playerName(fromPlayerId)} gave you a ${itemName(itemType)}`, {
          id: `item-gift-${fromPlayerId}`,
          duration: 2500,
        });
      }
    } else if (rose) {
      clearTimeout(announcementTimer);
      set({ announcement: `You got a ${itemName(itemType)}` });
      announcementTimer = setTimeout(() => set({ announcement: '' }), ANNOUNCEMENT_MS);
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
      set({ inventory: newInventory });
      get().clearPending();
    }
  },

  handleItemEffectApplied: (data) => {
    const currentPlayer = useGameState.getState().currentPlayer;
    if (!currentPlayer) return;

    if (data.playerId !== currentPlayer.id) {
      if (data.itemType === 'revive_token' && data.targetIds?.includes(currentPlayer.id)) {
        toast.success(`${playerName(data.playerId)} revived you`, { id: 'item-revived', duration: 2500 });
      }
      return;
    }

    get().clearPending();
    // A Heal Potion shows on the HP bar, so it has no sentence.
    let sentence: string | null = null;
    switch (data.itemType) {
      case 'damage_boost':
      case 'shield':
        sentence = `${itemName(data.itemType)} on`;
        break;
      case 'bomb':
        sentence = `Bomb hit for ${data.value}`;
        break;
      case 'revive_token':
        sentence = `You revived ${playerName(data.targetIds?.[0])}`;
        break;
      case 'cold_brew':
        sentence = 'Cooldowns finished';
        break;
      case 'cleanse':
        sentence = cleanseSentence(data.removed);
        break;
    }
    if (sentence) toast.success(sentence, ITEM_TOAST);
  },

  handleInventory: (counts, lobbyId) => {
    const inventory = new Map<ItemType, number>();
    for (const [type, count] of Object.entries(counts)) {
      if (!Object.prototype.hasOwnProperty.call(ITEM_DEFINITIONS, type)) continue;
      if (!Number.isInteger(count) || count < 1 || count > MAX_ITEMS_PER_TYPE) continue;
      inventory.set(type as ItemType, count);
    }
    // These can arrive before the page notices the new lobby, and must survive that.
    set(lobbyId ? { inventory, lobbyId } : { inventory });
  },

  enterLobby: (lobbyId) => {
    if (shouldResetInventory(get().lobbyId, lobbyId)) get().resetInventory();
    // No lobby yet, as on a page load, is not a lobby: keep the last one to compare with.
    if (lobbyId) set({ lobbyId });
  },

  clearPending: () => {
    clearTimeout(answerTimer);
    set({ pendingItem: null });
  },

  failPending: () => {
    if (!get().pendingItem) return;
    get().clearPending();
    toast.error(FAILED_SENTENCE, ITEM_TOAST);
  },

  useItem: (itemType: ItemType) => {
    const socket = useWebSocket.getState().socket;
    if (!socket) return;

    const count = get().inventory.get(itemType) ?? 0;
    if (count === 0) return;
    if (get().pendingItem) return; // Already using an item

    // Set pending for optimistic UI
    set({ pendingItem: itemType });
    clearTimeout(answerTimer);
    answerTimer = setTimeout(() => get().failPending(), ANSWER_MS);

    // Emit to server
    socket.emit('use_item', { itemType });
  },

  resetInventory: () => {
    clearTimeout(answerTimer);
    clearTimeout(giftTimer);
    clearTimeout(announcementTimer);
    gifts = [];
    set({ inventory: new Map(), pendingItem: null, announcement: '' });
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
  const clearPending = useItemStore(state => state.clearPending);
  const failPending = useItemStore(state => state.failPending);

  useEffect(() => {
    if (!socket) return;

    // Listen for item events
    socket.on('item:awarded', handleItemAwarded);
    socket.on('item:used', handleItemUsed);
    socket.on('item:effect_applied', handleItemEffectApplied);
    // D-14: a refusal keeps the item, so the next one must work. GamePage toasts it.
    socket.on('game_error', clearPending);
    socket.on('disconnect', failPending);

    return () => {
      socket.off('item:awarded', handleItemAwarded);
      socket.off('item:used', handleItemUsed);
      socket.off('item:effect_applied', handleItemEffectApplied);
      socket.off('game_error', clearPending);
      socket.off('disconnect', failPending);
    };
  }, [socket, handleItemAwarded, handleItemUsed, handleItemEffectApplied, clearPending, failPending]);
}
