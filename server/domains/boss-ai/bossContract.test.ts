/**
 * What every registered boss must do (Phase 59 D-23). Both halves loop over the registry,
 * so a new boss is covered by adding it there.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { createBossHarness, type BossHarness } from '../../test/bossHarness';
import { BOSS_INTRO_TEXT, BOSS_NAMES } from '../../../shared/bossCopy';
import { BOSS_SPRITES } from '../../../shared/bossTypes';
import { ScopedEventBus } from '../../events';
import { runFight } from '../../sim/runFight';
import type { AvatarClass } from '../../../shared/gameEvents';
import { CombatManager } from '../CombatManager';
import { BOSS_BEHAVIORS } from './boss-definitions';
import { phaseOutAt } from './mechanics';
import type { AttackPattern, BossBehavior, BossPhaseNumber } from './types';

const BOSSES = Object.entries(BOSS_BEHAVIORS) as [BossBehavior['bossType'], BossBehavior][];
const HP_PHASES: BossPhaseNumber[] = [1, 2, 3];
/** Warnings a player must have time to read (debuffs and phase-outs). */
const MIN_MECHANIC_WARNING_MS = 1500;

const idsWhere = (boss: BossBehavior, broken: (p: AttackPattern) => boolean) =>
  boss.patterns.filter(broken).map((p) => p.id);
const isWarnedDamage = (p: AttackPattern) => p.telegraphDurationMs > 0 && p.baseDamage > 0;

describe('boss contract: data', () => {
  it('only Heisenbug and Meeting Lich wait, both until ticket 3', () => {
    const gated = BOSSES.filter(([, boss]) => (boss.unlockTicket ?? 1) > 1);
    expect(gated.map(([type, boss]) => [type, boss.unlockTicket])).toEqual([
      ['heisenbug', 3],
      ['meeting-lich', 3],
    ]);
  });

  it('pattern ids are unique across all bosses', () => {
    const ids = BOSSES.flatMap(([, boss]) => boss.patterns.map((p) => p.id));
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
  });

  describe.each(BOSSES)('%s', (type, boss) => {
    it('matches the shared identity: type, sprite and name', () => {
      expect({ type: boss.bossType, sprite: boss.sprite, name: boss.name }).toEqual({
        type,
        sprite: BOSS_SPRITES[type],
        name: BOSS_NAMES[type],
      });
    });

    it('has intro text exactly when it unlocks after the first ticket', () => {
      if ((boss.unlockTicket ?? 1) > 1) expect(BOSS_INTRO_TEXT[type]).toBeTruthy();
      else expect(BOSS_INTRO_TEXT[type]).toBeNull();
    });

    it('gives every pattern a weight above 0', () => {
      expect(idsWhere(boss, (p) => !(p.weight > 0))).toEqual([]);
    });

    it.each(HP_PHASES)('has at least 2 patterns in HP phase %i', (phase) => {
      expect(boss.patterns.filter((p) => p.phases.includes(phase)).length).toBeGreaterThanOrEqual(2);
    });

    it('sets targetCount on every multi-target pattern', () => {
      expect(idsWhere(boss, (p) => p.targetMode === 'multi' && !p.targetCount)).toEqual([]);
    });

    it('has at least one warned pattern that deals damage', () => {
      expect(boss.patterns.filter(isWarnedDamage).length).toBeGreaterThan(0);
    });

    it('keeps landing effects off damaging patterns and warns them', () => {
      expect(
        idsWhere(
          boss,
          (p) => !!p.onLand && (p.baseDamage !== 0 || p.telegraphDurationMs < MIN_MECHANIC_WARNING_MS),
        ),
      ).toEqual([]);
    });

    it('drains between 1 and 99 percent', () => {
      expect(
        idsWhere(boss, (p) => !!p.onLand?.some((e) => e.kind === 'drain' && !(e.percent >= 1 && e.percent <= 99))),
      ).toEqual([]);
    });

    it('if it phases out, has a solid stretch, a readable warning and no threat targeting', () => {
      const { phaseOut } = boss;
      if (!phaseOut) return;
      expect(phaseOut.warnMs + phaseOut.durationMs).toBeLessThan(phaseOut.periodMs);
      expect(phaseOut.warnMs).toBeGreaterThanOrEqual(MIN_MECHANIC_WARNING_MS);
      expect(idsWhere(boss, (p) => p.targetMode === 'highest_threat' || p.targetMode === 'lowest_hp')).toEqual([]);
    });
  });
});

const PARTY_SIZES = [1, 2, 5, 8];
const PARTY_CLASSES: AvatarClass[] = [
  'warrior', 'wizard', 'ranger', 'cleric', 'rogue', 'paladin', 'bard', 'oathbreaker',
];
/** The shortest gap one attack loop can leave: the phase 3 interval less its variance. */
const MIN_ATTACK_GAP_MS = 2000 * 0.7;
/** Everything a boss does to a fight. None of it may happen once the fight is over. */
const BOSS_ACTIVITY = [
  'combat:boss_telegraph',
  'combat:player_damaged',
  'combat:player_dodged',
  'combat:shield_absorbed',
  'combat:effect_applied',
] as const;

