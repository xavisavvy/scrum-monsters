/**
 * EstimationManager unit tests (Phase 53-05). Fake deps only: no Socket.IO,
 * no SessionManager. Later plans add deps to the single makeDeps() factory.
 */
import { describe, it, expect, vi } from 'vitest';
import { EstimationManager, computeTeamScores, type EstimationManagerDeps } from './EstimationManager';
import { ScopedEventBus } from '../events/ScopedEventBus';
import { eventBus as realEventBus, progressionManager, sessionManager } from './index.js';
import type { Lobby } from '../../shared/gameEvents';

type Vote = number | '?' | undefined;

interface LobbyOpts {
  dev1?: Vote;
  dev2?: Vote;
  qa?: Vote;
  spectator?: Vote;
  phase?: string;
  votingStartedAt?: number | null;
  hostId?: string;
}

function makeLobby(opts: LobbyOpts = {}): Lobby {
  const player = (id: string, team: string, vote: Vote) => ({
    id,
    name: id,
    team,
    isHost: id === (opts.hostId ?? 'qa'),
    avatar: 'warrior',
    level: 1,
    hasSubmittedScore: vote !== undefined,
    ...(vote !== undefined ? { currentScore: vote } : {}),
  });
  const dev1 = player('dev1', 'developers', opts.dev1);
  const dev2 = player('dev2', 'developers', opts.dev2);
  const qa = player('qa', 'qa', opts.qa);
  const spec = player('spec', 'spectators', opts.spectator);
  return {
    id: 'LOBBY1',
    name: 'est',
    hostId: opts.hostId ?? 'qa',
    players: [dev1, dev2, qa, spec],
    teams: { developers: [dev1, dev2], qa: [qa], spectators: [spec] },
    gamePhase: opts.phase ?? 'battle',
    tickets: [{ id: 't1', title: 'T1', description: '' }],
    currentTicket: { id: 't1', title: 'T1', description: '' },
    completedTickets: [],
    ...(opts.votingStartedAt === null ? {} : { votingStartedAt: opts.votingStartedAt ?? 1_000 }),
  } as unknown as Lobby;
}

function makeDeps(lobby: Lobby | null, overrides: Partial<EstimationManagerDeps> = {}) {
  const eventBus = new ScopedEventBus();
  const emitSpy = vi.spyOn(eventBus, 'emit');
  const emitToLobby = vi.fn<EstimationManagerDeps['emitToLobby']>();
  const stopAttackLoops = vi.fn<(lobbyId: string) => void>();
  const deps: EstimationManagerDeps = {
    eventBus,
    getLobby: () => lobby,
    getPlayerLobby: (id: string) => (lobby?.players.some(p => p.id === id) ? lobby : null),
    emitToLobby,
    combat: { stopAttackLoops },
    ...overrides,
  };
  return {
    deps: { ...deps, emitToLobby, combat: { stopAttackLoops } },
    emitSpy,
    manager: new EstimationManager(deps),
  };
}

describe('computeTeamScores', () => {
  it('reports consensus when each voting team agrees and lists developers then qa', () => {
    const r = computeTeamScores(makeLobby({ dev1: 5, dev2: 5, qa: 5 }));
    expect(r.roundConsensus).toBe(true);
    expect(r.voterIds).toEqual(['dev1', 'dev2', 'qa']);
    expect(r.teamConsensus.developers).toEqual({ hasConsensus: true, score: 5 });
  });

  it('has no consensus on a split team', () => {
    expect(computeTeamScores(makeLobby({ dev1: 3, dev2: 5, qa: 5 })).roundConsensus).toBe(false);
  });

  it('has no consensus when everyone voted "?"', () => {
    const r = computeTeamScores(makeLobby({ dev1: '?', dev2: '?', qa: '?' }));
    expect(r.roundConsensus).toBe(false);
    expect(r.voterIds).toEqual(['dev1', 'dev2', 'qa']);
  });

  it('skips an absent team', () => {
    expect(computeTeamScores(makeLobby({ dev1: 8, dev2: 8 })).roundConsensus).toBe(true);
  });

  it('ignores spectator votes', () => {
    const r = computeTeamScores(makeLobby({ dev1: 2, dev2: 2, spectator: 13 }));
    expect(r.voterIds).not.toContain('spec');
    expect(r.teamScores.developers).toEqual({ dev1: 2, dev2: 2 });
  });
});

