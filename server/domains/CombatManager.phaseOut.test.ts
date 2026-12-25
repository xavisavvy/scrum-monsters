/**
 * The boss phase-out (Phase 59, D-01 to D-05). The rules are played on a patched Bug Hydra,
 * so tuning a real boss can't change them; Heisenbug gets its own checks at the end.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { createBossHarness, type BossHarness, type BossHarnessOptions } from '../test/bossHarness';
import { ScopedEventBus } from '../events';
import { CombatManager } from './CombatManager';
import { ComboManager } from './ComboManager';
import { BOSS_BEHAVIORS } from './boss-ai';
import type { PhaseOutConfig } from './boss-ai/types';

const PHASE_OUT: PhaseOutConfig = {
  periodMs: 15_000,
  warnMs: 2_000,
  durationMs: 3_000,
  message: 'The boss is flickering!',
};
const HYDRA = BOSS_BEHAVIORS['bug-hydra'];
const INSTANT = 'bug-hydra-bite-swarm';
const WARNED = 'bug-hydra-spawn-buglings';
const WARNED_MS = 1500;

let harness: BossHarness | undefined;
let startedAt = 0;

function start(options: Partial<BossHarnessOptions> = {}): BossHarness {
  harness = createBossHarness({
    bossType: 'bug-hydra',
    classes: ['ranger', 'warrior'],
    patch: { phaseOut: PHASE_OUT },
    ...options,
  });
  startedAt = Date.now();
  return harness;
}

/** Milliseconds since the first vote. */
const elapsed = () => Date.now() - startedAt;
const advanceTo = (h: BossHarness, ms: number) => h.advance(ms - elapsed());
/** Moves the clock without running any timer. */
const jumpTo = (ms: number) => vi.setSystemTime(startedAt + ms);
const phaseWarnings = (h: BossHarness) =>
  h.events('combat:boss_telegraph').filter((t) => t.kind === 'phase_out');
const phasedOutEvents = (h: BossHarness) => ({
  applied: h.events('combat:effect_applied').filter((e) => e.effectType === 'phased_out'),
  expired: h.events('combat:effect_expired').filter((e) => e.effectType === 'phased_out'),
});
/** Refills the party, so a long fight doesn't wipe and stop the attacks. */
const refill = (h: BossHarness) => {
  for (const id of ['p0', 'p1']) {
    const player = h.player(id);
    if (player) player.hp = player.maxHp;
  }
};

afterEach(() => {
  harness?.stop();
  harness = undefined;
  vi.restoreAllMocks();
});

describe('a basic attack or ability in the window', () => {
  it('misses: no damage, one miss event, no crit roll, threat or bonus hit', () => {
    const rng = vi.fn(() => 0.5);
    const h = start({ rng });
    advanceTo(h, 12_000);
    refill(h);
    h.effects.addBuff(h.lobbyId, 'p0', 'crit_boost', 100, 10_000);
    h.effects.addBuff(h.lobbyId, 'p0', 'damage_boost', 2, 10_000);
    const hp = h.boss().hp;
    const threat = JSON.stringify([...h.boss().threatTable]);
    const rolls = rng.mock.calls.length;
    const damaged = h.events('combat:boss_damaged').length;

    expect(h.attack('p0')).toEqual({ damage: 0, newHp: hp, missed: true });

    expect(h.events('combat:attack_missed')).toEqual([{ lobbyId: h.lobbyId, playerId: 'p0' }]);
    expect(h.events('combat:boss_damaged')).toHaveLength(damaged);
    expect(h.boss().hp).toBe(hp);
    expect(JSON.stringify([...h.boss().threatTable])).toBe(threat);
    expect(rng.mock.calls.length).toBe(rolls);
  });

  it('a damage ability misses the same way and still goes on cooldown', () => {
    const h = start();
    advanceTo(h, 12_000);
    refill(h);
    const hp = h.boss().hp;

    expect(h.cast('p0', 'ranger_volley')).toEqual({ success: true });

    expect(h.boss().hp).toBe(hp);
    expect(h.events('combat:boss_damaged')).toEqual([]);
    expect(h.events('combat:attack_missed')).toEqual([{ lobbyId: h.lobbyId, playerId: 'p0' }]);
    const again = h.cast('p0', 'ranger_volley');
    expect(again.success).toBe(false);
    expect(again.error).toMatch(/cooldown/i);
  });

  it('a combo deals nothing and emits no player miss', () => {
    const h = start();
    advanceTo(h, 12_000);
    const hp = h.boss().hp;

    expect(h.combat.applyComboMultiplier(h.lobbyId, 'test', 100)).toEqual({ damage: 0, missed: true });

    expect(h.boss().hp).toBe(hp);
    expect(h.events('combat:attack_missed')).toEqual([]);
  });
});

