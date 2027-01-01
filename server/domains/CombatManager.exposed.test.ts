/**
 * The exposed boss (Phase 60 D-01): 25% more from every player hit that should count, once,
 * and nothing more from the ones that shouldn't. One test per damage path.
 *
 * Fights use the real CombatManager, EffectStore and effect hooks. There is no mastery
 * manager, so a class hits for its base damage.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ScopedEventBus, type DomainEventMap, type DomainEventName } from '../events';
import { AVATAR_CLASSES, type AvatarClass } from '../../shared/gameEvents';
import { createBossHarness, type BossHarness } from '../test/bossHarness';
import { CombatManager } from './CombatManager';
import { computeBossMaxHp, expectedRoundMsFor } from './bossHp';
import { getBossBehavior } from './boss-ai';
import { ComboManager } from './ComboManager';
import { EffectStore } from './EffectStore';
import { createCombatEffectDeps, wireCombatEffects } from './combatEffects';

const L = 'exposed-lobby';
const CLASSES: Record<string, AvatarClass> = { p0: 'rogue', p1: 'warrior' };
const BOSS_HP = 100_000;

let bus: ScopedEventBus;
let effects: EffectStore;
let combat: CombatManager;
let wiring: { dispose(): void };
let rng: () => number;
let log: Array<{ name: DomainEventName; payload: unknown }>;

/** Long enough to outlast the team attack's countdown. */
const expose = () => effects.addDebuff(L, 'caster', 'exposed', 25, 60_000);
const drain = (playerId: string, percent: number) =>
  effects.addPlayerDebuff(L, playerId, 'drained', percent, 60_000);
const events = <K extends DomainEventName>(name: K): DomainEventMap[K][] =>
  log.filter((e) => e.name === name).map((e) => e.payload as DomainEventMap[K]);
const bossHits = () => events('combat:boss_damaged').map((e) => e.damage);
const lost = () => BOSS_HP - combat.getCombatState(L)!.boss!.hp;
const abilityHit = (value: number) =>
  bus.emit('ability:effect_applied', {
    lobbyId: L,
    playerId: 'p0',
    abilityId: 'x',
    effectType: 'damage',
    targetIds: [],
    value,
  } as never);

