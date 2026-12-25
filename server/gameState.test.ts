import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { gameState, GameStateManager } from './gameState';
import { SessionManager } from './domains/SessionManager';
import { ScopedEventBus } from './events';
import type { Lobby } from '@shared/gameEvents';
import { combatManager, effectStore, estimationManager, eventBus, sessionManager } from './domains';
import { createBossFromTickets, initializeCombatForTicket } from './bossFactory';
import { BOSS_BEHAVIORS } from './domains/boss-ai';
import { computeBossMaxHp, expectedRoundMsFor } from './domains/bossHp';
import { BOSS_INTRO_MS } from '@shared/bossTypes';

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
    gameMode: 'battle',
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
 * Phase 53 (ESTM-04): GameState's disconnect watchdog is gone; the constructor
 * starts no timers at all.
 */
describe('GameStateManager — constructor', () => {
  it('starts no intervals', () => {
    const spy = vi.spyOn(globalThis, 'setInterval');
    try {
      const gs = new GameStateManager();
      expect(gs).toBeInstanceOf(GameStateManager);
      expect(spy).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });
});

describe('GameStateManager.syncPlayerToLobby — alias registration', () => {
  // Phase 50-01: fixture construction uses sessionManager.createLobby + syncPlayerToLobby
  // (production pattern). GameStateManager.createLobby deleted in Task 4.

  it('registers aliases for ALL lobby members, not just the triggering player', () => {
    const mgr = new GameStateManager();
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
    const mgr = new GameStateManager();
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
    const mgr = new GameStateManager();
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

  // Phase 54-14 tuning gave every boss an hpMultiplier; these tests check the base HP formula,
  // so run them with a neutral multiplier.
  const savedHpMultipliers = new Map<string, number | undefined>();
  beforeEach(() => {
    for (const [k, b] of Object.entries(BOSS_BEHAVIORS)) {
      savedHpMultipliers.set(k, b.hpMultiplier);
      b.hpMultiplier = 1;
    }
  });
  afterEach(() => {
    for (const [k, b] of Object.entries(BOSS_BEHAVIORS)) b.hpMultiplier = savedHpMultipliers.get(k);
  });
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
    expect(combatBoss.maxHp).toBe(computeBossMaxHp({ classes: [...gs.lobbies.get(lobbyId).players].filter((p: any) => p.team !== 'spectators').map((p: any) => p.avatarClass), expectedRoundMs: expectedRoundMsFor(undefined), bossHpMultiplier: combatBoss.bossType ? BOSS_BEHAVIORS[combatBoss.bossType].hpMultiplier : undefined })); // 3 active voters
    expect(boss.maxHealth).toBe(combatBoss.maxHp);
    expect(boss.currentHealth).toBe(combatBoss.hp);
  });

  it('does not scale the boss up on later tickets (55.1 D-09)', () => {
    initializeCombatForTicket(gs.lobbies.get(lobbyId), 0, combatManager);
    const first = gs.lobbies.get(lobbyId).boss.maxHealth;
    initializeCombatForTicket(gs.lobbies.get(lobbyId), 2, combatManager);

    expect(gs.lobbies.get(lobbyId).boss.maxHealth).toBe(first);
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

describe('Phase 56: Simple lobbies never game over', () => {
  function partyDownLobby(mode: 'battle' | 'simple'): string {
    const lobby = buildDiscussionLobby(undefined);
    lobby.gamePhase = 'battle';
    lobby.gameMode = mode;
    lobby.playerCombatStates.d1.isDowned = true;
    lobby.playerCombatStates.q1.isDowned = true;
    return injectLobby(lobby);
  }

  it('a Battle lobby with every fighter downed goes to game_over', () => {
    const id = partyDownLobby('battle');
    gameState.handleCombatPlayerDowned(id, 'd1', 10);
    expect(gs.lobbies.get(id).gamePhase).toBe('game_over');
    clearLobby(id);
  });

  it('a Simple lobby with the same downed state stays in battle', () => {
    const id = partyDownLobby('simple');
    gameState.handleCombatPlayerDowned(id, 'd1', 10);
    expect(gs.lobbies.get(id).gamePhase).toBe('battle');
    clearLobby(id);
  });
});

describe('Phase 59: nothing damages a player while the boss is phased out (D-04)', () => {
  const original = BOSS_BEHAVIORS['bug-hydra'];
  let lobbyId: string;
  let startedAt: number;
  let misses: string[];
  const onMiss = (e: { lobbyId: string; playerId: string }) => {
    if (e.lobbyId === lobbyId) misses.push(e.playerId);
  };

  beforeEach(() => {
    vi.useFakeTimers();
    BOSS_BEHAVIORS['bug-hydra'] = {
      ...original,
      phaseOut: { periodMs: 15_000, warnMs: 2_000, durationMs: 3_000, message: 'Flicker' },
    };
    const lobby = buildDiscussionLobby(undefined);
    lobby.gamePhase = 'battle';
    lobby.players.push({ id: 's1', name: 'Spec', team: 'spectators', isHost: false, avatar: 'warrior', avatarClass: 'warrior', level: 1 } as any);
    lobby.boss = { ...createBossFromTickets([], 3), sprite: original.sprite };
    lobbyId = injectLobby(lobby);
    for (const p of lobby.players) gs.playerToLobby.set(p.id, lobbyId);
    initializeCombatForTicket(lobby, 0, combatManager);
    startedAt = Date.now();
    eventBus.emit('estimation:vote_cast', { lobbyId, playerId: 'd1', vote: 5, team: 'developers' });
    misses = [];
    eventBus.on('combat:attack_missed', onMiss);
  });

  afterEach(() => {
    eventBus.off('combat:attack_missed', onMiss);
    combatManager.cleanupLobby(lobbyId);
    effectStore.cleanupLobby(lobbyId);
    for (const p of gs.lobbies.get(lobbyId).players) gs.playerToLobby.delete(p.id);
    clearLobby(lobbyId);
    BOSS_BEHAVIORS['bug-hydra'] = original;
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  /** Moves the clock without running the boss's own attacks. */
  const jumpTo = (ms: number) => vi.setSystemTime(startedAt + ms);
  const hp = (id: string) => combatManager.getCombatState(lobbyId)!.players.get(id)!.hp;

  it('attack_boss in the window starts no ring attack and leaves the boss alone', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0); // a ring attack would always roll
    jumpTo(13_000);
    const lobby = gs.lobbies.get(lobbyId);
    const bossHp = lobby.boss.currentHealth;
    const lastRingAttack = lobby.boss.lastRingAttack;

    const result = gameState.attackBoss('d1', 1)!;

    expect(result.ringAttack).toBeNull();
    expect(result.bossHealth).toBe(bossHp);
    expect(lobby.boss.lastRingAttack).toBe(lastRingAttack);
    expect(misses).toEqual(['d1']);

    jumpTo(15_000);
    expect(gameState.attackBoss('d1', 1)!.ringAttack).not.toBeNull();
  });

  it('attack_boss during the warning still hits but starts no ring attack', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    jumpTo(11_000);
    const bossHp = gs.lobbies.get(lobbyId).boss.currentHealth;

    const result = gameState.attackBoss('d1', 1)!;

    expect(result.ringAttack).toBeNull();
    expect(result.bossHealth).toBeLessThan(bossHp);
  });

  it('a client-reported boss hit does nothing in the window', () => {
    jumpTo(13_000);
    expect(gameState.bossDamagePlayer('d1', 10)).toBeNull();
    expect(hp('d1')).toBe(100);

    jumpTo(15_000);
    expect(gameState.bossDamagePlayer('d1', 10)).not.toBeNull();
    expect(hp('d1')).toBe(90);
  });

  it('a spectator attack misses in the window and works outside it', () => {
    jumpTo(13_000);
    expect(gameState.attackPlayer('s1', 'd1', 0)).toBeNull();
    expect(hp('d1')).toBe(100);
    expect(misses).toEqual(['s1']);

    jumpTo(11_000); // the warning
    expect(gameState.attackPlayer('s1', 'd1', 0)).not.toBeNull();
    expect(hp('d1')).toBeLessThan(100);
    expect(misses).toEqual(['s1']);
  });
});

describe('Phase 59: the boss introduction (D-15)', () => {
  let lobbyId: string;

  function introducedLobby(gamePhase: Lobby['gamePhase']): Lobby {
    const lobby = buildDiscussionLobby(undefined);
    lobby.gamePhase = gamePhase;
    lobby.hostId = 'd1';
    lobby.seenBossIntros = ['heisenbug.png'];
    lobby.bossIntro = { bossId: 'b', sprite: 'heisenbug.png' };
    lobbyId = injectLobby(lobby);
    for (const p of lobby.players) gs.playerToLobby.set(p.id, lobbyId);
    return lobby;
  }

  afterEach(() => {
    combatManager.cleanupLobby(lobbyId);
    effectStore.cleanupLobby(lobbyId);
    for (const id of ['d1', 'q1']) gs.playerToLobby.delete(id);
    clearLobby(lobbyId);
    vi.useRealTimers();
  });

  it('startBattle forgets the last game\'s introductions', () => {
    const lobby = introducedLobby('lobby');
    const result = gameState.startBattle('d1', [{ id: 't1', title: 'T1', description: '' }]);
    expect(result).toEqual({ lobby });
    expect(lobby.seenBossIntros).toEqual([]);
    expect(lobby.bossIntro).toBeUndefined();
  });

  it('abandonQuest drops the card', () => {
    const lobby = introducedLobby('battle');
    expect(gameState.abandonQuest('d1')).toBe(lobby);
    expect(lobby.bossIntro).toBeUndefined();
  });

  it('returnToLobby drops the card', () => {
    const lobby = introducedLobby('victory');
    expect(gameState.returnToLobby('d1')).toBe(lobby);
    expect(lobby.bossIntro).toBeUndefined();
  });

  it('a client-reported boss hit does nothing during the hold', () => {
    vi.useFakeTimers();
    const lobby = introducedLobby('battle');
    lobby.boss = createBossFromTickets([], 2);
    initializeCombatForTicket(lobby, 0, combatManager, { holdMs: BOSS_INTRO_MS });
    const hp = () => combatManager.getCombatState(lobbyId)!.players.get('d1')!.hp;

    expect(gameState.bossDamagePlayer('d1', 10)).toBeNull();
    expect(hp()).toBe(100);

    vi.advanceTimersByTime(BOSS_INTRO_MS);
    expect(gameState.bossDamagePlayer('d1', 10)).not.toBeNull();
    expect(hp()).toBe(90);
  });
});