describe('EstimationManager.revealRound', () => {
  it('stops combat loops before emitting consensus, then walks the cascade in order', () => {
    const lobby = makeLobby({ dev1: 5, dev2: 5, qa: 5 });
    const { deps, emitSpy, manager } = makeDeps(lobby);

    const result = manager.revealRound('LOBBY1', 'votes_complete');

    expect(result?.lobby).toBe(lobby);
    expect(lobby.gamePhase).toBe('discussion');
    const consensusCalls = emitSpy.mock.calls.filter(c => c[0] === 'estimation:full_consensus_reached');
    expect(consensusCalls).toHaveLength(1);
    expect(consensusCalls[0][1]).toEqual({
      lobbyId: 'LOBBY1',
      ticketId: 't1',
      voterIds: ['dev1', 'dev2', 'qa'],
      votingStartedAt: 1_000,
    });
    const stopOrder = deps.combat.stopAttackLoops.mock.invocationCallOrder[0];
    const consensusOrder = emitSpy.mock.invocationCallOrder[emitSpy.mock.calls.findIndex(c => c[0] === 'estimation:full_consensus_reached')];
    expect(stopOrder).toBeLessThan(consensusOrder);
    expect(deps.combat.stopAttackLoops).toHaveBeenCalledWith('LOBBY1');

    expect(deps.emitToLobby.mock.calls.map(c => [c[1], (c[2] as { team: string }).team])).toEqual([
      ['estimation:votes_revealed', 'developers'],
      ['estimation:votes_revealed', 'qa'],
    ]);
    expect(emitSpy).toHaveBeenLastCalledWith('session:phase_changed', {
      lobbyId: 'LOBBY1',
      oldPhase: 'battle',
      newPhase: 'discussion',
    });
  });

  it('omits votingStartedAt when the lobby has none', () => {
    const lobby = makeLobby({ dev1: 5, dev2: 5, qa: 5, votingStartedAt: null });
    const { emitSpy, manager } = makeDeps(lobby);
    manager.revealRound('LOBBY1', 'timeout');
    const payload = emitSpy.mock.calls.find(c => c[0] === 'estimation:full_consensus_reached')?.[1];
    expect(payload).toEqual({ lobbyId: 'LOBBY1', ticketId: 't1', voterIds: ['dev1', 'dev2', 'qa'] });
  });

  it('skips the team emit for an empty team', () => {
    const lobby = makeLobby({ dev1: 5, dev2: 5 });
    lobby.teams.qa = [];
    const { deps, manager } = makeDeps(lobby);
    manager.revealRound('LOBBY1', 'host_force');
    expect(deps.emitToLobby).toHaveBeenCalledTimes(1);
  });

  it('emits no consensus on a split vote but still reveals', () => {
    const lobby = makeLobby({ dev1: 3, dev2: 5, qa: 3 });
    const { deps, emitSpy, manager } = makeDeps(lobby);
    manager.revealRound('LOBBY1', 'votes_complete');
    expect(emitSpy.mock.calls.some(c => c[0] === 'estimation:full_consensus_reached')).toBe(false);
    expect(lobby.gamePhase).toBe('discussion');
    expect(deps.emitToLobby).toHaveBeenCalledTimes(2);
  });

  it('accepts a lobby already in reveal', () => {
    const lobby = makeLobby({ dev1: 5, dev2: 5, qa: 5, phase: 'reveal' });
    const { manager } = makeDeps(lobby);
    expect(manager.revealRound('LOBBY1', 'votes_complete')).not.toBeNull();
    expect(lobby.gamePhase).toBe('discussion');
  });

  it('is a no-op on a second call', () => {
    const lobby = makeLobby({ dev1: 5, dev2: 5, qa: 5 });
    const { deps, emitSpy, manager } = makeDeps(lobby);
    manager.revealRound('LOBBY1', 'votes_complete');
    const emits = emitSpy.mock.calls.length;
    const wire = deps.emitToLobby.mock.calls.length;
    expect(manager.revealRound('LOBBY1', 'timeout')).toBeNull();
    expect(emitSpy.mock.calls.length).toBe(emits);
    expect(deps.emitToLobby.mock.calls.length).toBe(wire);
  });

  it('returns null for a discussion phase or a missing lobby', () => {
    const inDiscussion = makeLobby({ phase: 'discussion' });
    const a = makeDeps(inDiscussion);
    expect(a.manager.revealRound('LOBBY1', 'timeout')).toBeNull();
    expect(a.emitSpy).not.toHaveBeenCalled();
    const b = makeDeps(null);
    expect(b.manager.revealRound('NOPE', 'timeout')).toBeNull();
    expect(b.emitSpy).not.toHaveBeenCalled();
  });

  it('still lands in discussion and emits phase_changed when the wire emit throws', () => {
    const lobby = makeLobby({ dev1: 5, dev2: 5, qa: 5 });
    const { emitSpy, manager } = makeDeps(lobby, {
      emitToLobby: vi.fn(() => {
        throw new Error('socket down');
      }),
    });
    expect(() => manager.revealRound('LOBBY1', 'timeout')).not.toThrow();
    expect(lobby.gamePhase).toBe('discussion');
    expect(emitSpy.mock.calls.some(c => c[0] === 'session:phase_changed')).toBe(true);
  });
});

