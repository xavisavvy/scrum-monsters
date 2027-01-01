/**
 * wireDomains factory unit tests (MAINT-03a)
 *
 * Verifies that wireDomains(ctx).dispose() removes all 9 event listeners
 * registered on the provided ScopedEventBus.
 *
 * Key design choices:
 * - Each test gets a FRESH new ScopedEventBus() (not the module-level singleton)
 *   so listener counts don't accumulate and trigger MaxListenersExceededWarning.
 * - dispose() is called in afterEach as a safety net even if the test itself
 *   already called it.
 */

import { EffectStore } from './EffectStore';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { wireDomains, abilityManager, itemManager, sessionManager } from './index';
import { ScopedEventBus, type DomainEventName } from '../events';
import { createBossHarness, type BossHarness } from '../test/bossHarness';
import type { GamePhase } from '../../shared/gameEvents';
import type { AbilityManagerDeps } from './AbilityManager';
import type { ItemManagerDeps } from './ItemManager';

// Minimal mocks for WireDomainsContext dependencies — only the methods called
// by the 9 listener bodies are needed.
function makeMockDeps(testBus: ScopedEventBus) {
  return {
    eventBus: testBus,
    abilityManager: {
      resetCooldowns: vi.fn(),
      cleanupLobby: vi.fn(),
    } as unknown as import('./AbilityManager').AbilityManager,
    comboManager: {
      resetCombos: vi.fn(),
      cleanupLobby: vi.fn(),
    } as unknown as import('./ComboManager').ComboManager,
    itemManager: {
      cleanupLobby: vi.fn(),
      awardItem: vi.fn(),
    } as unknown as import('./ItemManager').ItemManager,
    combatManager: {
      applyAbilityDamageToBoss: vi.fn(),
      getBossAI: vi.fn(() => null),
      getCombatState: vi.fn(() => null),
      stopAttackLoops: vi.fn(),
      cancelTeamAttack: vi.fn(),
    } as unknown as import('./CombatManager').CombatManager,
    statsTracker: {
      cleanupLobby: vi.fn(),
    } as unknown as import('./StatsTracker').StatsTracker,
    sessionManager: {
      getLobby: vi.fn(() => null),
    } as unknown as import('./SessionManager').SessionManager,
    estimationManager: {
      revealRound: vi.fn(),
      forceReveal: vi.fn(),
      cleanupLobby: vi.fn(),
      handlePhaseChanged: vi.fn(),
      handlePlayerLeft: vi.fn(),
      handlePlayerDisconnected: vi.fn(),
      handleTeamChanged: vi.fn(),
      handleTeamAttackStarted: vi.fn(),
      handleTeamAttackResolved: vi.fn(),
    } as unknown as import('./EstimationManager').EstimationManager,
    effectStore: new EffectStore(),
  };
}

