import { describe, it, expect, afterEach } from 'vitest';
import { BOSS_BEHAVIORS, PatternSequencer } from '../domains/boss-ai';
import { createBossHarness, type BossHarness, type BossHarnessOptions } from './bossHarness';

const HYDRA = 'bug-hydra';
/** A warned, single-target Bug Hydra pattern from a later HP phase. */
const LATE_PATTERN = BOSS_BEHAVIORS[HYDRA].patterns.find(
  (p) => !p.phases.includes(1) && p.telegraphDurationMs > 0 && p.targetMode === 'random',
)!;

let harness: BossHarness | undefined;
const start = (options: Partial<BossHarnessOptions> = {}) => {
  harness = createBossHarness({ bossType: HYDRA, classes: ['warrior', 'wizard'], ...options });
  return harness;
};

afterEach(() => {
  harness?.stop();
  harness = undefined;
});

describe('boss harness: a fight', () => {
  it('starts at a nonzero time with every voter fighting and the boss at full HP', () => {
    const h = start({ spectators: 1 });

    expect(Date.now()).toBeGreaterThan(0);
    expect(h.boss().bossType).toBe(HYDRA);
    expect(h.boss().hp).toBe(h.boss().maxHp);
    expect(h.player('p0')?.combatState).toBe('fighting');
    expect(h.player('p1')?.combatState).toBe('fighting');
    expect(h.player('s0')).toBeUndefined();
    expect(h.events('combat:minion_spawned')).toHaveLength(1);
    expect(h.events('combat:battle_started')).toHaveLength(1);
  });

  it('advance moves fake time, so the boss attacks', () => {
    const h = start();
    const before = Date.now();
    h.advance(10_000);

    expect(Date.now() - before).toBe(10_000);
    expect(h.events('combat:player_damaged').length).toBeGreaterThan(0);
  });

  it('can leave the voting to the test', () => {
    const h = start({ autoVote: false });
    h.advance(10_000);
    expect(h.events('combat:battle_started')).toHaveLength(0);
    expect(h.events('combat:player_damaged')).toHaveLength(0);

    h.vote('p0');
    expect(h.events('combat:battle_started')).toHaveLength(1);
  });

  it('attack and cast go through the real CombatManager and AbilityManager', () => {
    const h = start({ rng: () => 0.99 });
    const full = h.boss().hp;

    const hit = h.attack('p0');
    expect(hit.damage).toBeGreaterThan(0);
    expect(h.boss().hp).toBe(full - hit.damage);

    expect(h.cast('p1', 'wizard_arcane_missile')).toEqual({ success: true });
    expect(h.events('ability:used')).toHaveLength(1);
    expect(h.boss().hp).toBeLessThan(full - hit.damage);
    expect(h.cast('p1', 'wizard_arcane_missile').success).toBe(false); // cooling down
  });

  it('setBossHp moves the boss into the matching HP phase', () => {
    const h = start();
    h.setBossHp(Math.floor(h.boss().maxHp * 0.2));
    expect(h.boss().currentPhase).toBe(3);
  });

  it('leave removes a player from the fight', () => {
    const h = start();
    h.leave('p1');
    expect(h.player('p1')).toBeUndefined();
    expect(h.player('p0')).toBeDefined();
  });
});

describe('boss harness: forcePattern', () => {
  it('uses the pattern from the next attack until released', () => {
    expect(LATE_PATTERN).toBeDefined();
    const h = start({ classes: ['warrior', 'wizard', 'ranger'] });
    h.forcePattern(LATE_PATTERN.id);
    h.advance(20_000);

    const forced = h.events('combat:boss_telegraph');
    expect(forced.length).toBeGreaterThan(1);
    expect(new Set(forced.map((t) => t.message))).toEqual(new Set([LATE_PATTERN.telegraphMessage]));
    // Target selection still ran: a single-target pattern names one player.
    expect(forced.every((t) => h.player(t.targetId!) !== undefined)).toBe(true);

    h.forcePattern(null);
    h.advance(20_000);
    const later = h.events('combat:boss_telegraph').slice(forced.length);
    expect(later.every((t) => t.message !== LATE_PATTERN.telegraphMessage)).toBe(true);
  });

  it('rejects a pattern the boss does not have', () => {
    const h = start();
    expect(() => h.forcePattern('no-such-pattern')).toThrow(/no-such-pattern/);
  });
});

describe('boss harness: stop', () => {
  it('leaves no pending timers behind, even mid-warning', () => {
    const h = start({ spectators: 1 });
    h.forcePattern(LATE_PATTERN.id);
    h.advance(3_000);
    h.cast('p1', 'wizard_arcane_missile');

    expect(h.stop()).toEqual({ leftoverTimers: 0 });
    harness = undefined;
    expect(h.combat.getCombatState(h.lobbyId)).toBeUndefined();
  });

  it('releases the forced pattern', () => {
    const original = PatternSequencer.selectPattern;
    const h = start();
    h.forcePattern(LATE_PATTERN.id);
    h.stop();
    harness = undefined;
    expect(PatternSequencer.selectPattern).toBe(original);
  });

  it('restores patched boss data, so the next harness sees it unpatched', () => {
    const original = BOSS_BEHAVIORS[HYDRA];
    const patched = start({ patch: { hpMultiplier: 100, unlockTicket: 3 } });
    expect(BOSS_BEHAVIORS[HYDRA].unlockTicket).toBe(3);
    const patchedHp = patched.boss().maxHp;
    patched.stop();

    const next = start();
    expect(BOSS_BEHAVIORS[HYDRA]).toBe(original);
    expect(BOSS_BEHAVIORS[HYDRA].unlockTicket).toBeUndefined();
    expect(next.boss().maxHp).toBeLessThan(patchedHp);
  });
});
