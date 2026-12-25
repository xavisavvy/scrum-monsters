/**
 * A boss fight for mechanic tests: the real CombatManager, AbilityManager, EffectStore and
 * BossAI, wired with the same factory as the live game, under Vitest fake timers. Each
 * harness has its own event bus and never touches the production singletons.
 *
 * Call stop() when done: it restores patched boss data and real timers.
 */
import { vi } from 'vitest';
import { ScopedEventBus, type DomainEventMap, type DomainEventName } from '../events';
import { AbilityManager } from '../domains/AbilityManager';
import { CombatManager, type PlayerCombat } from '../domains/CombatManager';
import { EffectStore } from '../domains/EffectStore';
import { createCombatEffectDeps, wireCombatEffects } from '../domains/combatEffects';
import { BOSS_BEHAVIORS, BossStateMachine, PatternSequencer } from '../domains/boss-ai';
import type { BossBehavior, BossType } from '../domains/boss-ai';
import type { AvatarClass } from '../../shared/gameEvents';
import { MASTERY_TIERS } from '../../shared/classMasteryTypes';
import { mulberry32 } from '../sim/rng';

const LOBBY = 'harness-lobby';
/** Not 0, so no truthiness check can meet a zero clock. */
const START_MS = 1_000_000;

export interface BossHarnessOptions {
  bossType: BossType;
  /** One voting player per class, with ids p0, p1, ... */
  classes: AvatarClass[];
  /** Spectators, with ids s0, s1, ... Each one controls a minion. */
  spectators?: number;
  /** Every gameplay roll. Seeded by default, so a test plays the same way each run. */
  rng?: () => number;
  /**
   * Merged onto the boss's registry entry until stop(), so a mechanic can be tested
   * before its boss exists. The sprite can't be patched.
   */
  patch?: Partial<BossBehavior>;
  /** Everyone votes at the start, which starts the boss attacking (default true). */
  autoVote?: boolean;
}

export type BossHarness = ReturnType<typeof createBossHarness>;

export function createBossHarness({
  bossType,
  classes,
  spectators = 0,
  rng = mulberry32(1),
  patch,
  autoVote = true,
}: BossHarnessOptions) {
  // Only what the game schedules with. Faking setImmediate too would count the logger's
  // own callbacks as leftover timers.
  vi.useFakeTimers({
    now: START_MS,
    toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'],
  });

  const original = BOSS_BEHAVIORS[bossType];
  if (patch) BOSS_BEHAVIORS[bossType] = { ...original, ...patch };

  const players = classes.map((avatarClass, i) => ({ id: `p${i}`, avatarClass }));
  const watchers = Array.from({ length: spectators }, (_, i) => `s${i}`);
  const classById = new Map(players.map((p) => [p.id, p.avatarClass]));
  const getPlayerClass = (_lobbyId: string, playerId: string) => classById.get(playerId) ?? null;

  // Record events as they are emitted, so nested emits keep their order.
  const bus = new ScopedEventBus();
  const log: Array<{ name: DomainEventName; payload: unknown }> = [];
  const emit = bus.emit.bind(bus);
  bus.emit = <K extends DomainEventName>(name: K, payload: DomainEventMap[K]) => {
    log.push({ name, payload });
    return emit(name, payload);
  };

  const effects = new EffectStore({ eventBus: bus });
  const effectDeps = createCombatEffectDeps({ eventBus: bus, effectStore: effects, rng });
  const combat = new CombatManager({
    eventBus: bus,
    getPlayerTeam: (_lobbyId, id) => (watchers.includes(id) ? 'spectators' : 'developers'),
    getPlayerClass,
    classMasteryManager: {
      getMasteryMultiplier: () => MASTERY_TIERS.Master.statMultiplier,
      getUnlockedAbilities: () => ['class_ability_1', 'class_ability_2'],
    },
    ...effectDeps.combat,
  });
  const abilities = new AbilityManager({
    eventBus: bus,
    combatManager: {
      getCombatState: (l) => combat.getCombatState(l),
      canUseClassAbility: (l, p, a) => combat.canUseClassAbility(l, p, a),
    },
    getPlayerClass,
    ...effectDeps.abilities,
  });
  const wiring = wireCombatEffects({ eventBus: bus, combatManager: combat, effectStore: effects });

  // Forcing replaces only the pattern choice; BossAI still picks the targets.
  let forcedId: string | null = null;
  const selectPattern = PatternSequencer.selectPattern;
  const spy = vi
    .spyOn(PatternSequencer, 'selectPattern')
    .mockImplementation((patterns, phase, lastPatternId, roll) =>
      forcedId === null
        ? selectPattern(patterns, phase, lastPatternId, roll)
        : (patterns.find((p) => p.id === forcedId) ?? null),
    );

  combat.initializeCombat(
    LOBBY,
    [
      ...players.map((p) => ({ id: p.id, team: 'developers' as const })),
      ...watchers.map((id) => ({ id, team: 'spectators' as const })),
    ],
    0,
    original.sprite,
  );

  const vote = (playerId: string) => {
    bus.emit('estimation:vote_cast', { lobbyId: LOBBY, playerId, vote: 5, team: 'developers' });
  };
  if (autoVote) players.forEach((p) => vote(p.id));

  const boss = () => {
    const state = combat.getCombatState(LOBBY)?.boss;
    if (!state) throw new Error('The harness fight has no boss (stopped or cleaned up)');
    return state;
  };

  return {
    lobbyId: LOBBY,
    combat,
    effects,
    bus,
    boss,
    vote,
    player: (playerId: string): PlayerCombat | undefined =>
      combat.getCombatState(LOBBY)?.players.get(playerId),
    advance: (ms: number) => {
      vi.advanceTimersByTime(ms);
    },
    attack: (playerId: string) => combat.applyBasicDamageToBoss(LOBBY, playerId),
    cast: (playerId: string, abilityId: string) => abilities.useAbility(LOBBY, playerId, abilityId),
    /** Payloads of every `name` event so far, oldest first. */
    events: <K extends DomainEventName>(name: K): DomainEventMap[K][] =>
      log.filter((e) => e.name === name).map((e) => e.payload as DomainEventMap[K]),
    /** Sets HP and the HP phase that goes with it, without emitting anything. */
    setBossHp: (hp: number) => {
      const state = boss();
      state.hp = hp;
      state.currentPhase = BossStateMachine.getCurrentPhase(hp, state.maxHp);
    },
    /** The boss uses this pattern from its next attack on; null releases it. */
    forcePattern: (id: string | null) => {
      if (id !== null && !BOSS_BEHAVIORS[bossType].patterns.some((p) => p.id === id)) {
        throw new Error(`${bossType} has no pattern "${id}"`);
      }
      forcedId = id;
    },
    leave: (playerId: string) => {
      bus.emit('session:player_left', { lobbyId: LOBBY, playerId });
    },
    /**
     * Ends the fight and undoes everything the harness changed. `leftoverTimers` counts the
     * timers the managers' own cleanup failed to clear.
     */
    stop: () => {
      wiring.dispose();
      combat.cleanupLobby(LOBBY);
      abilities.cleanupLobby(LOBBY);
      effects.cleanupLobby(LOBBY);
      const leftoverTimers = vi.getTimerCount();
      vi.clearAllTimers();
      vi.useRealTimers();
      spy.mockRestore();
      BOSS_BEHAVIORS[bossType] = original;
      return { leftoverTimers };
    },
  };
}
