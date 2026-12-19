/**
 * UAT bug #8: a live vote (EstimationManager.castVote, the submit_score path) must
 * reach the server eventBus as estimation:vote_cast. Before the fix it went to
 * clients only, so CombatManager never started the boss's attacks (no one could
 * be downed or revived) and vote XP, class XP and vote stats never ran.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { gameState } from './gameState';
import { eventBus, combatManager, estimationManager, sessionManager } from './domains/index.js';
import type { Lobby } from '@shared/gameEvents';

const gs = gameState as unknown as {
  lobbies: Map<string, Lobby>;
};

describe('castVote announces votes on the eventBus (UAT bug #8)', () => {
  let lobbyId = '';
  const sessionLobbies = () => (sessionManager as unknown as { lobbies: Map<string, Lobby> }).lobbies;

  /** The manager reads SessionManager's player index, so mirror the injected lobby there. */
  function registerPlayers(lobby: Lobby): void {
    const index = (sessionManager as unknown as { playerToLobby: Map<string, string> }).playerToLobby;
    for (const p of lobby.players) index.set(p.id, lobby.id);
  }

  function battleLobby(): Lobby {
    lobbyId = `vote-${Math.random().toString(36).slice(2, 10)}`;
    return {
      id: lobbyId,
      name: 'vote cast',
      hostId: 'vc-d1',
      players: [
        { id: 'vc-d1', name: 'Dev1', team: 'developers', isHost: true, hasSubmittedScore: false, level: 1 },
        { id: 'vc-q1', name: 'Qa1', team: 'qa', isHost: false, hasSubmittedScore: false, level: 1 },
      ],
      gamePhase: 'battle',
      tickets: [],
      completedTickets: [],
      estimationSettings: { scaleType: 'fibonacci' },
    } as unknown as Lobby;
  }

  function setUp(): Lobby {
    const lobby = battleLobby();
    gs.lobbies.set(lobby.id, lobby);
    sessionLobbies().set(lobby.id, lobby);
    registerPlayers(lobby);
    gameState.syncPlayerToLobby('vc-d1', lobby);
    gameState.syncPlayerToLobby('vc-q1', lobby);
    return lobby;
  }

  afterEach(() => {
    combatManager.cleanupLobby(lobbyId);
    estimationManager.cleanupLobby(lobbyId);
    gs.lobbies.delete(lobbyId);
    sessionLobbies().delete(lobbyId);
    const index = (sessionManager as unknown as { playerToLobby: Map<string, string> }).playerToLobby;
    for (const id of ['vc-d1', 'vc-q1']) index.delete(id);
    vi.useRealTimers();
  });

  it('emits estimation:vote_cast for a first vote only', () => {
    setUp();
    const seen: Array<{ playerId: string; vote: number | '?' | 'break'; team: string }> = [];
    const listener = (p: { lobbyId: string; playerId: string; vote: number | '?' | 'break'; team: string }) => {
      if (p.lobbyId === lobbyId) seen.push({ playerId: p.playerId, vote: p.vote, team: p.team });
    };
    eventBus.on('estimation:vote_cast', listener);
    try {
      estimationManager.castVote('vc-d1', 5);
      estimationManager.castVote('vc-d1', 8); // a changed vote is not a new vote
      expect(seen).toEqual([{ playerId: 'vc-d1', vote: 5, team: 'developers' }]);
    } finally {
      eventBus.off('estimation:vote_cast', listener);
    }
  });

  it('a live vote starts the boss attacking the players', () => {
    vi.useFakeTimers();
    setUp();
    combatManager.initializeCombat(lobbyId, [
      { id: 'vc-d1', team: 'developers' },
      { id: 'vc-q1', team: 'qa' },
    ]);
    expect(combatManager.getCombatState(lobbyId)?.battleStartTime).toBeFalsy();

    estimationManager.castVote('vc-d1', 5);

    expect(combatManager.getCombatState(lobbyId)?.battleStartTime).toBeTruthy();
    // Base attack interval is 5s ±30%; 15s guarantees at least one attack lands.
    vi.advanceTimersByTime(15_000);
    const players = [...(combatManager.getCombatState(lobbyId)?.players.values() ?? [])];
    expect(players.some((p) => p.hp < p.maxHp)).toBe(true);
  });
});