const ENDINGS: Array<[string, (h: BossHarness) => void]> = [
  ['stopAttackLoops', (h) => h.combat.stopAttackLoops(h.lobbyId)],
  [
    'the boss is defeated',
    (h) => {
      h.setBossHp(1);
      h.attack('p0');
    },
  ],
  ['cleanupLobby', (h) => h.combat.cleanupLobby(h.lobbyId)],
];

describe.each(BOSSES)('boss contract: %s in a fight', (type, boss) => {
  let harness: BossHarness | undefined;
  const start = (size: number) => {
    harness = createBossHarness({ bossType: type, classes: PARTY_CLASSES.slice(0, size) });
    return harness;
  };

  afterEach(() => {
    harness?.stop();
    harness = undefined;
    vi.restoreAllMocks();
  });

  it.each(PARTY_SIZES)('runs exactly one attack loop with %i players', (size) => {
    const attacks: number[] = [];
    const internals = CombatManager.prototype as unknown as { performBossAttack(lobbyId: string): void };
    const perform = internals.performBossAttack;
    vi.spyOn(internals, 'performBossAttack').mockImplementation(function (this: CombatManager, lobbyId) {
      attacks.push(Date.now());
      perform.call(this, lobbyId);
    });

    const h = start(size);
    const revote = () => PARTY_CLASSES.slice(0, size).forEach((_, i) => h.vote(`p${i}`));
    // Changed votes, at the start and mid-fight, must not start another loop.
    revote();
    h.advance(20_000);
    revote();
    h.advance(40_000);

    expect(h.events('combat:battle_started')).toHaveLength(1);
    expect(attacks.length).toBeGreaterThan(5);
    const gaps = attacks.slice(1).map((at, i) => at - attacks[i]);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(MIN_ATTACK_GAP_MS);
  });

  describe.each(ENDINGS)('once %s', (_name, end) => {
    it.each(PARTY_SIZES)('does nothing more and leaves no timers, with %i players', (size) => {
      const h = start(size);
      const warned = boss.patterns.find(isWarnedDamage)!;
      h.advance(10_000);

      // End the fight with a warned hit in the air.
      h.forcePattern(warned.id);
      const inTheAir = () =>
        h.events('combat:boss_telegraph').some((t) => t.message === warned.telegraphMessage && t.delayMs > 0);
      const before = h.events('combat:boss_telegraph').length;
      for (let waited = 0; waited < 60_000; waited += 100) {
        h.advance(100);
        if (h.events('combat:boss_telegraph').length > before && inTheAir()) break;
      }
      expect(inTheAir()).toBe(true);
      expect(h.events('combat:player_damaged').length).toBeGreaterThan(0);

      end(h);
      expect(vi.getTimerCount()).toBe(0);

      const counts = () => BOSS_ACTIVITY.map((name) => h.events(name).length);
      const atEnd = counts();
      h.advance(60_000);
      expect(counts()).toEqual(atEnd);
    });
  });
});

type PhasingCase = [string, BossBehavior['bossType'], Partial<BossBehavior>?];

/** Every registered boss that phases out, plus a patched one until the first is registered. */
const PHASING: PhasingCase[] = [
  ...BOSSES.filter(([, boss]) => boss.phaseOut).map(([type]): PhasingCase => [type, type]),
  [
    'a patched bug-hydra',
    'bug-hydra',
    { phaseOut: { periodMs: 15_000, warnMs: 2_000, durationMs: 3_000, message: 'Flicker' } },
  ],
];

