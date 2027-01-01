import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { useAbilities, useAbilitySync, formatCooldown } from './useAbilities';
import { useGameState } from './useGameState';
import { useWebSocket } from './useWebSocket';
import { CLASS_ABILITY_CONFIGS } from '@shared/abilityTypes';

const T0 = 1_000_000;

const { toastMock } = vi.hoisted(() => ({ toastMock: vi.fn() }));
vi.mock('sonner', () => ({ toast: toastMock }));

describe('useAbilities countdown follows server durationMs/expiresAt (ABIL-07)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    useAbilities.setState({ cooldowns: new Map(), pendingAbility: null });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('computes remaining seconds and readiness from the server expiry', () => {
    useAbilities.getState().startCooldown('wizard_arcane_missile', 5600, T0 + 5600);
    const s = useAbilities.getState();
    expect(s.getRemainingSeconds('wizard_arcane_missile')).toBe(6);
    vi.setSystemTime(T0 + 2600);
    expect(s.getRemainingSeconds('wizard_arcane_missile')).toBe(3);
    vi.setSystemTime(T0 + 5400);
    expect(s.isOnCooldown('wizard_arcane_missile')).toBe(true);
    vi.setSystemTime(T0 + 5550);
    expect(s.isOnCooldown('wizard_arcane_missile')).toBe(false);
  });

  it('computes progress from the server durationMs, not the definition', () => {
    useAbilities.getState().startCooldown('wizard_arcane_missile', 5600, T0 + 5600);
    vi.setSystemTime(T0 + 2800);
    expect(useAbilities.getState().getCooldownProgress('wizard_arcane_missile')).toBe(50);
  });

  it('never falls back to the definition cooldown', () => {
    const defMs = CLASS_ABILITY_CONFIGS.wizard.ability_1.cooldownMs;
    expect(defMs).toBe(8000);
    useAbilities.getState().startCooldown('wizard_arcane_missile', 5600, T0 + 5600);
    expect(useAbilities.getState().getRemainingSeconds('wizard_arcane_missile')).toBe(6);
    expect(Math.ceil(defMs / 1000)).toBe(8);
  });

  it('labels a 30%-reduced Arcane Missile cooldown as 5.6s, not 6s', () => {
    useAbilities.getState().startCooldown('wizard_arcane_missile', 5600, T0 + 5600);
    expect(formatCooldown(useAbilities.getState().getRemainingMs('wizard_arcane_missile'))).toBe('5.6s');
    vi.setSystemTime(T0 + 5550);
    expect(formatCooldown(useAbilities.getState().getRemainingMs('wizard_arcane_missile'))).toBe('0.1s');
  });

  it('formatCooldown uses one decimal under 10s and whole seconds above', () => {
    expect(formatCooldown(35000)).toBe('35s');
    expect(formatCooldown(10000)).toBe('10s');
    expect(formatCooldown(9999)).toBe('10s');
    expect(formatCooldown(9900)).toBe('9.9s');
    expect(formatCooldown(4210)).toBe('4.3s');
    expect(formatCooldown(1)).toBe('0.1s');
  });

  it('AbilityButton.tsx does not reference the definition cooldownMs', () => {
    const src = readFileSync(
      resolve(__dirname, '../../components/game/AbilityButton.tsx'),
      'utf-8'
    );
    expect(src).not.toContain('cooldownMs');
  });
});

describe('useAbilitySync follows only your own events (D-12)', () => {
  const handlers = new Map<string, (data: unknown) => void>();
  const socket = {
    on: (event: string, handler: (data: unknown) => void) => handlers.set(event, handler),
    off: (event: string) => handlers.delete(event),
  };
  const fire = (event: string, data: unknown) => handlers.get(event)!(data);
  const started = (playerId: string) =>
    fire('ability:cooldown_started', {
      playerId, abilityId: 'artificer_weak_point', durationMs: 20000, expiresAt: Date.now() + 20000,
    });

  beforeEach(() => {
    handlers.clear();
    toastMock.mockClear();
    useAbilities.setState({ cooldowns: new Map(), pendingAbility: null });
    useWebSocket.setState({ socket: socket as never });
    useGameState.setState({ currentPlayer: { id: 'me' } as never, currentLobby: { id: 'A' } as never });
    renderHook(() => useAbilitySync());
  });

  it('starts your cooldown and ends the wait', () => {
    useAbilities.setState({ pendingAbility: 'artificer_weak_point' });
    started('me');
    expect(useAbilities.getState().cooldowns.has('artificer_weak_point')).toBe(true);
    expect(useAbilities.getState().pendingAbility).toBeNull();
  });

  it("ignores a teammate's cooldown", () => {
    useAbilities.setState({ pendingAbility: 'artificer_weak_point' });
    started('mate');
    expect(useAbilities.getState().cooldowns.size).toBe(0);
    expect(useAbilities.getState().pendingAbility).toBe('artificer_weak_point');
  });

  it('clears both of your cooldowns on a reset', () => {
    useAbilities.getState().startCooldown('ability_one', 8000, Date.now() + 8000);
    useAbilities.getState().startCooldown('ability_two', 8000, Date.now() + 8000);
    fire('ability:cooldowns_reset', { playerId: 'me' });
    expect(useAbilities.getState().cooldowns.size).toBe(0);
  });

  it("keeps your cooldowns when a teammate's are reset", () => {
    started('me');
    fire('ability:cooldowns_reset', { playerId: 'mate' });
    expect(useAbilities.getState().cooldowns.size).toBe(1);
  });

  it('leaves the Supply Drop toast to the item store and ends the wait', () => {
    useAbilities.setState({ pendingAbility: 'artificer_supply_drop' });
    fire('ability:used', { playerId: 'me', abilityId: 'artificer_supply_drop', abilityName: 'Supply Drop', effectType: 'supply' });
    expect(toastMock).not.toHaveBeenCalled();
    expect(useAbilities.getState().pendingAbility).toBeNull();
  });

  it("toasts other abilities as before, and a teammate's does not end your wait", () => {
    useAbilities.setState({ pendingAbility: 'artificer_weak_point' });
    fire('ability:used', { playerId: 'mate', abilityId: 'x', abilityName: 'Taunt', effectType: 'buff' });
    expect(toastMock).toHaveBeenCalledWith('Taunt Activated!', {
      description: 'Ability is now in effect', duration: 2500, id: 'ability-x',
    });
    expect(useAbilities.getState().pendingAbility).toBe('artificer_weak_point');
  });
});
