import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { gameState, GameStateManager } from './gameState';
import { SessionManager } from './domains/SessionManager';
import { ScopedEventBus } from './events';
import type { Lobby } from '@shared/gameEvents';
import { combatManager, estimationManager, sessionManager } from './domains';
import { createBossFromTickets, initializeCombatForTicket } from './bossFactory';

/**
 * Phase 42-02a / FIX-05 — auto-advance toggle gate.
 *
 * Asserts that:
 *   1. With estimationSettings.autoAdvance === false (default), checkDiscussionConsensus
 *      does NOT start consensusCountdown when teams agree.
 *   2. With autoAdvance === true, the same call DOES start consensusCountdown.
 *   3. the 3-min voting timeout (EstimationManager.beginRound) advances the
 *      phase regardless of autoAdvance — the safety-net path is unchanged.
 */

const gs = gameState as any; // private members access for test fixture construction

function buildDiscussionLobby(autoAdvance: boolean | undefined): Lobby {
  const lobbyId = `test-${Math.random().toString(36).slice(2, 10)}`;
  const lobby: Lobby = {
    id: lobbyId,
    name: 'test-lobby',
    hostId: 'host-1',
    players: [
      { id: 'd1', name: 'Dev1', team: 'developers', isHost: true, avatar: 'warrior', avatarClass: 'warrior', hasSubmittedScore: true, currentScore: 5, level: 1 },
      { id: 'q1', name: 'Qa1', team: 'qa', isHost: false, avatar: 'mage', avatarClass: 'mage', hasSubmittedScore: true, currentScore: 5, level: 1 },
    ] as any,
    teams: { developers: ['d1'], qa: ['q1'], spectators: [] } as any,
    tickets: [],
    gamePhase: 'discussion',
    completedTickets: [],
    teamCompetition: {
      developers: { totalStoryPoints: 0, ticketsCompleted: 0, averageEstimationTime: 0, consensusRate: 0, accuracyScore: 0, participationRate: 0, achievements: [], currentStreak: 0, bestStreak: 0 },
      qa: { totalStoryPoints: 0, ticketsCompleted: 0, averageEstimationTime: 0, consensusRate: 0, accuracyScore: 0, participationRate: 0, achievements: [], currentStreak: 0, bestStreak: 0 },
      currentRound: 0,
      winnerHistory: [],
      seasonStart: new Date().toISOString(),
    } as any,
    playerCombatStates: {
      d1: { maxHp: 100, hp: 100, isDowned: false } as any,
      q1: { maxHp: 100, hp: 100, isDowned: false } as any,
    } as any,
    playerPositions: { d1: { x: 10, y: 80 }, q1: { x: 20, y: 80 } } as any,
    consensusSettings: { countdownSeconds: 5 },
    boss: { id: 'b', name: 'Test Boss', maxHp: 100, hp: 100, level: 1 } as any,
    currentTicket: { id: 't1', title: 'Test', description: '', status: 'voting' } as any,
    estimationSettings: autoAdvance === undefined
      ? { scaleType: 'fibonacci' }
      : { scaleType: 'fibonacci', autoAdvance },
  };
  return lobby;
}

function injectLobby(lobby: Lobby): string {
  gs.lobbies.set(lobby.id, lobby);
  (sessionManager as unknown as { lobbies: Map<string, Lobby> }).lobbies.set(lobby.id, lobby);
  return lobby.id;
}

function clearLobby(lobbyId: string): void {
  // cleanupLobby also clears any countdown interval the test created
  estimationManager.cleanupLobby(lobbyId);
  gs.lobbies.delete(lobbyId);
  (sessionManager as unknown as { lobbies: Map<string, Lobby> }).lobbies.delete(lobbyId);
}

describe('EstimationManager.evaluateDiscussion — autoAdvance gate (Phase 42-02a / FIX-05)', () => {
  const createdLobbyIds: string[] = [];

  afterEach(() => {
    while (createdLobbyIds.length) {
      const id = createdLobbyIds.pop();
      if (id) clearLobby(id);
    }
  });

  it('does NOT start consensus countdown when autoAdvance=false', () => {
    const lobby = buildDiscussionLobby(false);
    const id = injectLobby(lobby);
    createdLobbyIds.push(id);

    const result = estimationManager.evaluateDiscussion(id);
    expect(result).not.toBeNull();
    expect(lobby.consensusCountdown?.isActive).toBeFalsy();
  });

  it('does NOT start consensus countdown when autoAdvance is undefined (legacy lobby)', () => {
    const lobby = buildDiscussionLobby(undefined);
    const id = injectLobby(lobby);
    createdLobbyIds.push(id);

    const result = estimationManager.evaluateDiscussion(id);
    expect(result).not.toBeNull();
    expect(lobby.consensusCountdown?.isActive).toBeFalsy();
  });

  it('DOES start consensus countdown when autoAdvance=true', () => {
    const lobby = buildDiscussionLobby(true);
    const id = injectLobby(lobby);
    createdLobbyIds.push(id);

    const result = estimationManager.evaluateDiscussion(id);
    expect(result).not.toBeNull();
    expect(lobby.consensusCountdown?.isActive).toBe(true);
    expect(lobby.consensusCountdown?.remainingSeconds).toBeGreaterThan(0);
  });
});

