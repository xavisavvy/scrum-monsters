import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useGameState, BOSS_EFFECT_KEY, type ActiveEffectState } from '@/lib/stores/useGameState';
import { useAbilities } from '@/lib/stores/useAbilities';
import { useItemStore } from '@/lib/stores/useItemStore';
import { ITEM_ORDER } from '@shared/itemTypes';
import { ITEM_REFUSALS } from '@shared/itemCopy';
import { useItemRefusals } from './useItemRefusals';

const T0 = 1_000_000;

type Combat = { hp?: number; isDowned?: boolean; revivedBy?: string; reviveEndsAt?: number };
const fighter = (over: Combat = {}) => ({ hp: 60, maxHp: 100, isDowned: false, ...over });

function seed({ me, b, c, phase = 'battle', defeated = false }: {
  me?: Combat; b?: Combat; c?: Combat; phase?: string; defeated?: boolean;
} = {}) {
  useGameState.setState({
    currentPlayer: { id: 'me' } as never,
    currentLobby: {
      id: 'A',
      gamePhase: phase,
      boss: { defeated },
      players: [{ id: 'me' }, { id: 'b' }, { id: 'c' }],
      playerCombatStates: { me: fighter(me), b: fighter(b), c: fighter(c) },
    } as never,
  });
}

const effect = (effectType: string, ms: number) =>
  ({ effectType, value: 0, durationMs: ms, startedAt: T0, expiresAt: T0 + ms }) as ActiveEffectState;

const read = () => renderHook(() => useItemRefusals()).result;
const pass = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });

describe('useItemRefusals', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    useGameState.setState({ activeEffects: {} });
    useAbilities.setState({ cooldowns: new Map() });
    useItemStore.setState({ inventory: new Map(ITEM_ORDER.map(type => [type, 1])) });
    seed();
  });

  afterEach(() => {
    vi.useRealTimers();
    useGameState.getState().clearAll();
    useItemStore.getState().resetInventory();
  });

  it('refuses every item while you are down, before any reason of its own', () => {
    seed({ me: { isDowned: true, hp: 0 }, phase: 'discussion' });
    expect(Object.values(read().current)).toEqual(ITEM_ORDER.map(() => ITEM_REFUSALS.downed));
  });

  it('refuses every item outside a battle', () => {
    seed({ phase: 'discussion' });
    expect(Object.values(read().current)).toEqual(ITEM_ORDER.map(() => ITEM_REFUSALS.notInBattle));
  });

  it('refuses an item you do not hold', () => {
    useItemStore.setState({ inventory: new Map() });
    expect(read().current.damage_boost).toBe(ITEM_REFUSALS.noneHeld);
  });

  it('lets Damage Boost and Shield Charm through while fighting', () => {
    const refusals = read().current;
    expect(refusals.damage_boost).toBeNull();
    expect(refusals.shield).toBeNull();
  });

  it('refuses a Heal Potion only at full HP', () => {
    expect(read().current.heal_potion).toBeNull();
    seed({ me: { hp: 100 } });
    expect(read().current.heal_potion).toBe(ITEM_REFUSALS.hpFull);
  });

  it('refuses a Bomb on a defeated boss', () => {
    expect(read().current.bomb).toBeNull();
    seed({ defeated: true });
    expect(read().current.bomb).toBe(ITEM_REFUSALS.bossDefeated);
  });

  it('refuses Damage Boost and Shield Charm on a defeated boss', () => {
    seed({ defeated: true });
    expect(read().current.damage_boost).toBe(ITEM_REFUSALS.boostBossDefeated);
    expect(read().current.shield).toBe(ITEM_REFUSALS.shieldBossDefeated);
  });

  it('refuses a Bomb while the boss is phased out, and not after', () => {
    useGameState.setState({ activeEffects: { [BOSS_EFFECT_KEY]: [effect('phased_out', 4000)] } });
    const result = read();
    expect(result.current.bomb).toBe(ITEM_REFUSALS.bossPhasedOut);
    pass(4000);
    expect(result.current.bomb).toBeNull();
  });

  describe('Revive Token', () => {
    it('is refused when nobody is down', () => {
      expect(read().current.revive_token).toBe(ITEM_REFUSALS.nobodyDown);
    });

    it('is refused when everyone down was already revived or is out', () => {
      seed({ b: { isDowned: true, revivedBy: 'c' }, c: { isDowned: true, reviveEndsAt: T0 - 1 } });
      expect(read().current.revive_token).toBe(ITEM_REFUSALS.noneRevivable);
    });

    it('does not count someone who moved to Spectators while down', () => {
      seed({ b: { isDowned: true, reviveEndsAt: T0 + 10_000 } });
      const lobby = useGameState.getState().currentLobby!;
      useGameState.setState({
        currentLobby: { ...lobby, players: lobby.players.map(p => (p.id === 'b' ? { ...p, team: 'spectators' } : p)) },
      });
      expect(read().current.revive_token).toBe(ITEM_REFUSALS.nobodyDown);
    });

    it('is ready when one ally can be revived, until they are out', () => {
      seed({ b: { isDowned: true, revivedBy: 'c' }, c: { isDowned: true, reviveEndsAt: T0 + 10_000 } });
      const result = read();
      expect(result.current.revive_token).toBeNull();
      pass(10_000);
      expect(result.current.revive_token).toBe(ITEM_REFUSALS.noneRevivable);
    });
  });

  it('allows Cold Brew while either ability cools down, until the last one ends', () => {
    expect(read().current.cold_brew).toBe(ITEM_REFUSALS.noCooldown);
    useAbilities.getState().startCooldown('one', 3000, T0 + 3000);
    useAbilities.getState().startCooldown('two', 8000, T0 + 8000);
    const result = read();
    expect(result.current.cold_brew).toBeNull();
    pass(3000);
    expect(result.current.cold_brew).toBeNull();
    pass(5000);
    expect(result.current.cold_brew).toBe(ITEM_REFUSALS.noCooldown);
  });

  it.each(['silenced', 'drained'])('allows a Cleanse only while %s', (type) => {
    expect(read().current.cleanse).toBe(ITEM_REFUSALS.nothingToCleanse);
    useGameState.setState({ activeEffects: { me: [effect(type, 5000)] } });
    const result = read();
    expect(result.current.cleanse).toBeNull();
    pass(5000);
    expect(result.current.cleanse).toBe(ITEM_REFUSALS.nothingToCleanse);
  });

  it('leaves it to the server when data is missing', () => {
    useGameState.setState({ currentLobby: null });
    expect(Object.values(read().current)).toEqual(ITEM_ORDER.map(() => null));

    seed();
    useGameState.setState(s => ({ currentLobby: { ...s.currentLobby!, playerCombatStates: undefined as never } }));
    const refusals = read().current;
    expect(refusals.heal_potion).toBeNull();
    expect(refusals.revive_token).toBeNull();
  });
});