describe('wireDomains — dispose removes all 11 listeners', () => {
  let testBus: ScopedEventBus;
  let dispose: (() => void) | undefined;

  afterEach(() => {
    dispose?.();
    dispose = undefined;
  });

  it('registers listeners for each of the 11 events', () => {
    testBus = new ScopedEventBus();
    const handle = wireDomains(makeMockDeps(testBus));
    dispose = handle.dispose;

    // combat:battle_initialized has 3 listeners (ability + combo reset, effect clear)
    expect(testBus.listenerCount('combat:battle_initialized')).toBe(3);
    // session:lobby_destroyed has 4 listeners (ability + combo + items + estimation cleanup)
    expect(testBus.listenerCount('session:lobby_destroyed')).toBe(4);
    // Estimation round rechecks (D-18/D-19)
    // estimation recheck + effect clear for the leaving player
    expect(testBus.listenerCount('session:player_left')).toBe(2);
    expect(testBus.listenerCount('session:team_changed')).toBe(1);
    expect(testBus.listenerCount('session:player_disconnected')).toBe(1);
    // D-17: auto-advance waits for the consensus team attack
    expect(testBus.listenerCount('combat:countdown_started')).toBe(1);
    expect(testBus.listenerCount('combat:battle_complete')).toBe(1);
    // The remaining 4 events have 1 listener each
    expect(testBus.listenerCount('estimation:discussion_ended')).toBe(1);
    expect(testBus.listenerCount('item:effect_applied')).toBe(1);
    // damage-boost bonus + boss HP projection sync
    expect(testBus.listenerCount('combat:boss_damaged')).toBe(2);
    // combat effects + Supply Drop
    expect(testBus.listenerCount('ability:effect_applied')).toBe(2);
    expect(testBus.listenerCount('combat:team_attack')).toBe(1);
    expect(testBus.listenerCount('combat:boss_healed')).toBe(1);
    expect(testBus.listenerCount('combat:minion_heal_boss')).toBe(1);
  });

  it('dispose() removes all registered listeners (listener count returns to 0)', () => {
    testBus = new ScopedEventBus();
    const handle = wireDomains(makeMockDeps(testBus));
    dispose = handle.dispose;

    // Sanity: listeners are registered before dispose
    expect(testBus.listenerCount('combat:battle_initialized')).toBeGreaterThan(0);
    expect(testBus.listenerCount('session:lobby_destroyed')).toBeGreaterThan(0);

    handle.dispose();
    dispose = undefined; // prevent double-call in afterEach

    // All 9 listener slots should be empty after dispose
    expect(testBus.listenerCount('combat:battle_initialized')).toBe(0);
    expect(testBus.listenerCount('session:lobby_destroyed')).toBe(0);
    expect(testBus.listenerCount('estimation:discussion_ended')).toBe(0);
    expect(testBus.listenerCount('item:effect_applied')).toBe(0);
    expect(testBus.listenerCount('combat:boss_damaged')).toBe(0);
    expect(testBus.listenerCount('ability:effect_applied')).toBe(0);
    expect(testBus.listenerCount('session:player_left')).toBe(0);
    expect(testBus.listenerCount('session:team_changed')).toBe(0);
    expect(testBus.listenerCount('session:player_disconnected')).toBe(0);
    expect(testBus.listenerCount('combat:countdown_started')).toBe(0);
    expect(testBus.listenerCount('combat:battle_complete')).toBe(0);
    expect(testBus.listenerCount('session:phase_changed')).toBe(0);
    expect(testBus.listenerCount('combat:team_attack')).toBe(0);
    expect(testBus.listenerCount('combat:boss_healed')).toBe(0);
    expect(testBus.listenerCount('combat:minion_heal_boss')).toBe(0);
  });

  it('D-17: combat events reach the estimation manager', () => {
    testBus = new ScopedEventBus();
    const deps = makeMockDeps(testBus);
    const handle = wireDomains(deps);
    dispose = handle.dispose;

    testBus.emit('combat:countdown_started', { lobbyId: 'X', durationSeconds: 10, startedAt: 1 });
    expect(deps.estimationManager.handleTeamAttackStarted).toHaveBeenCalledWith(
      expect.objectContaining({ lobbyId: 'X' }),
    );
    testBus.emit('combat:battle_complete', { lobbyId: 'X' });
    expect(deps.estimationManager.handleTeamAttackResolved).toHaveBeenCalledWith({ lobbyId: 'X' });
  });

  it('keeps lobby.boss.currentHealth in step with the combat boss after a team attack, heal or hit', () => {
    testBus = new ScopedEventBus();
    const deps = makeMockDeps(testBus);
    const lobby = { boss: { currentHealth: 1968, maxHealth: 5551, defeated: false } };
    const combatBoss = { hp: 1593 };
    (deps.sessionManager.getLobby as ReturnType<typeof vi.fn>).mockImplementation(() => lobby);
    (deps.combatManager.getCombatState as ReturnType<typeof vi.fn>).mockImplementation(() => ({ boss: combatBoss }));
    dispose = wireDomains(deps).dispose;

    testBus.emit('combat:team_attack', { lobbyId: 'L', damage: 375, multiplier: 1, targetBossId: 'b', newBossHp: 1593 });
    expect(lobby.boss.currentHealth).toBe(1593);

    combatBoss.hp = 1600;
    testBus.emit('combat:boss_healed', { lobbyId: 'L', healAmount: 7, bossHealth: 1600 });
    expect(lobby.boss.currentHealth).toBe(1600);

    combatBoss.hp = 1500;
    testBus.emit('combat:boss_damaged', { lobbyId: 'L', playerId: 'p', damage: 100, bossHealth: 1500 });
    expect(lobby.boss.currentHealth).toBe(1500);

    // A defeated (ticket-closed) boss keeps its 0.
    lobby.boss.defeated = true;
    lobby.boss.currentHealth = 0;
    testBus.emit('combat:minion_heal_boss', { lobbyId: 'L', minionPlayerId: 'm', healAmount: 5, newBossHp: 1505 });
    expect(lobby.boss.currentHealth).toBe(0);
  });

  it('routes leave, team change and disconnect to the estimation manager', () => {
    testBus = new ScopedEventBus();
    const deps = makeMockDeps(testBus);
    const handle = wireDomains(deps);
    dispose = handle.dispose;
    const em = deps.estimationManager as unknown as Record<string, ReturnType<typeof vi.fn>>;

    testBus.emit('session:player_left', { lobbyId: 'L', playerId: 'p' });
    testBus.emit('session:team_changed', { lobbyId: 'L', playerId: 'p', oldTeam: 'qa', newTeam: 'spectators' });
    testBus.emit('session:player_disconnected', { lobbyId: 'L', playerId: 'p', disconnectedAt: 1, graceExpiresAt: 2 });

    expect(em.handlePlayerLeft).toHaveBeenCalledWith({ lobbyId: 'L', playerId: 'p' });
    expect(em.handleTeamChanged).toHaveBeenCalledTimes(1);
    expect(em.handlePlayerDisconnected).toHaveBeenCalledTimes(1);
  });

  it('calling wireDomains multiple times with fresh buses does not accumulate listeners', () => {
    // Each test should be safe to call wireDomains independently — fresh bus
    // means the module-level production wiring is completely isolated.
    const bus1 = new ScopedEventBus();
    const bus2 = new ScopedEventBus();
    const handle1 = wireDomains(makeMockDeps(bus1));
    const handle2 = wireDomains(makeMockDeps(bus2));

    expect(bus1.listenerCount('combat:battle_initialized')).toBe(3);
    expect(bus2.listenerCount('combat:battle_initialized')).toBe(3);

    handle1.dispose();
    handle2.dispose();

    expect(bus1.listenerCount('combat:battle_initialized')).toBe(0);
    expect(bus2.listenerCount('combat:battle_initialized')).toBe(0);
  });
});

