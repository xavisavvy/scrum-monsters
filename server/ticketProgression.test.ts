/**
 * UAT gap: Advance Now then Next Level skipped a ticket.
 *
 * EstimationManager.closeTicket (reached by advanceNow) already moves
 * lobby.currentTicket to the next ticket, so the old proceed_next_level
 * formula tickets[findIndex(currentTicket) + 1] landed one ticket too far.
 */
import { describe, it, expect, afterEach } from 'vitest';
import { gameState } from './gameState';
import { sessionManager, estimationManager } from './domains/index.js';
import { findNextLevelTicket } from './ticketProgression';
import type { Lobby, JiraTicket, CompletedTicket } from '@shared/gameEvents';

const gs = gameState as unknown as { lobbies: Map<string, Lobby> };
const sessionLobbies = (sessionManager as unknown as { lobbies: Map<string, Lobby> }).lobbies;

const tickets: JiraTicket[] = [
  { id: 'UAT-1', title: 'one', description: '' },
  { id: 'UAT-2', title: 'two', description: '' },
  { id: 'UAT-3', title: 'three', description: '' },
];

const done = (id: string): CompletedTicket => ({ id, title: id, description: '', storyPoints: 5 } as CompletedTicket);

describe('Advance Now ticket skip', () => {
  let lobbyId = '';

  afterEach(() => {
    gs.lobbies.delete(lobbyId);
    sessionLobbies.delete(lobbyId);
  });

  it('Advance Now leaves currentTicket on the next ticket, so the old formula skips one', () => {
    lobbyId = `tp-${Math.random().toString(36).slice(2, 10)}`;
    const lobby = {
      id: lobbyId,
      name: 'ticket progression',
      hostId: 'tp-d1',
      players: [
        { id: 'tp-d1', name: 'Dev1', team: 'developers', isHost: true, hasSubmittedScore: true, currentScore: 5, level: 1 },
      ],
      teams: { developers: ['tp-d1'], qa: [], spectators: [] },
      gamePhase: 'discussion',
      tickets: [...tickets],
      completedTickets: [],
      currentTicket: tickets[0],
      boss: { id: 'b', name: 'boss', maxHealth: 10, currentHealth: 10, defeated: false },
      estimationSettings: { scaleType: 'fibonacci' },
    } as unknown as Lobby;
    gs.lobbies.set(lobbyId, lobby);
    sessionLobbies.set(lobbyId, lobby);
    gameState.syncPlayerToLobby('tp-d1', lobby);

    expect(estimationManager.advanceNow(lobbyId)).toBe(true);
    expect(lobby.gamePhase).toBe('next_level');
    expect(lobby.currentTicket?.id).toBe('UAT-2');

    // The old proceed_next_level formula (documents the bug).
    const idx = lobby.tickets.findIndex(t => t.id === lobby.currentTicket?.id);
    expect(lobby.tickets[idx + 1]?.id).toBe('UAT-3');

    expect(findNextLevelTicket(lobby)?.id).toBe('UAT-2');
  });
});

describe('findNextLevelTicket', () => {
  it('host-finalize path: currentTicket still on the completed ticket', () => {
    expect(findNextLevelTicket({ tickets, completedTickets: [done('UAT-1')] })?.id).toBe('UAT-2');
  });

  it('returns undefined when every ticket is completed', () => {
    expect(
      findNextLevelTicket({ tickets, completedTickets: [done('UAT-1'), done('UAT-2'), done('UAT-3')] }),
    ).toBeUndefined();
  });

  it('tolerates duplicate completed entries', () => {
    expect(findNextLevelTicket({ tickets, completedTickets: [done('UAT-1'), done('UAT-1')] })?.id).toBe('UAT-2');
  });
});