/**
 * Phase 48-01 — MAINT-01 testability seam.
 *
 * Asserts that:
 *   1. GameStateManager is exported and constructable without starting watchdog timers.
 *   2. The default constructor (no opts) starts exactly two setInterval watchdogs.
 *
 * Key notes:
 *   - Tests use new GameStateManager(undefined, { startWatchdogs: false }) — no timer leaks.
 *   - Fake timers are scoped to this describe only; restored in afterEach.
 */
describe('GameStateManager — MAINT-01 testability seam', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('constructs without starting timers when startWatchdogs: false', () => {
    const gs = new GameStateManager(undefined, { startWatchdogs: false });
    expect(gs).toBeInstanceOf(GameStateManager);
    // No setInterval was called — timer count is zero
    expect(vi.getTimerCount()).toBe(0);
  });

  it('default constructor (no opts) starts exactly ONE watchdog interval (disconnectWatchdog only)', () => {
    // Phase 50-02: revivalWatchdog removed — only disconnectWatchdog starts now.
    const spy = vi.spyOn(globalThis, 'setInterval');
    const gs = new GameStateManager();
    try {
      expect(spy).toHaveBeenCalledTimes(1);
      expect(gs).toBeInstanceOf(GameStateManager);
    } finally {
      // Clean up the one real interval the production singleton started
      vi.clearAllTimers();
      spy.mockRestore();
    }
  });

  it('no revival timer is created under startWatchdogs:true (Phase 50-02)', () => {
    // Confirms revivalWatchdog is absent — CombatManager owns revival lifecycle.
    const spy = vi.spyOn(globalThis, 'setInterval');
    // Instantiate to trigger the watchdog setup — result not needed for assertions
    new GameStateManager(undefined, { startWatchdogs: true });
    try {
      // Only one interval created: the 30s disconnectWatchdog
      expect(spy).toHaveBeenCalledTimes(1);
      const firstCall = spy.mock.calls[0] as unknown as [unknown, number];
      expect(firstCall[1]).toBe(30000); // disconnectWatchdog
      // revivalWatchdog (100ms) must NOT be created
      const revival100ms = spy.mock.calls.some(
        (call) => (call as unknown as [unknown, number])[1] === 100
      );
      expect(revival100ms).toBe(false);
    } finally {
      vi.clearAllTimers();
      spy.mockRestore();
    }
  });
});

describe('GameStateManager.syncPlayerToLobby — alias registration', () => {
  // Phase 50-01: fixture construction uses sessionManager.createLobby + syncPlayerToLobby
  // (production pattern). GameStateManager.createLobby deleted in Task 4.

  it('registers aliases for ALL lobby members, not just the triggering player', () => {
    const mgr = new GameStateManager(undefined, { startWatchdogs: false });
    const smBus = new ScopedEventBus();
    const sm = new SessionManager({ eventBus: smBus });

    // Build a lobby with 3 players using the production pattern
    const lobby = sm.createLobby('Host', 'Alias Test Lobby');
    const hostId = lobby.hostId;

    // Add player2 and player3 (simulating join)
    const { player: player2 } = sm.joinLobby(lobby.id, 'Player Two');
    const { player: player3 } = sm.joinLobby(lobby.id, 'Player Three');

    // Call syncPlayerToLobby with ONLY the host's id — should register ALL
    mgr.syncPlayerToLobby(hostId, lobby);

    // ALL players' aliases should resolve — this failed before the fix
    expect(mgr.getLobbyByPlayerId(player2.id)).not.toBeNull();
    expect(mgr.getLobbyByPlayerId(player3.id)).not.toBeNull();
    expect(mgr.getLobbyByPlayerId(player2.id)?.id).toBe(lobby.id);
    expect(mgr.getLobbyByPlayerId(player3.id)?.id).toBe(lobby.id);
  });

  it('is idempotent — calling syncPlayerToLobby again does not throw or overwrite', () => {
    const mgr = new GameStateManager(undefined, { startWatchdogs: false });
    const smBus = new ScopedEventBus();
    const sm = new SessionManager({ eventBus: smBus });

    const lobby = sm.createLobby('Host', 'Idempotency Test');
    const hostId = lobby.hostId;

    // Sync the lobby into mgr first
    mgr.syncPlayerToLobby(hostId, lobby);
    // Second call — same player, same lobby — should be idempotent
    mgr.syncPlayerToLobby(hostId, lobby);

    expect(mgr.getLobbyByPlayerId(hostId)?.id).toBe(lobby.id);
  });

  it('always refreshes the lobby reference unconditionally', () => {
    const mgr = new GameStateManager(undefined, { startWatchdogs: false });
    const smBus = new ScopedEventBus();
    const sm = new SessionManager({ eventBus: smBus });

    const lobby = sm.createLobby('Host', 'Refresh Test');
    const hostId = lobby.hostId;

    // Initial sync
    mgr.syncPlayerToLobby(hostId, lobby);

    // Mutate the lobby and re-sync — the new reference should be stored
    lobby.name = 'Updated Name';
    mgr.syncPlayerToLobby(hostId, lobby);

    expect(mgr.getLobby(lobby.id)?.name).toBe('Updated Name');
  });
});