describe('D-19: item drops by mode', () => {
  let dispose: (() => void) | undefined;

  afterEach(() => {
    dispose?.();
    dispose = undefined;
  });

  function run(gameMode: 'simple' | 'battle' | undefined): number {
    const testBus = new ScopedEventBus();
    const deps = makeMockDeps(testBus);
    const lobby = {
      id: 'L',
      ...(gameMode ? { gameMode } : {}),
      players: [
        { id: 'p1', team: 'developers' },
        { id: 's1', team: 'spectators' },
      ],
    };
    (deps.sessionManager.getLobby as ReturnType<typeof vi.fn>).mockImplementation(() => lobby);
    const handle = wireDomains(deps);
    dispose = handle.dispose;
    testBus.emit('estimation:discussion_ended', { lobbyId: 'L' } as never);
    return (deps.itemManager.awardItem as ReturnType<typeof vi.fn>).mock.calls.length;
  }

  it('awards no items in a Simple lobby', () => {
    expect(run('simple')).toBe(0);
  });

  it('awards one item per non-spectator in Battle (and when mode is missing)', () => {
    expect(run('battle')).toBe(1);
    dispose?.();
    expect(run(undefined)).toBe(1);
  });
});

describe('Phase 59: the boss stops with the fight', () => {
  let harness: BossHarness | undefined;
  let dispose: (() => void) | undefined;

  afterEach(() => {
    dispose?.();
    dispose = undefined;
    harness?.stop();
    harness = undefined;
  });

  /** Everything the boss and its minions do to a fight. */
  const BOSS_EVENTS: DomainEventName[] = [
    'combat:boss_telegraph',
    'combat:player_damaged',
    'combat:effect_applied',
    'combat:minion_attack',
    'combat:minion_heal_boss',
    'combat:modifier_updated',
  ];

  it.each<[string, GamePhase]>([
    ['abandoning the quest', 'lobby'],
    ['a party wipe', 'game_over'],
  ])('after %s nothing more happens and the phase-out ends', (_name, newPhase) => {
    const h = (harness = createBossHarness({
      bossType: 'bug-hydra',
      classes: ['ranger', 'warrior'],
      spectators: 3,
      patch: { phaseOut: { periodMs: 15_000, warnMs: 2_000, durationMs: 3_000, message: 'Flicker' } },
    }));
    // The production wiring, around the harness's own fight.
    dispose = wireDomains({
      ...makeMockDeps(h.bus),
      combatManager: h.combat,
      effectStore: h.effects,
    }).dispose;
    h.advance(13_000);
    expect(h.combat.isPhasedOut(h.lobbyId)).toBe(true);
    const counts = () => BOSS_EVENTS.map((name) => h.events(name).length);

    h.bus.emit('session:phase_changed', { lobbyId: h.lobbyId, oldPhase: 'battle', newPhase });
    const atEnd = counts();
    h.advance(60_000);

    expect(counts()).toEqual(atEnd);
    expect(h.events('combat:effect_expired').filter((e) => e.effectType === 'phased_out')).toHaveLength(1);
    expect(h.effects.snapshot(h.lobbyId).filter((e) => e.effectType === 'phased_out')).toEqual([]);
  });

  it.each<[string, number]>([
    ['during the countdown', 3_000],
    ['between the countdown and its hit', 10_200],
  ])('abandoning %s cancels the team attack', (_name, elapsed) => {
    const h = (harness = createBossHarness({ bossType: 'bug-hydra', classes: ['ranger', 'warrior'] }));
    dispose = wireDomains({
      ...makeMockDeps(h.bus),
      combatManager: h.combat,
      effectStore: h.effects,
    }).dispose;
    h.combat.startCountdown(h.lobbyId);
    h.advance(elapsed);
    h.bus.emit('session:phase_changed', { lobbyId: h.lobbyId, oldPhase: 'discussion', newPhase: 'lobby' });
    const ticks = h.events('combat:countdown_tick').length;
    h.advance(20_000);
    expect(h.events('combat:countdown_tick')).toHaveLength(ticks);
    expect(h.events('combat:team_attack')).toEqual([]);
  });

  it('a team attack never lands on the next boss', () => {
    const h = (harness = createBossHarness({ bossType: 'bug-hydra', classes: ['ranger', 'warrior'] }));
    h.combat.startCountdown(h.lobbyId);
    h.advance(10_200);
    expect(h.events('combat:countdown_complete')).toHaveLength(1);
    // What initializeCombatForTicket does for the next ticket.
    h.combat.cleanupLobby(h.lobbyId);
    h.combat.initializeCombat(h.lobbyId, [{ id: 'p1', team: 'developers' }], 1, 'bug-hydra.png');
    h.advance(1_000);
    expect(h.events('combat:team_attack')).toEqual([]);
  });

  it('leaves the loops alone on other phase changes, and dispose removes the listener', () => {
    const testBus = new ScopedEventBus();
    const deps = makeMockDeps(testBus);
    dispose = wireDomains(deps).dispose;
    const stop = deps.combatManager.stopAttackLoops as ReturnType<typeof vi.fn>;
    const change = (newPhase: GamePhase) =>
      testBus.emit('session:phase_changed', { lobbyId: 'L', oldPhase: 'battle', newPhase });

    for (const phase of ['battle', 'reveal', 'discussion', 'victory', 'next_level'] as GamePhase[]) change(phase);
    expect(stop).not.toHaveBeenCalled();

    change('lobby');
    change('game_over');
    expect(stop.mock.calls).toEqual([['L'], ['L']]);

    dispose();
    dispose = undefined;
    change('lobby');
    expect(stop).toHaveBeenCalledTimes(2);
  });
});

