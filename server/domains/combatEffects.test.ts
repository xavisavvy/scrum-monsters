/**
 * combatEffects tests: damage interceptor (dodge before shields) and the combat effect hooks,
 * run against a fresh ScopedEventBus and a real EffectStore (no production singletons).
 */

import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from 'vitest';
import { ScopedEventBus } from '../events';
import { EffectStore } from './EffectStore';
import {
  createCombatEffectDeps,
  createDamageInterceptor,
  createDebuffApplier,
  wireCombatEffects,
} from './combatEffects';
import type { LandingEffect } from './boss-ai/types';

const L = 'lobby-1';
const P = 'player-1';

describe('createDamageInterceptor', () => {
  let bus: ScopedEventBus;
  let store: EffectStore;
  let dodged: Mock<(p: unknown) => void>;
  let absorbed: Mock<(p: unknown) => void>;

  beforeEach(() => {
    vi.useFakeTimers();
    bus = new ScopedEventBus();
    store = new EffectStore({ eventBus: bus });
    dodged = vi.fn<(p: unknown) => void>();
    absorbed = vi.fn<(p: unknown) => void>();
    bus.on('combat:player_dodged', dodged);
    bus.on('combat:shield_absorbed', absorbed);
  });

  afterEach(() => {
    store.cleanupLobby(L);
    vi.useRealTimers();
  });

  it('dodge 100: no applyFn, no shield drain, emits player_dodged', () => {
    store.addShield(L, P, 'a', 40, 10000);
    const absorbSpy = vi.spyOn(store, 'absorbShield');
    const intercept = createDamageInterceptor({
      eventBus: bus,
      rng: () => 0,
      getDodgeChance: () => 100,
      shields: store,
    });
    const applyFn = vi.fn();
    intercept(L, P, 20, applyFn);
    expect(applyFn).not.toHaveBeenCalled();
    expect(absorbSpy).not.toHaveBeenCalled();
    expect(dodged).toHaveBeenCalledWith({ lobbyId: L, playerId: P });
    expect(absorbed).not.toHaveBeenCalled();
    expect(store.getShieldTotal(L, P)).toBe(40);
  });

  it('dodge 50: rng 0.49 dodges, rng 0.5 does not', () => {
    const applyFn = vi.fn();
    const mk = (r: number) =>
      createDamageInterceptor({ eventBus: bus, rng: () => r, getDodgeChance: () => 50, shields: store });
    mk(0.49)(L, P, 10, applyFn);
    expect(applyFn).not.toHaveBeenCalled();
    mk(0.5)(L, P, 10, applyFn);
    expect(applyFn).toHaveBeenCalledWith(L, P, 10);
  });

  it('dodge 0: rng is never called', () => {
    const rng = vi.fn(() => 0);
    const intercept = createDamageInterceptor({
      eventBus: bus,
      rng,
      getDodgeChance: () => 0,
      shields: store,
    });
    intercept(L, P, 10, vi.fn());
    expect(rng).not.toHaveBeenCalled();
  });

  it('layered shields 70, damage 100: absorbs 70, passes 30', () => {
    store.addShield(L, P, 'paladin_holy_shield', 40, 10000);
    store.addShield(L, P, 'paladin_divine_intervention', 30, 20000);
    const intercept = createDamageInterceptor({ eventBus: bus, getDodgeChance: () => 0, shields: store });
    const applyFn = vi.fn();
    intercept(L, P, 100, applyFn);
    expect(absorbed).toHaveBeenCalledWith({ lobbyId: L, playerId: P, absorbed: 70, shieldRemaining: 0 });
    expect(applyFn).toHaveBeenCalledWith(L, P, 30);
  });

  it('partial: shield 40, damage 25 leaves 15 and does not call applyFn', () => {
    store.addShield(L, P, 'a', 40, 10000);
    const intercept = createDamageInterceptor({ eventBus: bus, getDodgeChance: () => 0, shields: store });
    const applyFn = vi.fn();
    intercept(L, P, 25, applyFn);
    expect(absorbed).toHaveBeenCalledWith({ lobbyId: L, playerId: P, absorbed: 25, shieldRemaining: 15 });
    expect(applyFn).not.toHaveBeenCalled();
  });

  it('no shield: applyFn gets full damage, no shield_absorbed', () => {
    const intercept = createDamageInterceptor({ eventBus: bus, getDodgeChance: () => 0, shields: store });
    const applyFn = vi.fn();
    intercept(L, P, 12, applyFn);
    expect(applyFn).toHaveBeenCalledWith(L, P, 12);
    expect(absorbed).not.toHaveBeenCalled();
  });
});