describe('EstimationManager.forceReveal', () => {
  it('rejects an unknown player', () => {
    const { manager } = makeDeps(makeLobby({ dev1: 3 }));
    expect(manager.forceReveal('ghost')).toEqual({ ok: false, reason: 'not_in_lobby' });
  });

  it('rejects outside battle', () => {
    const { manager } = makeDeps(makeLobby({ dev1: 3, phase: 'discussion' }));
    expect(manager.forceReveal('qa')).toEqual({ ok: false, reason: 'not_in_battle' });
  });

  it('rejects a non-host and leaves the lobby alone', () => {
    const lobby = makeLobby({ dev1: 3 });
    const { manager } = makeDeps(lobby);
    expect(manager.forceReveal('dev1')).toEqual({ ok: false, reason: 'not_host' });
    expect(lobby.gamePhase).toBe('battle');
  });

  it('rejects when nobody voted, ignoring spectators', () => {
    const lobby = makeLobby({ spectator: 5 });
    lobby.players.find(p => p.id === 'spec')!.hasSubmittedScore = true;
    const { manager } = makeDeps(lobby);
    expect(manager.forceReveal('qa')).toEqual({ ok: false, reason: 'no_votes' });
    expect(lobby.gamePhase).toBe('battle');
  });

  it('reveals for the host with one vote', () => {
    const lobby = makeLobby({ dev1: 3 });
    const { manager } = makeDeps(lobby);
    expect(manager.forceReveal('qa')).toEqual({ ok: true });
    expect(lobby.gamePhase).toBe('discussion');
  });
});

describe('revealRound consensus payload (ported from gameState.consensusRewards)', () => {
  function reveal(opts: LobbyOpts) {
    const lobby = makeLobby(opts);
    const { emitSpy, manager } = makeDeps(lobby);
    manager.revealRound('LOBBY1', 'votes_complete');
    const payloads = emitSpy.mock.calls
      .filter(c => c[0] === 'estimation:full_consensus_reached')
      .map(c => c[1] as { voterIds: string[] });
    return { lobby, payloads };
  }

  it('fires once with voters and voting start time when every team agrees', () => {
    const { lobby, payloads } = reveal({ dev1: 3, dev2: 3, qa: 3 });
    expect(lobby.gamePhase).toBe('discussion');
    expect(payloads).toEqual([
      { lobbyId: 'LOBBY1', ticketId: 't1', voterIds: ['dev1', 'dev2', 'qa'], votingStartedAt: 1_000 },
    ]);
  });

  it('fires when each team agrees internally on different values', () => {
    expect(reveal({ dev1: 3, dev2: 3, qa: 5 }).payloads).toHaveLength(1);
  });

  it('fires when only one team voted and it agrees; "?" voters still count', () => {
    const { payloads } = reveal({ dev1: 8, dev2: '?' });
    expect(payloads).toHaveLength(1);
    expect(payloads[0].voterIds).toEqual(['dev1', 'dev2']);
  });

  it('does not fire when a team is split', () => {
    expect(reveal({ dev1: 3, dev2: 5, qa: 3 }).payloads).toHaveLength(0);
  });

  it('does not fire when nobody gave a number', () => {
    expect(reveal({ dev1: '?', qa: '?' }).payloads).toHaveLength(0);
  });

  it('never lists spectators as voters', () => {
    const { payloads } = reveal({ dev1: 2, dev2: 2, qa: 2, spectator: 2 });
    expect(payloads[0].voterIds).not.toContain('spec');
  });

  it('does not fire outside battle or reveal', () => {
    expect(reveal({ dev1: 3, dev2: 3, qa: 3, phase: 'discussion' }).payloads).toHaveLength(0);
  });
});

describe('live consensus reaches the reward managers (production wiring)', () => {
  it('awards the consensus XP bonus to every voter of the round', async () => {
    // Real managers from domains/index: the production eventBus feeds ProgressionManager.
    const { estimationManager } = await import('./index.js');
    const lobby = makeLobby({ dev1: 5, dev2: 5, qa: 5 });
    lobby.id = `XP${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    (sessionManager as unknown as { lobbies: Map<string, Lobby> }).lobbies.set(lobby.id, lobby);
    expect(progressionManager).toBeDefined();
    const awarded: string[] = [];
    const listener = (p: { lobbyId: string; playerId: string; source: string }) => {
      if (p.lobbyId === lobby.id && p.source === 'consensus') awarded.push(p.playerId);
    };
    realEventBus.on('progression:xp_awarded', listener);
    try {
      estimationManager.revealRound(lobby.id, 'votes_complete');
    } finally {
      realEventBus.off('progression:xp_awarded', listener);
      (sessionManager as unknown as { lobbies: Map<string, Lobby> }).lobbies.delete(lobby.id);
    }
    expect(awarded.sort()).toEqual(['dev1', 'dev2', 'qa']);
  });
});