describe('the cycle', () => {
  it('warns at 10 s, is out from 12 s to 15 s and repeats every 15 s', () => {
    const h = start();
    advanceTo(h, 9_999);
    expect(phaseWarnings(h)).toHaveLength(0);
    expect(h.combat.canBossAttack(h.lobbyId)).toBe(true);

    advanceTo(h, 10_000);
    expect(phaseWarnings(h)).toEqual([
      {
        lobbyId: h.lobbyId,
        kind: 'phase_out',
        message: PHASE_OUT.message,
        delayMs: 2_000,
        effectDurationMs: 3_000,
        bossType: 'bug-hydra',
      },
    ]);
    expect(h.combat.canBossAttack(h.lobbyId)).toBe(false);
    expect(h.combat.isPhasedOut(h.lobbyId)).toBe(false);

    advanceTo(h, 12_000);
    expect(h.combat.isPhasedOut(h.lobbyId)).toBe(true);
    expect(phasedOutEvents(h).applied).toEqual([
      expect.objectContaining({ targetKind: 'boss', remainingMs: 3_000, durationMs: 3_000 }),
    ]);

    advanceTo(h, 15_000);
    expect(h.combat.isPhasedOut(h.lobbyId)).toBe(false);
    expect(h.combat.canBossAttack(h.lobbyId)).toBe(true);
    expect(phasedOutEvents(h).expired).toHaveLength(1);

    advanceTo(h, 25_000);
    expect(phaseWarnings(h)).toHaveLength(2);
    advanceTo(h, 27_000);
    expect(h.combat.isPhasedOut(h.lobbyId)).toBe(true);
  });

  it.each([
    [1, 1],
    [2, 0.5],
    [3, 0.2],
  ])('runs in HP phase %i', (phase, fraction) => {
    const h = start();
    h.setBossHp(Math.floor(h.boss().maxHp * fraction));
    expect(h.boss().currentPhase).toBe(phase);
    advanceTo(h, 10_000);
    expect(phaseWarnings(h)).toHaveLength(1);
    advanceTo(h, 12_000);
    expect(h.combat.isPhasedOut(h.lobbyId)).toBe(true);
  });

  it('is decided by elapsed time alone, even when no timer runs', () => {
    const h = start();
    jumpTo(13_000);
    expect(h.attack('p0')).toMatchObject({ damage: 0, missed: true });
    jumpTo(15_000);
    expect(h.attack('p0').damage).toBeGreaterThan(0);
    expect(phaseWarnings(h)).toHaveLength(0);
  });

  it('never announces anything for a boss without phaseOut', () => {
    const h = start({ patch: undefined });
    advanceTo(h, 31_000);
    expect(phaseWarnings(h)).toHaveLength(0);
    expect(phasedOutEvents(h).applied).toHaveLength(0);
    expect(h.combat.canBossAttack(h.lobbyId)).toBe(true);
    expect(h.combat.isPhasedOut(h.lobbyId)).toBe(false);
  });
});