describe('Phase 60: Supply Drop and the item dependencies', () => {
  let dispose: (() => void) | undefined;

  afterEach(() => {
    dispose?.();
    dispose = undefined;
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('hands out items for a supply effect only', () => {
    const testBus = new ScopedEventBus();
    const deps = makeMockDeps(testBus);
    const supplyDrop = vi.fn();
    (deps.itemManager as unknown as { supplyDrop: typeof supplyDrop }).supplyDrop = supplyDrop;
    dispose = wireDomains(deps).dispose;

    const effect = { lobbyId: 'L', playerId: 'p', abilityId: 'a', targetIds: [], value: 3 };
    testBus.emit('ability:effect_applied', { ...effect, effectType: 'supply' });
    for (const effectType of ['heal', 'debuff', 'damage', 'buff', 'shield'] as const) {
      testBus.emit('ability:effect_applied', { ...effect, effectType, targetIds: [] });
    }

    expect(supplyDrop).toHaveBeenCalledTimes(1);
    expect(supplyDrop).toHaveBeenCalledWith('L', 'p', 3);
  });

  it('asks ItemManager for the supply refusal, although it is created later', () => {
    const spy = vi.spyOn(itemManager, 'supplyRefusal').mockReturnValue('full');
    const { supplyRefusal } = (abilityManager as unknown as { deps: AbilityManagerDeps }).deps;

    expect(supplyRefusal?.('L', 'p')).toBe('full');
    expect(spy).toHaveBeenCalledWith('L', 'p');
  });

  it('lists non-spectators in lobby order, and an offline player stays offline after the grace period', () => {
    vi.useFakeTimers();
    const lobby = sessionManager.createLobby('Host', 'Party');
    const away = sessionManager.joinLobby(lobby.id, 'Away').player;
    const watcher = sessionManager.joinLobby(lobby.id, 'Watcher').player;
    const here = sessionManager.joinLobby(lobby.id, 'Here').player;
    sessionManager.changeOwnTeam(lobby.hostId, 'developers');
    sessionManager.changeOwnTeam(watcher.id, 'spectators');
    sessionManager.handlePlayerDisconnect(away.id);
    const { getParty } = (itemManager as unknown as { deps: ItemManagerDeps }).deps;
    const expected = [
      { id: lobby.hostId, isConnected: true },
      { id: away.id, isConnected: false },
      { id: here.id, isConnected: true },
    ];

    expect(getParty?.(lobby.id)).toEqual(expected);
    vi.setSystemTime(Date.now() + 24 * 60 * 60 * 1000);
    expect(sessionManager.isPlayerDisconnected(away.id)).toBe(false);
    expect(getParty?.(lobby.id)).toEqual(expected);
    expect(getParty?.('nope')).toEqual([]);
  });
});

describe('Phase 60: DEV_START_ITEMS', () => {
  let dispose: (() => void) | undefined;

  afterEach(() => {
    dispose?.();
    dispose = undefined;
    vi.unstubAllEnvs();
  });

  function wire() {
    const testBus = new ScopedEventBus();
    const deps = makeMockDeps(testBus);
    const topUp = vi.fn();
    (deps.itemManager as unknown as { topUp: typeof topUp }).topUp = topUp;
    (deps.sessionManager.getLobby as ReturnType<typeof vi.fn>).mockImplementation(() => ({
      id: 'L',
      players: [
        { id: 'p1', team: 'developers' },
        { id: 's1', team: 'spectators' },
        { id: 'p2', team: 'qa' },
      ],
    }));
    const handle = wireDomains(deps);
    dispose = handle.dispose;
    return { testBus, topUp, handle };
  }

  it('tops up every non-spectator when a battle starts', () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('DEV_START_ITEMS', 'bomb:2');
    const { testBus, topUp, handle } = wire();

    testBus.emit('combat:battle_initialized', { lobbyId: 'L' } as never);

    expect(topUp.mock.calls).toEqual([['L', 'p1', { bomb: 2 }], ['L', 'p2', { bomb: 2 }]]);
    handle.dispose();
    expect(testBus.listenerCount('combat:battle_initialized')).toBe(0);
  });

  it.each([
    ['production', 'bomb:2'],
    [undefined, 'bomb:2'],
    ['staging', 'bomb:2'],
    ['development', undefined],
  ])('adds no listener with NODE_ENV %s and DEV_START_ITEMS %s', (nodeEnv, value) => {
    vi.stubEnv('NODE_ENV', nodeEnv);
    vi.stubEnv('DEV_START_ITEMS', value);
    const { testBus, topUp, handle } = wire();

    expect(testBus.listenerCount('combat:battle_initialized')).toBe(3);
    testBus.emit('combat:battle_initialized', { lobbyId: 'L' } as never);
    expect(topUp).not.toHaveBeenCalled();
    handle.dispose();
    expect(testBus.listenerCount('combat:battle_initialized')).toBe(0);
  });
});
