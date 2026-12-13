import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { useAbilities, formatCooldown } from './useAbilities';
import { CLASS_ABILITY_CONFIGS } from '@shared/abilityTypes';

const T0 = 1_000_000;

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
