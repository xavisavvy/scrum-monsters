/**
 * v6.0 milestone audit (2026-12-11), INT-1: consensus rewards never fired.
 *
 * estimation:full_consensus_reached drives the consensus XP bonus
 * (ProgressionManager), consensus class XP (ClassMasteryManager), the consensus
 * ultimate (ComboManager), consensus stats (StatsTracker) and the combat
 * countdown (CombatManager). Its only emitter was EstimationManager, which live
 * play never feeds: votes go through gameState.submitScore and the reveal
 * through gameState.revealScores. So none of those rewards ever ran.
 *
 * These tests drive the live reveal and expect the event, carrying the voters
 * and the voting start time, whenever the round reached consensus.
 */
import { describe, it, expect, afterEach } from 'vitest';
import { gameState } from './gameState';
import { eventBus } from './domains/index.js';
import type { Lobby } from '@shared/gameEvents';

const gs = gameState as unknown as { lobbies: Map<string, Lobby> };

type Vote = number | '?' | undefined;
let lobbyId = '';

function revealLobby(votes: { dev1?: Vote; dev2?: Vote; qa?: Vote; spectator?: boolean }): Lobby {
  lobbyId = `CR${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
  const player = (id: string, team: string, vote: Vote) => ({
    id, name: id, team, isHost: id === 'cr-qa', avatar: 'warrior', level: 1,
    hasSubmittedScore: vote !== undefined,
    ...(vote !== undefined ? { currentScore: vote } : {}),
  });
  const dev1 = player('cr-dev1', 'developers', votes.dev1);
  const dev2 = player('cr-dev2', 'developers', votes.dev2);
  const qa = player('cr-qa', 'qa', votes.qa);
  const spec = player('cr-spec', 'spectators', undefined);
  const players = [dev1, dev2, qa, ...(votes.spectator ? [spec] : [])];
  return {
    id: lobbyId,
    name: 'consensus',
    hostId: 'cr-qa',
    players,
    teams: { developers: [dev1, dev2], qa: [qa], spectators: votes.spectator ? [spec] : [] },
    gamePhase: 'reveal',
    tickets: [{ id: 't1', title: 'TICKET-1', description: '' }],
    currentTicket: { id: 't1', title: 'TICKET-1', description: '' },
    completedTickets: [],
    boss: { id: 'b', name: 'Boss', maxHealth: 100, currentHealth: 100, defeated: false },
    votingStartedAt: 1_000,
    estimationSettings: { scaleType: 'fibonacci' },
  } as unknown as Lobby;
}

function reveal(votes: Parameters<typeof revealLobby>[0]) {
  const lobby = revealLobby(votes);
  gs.lobbies.set(lobby.id, lobby);
  const payloads: unknown[] = [];
  const listener = (p: unknown) => {
    if ((p as { lobbyId: string }).lobbyId === lobby.id) payloads.push(p);
  };
  eventBus.on('estimation:full_consensus_reached', listener);
  try {
    gameState.revealScores(lobby.id);
  } finally {
    eventBus.off('estimation:full_consensus_reached', listener);
  }
  return { lobby, payloads };
}

afterEach(() => {
  gs.lobbies.delete(lobbyId);
});

describe('gameState.revealScores emits estimation:full_consensus_reached', () => {
  it('fires once with voters and voting start time when every team agrees', () => {
    const { lobby, payloads } = reveal({ dev1: 3, dev2: 3, qa: 3 });
    expect(lobby.gamePhase).toBe('discussion');
    expect(payloads).toEqual([
      {
        lobbyId: lobby.id,
        ticketId: 't1',
        voterIds: ['cr-dev1', 'cr-dev2', 'cr-qa'],
        votingStartedAt: 1_000,
      },
    ]);
  });

  it('fires when each team agrees internally on different values', () => {
    expect(reveal({ dev1: 3, dev2: 3, qa: 5 }).payloads).toHaveLength(1);
  });

  it('fires when only one team voted and it agrees; "?" voters still count as voters', () => {
    const { payloads } = reveal({ dev1: 8, dev2: '?' });
    expect(payloads).toHaveLength(1);
    expect((payloads[0] as { voterIds: string[] }).voterIds).toEqual(['cr-dev1', 'cr-dev2']);
  });

  it('does not fire when a team is split', () => {
    expect(reveal({ dev1: 3, dev2: 5, qa: 3 }).payloads).toHaveLength(0);
  });

  it('does not fire when nobody gave a number', () => {
    expect(reveal({ dev1: '?', qa: '?' }).payloads).toHaveLength(0);
  });

  it('never lists spectators as voters', () => {
    const { payloads } = reveal({ dev1: 2, dev2: 2, qa: 2, spectator: true });
    expect((payloads[0] as { voterIds: string[] }).voterIds).not.toContain('cr-spec');
  });

  it('does not fire outside the reveal phase', () => {
    const lobby = revealLobby({ dev1: 3, dev2: 3, qa: 3 });
    lobby.gamePhase = 'battle';
    gs.lobbies.set(lobby.id, lobby);
    const seen: unknown[] = [];
    const listener = (p: unknown): void => {
      seen.push(p);
    };
    eventBus.on('estimation:full_consensus_reached', listener);
    gameState.revealScores(lobby.id);
    eventBus.off('estimation:full_consensus_reached', listener);
    expect(seen).toHaveLength(0);
  });
});

describe('live consensus reaches the reward managers', () => {
  it('awards the consensus XP bonus to every voter of the round', () => {
    const lobby = revealLobby({ dev1: 5, dev2: 5, qa: 5 });
    gs.lobbies.set(lobby.id, lobby);
    const consensusXp: string[] = [];
    const listener = (p: { lobbyId: string; playerId: string; source: string }) => {
      if (p.lobbyId === lobby.id && p.source === 'consensus') consensusXp.push(p.playerId);
    };
    eventBus.on('progression:xp_awarded', listener);
    try {
      gameState.revealScores(lobby.id);
    } finally {
      eventBus.off('progression:xp_awarded', listener);
    }
    expect(consensusXp.sort()).toEqual(['cr-dev1', 'cr-dev2', 'cr-qa']);
  });
});