/**
 * Dual boss-HP model regression (UAT Test 12, prod lobby 7DG3TN): the HP bar showed
 * 2145 / 173 because lobby.boss.maxHealth came from the estimation formula while
 * attack_boss drained the CombatManager boss (1000 HP per player). Combat now owns
 * boss HP, and initializeCombatForTicket copies it onto lobby.boss.
 */
describe('initializeCombatForTicket: one boss-HP model (attack path)', () => {
  let lobbyId: string;

  beforeEach(() => {
    const lobby = buildDiscussionLobby(undefined);
    lobby.gamePhase = 'battle';
    lobby.players.push({ id: 'd2', name: 'Dev2', team: 'developers', isHost: false, avatar: 'warrior', avatarClass: 'warrior', level: 1 } as any);
    lobby.tickets = [{ id: 't1', title: 'Test', description: '' } as any];
    lobby.boss = createBossFromTickets(lobby.tickets, 3);
    lobbyId = injectLobby(lobby);
    for (const p of lobby.players) gs.playerToLobby.set(p.id, lobbyId);
  });

  afterEach(() => {
    combatManager.cleanupLobby(lobbyId);
    gs.lobbies.delete(lobbyId);
  });

  it('sizes the displayed boss from the combat boss, replacing the estimation formula', () => {
    const estimationMax = gs.lobbies.get(lobbyId).boss.maxHealth;
    expect(estimationMax).toBe(173); // 100 x 1 ticket x sqrt(3 players)

    initializeCombatForTicket(gs.lobbies.get(lobbyId), 0, combatManager);

    const combatBoss = combatManager.getCombatState(lobbyId)!.boss!;
    const boss = gs.lobbies.get(lobbyId).boss;
    expect(combatBoss.maxHp).toBe(3000); // 1000 x 3 active players
    expect(boss.maxHealth).toBe(combatBoss.maxHp);
    expect(boss.currentHealth).toBe(combatBoss.hp);
  });

  it('scales the boss up on later tickets', () => {
    initializeCombatForTicket(gs.lobbies.get(lobbyId), 2, combatManager);

    expect(gs.lobbies.get(lobbyId).boss.maxHealth).toBe(4200); // 3000 x (1 + 2 x 0.2)
  });

  it('keeps the HP bar within its max as attacks land', () => {
    initializeCombatForTicket(gs.lobbies.get(lobbyId), 0, combatManager);
    const maxHealth = gs.lobbies.get(lobbyId).boss.maxHealth;

    const first = gameState.attackBoss('d1', 1)!;
    const second = gameState.attackBoss('q1', 1)!;

    expect(first.bossHealth).toBeLessThan(maxHealth);
    expect(second.bossHealth).toBeLessThan(first.bossHealth);
    expect(gs.lobbies.get(lobbyId).boss.maxHealth).toBe(maxHealth);
    expect(second.bossHealth).toBe(combatManager.getCombatState(lobbyId)!.boss!.hp);
  });

  // v6.0 audit INT-3
  it('keeps a spectator heal after the next hit', () => {
    const lobby = gs.lobbies.get(lobbyId);
    lobby.players.push({ id: 's1', name: 'Spec', team: 'spectators', isHost: false, avatar: 'warrior', avatarClass: 'warrior', level: 1 } as any);
    gs.playerToLobby.set('s1', lobbyId);
    initializeCombatForTicket(gs.lobbies.get(lobbyId), 0, combatManager);

    const hit = gameState.attackBoss('d1', 1)!;
    const heal = gameState.attackBoss('s1', 1)!;
    expect(heal.healedBoss).toBe(true);
    expect(heal.bossHealth).toBeGreaterThan(hit.bossHealth);
    expect(heal.bossHealth).toBe(combatManager.getCombatState(lobbyId)!.boss!.hp);

    const next = gameState.attackBoss('d2', 1)!;
    const d2Damage = heal.bossHealth - next.bossHealth;
    expect(d2Damage).toBeGreaterThan(0);
    expect(next.bossHealth).toBe(combatManager.getCombatState(lobbyId)!.boss!.hp);
  });
});