describe('wireCombatEffects', () => {
  let bus: ScopedEventBus;
  let store: EffectStore;
  let cm: {
    applyAbilityDamageToBoss: ReturnType<typeof vi.fn>;
    getCombatState: ReturnType<typeof vi.fn>;
    getBossAI: ReturnType<typeof vi.fn>;
  };
  let wired: { dispose(): void };

  beforeEach(() => {
    vi.useFakeTimers();
    bus = new ScopedEventBus();
    store = new EffectStore({ eventBus: bus });
    cm = {
      applyAbilityDamageToBoss: vi.fn(),
      getCombatState: vi.fn(() => undefined),
      getBossAI: vi.fn(() => undefined),
    };
    wired = wireCombatEffects({ eventBus: bus, combatManager: cm as never, effectStore: store });
  });

  afterEach(() => {
    wired.dispose();
    store.cleanupLobby(L);
    vi.useRealTimers();
  });

  const ability = (over: Record<string, unknown>) =>
    bus.emit('ability:effect_applied', {
      lobbyId: L,
      playerId: P,
      abilityId: 'x',
      effectType: 'buff',
      targetIds: [P],
      value: 0,
      ...over,
    } as never);

  it('shield layers stack by source: holy 40 + divine 30 = 70, item 50 -> 120', () => {
    ability({ effectType: 'shield', abilityId: 'paladin_holy_shield', value: 40 });
    ability({ effectType: 'shield', abilityId: 'paladin_divine_intervention', value: 30 });
    expect(store.getShieldTotal(L, P)).toBe(70);
    bus.emit('item:effect_applied', {
      lobbyId: L,
      playerId: P,
      itemId: 'shield',
      effectType: 'shield',
      targetIds: [P],
      value: 50,
    } as never);
    expect(store.getShieldTotal(L, P)).toBe(120);
  });

  it('party shield reaches every target', () => {
    ability({ effectType: 'shield', abilityId: 'paladin_divine_intervention', value: 30, targetIds: ['a', 'b'] });
    expect(store.getShieldTotal(L, 'a')).toBe(30);
    expect(store.getShieldTotal(L, 'b')).toBe(30);
  });

  it('buffs: cooldown_reduction party, damage_boost multiplier, crit/dodge raw', () => {
    ability({ buffType: 'cooldown_reduction', value: 30, targetIds: ['a', 'b'] });
    expect(store.getCooldownReductionPercent(L, 'a')).toBe(30);
    expect(store.getCooldownReductionPercent(L, 'b')).toBe(30);
    ability({ buffType: 'damage_boost', value: 30 });
    expect(store.getDamageMultiplier(L, P)).toBeCloseTo(1.3);
    ability({ buffType: 'crit_boost', value: 25 });
    expect(store.getCritChance(L, P)).toBe(25);
    ability({ buffType: 'dodge', value: 15 });
    expect(store.getDodgeChance(L, P)).toBe(15);
  });

  it('attack_slow debuff lasts its duration', () => {
    ability({ effectType: 'debuff', debuffType: 'attack_slow', value: 40, durationMs: 5000 });
    expect(store.getAttackSlowPercent(L)).toBe(40);
    vi.advanceTimersByTime(5001);
    expect(store.getAttackSlowPercent(L)).toBe(0);
  });

  it('attack_slow without durationMs uses the default', () => {
    ability({ effectType: 'debuff', debuffType: 'attack_slow', value: 40 });
    vi.advanceTimersByTime(9000);
    expect(store.getAttackSlowPercent(L)).toBe(40);
    vi.advanceTimersByTime(1500);
    expect(store.getAttackSlowPercent(L)).toBe(0);
  });

  it('ability damage passes canCrit: true (D-02)', () => {
    ability({ effectType: 'damage', value: 90 });
    expect(cm.applyAbilityDamageToBoss).toHaveBeenCalledWith(L, P, 90, { canCrit: true });
  });

  it('damage_boost bonus: one 3-arg bonus call, combo skipped, no recursion', () => {
    ability({ buffType: 'damage_boost', value: 50 });
    cm.applyAbilityDamageToBoss.mockImplementation((l: string, p: string) => {
      // Simulates the real bonus hit re-emitting boss_damaged
      bus.emit('combat:boss_damaged', { lobbyId: l, playerId: p, damage: 10 } as never);
    });
    bus.emit('combat:boss_damaged', { lobbyId: L, playerId: P, damage: 20 } as never);
    expect(cm.applyAbilityDamageToBoss).toHaveBeenCalledTimes(1);
    expect(cm.applyAbilityDamageToBoss.mock.calls[0]).toEqual([L, P, 10]);
    expect(cm.applyAbilityDamageToBoss.mock.calls[0]).toHaveLength(3);

    cm.applyAbilityDamageToBoss.mockClear();
    bus.emit('combat:boss_damaged', { lobbyId: L, playerId: 'combo:x', damage: 20 } as never);
    expect(cm.applyAbilityDamageToBoss).not.toHaveBeenCalled();
  });

  it('no damage_boost bonus on an item hit, but one on the same hit without a source', () => {
    ability({ buffType: 'damage_boost', value: 50 });
    const hit = { lobbyId: L, playerId: P, damage: 100 };
    bus.emit('combat:boss_damaged', { ...hit, source: 'item' } as never);
    expect(cm.applyAbilityDamageToBoss).not.toHaveBeenCalled();
    bus.emit('combat:boss_damaged', hit as never);
    expect(cm.applyAbilityDamageToBoss).toHaveBeenCalledWith(L, P, 50);
  });

  it('dispose removes all listeners', () => {
    wired.dispose();
    expect(bus.listenerCount('item:effect_applied')).toBe(0);
    expect(bus.listenerCount('combat:boss_damaged')).toBe(0);
    expect(bus.listenerCount('ability:effect_applied')).toBe(0);
  });
});

