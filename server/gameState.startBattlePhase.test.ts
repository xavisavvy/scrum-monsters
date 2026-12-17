/**
 * Phase 53 review WR-04: start_battle is a lobby action. Mid-game it used to reset
 * ticketIndex and recreate the boss while keeping completedTickets.
 */
import { describe, it, expect, afterEach } from 'vitest';
import { gameState } from './gameState';
import { eventBus, estimationManager, sessionManager, statsTracker } from './domains/index.js';
import type { Lobby } from '@shared/gameEvents';

const gs = gameState as unknown as { lobbies: Map<string, Lobby>; playerToLobby: Map<string, string> };
const sessionLobbies = (sessionManager as unknown as { lobbies: Map<string, Lobby> }).lobbies;
const sessionPlayers = (sessionManager as unknown as { playerToLobby: Map<string, string> }).playerToLobby;

const HOST = 'sb-host';
let lobbyId = '';

function makeLobby(phase: string): Lobby {
  lobbyId = `SB${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
  const host = { id: HOST, name: 'Host', team: 'developers', isHost: true, avatar: 'paladin', hasSubmittedScore: false, level: 1 };
  const lobby = {
    id: lobbyId,
    name: 'start-battle-phase',
    hostId: HOST,
    players: [host],
    teams: { developers: [host], qa: [], spectators: [] },
    gamePhase: phase,
    tickets: [{ id: 't1', title: 'T1', description: '' }, { id: 't2', title: 'T2', description: '' }],
    currentTicket: { id: 't2', title: 'T2', description: '' },
    completedTickets: [{ id: 't1' }],
    playerCombatStates: {},
  } as unknown as Lobby;
  gs.lobbies.set(lobbyId, lobby);
  sessionLobbies.set(lobbyId, lobby);
  sessionPlayers.set(HOST, lobbyId);
  gs.playerToLobby.set(HOST, lobbyId);
  return lobby;
}

afterEach(() => {
  estimationManager.cleanupLobby(lobbyId);
  statsTracker.cleanupLobby(lobbyId);
  gs.lobbies.delete(lobbyId);
  sessionLobbies.delete(lobbyId);
  sessionPlayers.delete(HOST);
  gs.playerToLobby.delete(HOST);
});

describe('GameState.startBattle phase guard (WR-04)', () => {
  it.each(['battle', 'discussion', 'next_level', 'victory'])('rejects start_battle during %s', (phase) => {
    const lobby = makeLobby(phase);
    const result = gameState.startBattle(HOST, lobby.tickets);
    expect(result).toEqual({ error: expect.stringContaining('lobby') });
    expect(lobby.gamePhase).toBe(phase);
    expect(lobby.currentTicket?.id).toBe('t2');
  });

  it('still starts from the lobby phase', () => {
    const lobby = makeLobby('lobby');
    const result = gameState.startBattle(HOST, lobby.tickets);
    expect(result).toMatchObject({ lobby: { id: lobbyId } });
    expect(lobby.gamePhase).toBe('battle');
    expect(lobby.currentTicket?.id).toBe('t1');
  });

  it('starts each new game with fresh session stats', () => {
    const lobby = makeLobby('lobby');
    eventBus.emit('estimation:vote_cast', { lobbyId, playerId: HOST, team: 'developers', hasVoted: true } as never);
    expect(statsTracker.getSessionSummary(lobbyId, HOST)?.totalVotes).toBe(1);

    gameState.startBattle(HOST, lobby.tickets);

    expect(statsTracker.getSessionSummary(lobbyId, HOST)).toBeNull();
  });

  // Milestone audit F1: returnToLobby keeps completedTickets for the end screen, so a
  // replay used to start with the last game's tickets still marked done. closeTicket
  // then advanced by completedTickets.length (skipping or ending early) and the
  // victory totals counted the old game too.
  it('starts a replay after Back to Lobby with no completed tickets', () => {
    const lobby = makeLobby('victory');
    lobby.completedTickets = [{ id: 't1' }, { id: 't2' }] as unknown as Lobby['completedTickets'];
    expect(gameState.returnToLobby(HOST)).not.toBeNull();
    expect(lobby.completedTickets).toHaveLength(2);

    gameState.startBattle(HOST, lobby.tickets);

    expect(lobby.completedTickets).toEqual([]);
    expect(lobby.currentTicket?.id).toBe('t1');
  });

  it('keeps completed tickets when start_battle is rejected mid-game', () => {
    const lobby = makeLobby('next_level');
    gameState.startBattle(HOST, lobby.tickets);
    expect(lobby.completedTickets).toEqual([{ id: 't1' }]);
  });

  it('keeps session stats when start_battle is rejected mid-game', () => {
    const lobby = makeLobby('battle');
    eventBus.emit('estimation:vote_cast', { lobbyId, playerId: HOST, team: 'developers', hasVoted: true } as never);

    gameState.startBattle(HOST, lobby.tickets);

    expect(statsTracker.getSessionSummary(lobbyId, HOST)?.totalVotes).toBe(1);
  });
});