describe.each(PHASING)('boss contract: %s phasing out', (_label, type, patch) => {
  let harness: BossHarness | undefined;

  afterEach(() => {
    harness?.stop();
    harness = undefined;
  });

  it.each(PARTY_SIZES)('hurts neither side while out, and warns every window, with %i players', (size) => {
    const h = (harness = createBossHarness({
      bossType: type,
      classes: PARTY_CLASSES.slice(0, size),
      spectators: 3,
      patch,
    }));
    const cfg = BOSS_BEHAVIORS[type].phaseOut!;
    const startedAt = Date.now();
    const elapsed = () => Date.now() - startedAt;
    // Worked out here from the config, so the check doesn't trust CombatManager's own answer.
    const isOut = () => phaseOutAt(cfg, elapsed()).state === 'out';

    const tally = () => ({ damaged: 0, minion: 0, spectator: 0, bossHpLost: 0 });
    const out = tally();
    const solid = tally();
    const now = () => (isOut() ? out : solid);
    h.bus.on('combat:player_damaged', () => {
      now().damaged++;
    });
    h.bus.on('combat:minion_attack', (e) => {
      if (e.damage > 0) now().minion++;
    });
    const warnedAt: number[] = [];
    const outAt: number[] = [];
    h.bus.on('combat:boss_telegraph', (t) => {
      if (t.kind === 'phase_out') warnedAt.push(elapsed());
    });
    h.bus.on('combat:effect_applied', (e) => {
      if (e.effectType === 'phased_out') outAt.push(elapsed());
    });

    while (elapsed() < 2 * cfg.periodMs) {
      h.advance(100);
      // Keep the party up and the boss alive for both periods.
      for (let i = 0; i < size; i++) h.player(`p${i}`)!.hp = 100;
      if (elapsed() % 500 === 0) {
        h.setBossHp(h.boss().maxHp);
        h.attack('p0');
        h.combat.applyAbilityDamageToBoss(h.lobbyId, 'p0', 10);
        h.combat.applyComboMultiplier(h.lobbyId, 'contract', 10);
        now().bossHpLost += h.boss().maxHp - h.boss().hp;
      }
      if (elapsed() % 1000 === 0 && h.combat.applySpectatorAttack(h.lobbyId, 's0', 'p0', 2)) {
        now().spectator++;
      }
    }

    expect(out).toEqual(tally());
    // Both sides do get hurt while the boss is solid, so the check above means something.
    expect(solid.bossHpLost).toBeGreaterThan(0);
    expect(solid.minion).toBeGreaterThan(0);
    expect(solid.spectator).toBeGreaterThan(0);
    expect(solid.damaged - solid.minion - solid.spectator).toBeGreaterThan(0); // boss landings

    const firstWarning = cfg.periodMs - cfg.warnMs - cfg.durationMs;
    expect(warnedAt).toEqual([firstWarning, firstWarning + cfg.periodMs]);
    expect(outAt).toEqual(warnedAt.map((at) => at + cfg.warnMs));
  });
});

const debuffPattern = (id: string, extra: Partial<AttackPattern>): AttackPattern => ({
  id,
  name: id,
  phases: [1, 2, 3],
  weight: 5,
  telegraphMessage: id,
  telegraphDurationMs: 2_000,
  visualEffect: 'none',
  attackType: 'special',
  targetMode: 'all',
  baseDamage: 0,
  ...extra,
});

/** Bug Hydra with debuffs, the silence asking for more players than it may ever take. */
const PATCHED_DEBUFFS: Partial<BossBehavior> = {
  patterns: [
    ...BOSS_BEHAVIORS['bug-hydra'].patterns,
    debuffPattern('contract-silence', {
      targetMode: 'multi',
      targetCount: 8,
      onLand: [{ kind: 'silence', durationMs: 5_000 }],
    }),
    debuffPattern('contract-drain', { onLand: [{ kind: 'drain', percent: 25, durationMs: 6_000 }] }),
  ],
};

type DebuffCase = [string, BossBehavior['bossType'], Partial<BossBehavior>?];

/** Every registered boss with a debuff, plus a patched one until the first is registered. */
const DEBUFFING: DebuffCase[] = [
  ...BOSSES.filter(([, boss]) => boss.patterns.some((p) => p.onLand)).map(([type]): DebuffCase => [type, type]),
  ['a patched bug-hydra', 'bug-hydra', PATCHED_DEBUFFS],
];

