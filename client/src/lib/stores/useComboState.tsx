import { create } from 'zustand';
import { useEffect } from 'react';
import { useWebSocket } from './useWebSocket';

/**
 * Active combo data displayed to player
 */
interface ActiveCombo {
  comboId: string;
  comboName: string;
  damage: number;
  damageMultiplier: number;
  visualEffect: string;
  isConsensusUltimate: boolean;
  missed?: boolean; // The boss was phased out
  votingDurationMs?: number; // Only for consensus ultimate
  timestamp: number; // When combo was received
}

/**
 * Combo state store
 */
interface ComboState {
  activeCombo: ActiveCombo | null;
  comboHistory: ActiveCombo[]; // Last 5 combos for potential combo counter
  showCombo: (combo: ActiveCombo) => void;
  dismissCombo: () => void;
  clearHistory: () => void;
}

/**
 * Zustand store for combo state tracking
 */
export const useComboState = create<ComboState>((set, get) => ({
  // Initial state
  activeCombo: null,
  comboHistory: [],

  // Actions
  showCombo: (combo: ActiveCombo) => {
    const { comboHistory } = get();
    const updatedHistory = [...comboHistory, combo].slice(-5); // Keep last 5

    set({
      activeCombo: combo,
      comboHistory: updatedHistory,
    });
  },

  dismissCombo: () => {
    set({ activeCombo: null });
  },

  clearHistory: () => {
    set({ comboHistory: [] });
  },
}));

/**
 * Server event sync hook - wire combo events to store
 */
export function useComboSync() {
  const socket = useWebSocket(state => state.socket);
  // Select the action only, so combo state changes don't re-render the caller.
  const showCombo = useComboState(state => state.showCombo);

  useEffect(() => {
    if (!socket) return;

    const handleComboTriggered = (data: {
      comboId: string;
      comboName: string;
      damage: number;
      damageMultiplier: number;
      visualEffect: string;
      missed?: boolean;
    }) => {
      useComboState.getState().showCombo({
        comboId: data.comboId,
        comboName: data.comboName,
        damage: data.damage,
        damageMultiplier: data.damageMultiplier,
        visualEffect: data.visualEffect,
        isConsensusUltimate: false,
        missed: data.missed,
        timestamp: Date.now(),
      });
    };

    const handleConsensusUltimate = (data: {
      damage: number;
      damageMultiplier: number;
      votingDurationMs: number;
    }) => {
      useComboState.getState().showCombo({
        comboId: 'consensus_ultimate',
        comboName: 'Consensus Ultimate',
        damage: data.damage,
        damageMultiplier: data.damageMultiplier,
        visualEffect: 'consensus_blast',
        isConsensusUltimate: true,
        votingDurationMs: data.votingDurationMs,
        timestamp: Date.now(),
      });
    };

    // A combo belongs to the ticket it was made on. The host can move on before its
    // banner has closed; without this it shows again over the next boss.
    const handlePhaseChanged = (data: { newPhase: string }) => {
      if (data.newPhase !== 'reveal' && data.newPhase !== 'discussion') {
        useComboState.getState().dismissCombo();
      }
    };

    socket.on('session:phase_changed', handlePhaseChanged);
    socket.on('combo:triggered', handleComboTriggered);
    socket.on('combo:consensus_ultimate', handleConsensusUltimate);

    return () => {
      socket.off('session:phase_changed', handlePhaseChanged);
      socket.off('combo:triggered', handleComboTriggered);
      socket.off('combo:consensus_ultimate', handleConsensusUltimate);
    };
  }, [socket, showCombo]);
}
