/**
 * Split player HP (bug: combat-never-starts-vote-cast-not-emitted-and-split-player-hp,
 * Bug 2). Boss projectile hits (boss_damage_player) and spectator hits
 * (attack_player) used to change only lobby.playerCombatStates, while boss AI
 * attacks, shields, revive and the combat:player_* events used CombatManager's
 * copy. A player downed by a projectile could not be revived, and game over
 * could fire with no one shown as downed (or never fire after boss AI downs).
 * CombatManager is now the single player-HP truth; the lobby copy follows it.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { gameState } from './gameState';
import { eventBus, combatManager } from './domains/index.js';
import { createBattleProfile } from './domains/modes/battleProfile';
import type { Lobby } from '@shared/gameEvents';

const gs = gameState as unknown as { lobbies: Map<string, Lobby> };

const DEV = 'hp-d1';
const QA = 'hp-q1';
const SPEC = 'hp-s1';

describe('player HP has one source of truth (CombatManager)', () => {
  let lobbyId = '';

  function setUp(): Lobby {
    lobbyId = `hp-${Math.random().toString(36).slice(2, 10)}`;
    const fresh = () => ({ hp: 100, maxHp: 100, isDowned: false });
    const lobby = {
      id: lobbyId,
      name: 'player hp',
      hostId: DEV,
      players: [
        { id: DEV, name: 'Dev1', team: 'developers', isHost: true, hasSubmittedScore: false, level: 1 },
        { id: QA, name: 'Qa1', team: 'qa', isHost: false, hasSubmittedScore: false, level: 1 },
        { id: SPEC, name: 'Spec1', team: 'spectators', isHost: false, hasSubmittedScore: false, level: 1 },
      ],
      gamePhase: 'battle',
      tickets: [],
      completedTickets: [],
      playerCombatStates: { [DEV]: fresh(), [QA]: fresh() },
      playerPositions: { [DEV]: { x: 10, y: 80 }, [QA]: { x: 90, y: 80 }, [SPEC]: { x: 12, y: 80 } },
      battleStartTime: Date.now(),
      estimationSettings: { scaleType: 'fibonacci' },
    } as unknown as Lobby;
    gs.lobbies.set(lobbyId, lobby);
    for (const id of [DEV, QA, SPEC]) gameState.syncPlayerToLobby(id, lobby);
    combatManager.initializeCombat(lobbyId, [
      { id: DEV, team: 'developers' },
      { id: QA, team: 'qa' },
      { id: SPEC, team: 'spectators' },
    ]);
    return lobby;
  }

  function collect<K extends 'combat:player_damaged' | 'combat:player_downed' | 'session:phase_changed'>(event: K) {
    const seen: Array<{ lobbyId: string; playerId?: string; newPhase?: string }> = [];
    const listener = (p: { lobbyId: string; playerId?: string; newPhase?: string }) => {
      if (p.lobbyId === lobbyId) seen.push(p);
    };
    eventBus.on(event, listener as never);
    return { seen, stop: () => eventBus.off(event, listener as never) };
  }

  const combatPlayer = (id: string) => combatManager.getCombatState(lobbyId)!.players.get(id)!;

  afterEach(() => {
    combatManager.cleanupLobby(lobbyId);
    gs.lobbies.delete(lobbyId);
    vi.useRealTimers();
  });

  it('a boss projectile hit goes through CombatManager and is broadcast', () => {
    const lobby = setUp();
    const damaged = collect('combat:player_damaged');
    try {
      const result = gameState.bossDamagePlayer(DEV, 40);
      expect(result?.targetHealth).toBe(60);
      expect(combatPlayer(DEV).hp).toBe(60);
      expect(lobby.playerCombatStates[DEV]).toMatchObject({ hp: 60, isDowned: false, lastDamagedBy: 'boss' });
      expect(damaged.seen.map(e => e.playerId)).toEqual([DEV]);
    } finally {
      damaged.stop();
    }
  });

  it('a player downed by projectiles is downed in combat, so the revive window applies', () => {
    vi.useFakeTimers();
    const lobby = setUp();
    const downed = collect('combat:player_downed');
    try {
      gameState.bossDamagePlayer(DEV, 100);
      expect(combatPlayer(DEV).isDowned).toBe(true);
      expect(downed.seen.map(e => e.playerId)).toEqual([DEV]);
      expect(lobby.playerCombatStates[DEV].isDowned).toBe(true);
      expect(lobby.playerCombatStates[DEV].reviveEndsAt).toBeGreaterThan(Date.now());
      expect(lobby.gamePhase).toBe('battle'); // QA is still standing
      // A downed player reports no further hits.
      expect(gameState.bossDamagePlayer(DEV, 10)).toBeNull();
    } finally {
      downed.stop();
    }
  });

  it('game over fires only when CombatManager has every fighter downed, with downed events', () => {
    vi.useFakeTimers();
    const lobby = setUp();
    const downed = collect('combat:player_downed');
    const phases = collect('session:phase_changed');
    try {
      gameState.bossDamagePlayer(DEV, 100);
      const result = gameState.bossDamagePlayer(QA, 100);
      expect(result?.gameOver).toBe(true);
      expect(lobby.gamePhase).toBe('game_over');
      expect(downed.seen.map(e => e.playerId)).toEqual([DEV, QA]);
      expect(phases.seen.filter(e => e.newPhase === 'game_over')).toHaveLength(1);
    } finally {
      downed.stop();
      phases.stop();
    }
  });

  it('boss AI downs (made inside CombatManager) also end the battle and update the lobby copy', () => {
    vi.useFakeTimers();
    const lobby = setUp();
    combatManager.applyDamageToPlayer(lobbyId, DEV, 100);
    expect(lobby.playerCombatStates[DEV]).toMatchObject({ hp: 0, isDowned: true });
    expect(lobby.gamePhase).toBe('battle');
    combatManager.applyDamageToPlayer(lobbyId, QA, 100);
    expect(lobby.gamePhase).toBe('game_over');
  });

  it('a spectator hit goes through CombatManager too', () => {
    const lobby = setUp();
    const result = gameState.attackPlayer(SPEC, DEV, 999);
    expect(result).not.toBeNull();
    const dealt = 100 - combatPlayer(DEV).hp;
    expect(dealt).toBeGreaterThanOrEqual(1);
    expect(dealt).toBeLessThan(999); // server-computed, not client-supplied
    expect(lobby.playerCombatStates[DEV]).toMatchObject({ hp: combatPlayer(DEV).hp, lastDamagedBy: SPEC });
  });
});

describe('nothing about a fight is left over when the next round begins', () => {
  const profile = createBattleProfile({ combatManager, countActiveParticipants: () => 2 });
  const tickets = [
    { id: 't1', title: 'One' },
    { id: 't2', title: 'Two' },
  ] as unknown as Lobby['tickets'];
  const lobbyIds: string[] = [];

  /** A two-ticket fight in progress on ticket 1, with its own player ids. */
  function fight() {
    const id = `hpr-${Math.random().toString(36).slice(2, 10)}`;
    const dev = `${id}-dev`;
    const qa = `${id}-qa`;
    const lobby = {
      id,
      name: 'round reset',
      hostId: dev,
      players: [
        { id: dev, name: 'Dev', team: 'developers', isHost: true, hasSubmittedScore: false, level: 1 },
        { id: qa, name: 'Qa', team: 'qa', isHost: false, hasSubmittedScore: false, level: 1 },
      ],
      gamePhase: 'lobby',
      tickets,
      completedTickets: [],
      playerCombatStates: {
        [dev]: { hp: 100, maxHp: 100, isDowned: false },
        [qa]: { hp: 100, maxHp: 100, isDowned: false },
      },
      playerPositions: { [dev]: { x: 10, y: 80 }, [qa]: { x: 90, y: 80 } },
      estimationSettings: { scaleType: 'fibonacci' },
    } as unknown as Lobby;
    gs.lobbies.set(id, lobby);
    lobbyIds.push(id);
    for (const playerId of [dev, qa]) gameState.syncPlayerToLobby(playerId, lobby);
    gameState.startBattle(dev, tickets);
    profile.onRoundBegin(lobby, 0);
    return { lobby, dev, qa };
  }

  /** Close ticket 1 and begin ticket 2, as proceed_next_level does. */
  function proceed(lobby: Lobby) {
    lobby.completedTickets = [tickets[0]] as unknown as Lobby['completedTickets'];
    profile.onTicketClosed(lobby, { hasNext: true });
    lobby.currentTicket = tickets[1];
    lobby.gamePhase = 'battle';
    profile.onRoundBegin(lobby, 1);
  }

  afterEach(() => {
    for (const id of lobbyIds.splice(0)) {
      combatManager.cleanupLobby(id);
      gs.lobbies.delete(id);
    }
    vi.useRealTimers();
  });

  const clean = { hp: 100, maxHp: 100, isDowned: false };
  const expectClean = (lobby: Lobby, playerId: string) => {
    const state = lobby.playerCombatStates[playerId];
    expect(state).toMatchObject(clean);
    expect(state.reviveEndsAt).toBeUndefined();
    expect(state.revivedBy).toBeUndefined();
    expect(state.lastDamagedBy).toBeUndefined();
  };

  it('a hero downed on one ticket starts the next one standing after proceed_next_level', () => {
    vi.useFakeTimers();
    const { lobby, dev } = fight();
    gameState.bossDamagePlayer(dev, 100);
    expect(lobby.playerCombatStates[dev]).toMatchObject({ isDowned: true, lastDamagedBy: 'boss' });

    proceed(lobby);

    expectClean(lobby, dev);
  });

  it('start_battle after an abandoned fight leaves nothing over either', () => {
    vi.useFakeTimers();
    const { lobby, dev } = fight();
    gameState.bossDamagePlayer(dev, 100);
    gameState.abandonQuest(dev);

    gameState.startBattle(dev, tickets);
    profile.onRoundBegin(lobby, 0);

    expectClean(lobby, dev);
  });

  it('a revived hero stays known as revived for the rest of the fight only', () => {
    vi.useFakeTimers();
    const { lobby, dev, qa } = fight();
    gameState.bossDamagePlayer(dev, 100);
    Object.assign(combatManager.getCombatState(lobby.id)!.players.get(dev)!, {
      hp: 50,
      isDowned: false,
      hasBeenRevived: true,
    });
    eventBus.emit('combat:player_revived', { lobbyId: lobby.id, playerId: dev, reviverId: qa, newHp: 50 });
    expect(lobby.playerCombatStates[dev]).toMatchObject({ hp: 50, isDowned: false, revivedBy: qa });

    gameState.bossDamagePlayer(dev, 100);
    expect(lobby.playerCombatStates[dev]).toMatchObject({ isDowned: true, revivedBy: qa });

    proceed(lobby);
    expectClean(lobby, dev);
  });

  it('a new round in one lobby leaves another lobby alone', () => {
    vi.useFakeTimers();
    const first = fight();
    const second = fight();
    gameState.bossDamagePlayer(first.dev, 100);
    gameState.bossDamagePlayer(second.dev, 100);

    proceed(first.lobby);

    expectClean(first.lobby, first.dev);
    expect(second.lobby.playerCombatStates[second.dev]).toMatchObject({ hp: 0, isDowned: true });
  });
});