describe.each(DEBUFFING)('boss contract: %s debuffing', (_label, type, patch) => {
  let harness: BossHarness | undefined;
  const start = (size: number) => {
    harness = createBossHarness({ bossType: type, classes: PARTY_CLASSES.slice(0, size), patch });
    return harness;
  };
  // Read through the patch: the harness hasn't applied it yet when a test first asks.
  const onLandIds = (patch?.patterns ?? BOSS_BEHAVIORS[type].patterns).filter((p) => p.onLand).map((p) => p.id);
  const isDebuff = (effectType: string) => effectType === 'silenced' || effectType === 'drained';
  /** Keeps the party up, so the fight goes on for as long as a test needs. */
  const advanceHealthy = (h: BossHarness, ms: number, size: number) => {
    for (let waited = 0; waited < ms; waited += 100) {
      h.advance(100);
      for (let i = 0; i < size; i++) h.player(`p${i}`)!.hp = 100;
    }
  };

  afterEach(() => {
    harness?.stop();
    harness = undefined;
  });

  it.each(PARTY_SIZES)('warns every debuff, silences no whole group and lets each expire, with %i players', (size) => {
    const h = start(size);
    const warnings: Array<{ landsAt: number; delayMs: number; targetIds: string[] }> = [];
    h.bus.on('combat:boss_telegraph', (t) => {
      if (t.kind === 'silence' || t.kind === 'drain') {
        warnings.push({ landsAt: Date.now() + t.delayMs, delayMs: t.delayMs, targetIds: t.targetIds ?? [] });
      }
    });

    const unwarned: string[] = [];
    const everyoneSilenced: number[] = [];
    /** When each running debuff is due to end. */
    const running = new Map<string, number>();
    const applied = { silenced: 0, drained: 0 };
    let expired = 0;
    h.bus.on('combat:effect_applied', (e) => {
      if (!isDebuff(e.effectType)) return;
      const playerId = e.playerId!;
      applied[e.effectType as 'silenced' | 'drained']++;
      running.set(`${playerId}:${e.effectType}`, Date.now() + e.durationMs);
      const warned = warnings.some(
        (w) => w.landsAt === Date.now() && w.delayMs >= MIN_MECHANIC_WARNING_MS && w.targetIds.includes(playerId),
      );
      if (!warned) unwarned.push(`${playerId}:${e.effectType}`);
      if (e.effectType !== 'silenced') return;
      const fighting = [...h.combat.getCombatState(h.lobbyId)!.players.values()].filter(
        (p) => p.combatState === 'fighting',
      );
      if (fighting.length >= 2 && fighting.every((p) => h.effects.isSilenced(h.lobbyId, p.playerId))) {
        everyoneSilenced.push(Date.now());
      }
    });
    h.bus.on('combat:effect_expired', (e) => {
      if (running.delete(`${e.playerId}:${e.effectType}`)) expired++;
    });

    const overdue: string[] = [];
    const play = (ms: number) => {
      for (let waited = 0; waited < ms; waited += 100) {
        advanceHealthy(h, 100, size);
        for (const [key, endsAt] of running) if (endsAt <= Date.now()) overdue.push(key);
      }
    };
    // As the boss chooses, in its fastest HP phase so debuffs overlap, then each one on repeat.
    h.setBossHp(Math.floor(h.boss().maxHp * 0.2));
    play(60_000);
    for (const id of onLandIds) {
      h.forcePattern(id);
      play(30_000);
    }

    expect(unwarned).toEqual([]);
    expect(everyoneSilenced).toEqual([]);
    expect(overdue).toEqual([]);
    expect(applied.silenced + applied.drained).toBeGreaterThan(0);
    expect(expired).toBeGreaterThan(0);
  });

  describe.each(ENDINGS)('once %s', (_name, end) => {
    it.each(PARTY_SIZES)('applies no debuff, keeps none and leaves no timers, with %i players', (size) => {
      expect(onLandIds.length).toBeGreaterThan(0);
      for (const id of onLandIds) {
        const h = start(size);
        const active = () => h.effects.snapshot(h.lobbyId).filter((e) => isDebuff(e.effectType));
        h.forcePattern(id);
        // End the fight with one debuff running and the next one warned.
        for (let waited = 0; active().length === 0 && waited < 60_000; waited += 100) advanceHealthy(h, 100, size);
        expect(active().length).toBeGreaterThan(0);
        const warned = h.events('combat:boss_telegraph').length;
        for (let waited = 0; h.events('combat:boss_telegraph').length === warned && waited < 4_000; waited += 100) {
          advanceHealthy(h, 100, size);
        }

        end(h);
        expect(vi.getTimerCount()).toBe(0);
        expect(active()).toEqual([]);

        const counts = () => BOSS_ACTIVITY.map((name) => h.events(name).length);
        const atEnd = counts();
        h.advance(60_000);
        expect(counts()).toEqual(atEnd);
        h.stop();
        harness = undefined;
      }
    });
  });
});

describe('boss contract: a debuffing boss', () => {
  const original = BOSS_BEHAVIORS['bug-hydra'];
  afterEach(() => {
    BOSS_BEHAVIORS['bug-hydra'] = original;
  });

  it('is refused by a CombatManager without the mechanics dependency', () => {
    BOSS_BEHAVIORS['bug-hydra'] = { ...original, ...PATCHED_DEBUFFS };
    const combat = new CombatManager({ eventBus: new ScopedEventBus() });
    expect(() =>
      combat.initializeCombat('no-mechanics', [{ id: 'p0', team: 'developers' }], 0, original.sprite),
    ).toThrow('has no mechanics dependency');
    expect(combat.getCombatState('no-mechanics')).toBeUndefined();
  });

  it('has its debuffs counted by the simulator, the same way for the same seed', () => {
    BOSS_BEHAVIORS['bug-hydra'] = { ...original, ...PATCHED_DEBUFFS };
    const fight = () => runFight({ bossType: 'bug-hydra', classes: PARTY_CLASSES.slice(0, 5), seed: 7 });
    const first = fight();
    expect(first.silences).toBeGreaterThan(0);
    expect(first.drains).toBeGreaterThan(0);
    expect(fight()).toEqual(first);
  });
});
