import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { EffectStore } from './EffectStore';
import { ScopedEventBus } from '../events';
import { ITEM_SHIELD_SOURCE } from '../../shared/abilityTypes';

const HOLY = 'paladin_holy_shield';
const DIVINE = 'paladin_divine_intervention';
const L = 'lobby-1';
const P = 'p1';

describe('EffectStore', () => {
  let bus: ScopedEventBus;
  let emit: { mock: { calls: [string, unknown][] }; mockClear: () => void } & ReturnType<typeof vi.fn>;
  let store: EffectStore;

  beforeEach(() => {
    vi.useFakeTimers();
    bus = new ScopedEventBus();
    emit = vi.spyOn(bus, 'emit') as unknown as typeof emit;
    store = new EffectStore({ eventBus: bus });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('player debuffs (Phase 59)', () => {
    it('silences and drains until the time runs out, with events and a snapshot', () => {
      store.addPlayerDebuff(L, P, 'silenced', 1, 5000);
      store.addPlayerDebuff(L, P, 'drained', 25, 6000);
      expect(store.isSilenced(L, P)).toBe(true);
      expect(store.getDrainPercent(L, P)).toBe(25);
      vi.advanceTimersByTime(1000);
      expect(store.snapshot(L).map((e) => [e.effectType, e.value, e.remainingMs])).toEqual([
        ['silenced', 1, 4000],
        ['drained', 25, 5000],
      ]);
      vi.advanceTimersByTime(5000);
      expect(store.isSilenced(L, P)).toBe(false);
      expect(store.getDrainPercent(L, P)).toBe(0);
      expect(emit.mock.calls.filter(([name]) => name === 'combat:effect_expired')).toHaveLength(2);
      expect(vi.getTimerCount()).toBe(0);
    });

    it('clears only the debuffs of one lobby, and tells the clients', () => {
      store.addBuff(L, P, 'dodge', 30, 10_000);
      store.addPlayerDebuff(L, P, 'silenced', 1, 5000);
      store.addPlayerDebuff('lobby-2', P, 'drained', 25, 5000);
      emit.mockClear();

      store.clearPlayerDebuffs(L);

      expect(store.isSilenced(L, P)).toBe(false);
      expect(store.getDodgeChance(L, P)).toBe(30);
      expect(store.getDrainPercent('lobby-2', P)).toBe(25);
      expect(emit.mock.calls).toEqual([
        ['combat:effect_expired', { lobbyId: L, targetKind: 'player', playerId: P, effectType: 'silenced' }],
      ]);
      expect(vi.getTimerCount()).toBe(2);
    });
  });

  describe('shield layers (D-08)', () => {
    it('sums layers and drains the earliest-expiring layer first', () => {
      store.addShield(L, P, HOLY, 40, 15000);
      vi.advanceTimersByTime(1000);
      store.addShield(L, P, DIVINE, 30, 15000);
      expect(store.getShieldTotal(L, P)).toBe(70);
      expect(store.absorbShield(L, P, 50)).toEqual({ absorbed: 50, remaining: 0, shieldRemaining: 20 });
      expect(store.getShieldTotal(L, P)).toBe(20);
      // holy is gone; divine holds the 20
      expect(store.snapshot(L).find(e => e.effectType === 'shield')?.value).toBe(20);
    });

    it('absorbs everything it can when damage exceeds the total', () => {
      store.addShield(L, P, HOLY, 40, 15000);
      store.addShield(L, P, DIVINE, 30, 15000);
      expect(store.absorbShield(L, P, 100)).toEqual({ absorbed: 70, remaining: 30, shieldRemaining: 0 });
      expect(store.getShieldTotal(L, P)).toBe(0);
    });

    it('passes damage through with no shield', () => {
      expect(store.absorbShield(L, P, 100)).toEqual({ absorbed: 0, remaining: 100, shieldRemaining: 0 });
    });

    it('drains by expiry order, not cast order', () => {
      store.addShield(L, P, DIVINE, 30, 15000); // expires 15000
      vi.advanceTimersByTime(5000);
      store.addShield(L, P, HOLY, 40, 15000); // expires 20000
      const r = store.absorbShield(L, P, 35);
      expect(r).toEqual({ absorbed: 35, remaining: 0, shieldRemaining: 35 });
      // divine (30) fully drained, holy took 5 -> 35 left
      vi.advanceTimersByTime(10000); // t=15000: divine's original expiry; nothing changes
      expect(store.getShieldTotal(L, P)).toBe(35);
    });

    it('lets one layer expire while the other remains', () => {
      store.addShield(L, P, HOLY, 40, 15000);
      vi.advanceTimersByTime(5000);
      store.addShield(L, P, DIVINE, 30, 15000);
      vi.advanceTimersByTime(10000); // t=15000
      expect(store.getShieldTotal(L, P)).toBe(30);
    });

    it('recast of a source refreshes the layer and never adds a second (D-09)', () => {
      store.addShield(L, P, HOLY, 40, 15000);
      store.absorbShield(L, P, 25);
      expect(store.getShieldTotal(L, P)).toBe(15);
      vi.advanceTimersByTime(5000);
      store.addShield(L, P, HOLY, 40, 15000);
      expect(store.getShieldTotal(L, P)).toBe(40);
      vi.advanceTimersByTime(10000); // 15000 after the first cast
      expect(store.getShieldTotal(L, P)).toBe(40);
      vi.advanceTimersByTime(5000); // 15000 after the recast
      expect(store.getShieldTotal(L, P)).toBe(0);
    });

    it('allows three sources with no global cap', () => {
      store.addShield(L, P, HOLY, 40, 15000);
      store.addShield(L, P, DIVINE, 30, 15000);
      store.addShield(L, P, ITEM_SHIELD_SOURCE, 50, 15000);
      expect(store.getShieldTotal(L, P)).toBe(120);
    });
  });

  describe('non-shield buffs (D-07)', () => {
    it('refreshes instead of stacking, and the old timer does not remove the refreshed buff', () => {
      store.addBuff(L, P, 'crit_boost', 40, 10000);
      vi.advanceTimersByTime(6000);
      store.addBuff(L, P, 'crit_boost', 40, 10000);
      vi.advanceTimersByTime(5000); // t=11000, past the first expiry
      expect(store.getCritChance(L, P)).toBe(40);
      vi.advanceTimersByTime(5000); // t=16000
      expect(store.getCritChance(L, P)).toBe(0);
    });

    it('replaces the value on refresh', () => {
      store.addBuff(L, P, 'damage_boost', 1.3, 10000);
      store.addBuff(L, P, 'damage_boost', 1.5, 10000);
      expect(store.getDamageMultiplier(L, P)).toBe(1.5);
    });
  });

  describe('reads', () => {
    it('returns defaults with no effects', () => {
      expect(store.getDamageMultiplier(L, P)).toBe(1.0);
      expect(store.getCritChance(L, P)).toBe(0);
      expect(store.getDodgeChance(L, P)).toBe(0);
      expect(store.getCooldownReductionPercent(L, P)).toBe(0);
      expect(store.getAttackSlowPercent(L)).toBe(0);
    });

    it('returns each buff value', () => {
      store.addBuff(L, P, 'dodge', 35, 10000);
      store.addBuff(L, P, 'cooldown_reduction', 20, 10000);
      expect(store.getDodgeChance(L, P)).toBe(35);
      expect(store.getCooldownReductionPercent(L, P)).toBe(20);
    });

    it('ignores expired entries whose timer has not fired (expiresAt guard)', () => {
      let clock = 0;
      const guarded = new EffectStore({ now: () => clock });
      guarded.addBuff(L, P, 'crit_boost', 40, 10000);
      guarded.addShield(L, P, HOLY, 40, 10000);
      guarded.addDebuff(L, 'caster', 'attack_slow', 40, 10000);
      clock = 10001; // fake timers have not advanced
      expect(guarded.getCritChance(L, P)).toBe(0);
      expect(guarded.getShieldTotal(L, P)).toBe(0);
      expect(guarded.getAttackSlowPercent(L)).toBe(0);
      expect(guarded.snapshot(L)).toEqual([]);
    });
  });

  describe('boss debuffs', () => {
    it('applies, expires and refreshes attack_slow', () => {
      store.addDebuff(L, 'caster', 'attack_slow', 40, 8000);
      expect(store.getAttackSlowPercent(L)).toBe(40);
      vi.advanceTimersByTime(5000);
      store.addDebuff(L, 'caster', 'attack_slow', 25, 8000);
      vi.advanceTimersByTime(5000); // past first expiry
      expect(store.getAttackSlowPercent(L)).toBe(25);
      vi.advanceTimersByTime(3000);
      expect(store.getAttackSlowPercent(L)).toBe(0);
    });
  });

  describe('exposed (Phase 60)', () => {
    const expose = (lobbyId: string = L) => store.addDebuff(lobbyId, 'caster', 'exposed', 25, 8000);

    it('is 25 while live, 0 before and after, and 0 in another lobby', () => {
      expect(store.getExposedPercent(L)).toBe(0);
      expose();
      expect(store.getExposedPercent(L)).toBe(25);
      expect(store.getExposedPercent('lobby-2')).toBe(0);
      vi.advanceTimersByTime(7999);
      expect(store.getExposedPercent(L)).toBe(25);
      vi.advanceTimersByTime(1);
      expect(store.getExposedPercent(L)).toBe(0);
    });

    it('restarts the 8 seconds on a recast and never stacks (D-02)', () => {
      expose();
      vi.advanceTimersByTime(5000);
      expose();
      expect(store.snapshot(L)).toHaveLength(1);
      expect(store.getExposedPercent(L)).toBe(25);
      vi.advanceTimersByTime(7999);
      expect(store.getExposedPercent(L)).toBe(25);
      vi.advanceTimersByTime(1);
      expect(store.getExposedPercent(L)).toBe(0);
    });

    it('is in the snapshot as a boss effect with its time left', () => {
      expose();
      vi.advanceTimersByTime(3000);
      expect(store.snapshot(L)).toEqual([
        { targetKind: 'boss', effectType: 'exposed', value: 25, remainingMs: 5000, durationMs: 8000 },
      ]);
    });

    it('lives beside attack_slow without either changing the other', () => {
      store.addDebuff(L, 'caster', 'attack_slow', 40, 5000);
      expose();
      expect(store.getExposedPercent(L)).toBe(25);
      expect(store.getAttackSlowPercent(L)).toBe(40);
      vi.advanceTimersByTime(5000);
      expect(store.getAttackSlowPercent(L)).toBe(0);
      expect(store.getExposedPercent(L)).toBe(25);
    });
  });

  describe('phase-out (Phase 59)', () => {
    const phasedOut = (name: string) =>
      emit.mock.calls.filter(([n, p]) => n === name && (p as { effectType: string }).effectType === 'phased_out');

    it('applies a boss effect for the time left and expires it once', () => {
      store.setPhasedOut(L, 2500, 3000);
      expect(phasedOut('combat:effect_applied').map(([, p]) => p)).toEqual([
        expect.objectContaining({ targetKind: 'boss', remainingMs: 2500, durationMs: 3000 }),
      ]);
      expect(store.snapshot(L)).toEqual([
        expect.objectContaining({ targetKind: 'boss', effectType: 'phased_out', remainingMs: 2500, durationMs: 3000 }),
      ]);
      vi.advanceTimersByTime(2500);
      expect(phasedOut('combat:effect_expired')).toHaveLength(1);
      store.clearPhasedOut(L);
      expect(phasedOut('combat:effect_expired')).toHaveLength(1);
    });

    it('clearPhasedOut ends a live effect and its timer', () => {
      store.setPhasedOut(L, 3000, 3000);
      store.clearPhasedOut(L);
      expect(phasedOut('combat:effect_expired')).toHaveLength(1);
      expect(store.snapshot(L)).toEqual([]);
      expect(vi.getTimerCount()).toBe(0);
    });

    it('clearPhasedOut says nothing when there is no effect, and keeps other debuffs', () => {
      store.addDebuff(L, 'c', 'attack_slow', 40, 8000);
      emit.mockClear();
      store.clearPhasedOut(L);
      expect(emit).not.toHaveBeenCalled();
      expect(store.getAttackSlowPercent(L)).toBe(40);
    });
  });

  describe('events (D-14)', () => {
    it('emits effect_applied then effect_expired for a buff', () => {
      store.addBuff(L, P, 'crit_boost', 40, 10000);
      expect(emit).toHaveBeenCalledWith('combat:effect_applied', {
        lobbyId: L,
        targetKind: 'player',
        playerId: P,
        effectType: 'crit_boost',
        value: 40,
        durationMs: 10000,
        remainingMs: 10000,
      });
      vi.advanceTimersByTime(10000);
      expect(emit).toHaveBeenCalledWith('combat:effect_expired', {
        lobbyId: L,
        targetKind: 'player',
        playerId: P,
        effectType: 'crit_boost',
      });
    });

    it('emits boss-scoped debuff events without a playerId', () => {
      store.addDebuff(L, 'caster', 'attack_slow', 40, 8000);
      const call = emit.mock.calls.find(c => c[0] === 'combat:effect_applied')!;
      const payload = call[1] as Record<string, unknown>;
      expect(payload.targetKind).toBe('boss');
      expect('playerId' in payload).toBe(false);
    });

    it('emits the summed shield total, re-emits as layers go, expired when none remain', () => {
      store.addShield(L, P, HOLY, 40, 15000);
      store.addShield(L, P, DIVINE, 30, 15000);
      const applied = () =>
        emit.mock.calls.filter(c => c[0] === 'combat:effect_applied').map(c => (c[1] as { value: number }).value);
      expect(applied()).toEqual([40, 70]);
      store.absorbShield(L, P, 40); // holy drained, divine untouched
      expect(applied()).toEqual([40, 70, 30]);
      expect(emit).not.toHaveBeenCalledWith('combat:effect_expired', expect.objectContaining({ effectType: 'shield' }));
      store.absorbShield(L, P, 30);
      expect(emit).toHaveBeenCalledWith('combat:effect_expired', {
        lobbyId: L,
        targetKind: 'player',
        playerId: P,
        effectType: 'shield',
      });
    });

    it('re-emits a lower total when a layer times out and expired when the last one does', () => {
      store.addShield(L, P, HOLY, 40, 15000);
      vi.advanceTimersByTime(5000);
      store.addShield(L, P, DIVINE, 30, 15000);
      vi.advanceTimersByTime(10000); // holy times out
      const last = emit.mock.calls.filter(c => c[0] === 'combat:effect_applied').pop()!;
      expect((last[1] as { value: number }).value).toBe(30);
      vi.advanceTimersByTime(5000);
      expect(emit).toHaveBeenCalledWith('combat:effect_expired', expect.objectContaining({ effectType: 'shield' }));
    });

    it('is silent without an eventBus', () => {
      const silent = new EffectStore();
      expect(() => {
        silent.addBuff(L, P, 'dodge', 30, 1000);
        silent.addShield(L, P, HOLY, 10, 1000);
        silent.addDebuff(L, 'c', 'attack_slow', 10, 1000);
        vi.advanceTimersByTime(1000);
      }).not.toThrow();
    });
  });

  describe('snapshot (D-14, T-54-03)', () => {
    it('lists active effects with relative remainingMs and excludes other lobbies', () => {
      store.addBuff(L, P, 'crit_boost', 40, 10000);
      store.addShield(L, P, HOLY, 40, 15000);
      store.addShield(L, P, DIVINE, 30, 15000);
      store.addDebuff(L, 'caster', 'attack_slow', 40, 8000);
      store.addBuff('lobby-2', 'other', 'dodge', 30, 10000);
      vi.advanceTimersByTime(4000);
      const snap = store.snapshot(L);
      expect(snap).toHaveLength(3);
      expect(snap).toContainEqual({
        targetKind: 'player',
        playerId: P,
        effectType: 'crit_boost',
        value: 40,
        remainingMs: 6000,
        durationMs: 10000,
      });
      expect(snap.filter(e => e.effectType === 'shield')).toEqual([
        expect.objectContaining({ targetKind: 'player', playerId: P, value: 70 }),
      ]);
      const slow = snap.find(e => e.effectType === 'attack_slow')!;
      expect(slow.targetKind).toBe('boss');
      expect(slow.playerId).toBeUndefined();
      expect(snap.some(e => e.playerId === 'other')).toBe(false);
    });
  });

  describe('clearDebuffsFor (Phase 60 D-13)', () => {
    it('ends both debuffs of one player, returns them, and leaves shield and boost', () => {
      store.addBuff(L, P, 'damage_boost', 1.5, 10_000);
      store.addShield(L, P, HOLY, 40, 10_000);
      store.addPlayerDebuff(L, P, 'silenced', 1, 5000);
      store.addPlayerDebuff(L, P, 'drained', 25, 5000);
      emit.mockClear();

      expect(store.clearDebuffsFor(L, P)).toEqual(['silenced', 'drained']);

      expect(store.isSilenced(L, P)).toBe(false);
      expect(store.getDrainPercent(L, P)).toBe(0);
      expect(store.getDamageMultiplier(L, P)).toBe(1.5);
      expect(store.getShieldTotal(L, P)).toBe(40);
      expect(emit.mock.calls).toEqual([
        ['combat:effect_expired', { lobbyId: L, targetKind: 'player', playerId: P, effectType: 'silenced' }],
        ['combat:effect_expired', { lobbyId: L, targetKind: 'player', playerId: P, effectType: 'drained' }],
      ]);
    });

    it('leaves a teammate silenced, and does nothing for a player with neither', () => {
      store.addPlayerDebuff(L, 'mate', 'silenced', 1, 5000);
      store.addBuff(L, P, 'dodge', 30, 10_000);
      emit.mockClear();

      expect(store.clearDebuffsFor(L, P)).toEqual([]);

      expect(store.isSilenced(L, 'mate')).toBe(true);
      expect(emit).not.toHaveBeenCalled();
    });

    it('does not expire a removed debuff a second time', () => {
      store.addPlayerDebuff(L, P, 'silenced', 1, 5000);
      store.clearDebuffsFor(L, P);
      emit.mockClear();

      expect(vi.getTimerCount()).toBe(0);
      vi.advanceTimersByTime(10_000);
      expect(emit).not.toHaveBeenCalled();
    });
  });

  describe('cleanupLobby (T-54-04)', () => {
    it('clears every timer for the lobby and emits nothing', () => {
      store.addBuff(L, P, 'crit_boost', 40, 10000);
      store.addShield(L, P, HOLY, 40, 15000);
      store.addDebuff(L, 'c', 'attack_slow', 40, 8000);
      store.addBuff('lobby-2', 'other', 'dodge', 30, 10000);
      expect(vi.getTimerCount()).toBe(4);
      emit.mockClear();
      store.cleanupLobby(L);
      expect(vi.getTimerCount()).toBe(1);
      expect(emit).not.toHaveBeenCalled();
      expect(store.snapshot(L)).toEqual([]);
      expect(store.snapshot('lobby-2')).toHaveLength(1);
    });

    it('does not leak timers when refreshing', () => {
      store.addBuff(L, P, 'crit_boost', 40, 10000);
      store.addBuff(L, P, 'crit_boost', 40, 10000);
      store.addShield(L, P, HOLY, 40, 15000);
      store.addShield(L, P, HOLY, 40, 15000);
      expect(vi.getTimerCount()).toBe(2);
    });
  });
});