describe('boss attacks around the window', () => {
  /** Where in the 15 s cycle each event happened. */
  const times = (h: BossHarness, name: 'combat:boss_telegraph' | 'combat:player_damaged') => {
    const at: number[] = [];
    h.bus.on(name, (payload: unknown) => {
      if ((payload as { kind?: string }).kind === undefined) at.push(elapsed() % PHASE_OUT.periodMs);
    });
    return at;
  };
  const run = (h: BossHarness, ms: number) => {
    for (let t = 0; t < ms; t += 100) {
      h.advance(100);
      refill(h);
    }
  };

  it('starts no instant attack during the warning or the window', () => {
    const h = start();
    h.forcePattern(INSTANT);
    const hits = times(h, 'combat:player_damaged');
    run(h, 300_000);
    expect(hits.length).toBeGreaterThan(20);
    expect(hits.filter((t) => t >= 10_000)).toEqual([]);
  });

  it('starts no warned attack during the warning or the window', () => {
    const h = start();
    h.forcePattern(WARNED);
    const warned = times(h, 'combat:boss_telegraph');
    run(h, 300_000);
    expect(warned.length).toBeGreaterThan(20);
    expect(warned.filter((t) => t >= 10_000)).toEqual([]);
    expect(warned.every((t) => t + WARNED_MS < 12_000)).toBe(true);
  });

  it('starts no attack whose landing would fall in the window', () => {
    const slow = HYDRA.patterns.map((p) => (p.id === WARNED ? { ...p, telegraphDurationMs: 6_000 } : p));
    const h = start({ patch: { phaseOut: PHASE_OUT, patterns: slow } });
    h.forcePattern(WARNED);
    const warned = times(h, 'combat:boss_telegraph');
    run(h, 300_000);
    expect(warned.length).toBeGreaterThan(20);
    // Starting from 6 s to 9 s would land from 12 s to 15 s.
    expect(warned.filter((t) => t >= 6_000 && t < 9_000)).toEqual([]);
    expect(warned.some((t) => t >= 5_000 && t < 6_000)).toBe(true);
  });

  it('lands nothing when a late timer fires inside the window', () => {
    const h = start();
    h.forcePattern(WARNED);
    advanceTo(h, 3_100); // the first attack, warned at 3 s, lands at 4.5 s
    expect(h.boss().landingTimers.size).toBe(1);
    const before = h.events('combat:player_damaged').length;

    jumpTo(13_000);
    h.advance(WARNED_MS);

    expect(h.events('combat:player_damaged')).toHaveLength(before);
  });
});

describe('the consensus team attack (D-05)', () => {
  it('lands in full during a live window and ends it first', () => {
    const h = start();
    advanceTo(h, 2_000);
    const order: string[] = [];
    let outAtCountdownEnd = false;
    h.bus.on('combat:countdown_complete', () => {
      outAtCountdownEnd = h.combat.isPhasedOut(h.lobbyId);
    });
    h.bus.on('combat:effect_expired', (e) => {
      if (e.effectType === 'phased_out') order.push('expired');
    });
    let dealt = 0;
    let lost = 0;
    let hpBefore = 0;
    h.bus.on('combat:team_attack', (e) => {
      order.push('team_attack');
      dealt = e.damage;
      lost = hpBefore - e.newBossHp;
    });

    // The 10 s countdown plus the 0.5 s delay puts the attack at 12.5 s.
    h.bus.emit('estimation:full_consensus_reached', { lobbyId: h.lobbyId, ticketId: 't1', voterIds: ['p0', 'p1'] });
    advanceTo(h, 12_200);
    refill(h);
    expect(h.combat.isPhasedOut(h.lobbyId)).toBe(true);
    hpBefore = h.boss().hp;
    advanceTo(h, 12_500);

    expect(outAtCountdownEnd).toBe(true);
    expect(order).toEqual(['expired', 'team_attack']);
    expect(dealt).toBeGreaterThan(0);
    expect(lost).toBe(dealt);
    expect(h.combat.isPhasedOut(h.lobbyId)).toBe(false);
  });
});