describe('an exposed boss (Phase 60 D-01)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    bus = new ScopedEventBus();
    log = [];
    const emit = bus.emit.bind(bus);
    bus.emit = <K extends DomainEventName>(name: K, payload: DomainEventMap[K]) => {
      log.push({ name, payload });
      return emit(name, payload);
    };
    rng = () => 0;
    effects = new EffectStore({ eventBus: bus });
    combat = new CombatManager({
      eventBus: bus,
      getPlayerTeam: () => 'developers',
      getPlayerClass: (_lobbyId, id) => CLASSES[id] ?? null,
      ...createCombatEffectDeps({ eventBus: bus, effectStore: effects, rng: () => rng() }).combat,
    });
    wiring = wireCombatEffects({ eventBus: bus, combatManager: combat, effectStore: effects });
    combat.initializeCombat(
      L,
      Object.keys(CLASSES).map((id) => ({ id, team: 'developers' as const })),
      0,
      'bug-hydra.png',
    );
    const boss = combat.getCombatState(L)!.boss!;
    boss.hp = boss.maxHp = BOSS_HP;
  });

  afterEach(() => {
    wiring.dispose();
    combat.cleanupLobby(L);
    effects.cleanupLobby(L);
    vi.useRealTimers();
  });

  it('a basic attack, which is also the Special, does 25 instead of 20', () => {
    expect(AVATAR_CLASSES.rogue.baseDamage).toBe(20);
    expect(combat.applyBasicDamageToBoss(L, 'p0').damage).toBe(20);
    expose();
    expect(combat.applyBasicDamageToBoss(L, 'p0').damage).toBe(25);
    expect(bossHits()).toEqual([20, 25]);
    expect(lost()).toBe(45);
  });

  it('a crit is doubled first: 20 x 2 x 1.25 = 50', () => {
    effects.addBuff(L, 'p0', 'crit_boost', 100, 60_000);
    expose();
    expect(combat.applyBasicDamageToBoss(L, 'p0')).toMatchObject({ damage: 50 });
  });

  it('a Drained hit is reduced and floored first, then boosted and floored', () => {
    // floor(20 x 0.88) = 17, then floor(17 x 1.25) = 21. Boosting first would give 22.
    drain('p0', 12);
    expose();
    expect(combat.applyBasicDamageToBoss(L, 'p0').damage).toBe(21);
  });

  it("an ability's own hit does 125 instead of 100", () => {
    abilityHit(100);
    expose();
    abilityHit(100);
    expect(bossHits()).toEqual([100, 125]);
  });

  it('the Damage Boost bonus is worked out from the boosted hit and not boosted again', () => {
    effects.addBuff(L, 'p0', 'damage_boost', 1.5, 60_000);
    expose();
    abilityHit(100);
    expect(bossHits()).toEqual([125, 62]);
    expect(lost()).toBe(187);
  });

  it('a class combo does 260 instead of 208, and combo:triggered says so', () => {
    const combos = new ComboManager({
      eventBus: bus,
      combatManager: combat,
      getPlayerClass: (_lobbyId, id) => CLASSES[id] ?? null,
      getVotingStartTime: () => null,
      hasCombat: () => true,
    });
    expose();
    for (const playerId of Object.keys(CLASSES)) {
      bus.emit('ability:used', { lobbyId: L, playerId } as never);
    }
    expect(events('combo:triggered')).toEqual([
      expect.objectContaining({ comboId: 'crushing_assault', damage: 260 }),
    ]);
    expect(lost()).toBe(260);
    combos.cleanupLobby(L);
  });

  it('the consensus_ultimate combo is not boosted', () => {
    expose();
    expect(combat.applyComboMultiplier(L, 'consensus_ultimate', 500)).toEqual({ damage: 500, missed: false });
    expect(lost()).toBe(500);
  });

  it('the team attack is not boosted', () => {
    const teamAttack = () => {
      combat.startCountdown(L);
      vi.advanceTimersByTime(10_500);
      return events('combat:team_attack').at(-1)!.damage;
    };
    const plain = teamAttack();
    expose();
    expect(teamAttack()).toBe(plain);
    expect(effects.getExposedPercent(L)).toBe(25);
  });

  it('an item does 125 for 100: no crit, no Drained, no bonus hit', () => {
    const roll = vi.fn(() => 0);
    rng = roll;
    effects.addBuff(L, 'p0', 'crit_boost', 100, 60_000);
    effects.addBuff(L, 'p0', 'damage_boost', 1.5, 60_000);
    drain('p0', 50);
    expose();

    expect(combat.applyAbilityDamageToBoss(L, 'p0', 100, { source: 'item' })).toBe(125);

    expect(events('combat:boss_damaged')).toEqual([
      { lobbyId: L, playerId: 'p0', damage: 125, bossHealth: BOSS_HP - 125, source: 'item' },
    ]);
    expect(roll).not.toHaveBeenCalled();
  });

  it('an ordinary hit carries no source, and an unexposed item does its own number', () => {
    combat.applyBasicDamageToBoss(L, 'p0');
    expect(events('combat:boss_damaged')[0]).not.toHaveProperty('source');
    expect(combat.applyAbilityDamageToBoss(L, 'p0', 100, { source: 'item' })).toBe(100);
  });

  it('returns 0 for a dead boss', () => {
    expose();
    combat.getCombatState(L)!.boss!.hp = 0;
    expect(combat.applyAbilityDamageToBoss(L, 'p0', 100, { source: 'item' })).toBe(0);
    expect(events('combat:boss_damaged')).toEqual([]);
  });
});

