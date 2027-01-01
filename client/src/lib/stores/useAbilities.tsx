import { create } from 'zustand';
import { useEffect } from 'react';
import { toast } from 'sonner';
import { useWebSocket } from './useWebSocket';
import { useGameState } from './useGameState';

/**
 * Individual cooldown tracking state
 */
interface CooldownState {
  abilityId: string;
  startedAt: number;  // Client timestamp when received
  expiresAt: number;  // Server-sent expiration timestamp
  durationMs: number; // Total cooldown duration
}

/**
 * Abilities store state
 */
interface AbilitiesState {
  cooldowns: Map<string, CooldownState>; // abilityId -> CooldownState
  pendingAbility: string | null; // Optimistic UI: disable while request in flight

  // Actions
  startCooldown: (abilityId: string, durationMs: number, expiresAt: number) => void;
  isOnCooldown: (abilityId: string) => boolean;
  getCooldownProgress: (abilityId: string) => number; // 0-100 (0 = just started, 100 = ready)
  getRemainingSeconds: (abilityId: string) => number;
  /** Milliseconds left on the cooldown (0 when ready). */
  getRemainingMs: (abilityId: string) => number;
  clearCooldowns: () => void;
  setPendingAbility: (abilityId: string | null) => void;
  activateAbility: (abilityId: string) => void; // Sets pending + emits socket event
}

/**
 * Cooldown label: one decimal under 10s ("5.6s", rounded up so it never reads 0.0s while
 * cooling), whole seconds above ("12s"). Shows cooldown reductions such as Time Warp's 30%
 * that whole seconds hide (5.6s used to read "6s" then "5s").
 */
export function formatCooldown(remainingMs: number): string {
  const tenths = Math.ceil(remainingMs / 100);
  if (tenths >= 100) return `${Math.ceil(remainingMs / 1000)}s`;
  return `${(tenths / 10).toFixed(1)}s`;
}

/**
 * Zustand store for ability cooldown tracking
 */
export const useAbilities = create<AbilitiesState>((set, get) => ({
  // Initial state
  cooldowns: new Map(),
  pendingAbility: null,

  // Actions
  startCooldown: (abilityId: string, durationMs: number, expiresAt: number) => {
    const { cooldowns } = get();
    // The same cooldown again (two listeners, or a resend on rejoin) keeps its progress.
    if (cooldowns.get(abilityId)?.expiresAt === expiresAt) return;
    const newCooldowns = new Map(cooldowns);

    newCooldowns.set(abilityId, {
      abilityId,
      startedAt: Date.now(),
      expiresAt,
      durationMs,
    });

    set({ cooldowns: newCooldowns });
  },

  isOnCooldown: (abilityId: string) => {
    const { cooldowns } = get();
    const cooldown = cooldowns.get(abilityId);

    if (!cooldown) return false;

    // 100ms buffer - show ready slightly early to prevent client/server race
    return Date.now() < (cooldown.expiresAt - 100);
  },

  getCooldownProgress: (abilityId: string) => {
    const { cooldowns } = get();
    const cooldown = cooldowns.get(abilityId);

    if (!cooldown) return 100; // Not on cooldown = 100% ready

    const now = Date.now();
    const elapsed = now - cooldown.startedAt;
    const progress = (elapsed / cooldown.durationMs) * 100;

    return Math.min(100, Math.max(0, progress));
  },

  getRemainingSeconds: (abilityId: string) => {
    return Math.ceil(get().getRemainingMs(abilityId) / 1000);
  },

  getRemainingMs: (abilityId: string) => {
    const cooldown = get().cooldowns.get(abilityId);
    if (!cooldown) return 0;
    return Math.max(0, cooldown.expiresAt - Date.now());
  },

  clearCooldowns: () => {
    set({ cooldowns: new Map() });
  },

  setPendingAbility: (abilityId: string | null) => {
    set({ pendingAbility: abilityId });
  },

  activateAbility: (abilityId: string) => {
    const socket = useWebSocket.getState().socket;

    if (!socket) {
      console.warn('Cannot activate ability: socket not connected');
      return;
    }

    // Optimistic disable
    set({ pendingAbility: abilityId });

    // Emit to server
    socket.emit('use_ability', { abilityId });
  },
}));

/**
 * Server event sync hook - wire ability events to store
 */
export function useAbilitySync() {
  const socket = useWebSocket(state => state.socket);
  const { startCooldown, clearCooldowns, setPendingAbility } = useAbilities();
  const { currentLobby } = useGameState();

  useEffect(() => {
    if (!socket) return;

    // These events go to the whole lobby; only your own change your display.
    const isOwn = (playerId: string) => playerId === useGameState.getState().currentPlayer?.id;

    const handleCooldownStarted = (data: {
      playerId: string;
      abilityId: string;
      durationMs: number;
      expiresAt: number;
    }) => {
      if (!isOwn(data.playerId)) return;
      // Track cooldown and clear optimistic disable
      startCooldown(data.abilityId, data.durationMs, data.expiresAt);
      setPendingAbility(null);
    };

    const handleCooldownsReset = (data: { playerId: string }) => {
      if (isOwn(data.playerId)) clearCooldowns();
    };

    const handleAbilityUsed = (data: { playerId: string; abilityId: string; abilityName?: string; effectType?: string }) => {
      // Clear pending state if it's our ability
      if (isOwn(data.playerId)) setPendingAbility(null);
      // Supply Drop's toast says who got what (useItemStore).
      if (data.effectType === 'supply') return;
      toast(`${data.abilityName || 'Ability'} Activated!`, {
        description: 'Ability is now in effect',
        duration: 2500,
        id: `ability-${data.abilityId}`,
      });
    };

    const handleGameError = () => {
      // Server rejected ability use - clear pending state
      setPendingAbility(null);
    };

    const handlePhaseChanged = (data: { newPhase: string }) => {
      // Clear cooldowns when leaving battle
      if (data.newPhase !== 'battle') {
        clearCooldowns();
      }
    };

    socket.on('ability:cooldown_started', handleCooldownStarted);
    socket.on('ability:cooldowns_reset', handleCooldownsReset);
    socket.on('ability:used', handleAbilityUsed);
    socket.on('game_error', handleGameError);
    socket.on('session:phase_changed', handlePhaseChanged);

    return () => {
      socket.off('ability:cooldown_started', handleCooldownStarted);
      socket.off('ability:cooldowns_reset', handleCooldownsReset);
      socket.off('ability:used', handleAbilityUsed);
      socket.off('game_error', handleGameError);
      socket.off('session:phase_changed', handlePhaseChanged);
    };
  }, [socket, startCooldown, clearCooldowns, setPendingAbility]);

  // Also clear cooldowns when lobby changes
  useEffect(() => {
    if (!currentLobby) {
      clearCooldowns();
    }
  }, [currentLobby, clearCooldowns]);
}