describe('a reveal inside a window', () => {
  it('lands the consensus ultimate and then the team attack', () => {
    const h = start();
    new ComboManager({
      eventBus: h.bus,
      combatManager: h.combat,
      getPlayerClass: () => 'ranger',
      getVotingStartTime: () => null,
      hasCombat: () => true,
    });
    advanceTo(h, 13_000);
    expect(h.combat.isPhasedOut(h.lobbyId)).toBe(true);
    const hp = h.boss().hp;

    // The order EstimationManager.revealRound uses: the loops stop, then full consensus.
    h.combat.stopAttackLoops(h.lobbyId);
    h.bus.emit('estimation:full_consensus_reached', { lobbyId: h.lobbyId, ticketId: 't1', voterIds: ['p0', 'p1'] });

    const [ultimate] = h.events('combo:consensus_ultimate');
    expect(ultimate.damage).toBeGreaterThan(0);
    expect(h.boss().hp).toBe(hp - ultimate.damage);

    h.advance(10_500);
    const [teamAttack] = h.events('combat:team_attack');
    expect(teamAttack.damage).toBeGreaterThan(0);
    expect(teamAttack.newBossHp).toBe(hp - ultimate.damage - teamAttack.damage);
  });
});

describe('stopping the fight', () => {
  it.each([
    ['stopAttackLoops', (h: BossHarness) => h.combat.stopAttackLoops(h.lobbyId)],
    ['cleanupLobby', (h: BossHarness) => h.combat.cleanupLobby(h.lobbyId)],
  ])('%s ends the effect and the cycle', (_name, end) => {
    const h = start();
    advanceTo(h, 13_000);

    end(h);

    expect(phasedOutEvents(h).expired).toHaveLength(1);
    expect(h.combat.isPhasedOut(h.lobbyId)).toBe(false);
    expect(h.combat.canBossAttack(h.lobbyId)).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    h.advance(60_000);
    expect(phaseWarnings(h)).toHaveLength(1);
    expect(phasedOutEvents(h).applied).toHaveLength(1);
  });

  it('leaves no timers behind', () => {
    const h = start();
    advanceTo(h, 13_000);
    expect(h.stop()).toEqual({ leftoverTimers: 0 });
    harness = undefined;
  });
});

describe('a boss with a mechanic but no mechanics dependency', () => {
  afterEach(() => {
    BOSS_BEHAVIORS['bug-hydra'] = HYDRA;
  });

  const initialize = () =>
    new CombatManager({ eventBus: new ScopedEventBus() }).initializeCombat(
      'lobby',
      [{ id: 'p0', team: 'developers' }],
      0,
      HYDRA.sprite,
    );

  it('throws for phaseOut', () => {
    BOSS_BEHAVIORS['bug-hydra'] = { ...HYDRA, phaseOut: PHASE_OUT };
    expect(initialize).toThrow(/bug-hydra.*mechanics/);
  });

  it('throws for onLand', () => {
    BOSS_BEHAVIORS['bug-hydra'] = {
      ...HYDRA,
      patterns: HYDRA.patterns.map((p, i) =>
        i === 0 ? { ...p, onLand: [{ kind: 'silence', durationMs: 5000 }] } : p,
      ),
    };
    expect(initialize).toThrow(/bug-hydra.*mechanics/);
  });

  it('does not throw for a boss with neither', () => {
    expect(initialize).not.toThrow();
  });
});

describe('Heisenbug (D-02, D-06)', () => {
  it('runs a full cycle with its own definition: warns, leaves, returns', () => {
    const h = start({ bossType: 'heisenbug', patch: undefined });
    const { message } = BOSS_BEHAVIORS.heisenbug.phaseOut!;

    advanceTo(h, 9_999);
    expect(phaseWarnings(h)).toHaveLength(0);

    advanceTo(h, 10_000);
    expect(phaseWarnings(h)).toEqual([
      expect.objectContaining({ message, delayMs: 2_000, effectDurationMs: 3_000, bossType: 'heisenbug' }),
    ]);

    advanceTo(h, 12_000);
    refill(h);
    const hp = h.boss().hp;
    expect(h.attack('p0')).toEqual({ damage: 0, newHp: hp, missed: true });

    advanceTo(h, 15_000);
    expect(phasedOutEvents(h).expired).toHaveLength(1);
    expect(h.attack('p0').damage).toBeGreaterThan(0);

    advanceTo(h, 25_000);
    expect(phaseWarnings(h)).toHaveLength(2);
  });

  it('never picks a target by threat or HP', () => {
    const modes = BOSS_BEHAVIORS.heisenbug.patterns.map((p) => p.targetMode);
    expect(modes).not.toContain('highest_threat');
    expect(modes).not.toContain('lowest_hp');
  });
});