describe('an exposed boss in a harness fight', () => {
  let fight: BossHarness | undefined;

  afterEach(() => {
    fight?.stop();
    fight = undefined;
  });

  it('does not change damage to a minion', () => {
    fight = createBossHarness({ bossType: 'bug-hydra', classes: ['rogue'], spectators: 1 });
    const plain = fight.combat.playerAttackMinion(fight.lobbyId, 'p0', 's0');
    fight.effects.addDebuff(fight.lobbyId, 'caster', 'exposed', 25, 8000);
    const minion = fight.combat.getCombatState(fight.lobbyId)!.minions.get('s0')!;
    minion.hp = minion.maxHp;
    minion.isAlive = true;
    expect(plain).toBeGreaterThan(0);
    expect(fight.combat.playerAttackMinion(fight.lobbyId, 'p0', 's0')).toBe(plain);
  });

  it('is still a miss for an item: 0, no damage, one miss', () => {
    fight = createBossHarness({
      bossType: 'bug-hydra',
      classes: ['rogue'],
      patch: { phaseOut: { periodMs: 15_000, warnMs: 2_000, durationMs: 3_000, message: 'Flickering' } },
    });
    fight.advance(12_000);
    fight.effects.addDebuff(fight.lobbyId, 'caster', 'exposed', 25, 8000);
    const hp = fight.boss().hp;

    expect(fight.combat.applyAbilityDamageToBoss(fight.lobbyId, 'p0', 100, { source: 'item' })).toBe(0);

    expect(fight.boss().hp).toBe(hp);
    expect(fight.events('combat:boss_damaged')).toEqual([]);
    expect(fight.events('combat:attack_missed')).toEqual([{ lobbyId: fight.lobbyId, playerId: 'p0' }]);
  });
});

describe('boss HP with an exposer in the party (60-15)', () => {
  /** The boss a fight starts with, and what computeBossMaxHp gives for a number of exposers. */
  const bossFor = (
    party: Array<{ cls: AvatarClass; team?: 'developers' | 'spectators' }>,
    unlocked: string[],
  ) => {
    const players = party.map((p, i) => ({ id: `p${i}`, team: p.team ?? ('developers' as const) }));
    const manager = new CombatManager({
      eventBus: new ScopedEventBus(),
      getPlayerClass: (_lobbyId, id) => party[Number(id.slice(1))].cls,
      classMasteryManager: {
        getMasteryMultiplier: () => 1,
        getUnlockedAbilities: () => unlocked,
      },
    });
    manager.initializeCombat('hp-lobby', players, 0, 'bug-hydra.png');
    const maxHp = manager.getCombatState('hp-lobby')!.boss!.maxHp;
    manager.cleanupLobby('hp-lobby');
    const expected = (exposers: number) =>
      computeBossMaxHp({
        classes: party.filter((p) => p.team !== 'spectators').map((p) => p.cls),
        expectedRoundMs: expectedRoundMsFor(undefined),
        bossHpMultiplier: getBossBehavior('bug-hydra').hpMultiplier,
        exposers,
      });
    return { maxHp, expected };
  };

  it('counts an Expert Artificer', () => {
    const { maxHp, expected } = bossFor([{ cls: 'artificer' }, { cls: 'paladin' }], ['class_ability_1']);
    expect(maxHp).toBe(expected(1));
    expect(maxHp).toBeGreaterThan(expected(0));
  });

  it('does not count a Novice Artificer', () => {
    const { maxHp, expected } = bossFor([{ cls: 'artificer' }, { cls: 'paladin' }], []);
    expect(maxHp).toBe(expected(0));
  });

  it('does not count an Artificer who is a spectator', () => {
    const { maxHp, expected } = bossFor(
      [{ cls: 'artificer', team: 'spectators' }, { cls: 'paladin' }],
      ['class_ability_1'],
    );
    expect(maxHp).toBe(expected(0));
  });
});