describe('createDebuffApplier', () => {
  const effects: LandingEffect[] = [
    { kind: 'silence', durationMs: 5000 },
    { kind: 'drain', percent: 25, durationMs: 6000 },
  ];
  const setup = (dodge: number, roll: number) => {
    const bus = new ScopedEventBus();
    const dodged = vi.fn();
    bus.on('combat:player_dodged', dodged);
    const rng = vi.fn(() => roll);
    const addPlayerDebuff = vi.fn();
    const apply = createDebuffApplier({
      eventBus: bus,
      rng,
      getDodgeChance: () => dodge,
      effectStore: { addPlayerDebuff },
    });
    return { apply, addPlayerDebuff, dodged, rng };
  };

  it('stores each effect, without rolling when there is no dodge', () => {
    const { apply, addPlayerDebuff, rng } = setup(0, 0);
    apply(L, P, effects);
    expect(addPlayerDebuff.mock.calls).toEqual([
      [L, P, 'silenced', 1, 5000],
      [L, P, 'drained', 25, 6000],
    ]);
    expect(rng).not.toHaveBeenCalled();
  });

  it('rolls dodge once for the whole hit', () => {
    const { apply, addPlayerDebuff, dodged, rng } = setup(50, 0.1);
    apply(L, P, effects);
    expect(rng).toHaveBeenCalledTimes(1);
    expect(dodged).toHaveBeenCalledTimes(1);
    expect(addPlayerDebuff).not.toHaveBeenCalled();
  });

  it('does nothing, and rolls nothing, with no effects', () => {
    const { apply, dodged, rng } = setup(100, 0);
    apply(L, P, []);
    expect(rng).not.toHaveBeenCalled();
    expect(dodged).not.toHaveBeenCalled();
  });
});

describe('createCombatEffectDeps', () => {
  let bus: ScopedEventBus;
  let store: EffectStore;

  beforeEach(() => {
    vi.useFakeTimers();
    bus = new ScopedEventBus();
    store = new EffectStore({ eventBus: bus });
    store.addBuff(L, P, 'crit_boost', 25, 10000);
    store.addBuff(L, P, 'dodge', 100, 10000);
    store.addBuff(L, P, 'cooldown_reduction', 30, 10000);
    store.addDebuff(L, P, 'attack_slow', 40, 10000);
  });

  afterEach(() => {
    store.cleanupLobby(L);
    vi.useRealTimers();
  });

  /** One hit through the returned interceptor; rng 0 always passes a non-zero dodge roll. */
  const read = (effects?: 'live' | 'inert') => {
    const { combat, abilities } = createCombatEffectDeps({ eventBus: bus, effectStore: store, rng: () => 0, effects });
    const applyFn = vi.fn();
    combat.damageInterceptor(L, P, 10, applyFn);
    return {
      crit: combat.getCritChance(L, P),
      dodged: applyFn.mock.calls.length === 0,
      slow: combat.getAttackSlowPercent(L),
      cooldownReduction: abilities.getCooldownReductionPercent(L, P),
    };
  };

  it('reads the live store by default', () => {
    expect(read()).toEqual({ crit: 25, dodged: true, slow: 40, cooldownReduction: 30 });
  });

  it("'inert' returns 0 for all four reads while the store holds live buffs", () => {
    expect(read('inert')).toEqual({ crit: 0, dodged: false, slow: 0, cooldownReduction: 0 });
  });

  it('reads the exposed percentage when live, and 0 when inert', () => {
    store.addDebuff(L, P, 'exposed', 25, 8000);
    const percent = (effects?: 'live' | 'inert') =>
      createCombatEffectDeps({ eventBus: bus, effectStore: store, effects }).combat.getExposedPercent(L);
    expect(percent()).toBe(25);
    expect(percent('inert')).toBe(0);
  });

  it('passes the given rng through, and none when none is given', () => {
    const rng = () => 0.5;
    expect(createCombatEffectDeps({ eventBus: bus, effectStore: store, rng }).combat.rng).toBe(rng);
    expect(createCombatEffectDeps({ eventBus: bus, effectStore: store }).combat.rng).toBeUndefined();
  });

  it('rolls Math.random at hit time when no rng is given', () => {
    const { combat } = createCombatEffectDeps({ eventBus: bus, effectStore: store });
    const random = vi.spyOn(Math, 'random').mockReturnValue(0);
    const applyFn = vi.fn();
    combat.damageInterceptor(L, P, 10, applyFn);
    expect(random).toHaveBeenCalledTimes(1);
    expect(applyFn).not.toHaveBeenCalled();
    random.mockRestore();
  });
});
