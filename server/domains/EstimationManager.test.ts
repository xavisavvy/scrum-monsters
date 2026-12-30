/**
 * EstimationManager unit tests (Phase 53-05). Fake deps only: no Socket.IO,
 * no SessionManager. Later plans add deps to the single makeDeps() factory.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { EstimationManager, computeTeamScores, computeDiscussionAgreement, getVotingTimeoutMs, type EstimationManagerDeps } from './EstimationManager';
import { ScopedEventBus } from '../events/ScopedEventBus';
import { eventBus as realEventBus, progressionManager, sessionManager } from './index.js';
import type { Lobby } from '../../shared/gameEvents';
import { BATTLE_ESTIMATION_RULES, simpleEstimationRules } from './modes/estimationRules';
import { BOSS_INTRO_MS } from '../../shared/bossTypes';

type Vote = number | '?' | 'break' | undefined;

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
  const battle = { onRoundBegin: vi.fn(), onTicketClosed: vi.fn() };
  const deps: EstimationManagerDeps = {
    eventBus,
    getLobby: () => lobby,
    getPlayerLobby: (id: string) => (lobby?.players.some(p => p.id === id) ? lobby : null),
    emitToLobby,
    combat: { stopAttackLoops },
    isPlayerDisconnected: vi.fn(() => false),
    getEstimationRules: () => BATTLE_ESTIMATION_RULES,
    battle,
    ...overrides,
  };
  return {
    deps: { ...deps, emitToLobby, combat: { stopAttackLoops }, battle },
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

    const result = manager.revealRound('LOBBY1', 'all_voted');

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
    // WR-01: reveal now ends with estimation:discussion_status
    expect(emitSpy).toHaveBeenCalledWith('session:phase_changed', {
      lobbyId: 'LOBBY1',
      oldPhase: 'battle',
      newPhase: 'discussion',
    });
    expect(emitSpy.mock.calls[emitSpy.mock.calls.length - 1][0]).toBe('estimation:discussion_status');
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
    manager.revealRound('LOBBY1', 'all_voted');
    expect(emitSpy.mock.calls.some(c => c[0] === 'estimation:full_consensus_reached')).toBe(false);
    expect(lobby.gamePhase).toBe('discussion');
    expect(deps.emitToLobby).toHaveBeenCalledTimes(2);
  });

  it('returns null for a lobby in the retired reveal phase', () => {
    const lobby = makeLobby({ dev1: 5, dev2: 5, qa: 5, phase: 'reveal' });
    const { manager } = makeDeps(lobby);
    expect(manager.revealRound('LOBBY1', 'all_voted')).toBeNull();
  });

  it('is a no-op on a second call', () => {
    const lobby = makeLobby({ dev1: 5, dev2: 5, qa: 5 });
    const { deps, emitSpy, manager } = makeDeps(lobby);
    manager.revealRound('LOBBY1', 'all_voted');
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
    manager.revealRound('LOBBY1', 'all_voted');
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

  it('does not fire outside battle', () => {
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
      estimationManager.revealRound(lobby.id, 'all_voted');
    } finally {
      realEventBus.off('progression:xp_awarded', listener);
      (sessionManager as unknown as { lobbies: Map<string, Lobby> }).lobbies.delete(lobby.id);
    }
    expect(awarded.sort()).toEqual(['dev1', 'dev2', 'qa']);
  });
});

describe('voting timeout', () => {
  const MIN = 60_000;
  afterEach(() => {
    vi.useRealTimers();
  });

  function setup(lobbyOpts: LobbyOpts = {}, timer?: { enabled: boolean; durationMinutes: number }) {
    vi.useFakeTimers();
    vi.setSystemTime(10_000);
    const lobby = makeLobby({ ...lobbyOpts, phase: 'battle' });
    if (timer) lobby.timerSettings = timer;
    const h = makeDeps(lobby, { now: () => Date.now() });
    const reveal = vi.spyOn(h.manager, 'revealRound');
    return { lobby, reveal, ...h };
  }
  const vote = (l: Lobby, id = 'dev1') => {
    const p = l.players.find(x => x.id === id)!;
    p.hasSubmittedScore = true;
    p.currentScore = 5;
  };

  it('getVotingTimeoutMs applies D-10 and D-12', () => {
    expect(getVotingTimeoutMs(undefined)).toBe(180_000);
    expect(getVotingTimeoutMs({ enabled: false, durationMinutes: 10 })).toBe(180_000);
    expect(getVotingTimeoutMs({ enabled: true, durationMinutes: 10 })).toBe(600_000);
    expect(getVotingTimeoutMs({ enabled: true, durationMinutes: 7 })).toBe(180_000);
  });

  it('beginRound resets every vote (spectators too), stamps votingStartedAt and returns true', () => {
    const { lobby, manager } = setup({ dev1: 3, spectator: 8 });
    expect(manager.beginRound('LOBBY1', 0)).toBe(true);
    expect(lobby.players.find(p => p.id === 'dev1')!.hasSubmittedScore).toBe(false);
    expect(lobby.players.find(p => p.id === 'dev1')!.currentScore).toBeUndefined();
    // A player who moved to Spectators during discussion must not carry last ticket's vote
    // into this one if they switch back to a team mid-battle.
    expect(lobby.players.find(p => p.id === 'spec')!.currentScore).toBeUndefined();
    expect(lobby.players.find(p => p.id === 'spec')!.hasSubmittedScore).toBe(false);
    expect(lobby.votingStartedAt).toBe(10_000);
    manager.cleanupLobby('LOBBY1');
  });

  it('beginRound returns false outside battle', () => {
    const { lobby, manager } = setup();
    lobby.gamePhase = 'discussion';
    expect(manager.beginRound('LOBBY1', 0)).toBe(false);
  });

  it('timeout: currentTimer is unset when the timer is disabled', () => {
    const { lobby, manager } = setup();
    manager.beginRound('LOBBY1', 0);
    expect(lobby.currentTimer).toBeUndefined();
    manager.cleanupLobby('LOBBY1');
  });

  it('timeout: currentTimer is set when the timer is enabled', () => {
    const { lobby, manager } = setup({}, { enabled: true, durationMinutes: 1 });
    manager.beginRound('LOBBY1', 0);
    expect(lobby.currentTimer).toEqual({ startedAt: 10_000, durationMs: 60_000, isActive: true });
    manager.cleanupLobby('LOBBY1');
  });

  it('timeout: one vote then 3 minutes reveals with reason timeout', () => {
    const { lobby, manager, reveal } = setup();
    manager.beginRound('LOBBY1', 0);
    vote(lobby);
    vi.advanceTimersByTime(3 * MIN);
    expect(reveal).toHaveBeenCalledWith('LOBBY1', 'timeout');
    expect(lobby.gamePhase).toBe('discussion');
  });

  it('timeout: zero votes re-arms, emits timer_updated when enabled, then reveals once someone votes (D-14)', () => {
    const { lobby, manager, deps } = setup({}, { enabled: true, durationMinutes: 1 });
    manager.beginRound('LOBBY1', 0);
    vi.advanceTimersByTime(MIN);
    expect(lobby.gamePhase).toBe('battle');
    expect(vi.getTimerCount()).toBeGreaterThanOrEqual(1);
    expect(deps.emitToLobby).toHaveBeenCalledWith('LOBBY1', 'estimation:timer_updated', {
      currentTimer: { startedAt: 10_000 + MIN, durationMs: MIN, isActive: true },
    });
    vote(lobby);
    vi.advanceTimersByTime(MIN);
    expect(lobby.gamePhase).toBe('discussion');
  });

  it('timeout: zero votes with the timer disabled re-arms silently', () => {
    const { lobby, manager, deps } = setup();
    manager.beginRound('LOBBY1', 0);
    vi.advanceTimersByTime(3 * MIN);
    expect(lobby.gamePhase).toBe('battle');
    expect(vi.getTimerCount()).toBe(1);
    expect(deps.emitToLobby).not.toHaveBeenCalled();
    manager.cleanupLobby('LOBBY1');
  });

  it('timeout: a ticket-1 timer is a no-op on ticket 2 (round token)', () => {
    const { lobby, manager } = setup();
    manager.beginRound('LOBBY1', 0);
    vi.advanceTimersByTime(MIN);
    manager.revealRound('LOBBY1', 'host_force');
    lobby.gamePhase = 'battle';
    lobby.currentTicket = { id: 't2', title: 'T2', description: '' } as Lobby['currentTicket'];
    manager.beginRound('LOBBY1', 1);
    vote(lobby);
    vi.advanceTimersByTime(2 * MIN + 1);
    expect(lobby.gamePhase).toBe('battle');
    vi.advanceTimersByTime(MIN);
    expect(lobby.gamePhase).toBe('discussion');
  });

  it('timeout: beginRound twice leaves exactly one armed timeout', () => {
    const { manager } = setup();
    manager.beginRound('LOBBY1', 0);
    manager.beginRound('LOBBY1', 0);
    expect(vi.getTimerCount()).toBe(1);
    manager.cleanupLobby('LOBBY1');
  });

  it('timeout: changing the setting mid-round applies from the next beginRound (D-13)', () => {
    const { lobby, manager } = setup({}, { enabled: true, durationMinutes: 1 });
    manager.beginRound('LOBBY1', 0);
    lobby.timerSettings = { enabled: true, durationMinutes: 10 };
    vote(lobby);
    vi.advanceTimersByTime(MIN);
    expect(lobby.gamePhase).toBe('discussion');
    lobby.gamePhase = 'battle';
    manager.beginRound('LOBBY1', 1);
    expect(lobby.currentTimer?.durationMs).toBe(10 * MIN);
    manager.cleanupLobby('LOBBY1');
  });

  it('timeout: revealRound clears the timer and currentTimer', () => {
    const { lobby, manager } = setup({}, { enabled: true, durationMinutes: 1 });
    manager.beginRound('LOBBY1', 0);
    vote(lobby);
    manager.revealRound('LOBBY1', 'host_force');
    expect(vi.getTimerCount()).toBe(0);
    expect(lobby.currentTimer).toBeUndefined();
  });

  it('timeout: leaving battle clears the timer; cleanupLobby clears and drops state', () => {
    const { lobby, manager, reveal } = setup({}, { enabled: true, durationMinutes: 1 });
    manager.beginRound('LOBBY1', 0);
    manager.handlePhaseChanged({ lobbyId: 'LOBBY1', newPhase: 'game_over' });
    expect(vi.getTimerCount()).toBe(0);
    expect(lobby.currentTimer).toBeUndefined();
    manager.beginRound('LOBBY1', 0);
    manager.cleanupLobby('LOBBY1');
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(10 * MIN);
    expect(reveal).not.toHaveBeenCalled();
  });
});

describe('completion and recheck', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  type P = Lobby['players'][number];
  const newPlayer = (id: string, team: string) =>
    ({ id, name: id, team, isHost: false, hasSubmittedScore: false }) as unknown as P;

  /** A battle lobby with a live round (round state exists, which rechecks require). */
  function setup(opts: LobbyOpts = {}, overrides: Partial<EstimationManagerDeps> = {}) {
    vi.useFakeTimers();
    vi.setSystemTime(100_000);
    const lobby = makeLobby({ ...opts, phase: 'battle', votingStartedAt: null });
    lobby.estimationSettings = { scaleType: 'fibonacci' } as Lobby['estimationSettings'];
    const h = makeDeps(lobby, { now: () => Date.now(), ...overrides });
    h.manager.beginRound('LOBBY1', 0);
    // beginRound resets votes: re-apply the requested starting votes.
    const votes: Record<string, Vote> = { dev1: opts.dev1, dev2: opts.dev2, qa: opts.qa, spec: opts.spectator };
    for (const p of lobby.players) {
      const v = votes[p.id];
      if (v !== undefined) {
        p.currentScore = v;
        p.hasSubmittedScore = true;
      }
    }
    return { lobby, ...h };
  }

  const player = (l: Lobby, id: string) => l.players.find(p => p.id === id)!;

  describe('castVote', () => {
    it('rejects spectators, unknown players, bad scores and non-battle lobbies', () => {
      const { lobby, manager } = setup();
      expect(manager.castVote('spec', 5)).toBeNull();
      expect(manager.castVote('ghost', 5)).toBeNull();
      expect(manager.castVote('dev1', 7)).toBeNull();
      expect(manager.castVote('dev1', NaN)).toBeNull();
      expect(player(lobby, 'dev1').hasSubmittedScore).toBe(false);
      lobby.gamePhase = 'discussion';
      expect(manager.castVote('dev1', 5)).toBeNull();
      manager.cleanupLobby('LOBBY1');
    });

    it('emits estimation:vote_cast on a first vote only', () => {
      const { emitSpy, manager } = setup();
      manager.castVote('dev1', 5);
      manager.castVote('dev1', 8);
      const casts = emitSpy.mock.calls.filter(c => c[0] === 'estimation:vote_cast');
      expect(casts).toHaveLength(1);
      expect(casts[0][1]).toEqual({
        lobbyId: 'LOBBY1', playerId: 'dev1', vote: 5, team: 'developers',
        votingStartedAt: 100_000, votedAt: 100_000,
      });
      manager.cleanupLobby('LOBBY1');
    });

    it('a throwing vote_cast listener does not stop completion', () => {
      const { lobby, deps, manager } = setup({ dev1: 5, dev2: 5 });
      deps.eventBus.on('estimation:vote_cast', () => {
        throw new Error('listener down');
      });
      expect(() => manager.castVote('qa', 5)).not.toThrow();
      expect(lobby.gamePhase).toBe('discussion');
    });

    it('the final vote reveals with reason all_voted', () => {
      const { lobby, manager } = setup({ dev1: 5, dev2: 5 });
      const reveal = vi.spyOn(manager, 'revealRound');
      expect(manager.castVote('qa', 5)).toBe(lobby);
      expect(reveal).toHaveBeenCalledWith('LOBBY1', 'all_voted');
      expect(lobby.gamePhase).toBe('discussion');
    });

    it('a partial vote leaves the round in battle', () => {
      const { lobby, manager } = setup();
      manager.castVote('dev1', 5);
      expect(lobby.gamePhase).toBe('battle');
      manager.cleanupLobby('LOBBY1');
    });
  });

  describe('checkCompletion', () => {
    it('all voted -> all_voted', () => {
      const { lobby, manager } = setup({ dev1: 1, dev2: 1, qa: 1 });
      expect(manager.checkCompletion(lobby)).toBe('all_voted');
      manager.cleanupLobby('LOBBY1');
    });

    it('a disconnected non-voter with every connected voter voted -> all_connected_voted', () => {
      const { lobby, manager } = setup({ dev1: 1, qa: 1 }, { isPlayerDisconnected: id => id === 'dev2' });
      expect(manager.checkCompletion(lobby)).toBe('all_connected_voted');
      manager.cleanupLobby('LOBBY1');
    });

    it('a connected voter missing while a disconnected voter voted -> null', () => {
      const { lobby, manager } = setup({ dev2: 1, qa: 1 }, { isPlayerDisconnected: id => id === 'dev2' });
      expect(manager.checkCompletion(lobby)).toBeNull();
      manager.cleanupLobby('LOBBY1');
    });

    it('3 of 4 connected: null at 29 s, majority at 31 s', () => {
      const { lobby, manager } = setup({ dev1: 1, dev2: 1, qa: 1 });
      lobby.players.push(newPlayer('qa2', 'qa'));
      vi.setSystemTime(100_000 + 29_000);
      expect(manager.checkCompletion(lobby)).toBeNull();
      vi.setSystemTime(100_000 + 31_000);
      expect(manager.checkCompletion(lobby)).toBe('majority');
      manager.cleanupLobby('LOBBY1');
    });

    it('1 of 2 at 31 s -> null (needs 75%)', () => {
      const { lobby, manager } = setup({ dev1: 1 });
      lobby.players = lobby.players.filter(p => p.id === 'dev1' || p.id === 'dev2');
      vi.setSystemTime(100_000 + 31_000);
      expect(manager.checkCompletion(lobby)).toBeNull();
      manager.cleanupLobby('LOBBY1');
    });

    it('zero voters -> null', () => {
      const lobby = makeLobby({ votingStartedAt: null });
      lobby.players = lobby.players.filter(p => p.team === 'spectators');
      const { manager } = makeDeps(lobby);
      expect(manager.checkCompletion(lobby)).toBeNull();
    });
  });

  describe('recheck (D-18)', () => {
    it('the last non-voter leaving reveals on a microtask with reason recheck', async () => {
      const { lobby, manager } = setup({ dev1: 5, dev2: 5 });
      const reveal = vi.spyOn(manager, 'revealRound');
      lobby.players = lobby.players.filter(p => p.id !== 'qa');
      manager.handlePlayerLeft({ lobbyId: 'LOBBY1', playerId: 'qa' });
      expect(lobby.gamePhase).toBe('battle');
      await Promise.resolve();
      expect(reveal).toHaveBeenCalledWith('LOBBY1', 'recheck');
      expect(lobby.gamePhase).toBe('discussion');
    });

    it('a disconnect of the last non-voter reveals on the recheck', async () => {
      let gone = '';
      const { lobby, manager } = setup({ dev1: 5, dev2: 5 }, { isPlayerDisconnected: id => id === gone });
      gone = 'qa';
      manager.handlePlayerDisconnected({ lobbyId: 'LOBBY1', playerId: 'qa' });
      expect(lobby.gamePhase).toBe('battle');
      await Promise.resolve();
      expect(lobby.gamePhase).toBe('discussion');
    });

    it('a voter moving to spectators loses the vote, absent from the reveal (D-19)', async () => {
      const { lobby, deps, emitSpy, manager } = setup({ dev1: 5, qa: 13 });
      player(lobby, 'qa').team = 'spectators' as never;
      manager.handleTeamChanged({ lobbyId: 'LOBBY1', playerId: 'qa', oldTeam: 'qa', newTeam: 'spectators' });
      expect(player(lobby, 'qa').currentScore).toBeUndefined();
      expect(player(lobby, 'qa').hasSubmittedScore).toBe(false);
      await Promise.resolve();
      expect(lobby.gamePhase).toBe('battle'); // dev2 still owes a vote
      lobby.players = lobby.players.filter(p => p.id !== 'dev2');
      manager.handlePlayerLeft({ lobbyId: 'LOBBY1', playerId: 'dev2' });
      await Promise.resolve();
      expect(lobby.gamePhase).toBe('discussion');
      const wire = deps.emitToLobby.mock.calls.map(c => JSON.stringify(c[2])).join('|');
      expect(wire).not.toContain('13');
      // vote XP already awarded is kept: the manager emits nothing progression-related
      expect(emitSpy.mock.calls.some(c => String(c[0]).startsWith('progression:'))).toBe(false);
    });

    it('a team switch that leaves everyone else voted reveals through the recheck', async () => {
      const { lobby, manager } = setup({ dev1: 5, dev2: 5 });
      player(lobby, 'qa').team = 'spectators' as never;
      manager.handleTeamChanged({ lobbyId: 'LOBBY1', playerId: 'qa', oldTeam: 'qa', newTeam: 'spectators' });
      await Promise.resolve();
      expect(lobby.gamePhase).toBe('discussion');
    });

    it('team moves during discussion leave the vote alone and do not recheck', async () => {
      const { lobby, manager } = setup({ dev1: 5, dev2: 5 });
      manager.castVote('qa', 5);
      expect(lobby.gamePhase).toBe('discussion');
      const reveal = vi.spyOn(manager, 'revealRound');
      manager.handleTeamChanged({ lobbyId: 'LOBBY1', playerId: 'qa', oldTeam: 'qa', newTeam: 'spectators' });
      await Promise.resolve();
      expect(player(lobby, 'qa').currentScore).toBe(5);
      expect(reveal).not.toHaveBeenCalled();
    });

    it('moving to a voting team does nothing', async () => {
      const { lobby, manager } = setup({ dev1: 5, dev2: 5 });
      manager.handleTeamChanged({ lobbyId: 'LOBBY1', playerId: 'spec', oldTeam: 'spectators', newTeam: 'developers' });
      await Promise.resolve();
      expect(lobby.gamePhase).toBe('battle');
      manager.cleanupLobby('LOBBY1');
    });

    it('stale-name rejoin: player_left, then the rejoiner pushed synchronously keeps the phase (ESTM-06)', async () => {
      const { lobby, manager } = setup({ dev1: 5, dev2: 5, qa: 5 });
      lobby.players = lobby.players.filter(p => p.id !== 'qa');
      manager.handlePlayerLeft({ lobbyId: 'LOBBY1', playerId: 'qa' });
      lobby.players.push(newPlayer('qa-new', 'qa'));
      await Promise.resolve();
      expect(lobby.gamePhase).toBe('battle');
      manager.cleanupLobby('LOBBY1');
    });

    it('several triggers in one tick schedule a single recheck', async () => {
      const { lobby, manager } = setup({ dev1: 5, dev2: 5 });
      const check = vi.spyOn(manager, 'checkCompletion');
      lobby.players = lobby.players.filter(p => p.id !== 'qa');
      manager.handlePlayerLeft({ lobbyId: 'LOBBY1', playerId: 'qa' });
      manager.handlePlayerDisconnected({ lobbyId: 'LOBBY1', playerId: 'qa' });
      manager.handlePlayerLeft({ lobbyId: 'LOBBY1', playerId: 'qa' });
      await Promise.resolve();
      expect(check).toHaveBeenCalledTimes(1);
    });

    it('never reveals with zero votes', async () => {
      const { lobby, manager } = setup();
      lobby.players = lobby.players.filter(p => p.id !== 'qa');
      manager.handlePlayerLeft({ lobbyId: 'LOBBY1', playerId: 'qa' });
      await Promise.resolve();
      expect(lobby.gamePhase).toBe('battle');
      manager.cleanupLobby('LOBBY1');
    });

    it('a recheck after the round already revealed is a no-op', async () => {
      const { lobby, deps, manager } = setup({ dev1: 5, dev2: 5 });
      lobby.players = lobby.players.filter(p => p.id !== 'qa');
      manager.handlePlayerLeft({ lobbyId: 'LOBBY1', playerId: 'qa' });
      manager.revealRound('LOBBY1', 'host_force');
      const wire = deps.emitToLobby.mock.calls.length;
      await Promise.resolve();
      expect(deps.emitToLobby.mock.calls.length).toBe(wire);
    });

    it('no round state means no recheck', async () => {
      const lobby = makeLobby({ dev1: 5, dev2: 5, phase: 'battle' });
      lobby.players = lobby.players.filter(p => p.id !== 'qa');
      const { manager } = makeDeps(lobby);
      manager.handlePlayerLeft({ lobbyId: 'LOBBY1', playerId: 'qa' });
      await Promise.resolve();
      expect(lobby.gamePhase).toBe('battle');
    });
  });

  describe('join during voting (D-15)', () => {
    it('a player added mid-battle counts as a voter: completion waits for their vote', () => {
      const { lobby, manager } = setup({ dev1: 5, dev2: 5, qa: 5 });
      lobby.players.push(newPlayer('late', 'developers'));
      expect(manager.checkCompletion(lobby)).toBeNull();
      expect(manager.castVote('late', 5)).toBe(lobby);
      expect(lobby.gamePhase).toBe('discussion');
    });

    it('a mid-battle join never moves the phase', async () => {
      const { lobby, manager } = setup({ dev1: 5 });
      lobby.players.push(newPlayer('late', 'developers'));
      await Promise.resolve();
      expect(lobby.gamePhase).toBe('battle');
      manager.cleanupLobby('LOBBY1');
    });
  });
});

describe('EstimationManager.resetVotes', () => {
  it('clears every player vote and tolerates an unknown lobby', () => {
    const lobby = {
      id: 'L',
      players: [
        { id: 'a', team: 'developers', hasSubmittedScore: true, currentScore: 5 },
        { id: 'b', team: 'qa', hasSubmittedScore: true, currentScore: '?' },
      ],
    } as unknown as Lobby;
    const { manager } = makeDeps(lobby);
    manager.resetVotes('L');
    for (const p of lobby.players) {
      expect(p.hasSubmittedScore).toBe(false);
      expect(p.currentScore).toBeUndefined();
    }
    const { manager: none } = makeDeps(null);
    expect(() => none.resetVotes('X')).not.toThrow();
  });
});

describe('computeDiscussionAgreement', () => {
  it('both teams agree on 5', () => {
    const r = computeDiscussionAgreement(makeLobby({ dev1: 5, dev2: 5, qa: 5 }));
    expect(r.teamsAgree).toBe(true);
    // Phase 63 D-01: the agreed score is the sum of the team values (5 + 5).
    expect(r.agreedScore).toBe(10);
  });

  // Phase 63 D-04: each team agreeing internally is enough, even on different numbers.
  it('teams that agree on different numbers still agree (Dev 5/5 + QA 3 = 8)', () => {
    const r = computeDiscussionAgreement(makeLobby({ dev1: 5, dev2: 5, qa: 3 }));
    expect(r.teamsAgree).toBe(true);
    expect(r.agreedScore).toBe(8);
    expect(r.teamStatuses.developers).toMatchObject({ status: 'agreed', value: 5 });
    expect(r.teamStatuses.qa).toMatchObject({ status: 'agreed', value: 3 });
  });

  // Phase 63 D-05: a split team blocks agreement.
  it('a split team blocks agreement', () => {
    const r = computeDiscussionAgreement(makeLobby({ dev1: 5, dev2: 8, qa: 3 }));
    expect(r.teamsAgree).toBe(false);
    expect(r.agreedScore).toBeUndefined();
  });

  // Phase 63 D-12: a present team that did not vote never blocks.
  it('a skipped team (members, no votes) does not block agreement', () => {
    const r = computeDiscussionAgreement(makeLobby({ dev1: 5, dev2: 5 }));
    expect(r.teamsAgree).toBe(true);
    expect(r.agreedScore).toBe(5);
    expect(r.teamStatuses.qa.status).toBe('skipped');
  });

  it('only devs exist and agree', () => {
    const lobby = makeLobby({ dev1: 8, dev2: 8 });
    lobby.teams.qa = [];
    lobby.players = lobby.players.filter(p => p.id !== 'qa');
    const r = computeDiscussionAgreement(lobby);
    expect(r.teamsAgree).toBe(true);
    expect(r.agreedScore).toBe(8);
  });

  it('a team that only voted "?" does not agree', () => {
    const r = computeDiscussionAgreement(makeLobby({ dev1: '?', dev2: '?', qa: 5 }));
    expect(r.teamsAgree).toBe(false);
  });

  it('no teams means no agreement', () => {
    const lobby = makeLobby({ dev1: 5, dev2: 5, qa: 5 });
    // Phase 63 D-15: presence now comes from players[].team, so remove the players too.
    lobby.teams.developers = [];
    lobby.teams.qa = [];
    lobby.players = lobby.players.filter(p => p.team !== 'developers' && p.team !== 'qa');
    expect(computeDiscussionAgreement(lobby).teamsAgree).toBe(false);
  });

  it('has no side effects on the lobby', () => {
    const lobby = makeLobby({ dev1: 5, dev2: 5, qa: 5 });
    lobby.consensusCountdown = { isActive: true, remainingSeconds: 3, startedAt: 1 };
    computeDiscussionAgreement(lobby);
    expect(lobby.consensusCountdown).toEqual({ isActive: true, remainingSeconds: 3, startedAt: 1 });
  });
});

describe('EstimationManager.closeTicket', () => {
  function discussionLobby(opts: LobbyOpts = { dev1: 5, dev2: 5, qa: 5 }, tickets = 2): Lobby {
    const lobby = makeLobby({ ...opts, phase: 'discussion' });
    lobby.tickets = Array.from({ length: tickets }, (_, i) => ({ id: `t${i + 1}`, title: `T${i + 1}`, description: '' }));
    lobby.currentTicket = lobby.tickets[0];
    lobby.boss = { id: 'b', name: 'B', maxHealth: 10, currentHealth: 10, phase: 1, maxPhases: tickets, sprite: 's', defeated: false };
    return lobby;
  }

  it('closes on agreement: completed ticket, one discussion_ended, seam, next_level, phase_changed after', () => {
    const lobby = discussionLobby();
    const { deps, emitSpy, manager } = makeDeps(lobby);

    expect(manager.closeTicket('LOBBY1')).toBe(true);

    expect(lobby.completedTickets).toHaveLength(1);
    expect(lobby.completedTickets[0]).toMatchObject({
      // Phase 63 D-01: storyPoints is the sum of the team values (5 + 5).
      id: 't1', title: 'T1', description: '', storyPoints: 10,
      teamBreakdown: {
        developers: { participated: true, present: true, consensusScore: 5 },
        qa: { participated: true, present: true, consensusScore: 5 },
      },
    });
    expect(typeof lobby.completedTickets[0].completedAt).toBe('string');
    const ended = emitSpy.mock.calls.filter(c => c[0] === 'estimation:discussion_ended');
    expect(ended).toHaveLength(1);
    expect(ended[0][1]).toEqual({ lobbyId: 'LOBBY1', reason: 'consensus', finalEstimate: 10 });
    expect(deps.battle.onTicketClosed).toHaveBeenCalledTimes(1);
    expect(deps.battle.onTicketClosed).toHaveBeenCalledWith(lobby, { hasNext: true });
    expect(lobby.gamePhase).toBe('next_level');
    expect(lobby.currentTicket?.id).toBe('t2');
    const changed = emitSpy.mock.calls.filter(c => c[0] === 'session:phase_changed');
    expect(changed).toHaveLength(1);
    expect(changed[0][1]).toMatchObject({ lobbyId: 'LOBBY1', oldPhase: 'discussion', newPhase: 'next_level', completedTickets: lobby.completedTickets });
    const order = (name: string) => emitSpy.mock.invocationCallOrder[emitSpy.mock.calls.findIndex(c => c[0] === name)];
    expect(order('estimation:discussion_ended')).toBeLessThan(order('session:phase_changed'));
  });

  describe('beaten boss (Phase 59)', () => {
    it.each([
      ['names the next boss when a ticket remains', 2, 'next.png'],
      ['names none after the last ticket', 1, undefined],
    ])('%s', (_name, tickets, expected) => {
      const lobby = discussionLobby(undefined, tickets);
      const { deps, emitSpy, manager } = makeDeps(lobby);
      vi.mocked(deps.battle.onTicketClosed).mockImplementation((l) => {
        l.boss = { ...l.boss!, sprite: 'next.png' };
      });

      expect(manager.closeTicket('LOBBY1')).toBe(true);

      const changed = emitSpy.mock.calls.find(c => c[0] === 'session:phase_changed')!;
      expect((changed[1] as { nextBossSprite?: string }).nextBossSprite).toBe(expected);
    });

    it('records the boss that was fought, though the next one is already in place', () => {
      const lobby = discussionLobby();
      const { deps, manager } = makeDeps(lobby);
      deps.battle.onTicketClosed.mockImplementation(() => {
        lobby.boss = { ...lobby.boss!, sprite: 'next.png' };
      });
      expect(manager.closeTicket('LOBBY1')).toBe(true);
      expect(lobby.boss?.sprite).toBe('next.png');
      expect(lobby.completedTickets[0].bossSprite).toBe('s');
    });

    it('leaves the key off a Simple ticket', () => {
      const lobby = discussionLobby();
      lobby.gameMode = 'simple';
      lobby.boss = undefined;
      const { manager } = makeDeps(lobby);
      expect(manager.closeTicket('LOBBY1')).toBe(true);
      expect('bossSprite' in lobby.completedTickets[0]).toBe(false);
    });
  });

  it('host finalize on a split vote uses the pick and reason host_finalized', () => {
    const lobby = discussionLobby({ dev1: 5, dev2: 8, qa: 5 });
    const { emitSpy, manager } = makeDeps(lobby);
    // Phase 63 D-01/D-07: the split Developers team is picked per team and summed with QA.
    expect(manager.closeTicket('LOBBY1', { developers: 8 })).toBe(true);
    expect(lobby.completedTickets[0].storyPoints).toBe(13);
    expect(lobby.completedTickets[0].teamBreakdown.developers.consensusScore).toBe(8);
    const ended = emitSpy.mock.calls.find(c => c[0] === 'estimation:discussion_ended');
    expect(ended?.[1]).toEqual({ lobbyId: 'LOBBY1', reason: 'host_finalized', finalEstimate: 13 });
  });

  describe('teamBreakdown (Phase 63 D-07/D-12/D-15)', () => {
    // Phase 63 D-07: supersedes "undefined for a split team"; the host's pick is recorded.
    it('records the host pick for a split team and keeps the team that agreed', () => {
      const lobby = discussionLobby({ dev1: 3, dev2: 5, qa: 3 });
      const { manager } = makeDeps(lobby);
      expect(manager.closeTicket('LOBBY1', { developers: 5 })).toBe(true);
      expect(lobby.completedTickets[0].storyPoints).toBe(8);
      expect(lobby.completedTickets[0].teamBreakdown).toEqual({
        developers: { participated: true, present: true, consensusScore: 5 },
        qa: { participated: true, present: true, consensusScore: 3 },
      });
    });

    // Phase 63 D-15: an absent team is recorded present:false.
    it('records the agreed number for a unanimous team and an absent team as not present', () => {
      const lobby = discussionLobby({ dev1: 8, dev2: 8 });
      lobby.teams.qa = [];
      lobby.players = lobby.players.filter(p => p.team !== 'qa');
      const { manager } = makeDeps(lobby);
      expect(manager.closeTicket('LOBBY1')).toBe(true);
      expect(lobby.completedTickets[0].storyPoints).toBe(8);
      expect(lobby.completedTickets[0].teamBreakdown).toEqual({
        developers: { participated: true, present: true, consensusScore: 8 },
        qa: { participated: false, present: false, consensusScore: undefined },
      });
    });

    // Phase 63 D-12: present but silent team adds 0 and never blocks.
    it('a present team that did not vote is skipped: participated false, present true', () => {
      const lobby = discussionLobby({ dev1: 5, dev2: 5 });
      const { manager } = makeDeps(lobby);
      expect(manager.closeTicket('LOBBY1')).toBe(true);
      expect(lobby.completedTickets[0].storyPoints).toBe(5);
      expect(lobby.completedTickets[0].teamBreakdown).toEqual({
        developers: { participated: true, present: true, consensusScore: 5 },
        qa: { participated: false, present: true, consensusScore: undefined },
      });
    });

    // Phase 63 D-09: all-"?" teams take deck picks and now participate.
    it('all question marks with deck picks: both teams participate with those scores', () => {
      const lobby = discussionLobby({ dev1: '?', dev2: '?', qa: '?' });
      const { manager } = makeDeps(lobby);
      expect(manager.closeTicket('LOBBY1', { developers: 3, qa: 5 })).toBe(true);
      expect(lobby.completedTickets[0].storyPoints).toBe(8);
      expect(lobby.completedTickets[0].teamBreakdown).toEqual({
        developers: { participated: true, present: true, consensusScore: 3 },
        qa: { participated: true, present: true, consensusScore: 5 },
      });
    });
  });

  it('closes with the summed value when teams agree on different numbers (D-01)', () => {
    const lobby = discussionLobby({ dev1: 5, dev2: 5, qa: 8 });
    const { manager } = makeDeps(lobby);
    expect(manager.closeTicket('LOBBY1')).toBe(true);
    expect(lobby.completedTickets[0].storyPoints).toBe(13);
  });

  it('closing the last ticket goes to victory with hasNext false', () => {
    const lobby = discussionLobby(undefined, 1);
    const { deps, manager } = makeDeps(lobby);
    expect(manager.closeTicket('LOBBY1')).toBe(true);
    expect(lobby.gamePhase).toBe('victory');
    expect(deps.battle.onTicketClosed).toHaveBeenCalledWith(lobby, { hasNext: false });
  });

  it('a split team with no pick returns false and changes nothing', () => {
    const lobby = discussionLobby({ dev1: 5, dev2: 8, qa: 5 });
    const { deps, emitSpy, manager } = makeDeps(lobby);
    expect(manager.closeTicket('LOBBY1')).toBe(false);
    expect(manager.closeTicket('LOBBY1', {})).toBe(false);
    expect(lobby.gamePhase).toBe('discussion');
    expect(lobby.completedTickets).toHaveLength(0);
    expect(emitSpy).not.toHaveBeenCalled();
    expect(deps.battle.onTicketClosed).not.toHaveBeenCalled();
  });

  it('keeps the no-boss early return', () => {
    const lobby = discussionLobby();
    lobby.boss = undefined;
    const { emitSpy, manager } = makeDeps(lobby);
    expect(manager.closeTicket('LOBBY1')).toBe(false);
    expect(lobby.gamePhase).toBe('discussion');
    expect(lobby.completedTickets).toHaveLength(0);
    expect(emitSpy).not.toHaveBeenCalled();
  });

  it('does not close outside discussion (no double close)', () => {
    const lobby = discussionLobby();
    const { emitSpy, manager } = makeDeps(lobby);
    expect(manager.closeTicket('LOBBY1')).toBe(true);
    expect(manager.closeTicket('LOBBY1')).toBe(false);
    expect(emitSpy.mock.calls.filter(c => c[0] === 'estimation:discussion_ended')).toHaveLength(1);
  });

  it('still closes and emits phase_changed when a discussion_ended listener throws', () => {
    const lobby = discussionLobby();
    const { emitSpy, manager } = makeDeps(lobby);
    emitSpy.mockImplementation((event: string) => {
      if (event === 'estimation:discussion_ended') throw new Error('listener boom');
      return true;
    });
    expect(manager.closeTicket('LOBBY1')).toBe(true);
    expect(lobby.gamePhase).toBe('next_level');
    expect(emitSpy.mock.calls.some(c => c[0] === 'session:phase_changed')).toBe(true);
  });
});

describe('EstimationManager.beginRound battle seam', () => {
  afterEach(() => vi.useRealTimers());

  it('calls onRoundBegin last, after votes reset, clocks set and the timeout armed', () => {
    vi.useFakeTimers();
    const lobby = makeLobby({ dev1: 5, phase: 'battle', votingStartedAt: null });
    const seen: Record<string, unknown> = {};
    const { deps, manager } = makeDeps(lobby);
    deps.battle.onRoundBegin.mockImplementation((l: Lobby, idx: number) => {
      seen.idx = idx;
      seen.vote = l.players.find(p => p.id === 'dev1')?.hasSubmittedScore;
      seen.votingStartedAt = l.votingStartedAt;
      seen.vi = vi.getTimerCount();
    });
    expect(manager.beginRound('LOBBY1', 1)).toBe(true);
    expect(deps.battle.onRoundBegin).toHaveBeenCalledTimes(1);
    expect(deps.battle.onRoundBegin).toHaveBeenCalledWith(lobby, 1);
    expect(seen.vote).toBe(false);
    expect(seen.votingStartedAt).toBeDefined();
    expect(seen.vi).toBe(1);
    manager.cleanupLobby('LOBBY1');
  });
});

describe('EstimationManager discussion flow (53-10)', () => {
  afterEach(() => vi.useRealTimers());

  function discussion(opts: LobbyOpts = { dev1: 5, dev2: 5, qa: 5 }, extra: { autoAdvance?: boolean } = {}): Lobby {
    const lobby = makeLobby({ ...opts, phase: 'discussion' });
    lobby.tickets = [
      { id: 't1', title: 'T1', description: '' },
      { id: 't2', title: 'T2', description: '' },
    ];
    lobby.currentTicket = lobby.tickets[0];
    lobby.boss = { id: 'b', name: 'B', maxHealth: 10, currentHealth: 10, phase: 1, maxPhases: 2, sprite: 's', defeated: false };
    lobby.estimationSettings = { autoAdvance: extra.autoAdvance ?? false } as Lobby['estimationSettings'];
    return lobby;
  }

  describe('updateDiscussionVote', () => {
    it('accepts a roster voter with a new valid score', () => {
      const lobby = makeLobby({ dev1: 5, dev2: 5, qa: 5, phase: 'battle' });
      const { manager } = makeDeps(lobby);
      manager.revealRound('LOBBY1', 'all_voted');
      const r = manager.updateDiscussionVote('dev1', 8);
      expect(r).toEqual({ ok: true, lobby });
      expect(lobby.players.find(p => p.id === 'dev1')?.currentScore).toBe(8);
    });

    it('rejects by named reason', () => {
      const lobby = discussion();
      const { manager } = makeDeps(lobby);
      expect(manager.updateDiscussionVote('spec', 5)).toEqual({ ok: false, reason: 'spectator' });
      expect(manager.updateDiscussionVote('dev1', 7)).toEqual({ ok: false, reason: 'invalid_score' });
      expect(manager.updateDiscussionVote('dev1', 5)).toEqual({ ok: false, reason: 'unchanged' });
      lobby.gamePhase = 'battle';
      expect(manager.updateDiscussionVote('dev1', 8)).toEqual({ ok: false, reason: 'not_in_discussion' });
    });

    it('D-16: a post-reveal joiner cannot vote and does not affect agreement', () => {
      const lobby = makeLobby({ dev1: undefined, dev2: undefined, qa: 5, phase: 'battle' });
      lobby.players = lobby.players.filter(p => p.id === 'qa' || p.id === 'spec');
      lobby.teams.developers = [];
      const { manager } = makeDeps(lobby);
      manager.revealRound('LOBBY1', 'all_voted');

      const joiner = { id: 'late', name: 'late', team: 'developers', avatar: 'warrior', level: 1, hasSubmittedScore: false } as unknown as Lobby['players'][number];
      lobby.players.push(joiner);
      lobby.teams.developers.push(joiner);

      expect(manager.updateDiscussionVote('late', 8)).toEqual({ ok: false, reason: 'joined_mid_ticket' });
      const agreement = manager.evaluateDiscussion('LOBBY1');
      expect(agreement?.teamsAgree).toBe(true);
      expect(agreement?.agreedScore).toBe(5);
    });
  });

  it('closeTicket ignores a post-reveal joiner (D-16)', () => {
    const lobby = makeLobby({ dev1: undefined, dev2: undefined, qa: 5, phase: 'battle' });
    lobby.players = lobby.players.filter(p => p.id === 'qa' || p.id === 'spec');
    lobby.teams.developers = [];
    lobby.tickets = [{ id: 't1', title: 'T1', description: '' }, { id: 't2', title: 'T2', description: '' }];
    lobby.boss = { id: 'b', name: 'B', maxHealth: 10, currentHealth: 10, phase: 1, maxPhases: 2, sprite: 's', defeated: false };
    const { manager } = makeDeps(lobby);
    manager.revealRound('LOBBY1', 'all_voted');
    const joiner = { id: 'late', name: 'late', team: 'developers', avatar: 'warrior', level: 1, hasSubmittedScore: true, currentScore: 13 } as unknown as Lobby['players'][number];
    lobby.players.push(joiner);
    lobby.teams.developers.push(joiner);
    expect(manager.closeTicket('LOBBY1')).toBe(true);
    expect(lobby.completedTickets[0].storyPoints).toBe(5);
  });

  describe('consensus countdown', () => {
    it('starts with autoAdvance, closes after countdownSeconds', () => {
      vi.useFakeTimers();
      const lobby = discussion(undefined, { autoAdvance: true });
      const { deps, manager } = makeDeps(lobby);
      manager.evaluateDiscussion('LOBBY1');
      expect(lobby.consensusCountdown).toMatchObject({ isActive: true, remainingSeconds: 5 });
      vi.advanceTimersByTime(5_000 + 100);
      expect(lobby.gamePhase).toBe('next_level');
      expect(lobby.completedTickets).toHaveLength(1);
      expect(deps.battle.onTicketClosed).toHaveBeenCalledTimes(1);
      expect(vi.getTimerCount()).toBe(0);
    });

    it('honors consensusSettings.countdownSeconds', () => {
      vi.useFakeTimers();
      const lobby = discussion(undefined, { autoAdvance: true });
      lobby.consensusSettings = { countdownSeconds: 2 } as Lobby['consensusSettings'];
      const { manager } = makeDeps(lobby);
      manager.evaluateDiscussion('LOBBY1');
      expect(lobby.consensusCountdown?.remainingSeconds).toBe(2);
      vi.advanceTimersByTime(2_100);
      expect(lobby.gamePhase).toBe('next_level');
    });

    it('autoAdvance off starts no countdown (D-20 gate)', () => {
      vi.useFakeTimers();
      const lobby = discussion();
      const { manager } = makeDeps(lobby);
      const r = manager.evaluateDiscussion('LOBBY1');
      expect(r?.teamsAgree).toBe(true);
      expect(lobby.consensusCountdown).toBeUndefined();
      expect(vi.getTimerCount()).toBe(0);
    });

    it('losing consensus clears the countdown without closing', () => {
      vi.useFakeTimers();
      const lobby = discussion(undefined, { autoAdvance: true });
      const { manager } = makeDeps(lobby);
      manager.evaluateDiscussion('LOBBY1');
      expect(manager.updateDiscussionVote('dev1', 8).ok).toBe(true);
      manager.evaluateDiscussion('LOBBY1');
      expect(lobby.consensusCountdown).toBeUndefined();
      vi.advanceTimersByTime(10_000);
      expect(lobby.gamePhase).toBe('discussion');
      expect(lobby.completedTickets).toHaveLength(0);
    });

    // Phase 63 D-04: per-team agreement starts the countdown even on different numbers.
    it('starts on per-team agreement (Dev 5/5 + QA 3) and closes with the sum', () => {
      vi.useFakeTimers();
      const lobby = discussion({ dev1: 5, dev2: 5, qa: 3 }, { autoAdvance: true });
      const { manager } = makeDeps(lobby);
      manager.evaluateDiscussion('LOBBY1');
      expect(lobby.consensusCountdown?.isActive).toBe(true);
      vi.advanceTimersByTime(5_100);
      expect(lobby.gamePhase).toBe('next_level');
      expect(lobby.completedTickets[0].storyPoints).toBe(8);
    });

    // Phase 63 D-05: a team splitting clears an active countdown.
    it('a team splitting clears an active countdown and nothing closes', () => {
      vi.useFakeTimers();
      const lobby = discussion({ dev1: 5, dev2: 5, qa: 3 }, { autoAdvance: true });
      const { manager } = makeDeps(lobby);
      manager.evaluateDiscussion('LOBBY1');
      expect(lobby.consensusCountdown?.isActive).toBe(true);
      expect(manager.updateDiscussionVote('dev2', 8).ok).toBe(true);
      manager.evaluateDiscussion('LOBBY1');
      expect(lobby.consensusCountdown).toBeUndefined();
      vi.advanceTimersByTime(10_000);
      expect(lobby.gamePhase).toBe('discussion');
      expect(lobby.completedTickets).toHaveLength(0);
    });

    // Phase 63 D-05: a split team starts nothing until it settles.
    it('a split team starts no countdown until it settles', () => {
      vi.useFakeTimers();
      const lobby = discussion({ dev1: 5, dev2: 8, qa: 3 }, { autoAdvance: true });
      const { manager } = makeDeps(lobby);
      manager.evaluateDiscussion('LOBBY1');
      expect(lobby.consensusCountdown).toBeUndefined();
      expect(manager.updateDiscussionVote('dev2', 5).ok).toBe(true);
      manager.evaluateDiscussion('LOBBY1');
      expect(lobby.consensusCountdown?.isActive).toBe(true);
    });

    // Phase 63 D-04: with autoAdvance off, agreement is reported but no timer runs.
    it('autoAdvance off with per-team agreement: teamsAgree true, no countdown, no timers', () => {
      vi.useFakeTimers();
      const lobby = discussion({ dev1: 5, dev2: 5, qa: 3 });
      const { manager } = makeDeps(lobby);
      expect(manager.evaluateDiscussion('LOBBY1')?.teamsAgree).toBe(true);
      expect(lobby.consensusCountdown).toBeUndefined();
      expect(vi.getTimerCount()).toBe(0);
    });

    it('beginRound of the next ticket and cleanupLobby stop the interval', () => {
      vi.useFakeTimers();
      const lobby = discussion(undefined, { autoAdvance: true });
      const { manager } = makeDeps(lobby);
      manager.evaluateDiscussion('LOBBY1');
      lobby.gamePhase = 'battle';
      manager.beginRound('LOBBY1', 1);
      expect(lobby.consensusCountdown).toBeUndefined();
      manager.cleanupLobby('LOBBY1');
      expect(vi.getTimerCount()).toBe(0);

      const lobby2 = discussion(undefined, { autoAdvance: true });
      const h = makeDeps(lobby2);
      h.manager.evaluateDiscussion('LOBBY1');
      expect(vi.getTimerCount()).toBe(1);
      h.manager.cleanupLobby('LOBBY1');
      expect(vi.getTimerCount()).toBe(0);
      expect(lobby2.consensusCountdown).toBeUndefined();
    });

    it('handlePhaseChanged away from discussion clears the countdown', () => {
      vi.useFakeTimers();
      const lobby = discussion(undefined, { autoAdvance: true });
      const { manager } = makeDeps(lobby);
      manager.evaluateDiscussion('LOBBY1');
      manager.handlePhaseChanged({ lobbyId: 'LOBBY1', newPhase: 'next_level' });
      expect(vi.getTimerCount()).toBe(0);
      expect(lobby.consensusCountdown).toBeUndefined();
    });
  });

  describe('advanceNow', () => {
    it('false without agreement, nothing closed', () => {
      const lobby = discussion({ dev1: 5, dev2: 8, qa: 5 });
      const { manager } = makeDeps(lobby);
      expect(manager.advanceNow('LOBBY1')).toBe(false);
      expect(lobby.gamePhase).toBe('discussion');
      expect(lobby.completedTickets).toHaveLength(0);
    });

    function expectNothingClosed(lobby: Lobby, emitSpy: { mock: { calls: unknown[][] } }) {
      expect(lobby.gamePhase).toBe('discussion');
      expect(lobby.completedTickets).toHaveLength(0);
      expect(lobby.currentTicket?.id).toBe('t1');
      expect(emitSpy.mock.calls.filter(c => c[0] === 'estimation:discussion_ended')).toHaveLength(0);
    }

    it('Advance Now rejects a split developers vote (3 / 5), no qa', () => {
      const lobby = discussion({ dev1: 3, dev2: 5 });
      lobby.teams.qa = [];
      lobby.players = lobby.players.filter(p => p.team !== 'qa');
      const { emitSpy, manager } = makeDeps(lobby);
      expect(manager.advanceNow('LOBBY1')).toBe(false);
      expectNothingClosed(lobby, emitSpy);
    });

    // Phase 63 D-04: each team agreeing on its own number is enough; the ticket is the sum.
    it('Advance Now closes when each team agrees on its own number (D-04)', () => {
      const lobby = discussion({ dev1: 5, dev2: 5, qa: 3 });
      const { manager } = makeDeps(lobby);
      expect(manager.advanceNow('LOBBY1')).toBe(true);
      expect(lobby.completedTickets[0].storyPoints).toBe(8);
    });

    // Phase 63 D-05: one team agreeing while the other is split is not agreement.
    it('Advance Now rejects partial agreement (Dev split, QA agreed)', () => {
      const lobby = discussion({ dev1: 3, dev2: 5, qa: 3 });
      const { emitSpy, manager } = makeDeps(lobby);
      expect(manager.advanceNow('LOBBY1')).toBe(false);
      expectNothingClosed(lobby, emitSpy);
    });

    it('Advance Now rejects an all-question-mark vote', () => {
      const lobby = discussion({ dev1: '?', dev2: '?' });
      lobby.teams.qa = [];
      lobby.players = lobby.players.filter(p => p.team !== 'qa');
      const { emitSpy, manager } = makeDeps(lobby);
      expect(manager.advanceNow('LOBBY1')).toBe(false);
      expectNothingClosed(lobby, emitSpy);
    });

    it('Advance Now closes when developers agree and qa is absent', () => {
      const lobby = discussion({ dev1: 5, dev2: 5 });
      lobby.teams.qa = [];
      lobby.players = lobby.players.filter(p => p.team !== 'qa');
      const { manager } = makeDeps(lobby);
      expect(manager.advanceNow('LOBBY1')).toBe(true);
      expect(lobby.completedTickets[0].storyPoints).toBe(5);
    });

    it('true with agreement: countdown cleared, closed with agreedScore', () => {
      vi.useFakeTimers();
      const lobby = discussion(undefined, { autoAdvance: true });
      const { manager } = makeDeps(lobby);
      manager.evaluateDiscussion('LOBBY1');
      expect(manager.advanceNow('LOBBY1')).toBe(true);
      // Phase 63 D-01: 5 + 5.
      expect(lobby.completedTickets[0].storyPoints).toBe(10);
      expect(lobby.gamePhase).toBe('next_level');
      expect(vi.getTimerCount()).toBe(0);
    });
  });

  describe('hostFinalize', () => {
    // Phase 63 D-07/D-08/D-09: picks are per team.
    it('not_in_discussion, not_host, pick_required, invalid_estimate, team_locked, not_on_deck', () => {
      const lobby = discussion({ dev1: 5, dev2: 8, qa: 5 });
      const { manager } = makeDeps(lobby);
      expect(manager.hostFinalize('LOBBY1', 'dev1', {})).toEqual({ ok: false, reason: 'not_host' });
      expect(manager.hostFinalize('LOBBY1', 'qa', {})).toEqual({ ok: false, reason: 'pick_required' });
      expect(manager.hostFinalize('LOBBY1', 'qa', { developers: 3 })).toEqual({ ok: false, reason: 'invalid_estimate' });
      expect(manager.hostFinalize('LOBBY1', 'qa', { developers: 8, qa: 3 })).toEqual({ ok: false, reason: 'team_locked' });
      const q = discussion({ dev1: '?', dev2: '?', qa: '?' });
      const h = makeDeps(q);
      expect(h.manager.hostFinalize('LOBBY1', 'qa', { developers: 7, qa: 3 })).toEqual({ ok: false, reason: 'not_on_deck' });
      expect(h.manager.hostFinalize('LOBBY1', 'qa', { developers: 3 })).toEqual({ ok: false, reason: 'pick_required' });
      q.gamePhase = 'battle';
      expect(h.manager.hostFinalize('LOBBY1', 'qa', { developers: 3, qa: 5 })).toEqual({ ok: false, reason: 'not_in_discussion' });
    });

    it('tolerates an equal pick for an agreed team (stale-UI race) and sums', () => {
      const lobby = discussion({ dev1: 5, dev2: 8, qa: 5 });
      const { manager } = makeDeps(lobby);
      expect(manager.hostFinalize('LOBBY1', 'qa', { developers: 8, qa: 5 })).toEqual({ ok: true });
      expect(lobby.completedTickets[0].storyPoints).toBe(13);
    });

    it('closes with a voted number and reason host_finalized', () => {
      const lobby = discussion({ dev1: 5, dev2: 8, qa: 5 });
      const { emitSpy, manager } = makeDeps(lobby);
      expect(manager.hostFinalize('LOBBY1', 'qa', { developers: 8 })).toEqual({ ok: true });
      // Phase 63 D-01: Dev pick 8 + QA agreed 5.
      expect(lobby.completedTickets[0].storyPoints).toBe(13);
      expect(emitSpy.mock.calls.find(c => c[0] === 'estimation:discussion_ended')?.[1])
        .toMatchObject({ reason: 'host_finalized', finalEstimate: 13 });
    });

    it('all question marks with spectator host finalizes from the deck', () => {
      const lobby = discussion({ dev1: '?', dev2: '?', qa: '?', hostId: 'spec' });
      const { emitSpy, manager } = makeDeps(lobby);
      expect(manager.hostFinalize('LOBBY1', 'spec', { developers: 3, qa: 5 })).toEqual({ ok: true });
      expect(lobby.completedTickets[0].storyPoints).toBe(8);
      expect(lobby.gamePhase).toBe('next_level');
      expect(emitSpy.mock.calls.find(c => c[0] === 'estimation:discussion_ended')?.[1])
        .toMatchObject({ reason: 'host_finalized', finalEstimate: 8 });
    });

    // Phase 63 D-12: a skipped team takes no pick and never blocks.
    it('a skipped team is locked out and does not block', () => {
      const lobby = discussion({ dev1: 5, dev2: 5 });
      const { emitSpy, manager } = makeDeps(lobby);
      expect(manager.hostFinalize('LOBBY1', 'qa', { qa: 3 })).toEqual({ ok: false, reason: 'team_locked' });
      expect(manager.hostFinalize('LOBBY1', 'qa', {})).toEqual({ ok: true });
      expect(lobby.completedTickets[0].storyPoints).toBe(5);
      expect(emitSpy.mock.calls.find(c => c[0] === 'estimation:discussion_ended')?.[1])
        .toMatchObject({ reason: 'consensus', finalEstimate: 5 });
    });

    // D-16 replaces the per-team deck fallback (WR-04): one host-picked ticket value.
    it('no votes at all: the host picks ONE deck value for the ticket (D-16)', () => {
      const lobby = discussion({ hostId: 'spec' });
      const { emitSpy, manager } = makeDeps(lobby);
      expect(manager.hostFinalize('LOBBY1', 'spec', {})).toEqual({ ok: false, reason: 'ticket_pick_required' });
      expect(manager.hostFinalize('LOBBY1', 'spec', { storyPoints: 7 })).toEqual({ ok: false, reason: 'not_on_deck' });
      expect(manager.hostFinalize('LOBBY1', 'spec', { developers: 3 })).toEqual({ ok: false, reason: 'team_locked' });
      expect(lobby.gamePhase).toBe('discussion');
      expect(manager.hostFinalize('LOBBY1', 'spec', { storyPoints: 5 })).toEqual({ ok: true });
      expect(lobby.completedTickets[0].storyPoints).toBe(5);
      expect(lobby.completedTickets[0].teamBreakdown).toEqual({
        developers: { participated: false, present: true, consensusScore: undefined },
        qa: { participated: false, present: true, consensusScore: undefined },
      });
      const ended = emitSpy.mock.calls.filter(c => c[0] === 'estimation:discussion_ended');
      expect(ended).toHaveLength(1);
      expect(ended[0][1]).toMatchObject({ reason: 'host_finalized', finalEstimate: 5 });
    });

    it('D-16: one skipped team + one absent team takes one ticket pick', () => {
      const lobby = discussion({ hostId: 'spec' });
      lobby.players = lobby.players.filter(p => p.team !== 'qa');
      lobby.teams.qa = [];
      const { manager } = makeDeps(lobby);
      expect(manager.hostFinalize('LOBBY1', 'spec', { storyPoints: 3 })).toEqual({ ok: true });
      expect(lobby.completedTickets[0].storyPoints).toBe(3);
      expect(lobby.completedTickets[0].teamBreakdown?.developers).toMatchObject({ participated: false, present: true });
      expect(lobby.completedTickets[0].teamBreakdown?.qa).toMatchObject({ participated: false, present: false });
    });

    it('D-16: a ticket pick is refused while any team participates', () => {
      const lobby = discussion({ dev1: 3, dev2: 3, qa: 5, hostId: 'spec' });
      lobby.players.find(p => p.id === 'qa')!.currentScore = 5;
      const { manager } = makeDeps(lobby);
      const split = discussion({ dev1: 3, dev2: 3, qa: 5, hostId: 'spec' });
      const h = makeDeps(split);
      split.players.push({ id: 'qa2', name: 'qa2', team: 'qa', avatar: 'warrior', level: 1, hasSubmittedScore: true, currentScore: 8 } as unknown as Lobby['players'][number]);
      expect(h.manager.hostFinalize('LOBBY1', 'spec', { qa: 5, storyPoints: 8 })).toEqual({ ok: false, reason: 'ticket_pick_not_allowed' });
      expect(split.gamePhase).toBe('discussion');
      expect(manager.hostFinalize('LOBBY1', 'spec', { storyPoints: 8 })).toEqual({ ok: false, reason: 'ticket_pick_not_allowed' });
    });

    it('D-16: closeTicket and advanceNow refuse an all-skipped ticket without a pick', () => {
      const lobby = discussion({ hostId: 'spec' });
      const { manager } = makeDeps(lobby);
      expect(manager.closeTicket('LOBBY1')).toBe(false);
      expect(lobby.completedTickets).toHaveLength(0);
      expect(manager.advanceNow('LOBBY1')).toBe(false);
    });

    // D-16 (gap-closure re-review WR-01): with nobody left on Developers or QA the
    // discussion used to be stuck (no_teams); the host now picks one ticket value.
    it('every team absent: the host must pick one ticket value, then the ticket closes', () => {
      const lobby = discussion({ hostId: 'spec' });
      lobby.players = lobby.players.filter(p => p.team === 'spectators');
      lobby.teams.developers = [];
      lobby.teams.qa = [];
      const { manager } = makeDeps(lobby);
      expect(manager.hostFinalize('LOBBY1', 'spec', {})).toEqual({ ok: false, reason: 'ticket_pick_required' });
      expect(manager.hostFinalize('LOBBY1', 'spec', { developers: 5 })).toEqual({ ok: false, reason: 'team_locked' });
      expect(lobby.gamePhase).toBe('discussion');
      expect(manager.hostFinalize('LOBBY1', 'spec', { storyPoints: 5 })).toEqual({ ok: true });
      expect(lobby.completedTickets[0].storyPoints).toBe(5);
      expect(lobby.completedTickets[0].teamBreakdown?.developers).toMatchObject({ participated: false, present: false });
      expect(lobby.completedTickets[0].teamBreakdown?.qa).toMatchObject({ participated: false, present: false });
    });

    it('every voter moves to Spectators after the reveal: the host can still close with one pick', () => {
      const lobby = makeLobby({ dev1: 5, dev2: 5, qa: 8, phase: 'battle', hostId: 'spec' });
      lobby.boss = { id: 'b', name: 'B', maxHealth: 10, currentHealth: 10, phase: 1, maxPhases: 2, sprite: 's', defeated: false } as Lobby['boss'];
      const { manager } = makeDeps(lobby);
      manager.revealRound('LOBBY1', 'all_voted');
      expect(lobby.gamePhase).toBe('discussion');
      for (const id of ['dev1', 'dev2', 'qa']) {
        const p = lobby.players.find(x => x.id === id)!;
        const oldTeam = p.team as 'developers' | 'qa';
        p.team = 'spectators';
        manager.handleTeamChanged({ lobbyId: 'LOBBY1', playerId: id, oldTeam, newTeam: 'spectators' });
      }
      expect(manager.hostFinalize('LOBBY1', 'spec', { storyPoints: 8 })).toEqual({ ok: true });
      expect(lobby.completedTickets[0].storyPoints).toBe(8);
      manager.cleanupLobby('LOBBY1');
    });

    // Phase 63 D-16: the reveal roster decides who counts.
    it('uses the reveal roster: a post-reveal joiner is not counted', () => {
      const lobby = makeLobby({ dev1: undefined, dev2: undefined, qa: 5, phase: 'battle' });
      lobby.players = lobby.players.filter(p => p.id === 'qa' || p.id === 'spec');
      lobby.teams.developers = [];
      lobby.tickets = [{ id: 't1', title: 'T1', description: '' }, { id: 't2', title: 'T2', description: '' }];
      lobby.boss = { id: 'b', name: 'B', maxHealth: 10, currentHealth: 10, phase: 1, maxPhases: 2, sprite: 's', defeated: false };
      const { manager } = makeDeps(lobby);
      manager.revealRound('LOBBY1', 'all_voted');
      const joiner = { id: 'late', name: 'late', team: 'developers', avatar: 'warrior', level: 1, hasSubmittedScore: true, currentScore: 13 } as unknown as Lobby['players'][number];
      lobby.players.push(joiner);
      lobby.teams.developers.push(joiner);
      expect(manager.hostFinalize('LOBBY1', 'qa', { developers: 13 })).toEqual({ ok: false, reason: 'team_locked' });
      expect(manager.hostFinalize('LOBBY1', 'qa', {})).toEqual({ ok: true });
      expect(lobby.completedTickets[0].storyPoints).toBe(5);
      expect(lobby.completedTickets[0].teamBreakdown.developers.present).toBe(false);
    });
  });
});

describe('phase 53 review fixes', () => {
  afterEach(() => vi.useRealTimers());

  function discussionLobby(opts: LobbyOpts = { dev1: 5, dev2: 5, qa: 5 }, tickets = 2): Lobby {
    const lobby = makeLobby({ ...opts, phase: 'discussion' });
    lobby.tickets = Array.from({ length: tickets }, (_, i) => ({ id: `t${i + 1}`, title: `T${i + 1}`, description: '' }));
    lobby.currentTicket = lobby.tickets[0];
    lobby.boss = { id: 'b', name: 'B', maxHealth: 10, currentHealth: 10, phase: 1, maxPhases: tickets, sprite: 's', defeated: false };
    lobby.estimationSettings = { autoAdvance: true } as Lobby['estimationSettings'];
    return lobby;
  }

  it('WR-02: hostFinalize reports failure when the ticket did not close', () => {
    const lobby = discussionLobby();
    lobby.boss = undefined; // closeTicket refuses a lobby without a boss
    const { manager } = makeDeps(lobby);
    expect(manager.hostFinalize('LOBBY1', 'qa', {})).toEqual({ ok: false, reason: 'not_in_discussion' });
    expect(lobby.completedTickets).toHaveLength(0);
    expect(lobby.gamePhase).toBe('discussion');
  });

  it('WR-01: a throwing battle seam cannot make a retry duplicate the ticket or its rewards', () => {
    const lobby = discussionLobby();
    const h = makeDeps(lobby);
    h.deps.battle.onTicketClosed.mockImplementation(() => { throw new Error('boss factory'); });

    expect(h.manager.closeTicket('LOBBY1')).toBe(true);
    expect(h.manager.closeTicket('LOBBY1')).toBe(false);
    expect(h.manager.hostFinalize('LOBBY1', 'qa', {})).toEqual({ ok: false, reason: 'not_in_discussion' });

    expect(lobby.completedTickets).toHaveLength(1);
    expect(lobby.gamePhase).toBe('next_level');
    expect(h.emitSpy.mock.calls.filter(c => c[0] === 'estimation:discussion_ended')).toHaveLength(1);
    expect(h.emitSpy.mock.calls.filter(c => c[0] === 'session:phase_changed')).toHaveLength(1);
  });

  it('CR-01: a throwing listener cannot stop the reveal from reaching clients', () => {
    const lobby = makeLobby({ dev1: 5, dev2: 5, qa: 5, phase: 'battle' });
    const h = makeDeps(lobby);
    h.deps.eventBus.on('estimation:full_consensus_reached', () => { throw new Error('listener'); });
    expect(() => h.manager.revealRound('LOBBY1', 'all_voted')).not.toThrow();
    expect(lobby.gamePhase).toBe('discussion');
    expect(h.deps.emitToLobby).toHaveBeenCalledWith('LOBBY1', 'estimation:votes_revealed', expect.anything());
    expect(h.emitSpy.mock.calls.some(c => c[0] === 'session:phase_changed')).toBe(true);
  });

  it('CR-01: a throw in the voting timeout does not escape the timer', () => {
    vi.useFakeTimers();
    const lobby = makeLobby({ dev1: 5, phase: 'battle' });
    const h = makeDeps(lobby, { now: () => Date.now() });
    vi.spyOn(h.manager, 'revealRound').mockImplementation(() => { throw new Error('boom'); });
    h.manager.beginRound('LOBBY1', 0);
    lobby.players.find(p => p.id === 'dev1')!.hasSubmittedScore = true;
    expect(() => vi.advanceTimersByTime(180_000)).not.toThrow();
    h.manager.cleanupLobby('LOBBY1');
  });

  it('CR-01: a throw in the countdown tick does not escape the interval', () => {
    vi.useFakeTimers();
    vi.setSystemTime(10_000);
    const lobby = discussionLobby();
    const h = makeDeps(lobby, { now: () => Date.now() });
    vi.spyOn(h.manager, 'closeTicket').mockImplementation(() => { throw new Error('boom'); });
    h.manager.evaluateDiscussion('LOBBY1');
    expect(() => vi.advanceTimersByTime(6_000)).not.toThrow();
    h.manager.cleanupLobby('LOBBY1');
  });

  it('CR-01: a throw in the completion recheck microtask does not escape', async () => {
    const lobby = makeLobby({ dev1: 5, dev2: 5, qa: 5, phase: 'battle' });
    const h = makeDeps(lobby, { now: () => Date.now() });
    h.manager.beginRound('LOBBY1', 0);
    for (const p of lobby.players) if (p.team !== 'spectators') { p.hasSubmittedScore = true; p.currentScore = 5; }
    vi.spyOn(h.manager, 'revealRound').mockImplementation(() => { throw new Error('boom'); });
    const uncaught = vi.fn();
    process.once('uncaughtException', uncaught);
    h.manager.scheduleCompletionRecheck('LOBBY1');
    await new Promise(resolve => setTimeout(resolve, 0));
    process.off('uncaughtException', uncaught);
    expect(uncaught).not.toHaveBeenCalled();
    h.manager.cleanupLobby('LOBBY1');
  });

  it('WR-03: a countdown that reaches 0 without a closable ticket does not stay stuck active', () => {
    vi.useFakeTimers();
    vi.setSystemTime(10_000);
    const lobby = discussionLobby();
    const { manager } = makeDeps(lobby, { now: () => Date.now() });
    manager.evaluateDiscussion('LOBBY1');
    expect(lobby.consensusCountdown?.isActive).toBe(true);

    // Agreement is lost between ticks (a voter left; nothing re-evaluates).
    lobby.players.find(p => p.id === 'dev1')!.currentScore = 8;
    vi.advanceTimersByTime(6_000);
    expect(lobby.gamePhase).toBe('discussion');
    expect(lobby.consensusCountdown).toBeUndefined();

    // Agreement returns: the countdown can restart.
    lobby.players.find(p => p.id === 'dev1')!.currentScore = 5;
    manager.evaluateDiscussion('LOBBY1');
    expect(lobby.consensusCountdown?.isActive).toBe(true);
    manager.cleanupLobby('LOBBY1');
  });
});

describe('D-17: auto-advance waits for the team attack (gap closure)', () => {
  afterEach(() => vi.useRealTimers());

  function discussionD17(opts: LobbyOpts = { dev1: 5, dev2: 5, qa: 5 }, autoAdvance = true): Lobby {
    const lobby = makeLobby({ ...opts, phase: 'discussion' });
    lobby.tickets = [
      { id: 't1', title: 'T1', description: '' },
      { id: 't2', title: 'T2', description: '' },
    ];
    lobby.currentTicket = lobby.tickets[0];
    lobby.boss = { id: 'b', name: 'B', maxHealth: 10, currentHealth: 10, phase: 1, maxPhases: 2, sprite: 's', defeated: false };
    lobby.estimationSettings = { autoAdvance } as Lobby['estimationSettings'];
    return lobby;
  }

  const discussionEnded = (spy: { mock: { calls: unknown[][] } }) =>
    spy.mock.calls.filter(c => c[0] === 'estimation:discussion_ended');

  it('a pending team attack holds the countdown; battle_complete releases it', () => {
    vi.useFakeTimers();
    const lobby = discussionD17();
    const { manager, emitSpy } = makeDeps(lobby, { now: () => Date.now() });
    manager.handleTeamAttackStarted({ lobbyId: 'LOBBY1' });
    expect(manager.evaluateDiscussion('LOBBY1')?.teamsAgree).toBe(true);
    expect(lobby.consensusCountdown).toBeUndefined();
    vi.advanceTimersByTime(15_000);
    expect(discussionEnded(emitSpy)).toHaveLength(0);
    expect(lobby.gamePhase).toBe('discussion');

    manager.handleTeamAttackResolved({ lobbyId: 'LOBBY1' });
    expect(lobby.consensusCountdown?.isActive).toBe(true);
    vi.advanceTimersByTime(5_200);
    expect(lobby.completedTickets).toHaveLength(1);
    expect(discussionEnded(emitSpy)).toHaveLength(1);
  });

  it('Advance Now still closes at once while the attack is pending', () => {
    const lobby = discussionD17();
    const { manager } = makeDeps(lobby);
    manager.handleTeamAttackStarted({ lobbyId: 'LOBBY1' });
    expect(manager.advanceNow('LOBBY1')).toBe(true);
    expect(lobby.completedTickets).toHaveLength(1);
  });

  it('a split during the pending attack never starts the countdown; the flag is cleared once resolved', () => {
    vi.useFakeTimers();
    const lobby = discussionD17();
    const { manager } = makeDeps(lobby, { now: () => Date.now() });
    manager.handleTeamAttackStarted({ lobbyId: 'LOBBY1' });
    manager.updateDiscussionVote('dev1', 8);
    manager.evaluateDiscussion('LOBBY1');
    expect(lobby.consensusCountdown).toBeUndefined();
    manager.handleTeamAttackResolved({ lobbyId: 'LOBBY1' });
    expect(lobby.consensusCountdown).toBeUndefined();
    manager.updateDiscussionVote('dev1', 5);
    manager.evaluateDiscussion('LOBBY1');
    expect(lobby.consensusCountdown?.isActive).toBe(true);
  });

  it('handleTeamAttackResolved with nothing pending is a no-op', () => {
    const lobby = discussionD17();
    const { manager, emitSpy } = makeDeps(lobby);
    manager.handleTeamAttackResolved({ lobbyId: 'LOBBY1' });
    expect(lobby.consensusCountdown).toBeUndefined();
    expect(emitSpy).not.toHaveBeenCalled();
  });

  it('handleTeamAttackStarted outside discussion sets nothing', () => {
    const lobby = discussionD17();
    lobby.gamePhase = 'battle';
    const { manager } = makeDeps(lobby, { now: () => Date.now() });
    manager.handleTeamAttackStarted({ lobbyId: 'LOBBY1' });
    lobby.gamePhase = 'discussion';
    manager.evaluateDiscussion('LOBBY1');
    expect(lobby.consensusCountdown?.isActive).toBe(true);
    vi.useRealTimers();
    manager.cleanupLobby('LOBBY1');
  });

  it('a phase change out of discussion clears the pending flag', () => {
    vi.useFakeTimers();
    const lobby = discussionD17();
    const { manager } = makeDeps(lobby, { now: () => Date.now() });
    manager.handleTeamAttackStarted({ lobbyId: 'LOBBY1' });
    manager.handlePhaseChanged({ lobbyId: 'LOBBY1', newPhase: 'next_level' });
    lobby.gamePhase = 'discussion';
    manager.evaluateDiscussion('LOBBY1');
    expect(lobby.consensusCountdown?.isActive).toBe(true);
    manager.cleanupLobby('LOBBY1');
  });

  it('beginRound clears the pending flag', () => {
    vi.useFakeTimers();
    const lobby = discussionD17();
    const { manager } = makeDeps(lobby, { now: () => Date.now() });
    manager.handleTeamAttackStarted({ lobbyId: 'LOBBY1' });
    lobby.gamePhase = 'battle';
    expect(manager.beginRound('LOBBY1', 0)).toBe(true);
    lobby.gamePhase = 'discussion';
    // beginRound reset the votes; restore agreement so only the flag could hold the countdown back.
    for (const p of lobby.players) if (p.team !== 'spectators') p.currentScore = 5;
    manager.evaluateDiscussion('LOBBY1');
    expect(lobby.consensusCountdown?.isActive).toBe(true);
    manager.cleanupLobby('LOBBY1');
  });

  it('D-17 safety: battle_complete never arrives', () => {
    vi.useFakeTimers();
    const lobby = discussionD17();
    const { manager, emitSpy } = makeDeps(lobby, { now: () => Date.now() });
    manager.handleTeamAttackStarted({ lobbyId: 'LOBBY1' });
    manager.evaluateDiscussion('LOBBY1');
    expect(lobby.consensusCountdown).toBeUndefined();
    vi.advanceTimersByTime(19_900);
    expect(lobby.consensusCountdown).toBeUndefined();
    expect(lobby.completedTickets).toHaveLength(0);
    vi.advanceTimersByTime(200);
    expect(lobby.consensusCountdown?.isActive).toBe(true);
    vi.advanceTimersByTime(5_200);
    expect(lobby.completedTickets).toHaveLength(1);
    expect(discussionEnded(emitSpy)).toHaveLength(1);
    manager.handleTeamAttackResolved({ lobbyId: 'LOBBY1' });
    expect(discussionEnded(emitSpy)).toHaveLength(1);
  });
});

describe('SC-1: agreement at reveal and roster changes (gap closure)', () => {
  afterEach(() => vi.useRealTimers());

  function battleLobby(opts: LobbyOpts, autoAdvance: boolean | undefined, tickets = 2): Lobby {
    const lobby = makeLobby({ ...opts, phase: 'battle' });
    lobby.tickets = Array.from({ length: tickets }, (_, i) => ({ id: `t${i + 1}`, title: `T${i + 1}`, description: '' }));
    lobby.currentTicket = lobby.tickets[0];
    lobby.boss = { id: 'b', name: 'B', maxHealth: 10, currentHealth: 10, phase: 1, maxPhases: tickets, sprite: 's', defeated: false };
    lobby.estimationSettings = (autoAdvance === undefined ? {} : { autoAdvance }) as Lobby['estimationSettings'];
    return lobby;
  }
  const count = (spy: { mock: { calls: unknown[][] } }, event: string) =>
    spy.mock.calls.filter(c => c[0] === event).length;

  it('agreement at reveal starts the countdown and closes with 13 (Dev 5,5 + QA 8)', () => {
    vi.useFakeTimers();
    const lobby = battleLobby({ dev1: 5, dev2: 5, qa: 8 }, true);
    const { manager, emitSpy } = makeDeps(lobby, { now: () => Date.now() });
    manager.revealRound('LOBBY1', 'all_voted');
    expect(lobby.consensusCountdown?.isActive).toBe(true);
    vi.advanceTimersByTime(5_200);
    expect(lobby.gamePhase).toBe('next_level');
    expect(lobby.completedTickets[0].storyPoints).toBe(13);
    expect(count(emitSpy, 'estimation:full_consensus_reached')).toBe(1);
    const ended = emitSpy.mock.calls.filter(c => c[0] === 'estimation:discussion_ended');
    expect(ended).toHaveLength(1);
    expect(ended[0][1]).toMatchObject({ reason: 'consensus', finalEstimate: 13 });
  });

  it('D-17 at reveal: waits for the team attack, then closes', () => {
    vi.useFakeTimers();
    const lobby = battleLobby({ dev1: 5, dev2: 5, qa: 8 }, true);
    const h = makeDeps(lobby, { now: () => Date.now() });
    // Stands in for CombatManager's countdown_started.
    h.deps.eventBus.on('estimation:full_consensus_reached', (p: { lobbyId: string }) => h.manager.handleTeamAttackStarted(p));
    h.manager.revealRound('LOBBY1', 'all_voted');
    expect(lobby.consensusCountdown).toBeUndefined();
    vi.advanceTimersByTime(15_000);
    expect(lobby.completedTickets).toHaveLength(0);
    h.manager.handleTeamAttackResolved({ lobbyId: 'LOBBY1' });
    expect(lobby.consensusCountdown?.isActive).toBe(true);
    vi.advanceTimersByTime(5_200);
    expect(lobby.completedTickets[0].storyPoints).toBe(13);
    expect(count(h.emitSpy, 'estimation:discussion_ended')).toBe(1);
  });

  it.each([false, undefined])('autoAdvance %s: no countdown at reveal', (flag) => {
    vi.useFakeTimers();
    const lobby = battleLobby({ dev1: 5, dev2: 5, qa: 8 }, flag);
    const { manager } = makeDeps(lobby, { now: () => Date.now() });
    manager.revealRound('LOBBY1', 'all_voted');
    expect(lobby.consensusCountdown).toBeUndefined();
    vi.advanceTimersByTime(30_000);
    expect(lobby.gamePhase).toBe('discussion');
  });

  it('a split at reveal starts no countdown', () => {
    vi.useFakeTimers();
    const lobby = battleLobby({ dev1: 3, dev2: 5, qa: 8 }, true);
    const { manager } = makeDeps(lobby, { now: () => Date.now() });
    manager.revealRound('LOBBY1', 'all_voted');
    expect(lobby.consensusCountdown).toBeUndefined();
  });

  function splitQa(autoAdvance = true): Lobby {
    // QA team of two: qa 5 / qa2 8 split, Dev agreed on 3.
    const lobby = makeLobby({ dev1: 3, dev2: 3, qa: 5, phase: 'discussion' });
    const qa2 = { id: 'qa2', name: 'qa2', team: 'qa', avatar: 'warrior', level: 1, hasSubmittedScore: true, currentScore: 8 } as unknown as Lobby['players'][number];
    lobby.players.push(qa2);
    lobby.teams.qa.push(qa2);
    lobby.boss = { id: 'b', name: 'B', maxHealth: 10, currentHealth: 10, phase: 1, maxPhases: 2, sprite: 's', defeated: false };
    lobby.estimationSettings = { autoAdvance } as Lobby['estimationSettings'];
    return lobby;
  }

  it('moving the dissenting voter to spectators starts the countdown and keeps their vote', () => {
    vi.useFakeTimers();
    const lobby = splitQa();
    const { manager } = makeDeps(lobby, { now: () => Date.now() });
    expect(manager.evaluateDiscussion('LOBBY1')?.teamsAgree).toBe(false);
    const p = lobby.players.find(x => x.id === 'qa2')!;
    p.team = 'spectators' as never;
    manager.handleTeamChanged({ lobbyId: 'LOBBY1', playerId: 'qa2', oldTeam: 'qa', newTeam: 'spectators' });
    expect(lobby.consensusCountdown?.isActive).toBe(true);
    expect(p.currentScore).toBe(8);
  });

  it('the same move while a team attack is pending waits for it (D-17)', () => {
    vi.useFakeTimers();
    const lobby = splitQa();
    const { manager } = makeDeps(lobby, { now: () => Date.now() });
    manager.handleTeamAttackStarted({ lobbyId: 'LOBBY1' });
    lobby.players.find(x => x.id === 'qa2')!.team = 'spectators' as never;
    manager.handleTeamChanged({ lobbyId: 'LOBBY1', playerId: 'qa2', oldTeam: 'qa', newTeam: 'spectators' });
    expect(lobby.consensusCountdown).toBeUndefined();
    manager.handleTeamAttackResolved({ lobbyId: 'LOBBY1' });
    expect(lobby.consensusCountdown?.isActive).toBe(true);
  });

  it('a team change that breaks agreement clears the countdown', () => {
    vi.useFakeTimers();
    const lobby = makeLobby({ dev1: 5, dev2: 13, qa: 5, phase: 'discussion' });
    lobby.players.find(p => p.id === 'dev2')!.currentScore = 5;
    lobby.boss = { id: 'b', name: 'B', maxHealth: 10, currentHealth: 10, phase: 1, maxPhases: 2, sprite: 's', defeated: false };
    lobby.estimationSettings = { autoAdvance: true } as Lobby['estimationSettings'];
    const { manager } = makeDeps(lobby, { now: () => Date.now() });
    manager.evaluateDiscussion('LOBBY1');
    expect(lobby.consensusCountdown?.isActive).toBe(true);
    const mover = lobby.players.find(p => p.id === 'dev2')!;
    mover.currentScore = 13;
    mover.team = 'qa' as never; // QA now split 5 / 13
    manager.handleTeamChanged({ lobbyId: 'LOBBY1', playerId: 'dev2', oldTeam: 'developers', newTeam: 'qa' });
    expect(lobby.consensusCountdown).toBeUndefined();
  });

  it('a player leaving re-checks agreement', () => {
    vi.useFakeTimers();
    const lobby = splitQa();
    const { manager } = makeDeps(lobby, { now: () => Date.now() });
    lobby.players = lobby.players.filter(p => p.id !== 'qa2');
    manager.handlePlayerLeft({ lobbyId: 'LOBBY1', playerId: 'qa2' });
    expect(lobby.consensusCountdown?.isActive).toBe(true);
  });

  it('disconnect re-evaluates in discussion only', () => {
    const lobby = splitQa();
    const { manager } = makeDeps(lobby);
    const spy = vi.spyOn(manager, 'evaluateDiscussion');
    manager.handlePlayerDisconnected({ lobbyId: 'LOBBY1', playerId: 'qa2' });
    expect(spy).toHaveBeenCalledTimes(1);
    lobby.gamePhase = 'battle';
    manager.handlePlayerDisconnected({ lobbyId: 'LOBBY1', playerId: 'qa2' });
    expect(spy).toHaveBeenCalledTimes(1);
  });
});

describe('WR-01: roster-based discussion status (gap closure)', () => {
  const statusCalls = (spy: { mock: { calls: unknown[][] } }) =>
    spy.mock.calls.filter(c => c[0] === 'estimation:discussion_status');

  it('reveal stores and emits the roster statuses after session:phase_changed', () => {
    const lobby = makeLobby({ dev1: 5, dev2: 5, qa: 8, phase: 'battle' });
    const { manager, emitSpy } = makeDeps(lobby);
    manager.revealRound('LOBBY1', 'all_voted');
    const expected = {
      ticketId: 't1',
      teamStatuses: {
        developers: { status: 'agreed', value: 5, votedValues: [5] },
        qa: { status: 'agreed', value: 8, votedValues: [8] },
      },
      voterIds: ['dev1', 'dev2', 'qa'],
    };
    expect(lobby.discussionStatus).toEqual(expected);
    const calls = statusCalls(emitSpy);
    expect(calls).toHaveLength(1);
    expect(calls[0][1]).toEqual({ lobbyId: 'LOBBY1', ...expected });
    const order = emitSpy.mock.calls.map(c => c[0]);
    expect(order.indexOf('estimation:discussion_status')).toBeGreaterThan(order.indexOf('session:phase_changed'));
  });

  it('a late QA joiner does not turn an absent QA team into skipped', () => {
    const lobby = makeLobby({ dev1: 5, dev2: 5, phase: 'battle' });
    lobby.players = lobby.players.filter(p => p.id !== 'qa');
    lobby.teams.qa = [];
    const { manager } = makeDeps(lobby);
    manager.revealRound('LOBBY1', 'all_voted');
    const late = { id: 'late', name: 'late', team: 'qa', avatar: 'warrior', level: 1, hasSubmittedScore: false } as unknown as Lobby['players'][number];
    lobby.players.push(late);
    lobby.teams.qa.push(late);
    manager.evaluateDiscussion('LOBBY1');
    expect(lobby.discussionStatus?.teamStatuses.qa.status).toBe('absent');
    expect(lobby.discussionStatus?.voterIds).toEqual(['dev1', 'dev2']);
  });

  it('a discussion re-vote that splits Dev publishes a split status', () => {
    const lobby = makeLobby({ dev1: 5, dev2: 5, qa: 8, phase: 'battle' });
    const { manager, emitSpy } = makeDeps(lobby);
    manager.revealRound('LOBBY1', 'all_voted');
    lobby.players.find(p => p.id === 'dev2')!.currentScore = 3;
    manager.evaluateDiscussion('LOBBY1');
    const calls = statusCalls(emitSpy);
    expect(calls).toHaveLength(2);
    expect((calls[1][1] as { teamStatuses: { developers: { status: string } } }).teamStatuses.developers.status).toBe('split');
  });

  it('evaluateDiscussion in battle emits nothing', () => {
    const lobby = makeLobby({ dev1: 5, dev2: 5, qa: 8, phase: 'battle' });
    const { manager, emitSpy } = makeDeps(lobby);
    manager.evaluateDiscussion('LOBBY1');
    expect(statusCalls(emitSpy)).toHaveLength(0);
    expect(lobby.discussionStatus).toBeUndefined();
  });

  it('beginRound and leaving discussion clear the status; entering discussion keeps it', () => {
    const lobby = makeLobby({ dev1: 5, dev2: 5, qa: 8, phase: 'battle' });
    const { manager } = makeDeps(lobby);
    manager.revealRound('LOBBY1', 'all_voted');
    expect(lobby.discussionStatus).toBeDefined();
    manager.handlePhaseChanged({ lobbyId: 'LOBBY1', newPhase: 'discussion' });
    expect(lobby.discussionStatus).toBeDefined();
    manager.handlePhaseChanged({ lobbyId: 'LOBBY1', newPhase: 'next_level' });
    expect(lobby.discussionStatus).toBeUndefined();
    manager.revealRound('LOBBY1', 'all_voted');
    manager.beginRound('LOBBY1', 0);
    expect(lobby.discussionStatus).toBeUndefined();
  });
});

describe('Phase 56: Simple lobbies (no boss)', () => {
  afterEach(() => vi.useRealTimers());

  function simpleLobby(tickets = 2, autoAdvance = true): Lobby {
    const lobby = makeLobby({ dev1: 5, dev2: 5, qa: 5, phase: 'discussion' });
    lobby.tickets = Array.from({ length: tickets }, (_, i) => ({ id: `t${i + 1}`, title: `T${i + 1}`, description: '' }));
    lobby.currentTicket = lobby.tickets[0];
    lobby.boss = undefined;
    lobby.gameMode = 'simple';
    lobby.estimationSettings = { autoAdvance } as Lobby['estimationSettings'];
    return lobby;
  }

  it('closeTicket closes with no boss and moves to next_level', () => {
    const lobby = simpleLobby();
    const { deps, manager } = makeDeps(lobby);
    expect(manager.closeTicket('LOBBY1')).toBe(true);
    expect(lobby.completedTickets).toHaveLength(1);
    expect(lobby.gamePhase).toBe('next_level');
    expect(deps.battle.onTicketClosed).toHaveBeenCalledTimes(1);
  });

  it('closeTicket on the last ticket moves to victory', () => {
    const lobby = simpleLobby(1);
    const { manager } = makeDeps(lobby);
    expect(manager.closeTicket('LOBBY1')).toBe(true);
    expect(lobby.gamePhase).toBe('victory');
  });

  it('hostFinalize succeeds with no boss', () => {
    const lobby = simpleLobby();
    const { manager } = makeDeps(lobby);
    expect(manager.hostFinalize('LOBBY1', 'qa', {})).toEqual({ ok: true });
  });

  it('autoAdvance starts the countdown immediately (no team attack wait) and closes the ticket', () => {
    vi.useFakeTimers();
    const lobby = simpleLobby();
    const { manager } = makeDeps(lobby);
    manager.evaluateDiscussion('LOBBY1');
    expect(lobby.consensusCountdown?.isActive).toBe(true);
    vi.advanceTimersByTime(5_000 + 100);
    expect(lobby.completedTickets).toHaveLength(1);
    expect(lobby.gamePhase).toBe('next_level');
  });

  it('a Battle lobby without a boss still refuses to close', () => {
    const lobby = simpleLobby();
    lobby.gameMode = 'battle';
    const { manager } = makeDeps(lobby);
    expect(manager.closeTicket('LOBBY1')).toBe(false);
    manager.evaluateDiscussion('LOBBY1');
    expect(lobby.consensusCountdown?.isActive).toBeFalsy();
  });
});

describe('D-24: vote_cast timestamps', () => {
  afterEach(() => vi.useRealTimers());

  function round(clock: { t: number }, votingStartedAt?: number) {
    vi.useFakeTimers();
    const lobby = makeLobby({ phase: 'battle', votingStartedAt: null });
    lobby.estimationSettings = { scaleType: 'fibonacci' } as Lobby['estimationSettings'];
    const h = makeDeps(lobby, { now: () => clock.t });
    clock.t = 10_000;
    h.manager.beginRound('LOBBY1', 0);
    if (votingStartedAt === undefined) delete (lobby as { votingStartedAt?: number }).votingStartedAt;
    return { lobby, ...h };
  }

  it('first vote carries votingStartedAt and votedAt; a re-vote emits nothing', () => {
    const clock = { t: 0 };
    const { emitSpy, manager } = round(clock, 10_000);
    clock.t = 12_500;
    manager.castVote('dev1', 5);
    clock.t = 13_000;
    manager.castVote('dev1', 8);
    const casts = emitSpy.mock.calls.filter(c => c[0] === 'estimation:vote_cast');
    expect(casts).toHaveLength(1);
    expect(casts[0][1]).toEqual({
      lobbyId: 'LOBBY1', playerId: 'dev1', vote: 5, team: 'developers',
      votingStartedAt: 10_000, votedAt: 12_500,
    });
    manager.cleanupLobby('LOBBY1');
  });

  it('omits both fields when the lobby has no votingStartedAt', () => {
    const clock = { t: 0 };
    const { emitSpy, manager } = round(clock);
    manager.castVote('dev1', 5);
    const casts = emitSpy.mock.calls.filter(c => c[0] === 'estimation:vote_cast');
    expect(casts[0][1]).toEqual({ lobbyId: 'LOBBY1', playerId: 'dev1', vote: 5, team: 'developers' });
    manager.cleanupLobby('LOBBY1');
  });
});

describe('reveal policy (Phase 57)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  /** A Simple lobby mid-round with fake timers and the Simple rules wired in. */
  function simpleRound(opts: { autoReveal?: boolean; timer?: boolean } = {}) {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
    const lobby = makeLobby({ votingStartedAt: null });
    (lobby as { gameMode?: string }).gameMode = 'simple';
    lobby.estimationSettings = { autoReveal: opts.autoReveal === true } as Lobby['estimationSettings'];
    if (opts.timer) lobby.timerSettings = { enabled: true, durationMinutes: 1 } as Lobby['timerSettings'];
    const h = makeDeps(lobby, { getEstimationRules: l => simpleEstimationRules(l) });
    expect(h.manager.beginRound(lobby.id, 0)).toBe(true);
    const events = (name: string) =>
      h.deps.emitToLobby.mock.calls.filter(c => c[1] === name).map(c => c[2] as Record<string, unknown>);
    return { lobby, ...h, events };
  }

  function voteAll(m: EstimationManager, values: [number, number, number] = [5, 5, 5]) {
    m.castVote('dev1', values[0]);
    m.castVote('dev2', values[1]);
    m.castVote('qa', values[2]);
  }

  it('Simple, autoReveal off: completion never reveals and recheck does nothing', async () => {
    const { lobby, manager, events } = simpleRound();
    voteAll(manager);
    expect(lobby.gamePhase).toBe('battle');
    expect(events('estimation:votes_revealed')).toHaveLength(0);
    expect(events('estimation:reveal_countdown')).toHaveLength(0);
    manager.handlePlayerLeft({ lobbyId: lobby.id, playerId: 'nobody' });
    await Promise.resolve();
    expect(lobby.gamePhase).toBe('battle');
    vi.advanceTimersByTime(10_000);
    expect(lobby.gamePhase).toBe('battle');
  });

  it('Simple, autoReveal off: host force_reveal with one vote records host_force', () => {
    const { lobby, manager, events } = simpleRound();
    manager.castVote('dev1', 5);
    expect(manager.forceReveal('qa')).toEqual({ ok: true });
    expect(lobby.gamePhase).toBe('discussion');
    expect(lobby.revealReason).toBe('host_force');
    expect(events('estimation:votes_revealed')[0]).toMatchObject({ reason: 'host_force' });
  });

  it('Simple, autoReveal on: 3 s countdown then reveal with all_voted', () => {
    const { lobby, manager, events } = simpleRound({ autoReveal: true });
    voteAll(manager);
    expect(lobby.revealCountdown).toEqual({ startedAt: 1_000_000, durationMs: 3000 });
    expect(events('estimation:reveal_countdown')).toEqual([{ remainingMs: 3000 }]);
    expect(lobby.gamePhase).toBe('battle');
    vi.advanceTimersByTime(2999);
    expect(lobby.gamePhase).toBe('battle');
    vi.advanceTimersByTime(1);
    expect(lobby.gamePhase).toBe('discussion');
    expect(lobby.revealReason).toBe('all_voted');
    expect(lobby.revealCountdown).toBeUndefined();
  });

  it('Simple, autoReveal on: a vote change during the countdown is kept and does not restart it', () => {
    const { lobby, manager, events } = simpleRound({ autoReveal: true });
    voteAll(manager);
    vi.advanceTimersByTime(1000);
    manager.castVote('dev1', 8);
    expect(events('estimation:reveal_countdown')).toHaveLength(1);
    vi.advanceTimersByTime(2000);
    expect(lobby.gamePhase).toBe('discussion');
    const dev = events('estimation:votes_revealed').find(e => e.team === 'developers');
    expect(Object.values(dev?.votes as Record<string, unknown>)).toContain(8);
  });

  it('Simple, autoReveal on: completion lost at expiry drops the countdown', () => {
    const { lobby, manager, events } = simpleRound({ autoReveal: true });
    voteAll(manager);
    lobby.players.push({
      id: 'late', name: 'late', team: 'developers', isHost: false, avatar: 'warrior', level: 1,
      hasSubmittedScore: false,
    } as unknown as Lobby['players'][number]);
    vi.advanceTimersByTime(3000);
    expect(lobby.gamePhase).toBe('battle');
    expect(lobby.revealCountdown).toBeUndefined();
    expect(events('estimation:reveal_countdown').at(-1)).toEqual({ remainingMs: null });
    // the next completing vote starts a fresh countdown
    manager.castVote('late', 5);
    expect(lobby.revealCountdown).toBeDefined();
    expect(events('estimation:reveal_countdown').at(-1)).toEqual({ remainingMs: 3000 });
  });

  it('Simple, autoReveal on: force_reveal during the countdown reveals once', () => {
    const { lobby, manager, events } = simpleRound({ autoReveal: true });
    voteAll(manager);
    vi.advanceTimersByTime(1000);
    manager.forceReveal('qa');
    expect(lobby.revealReason).toBe('host_force');
    const before = events('estimation:votes_revealed').length;
    vi.advanceTimersByTime(5000);
    expect(events('estimation:votes_revealed')).toHaveLength(before);
  });

  it('a stale countdown from an earlier ticket never reveals the next round', () => {
    const { lobby, manager } = simpleRound({ autoReveal: true });
    voteAll(manager);
    vi.advanceTimersByTime(1000);
    manager.beginRound(lobby.id, 1);
    expect(lobby.revealCountdown).toBeUndefined();
    vi.advanceTimersByTime(5000);
    expect(lobby.gamePhase).toBe('battle');
  });

  it('cleanupLobby and leaving battle clear the countdown handle', () => {
    const a = simpleRound({ autoReveal: true });
    voteAll(a.manager);
    a.manager.cleanupLobby(a.lobby.id);
    vi.advanceTimersByTime(5000);
    expect(a.lobby.gamePhase).toBe('battle');

    const b = simpleRound({ autoReveal: true });
    voteAll(b.manager);
    b.lobby.gamePhase = 'lobby' as Lobby['gamePhase'];
    b.manager.handlePhaseChanged({ lobbyId: b.lobby.id, newPhase: 'lobby' as never });
    vi.advanceTimersByTime(5000);
    expect(b.lobby.gamePhase).toBe('lobby');
    expect(b.events('estimation:votes_revealed')).toHaveLength(0);
  });

  describe('majority rule', () => {
    function fourVoters(rules: 'simple' | 'battle') {
      vi.useFakeTimers();
      vi.setSystemTime(1_000_000);
      const lobby = makeLobby({ votingStartedAt: null });
      (lobby as { gameMode?: string }).gameMode = rules;
      lobby.estimationSettings = { autoReveal: true } as Lobby['estimationSettings'];
      lobby.players.push({
        id: 'dev3', name: 'dev3', team: 'developers', isHost: false, avatar: 'warrior', level: 1,
        hasSubmittedScore: false,
      } as unknown as Lobby['players'][number]);
      const h = makeDeps(lobby, rules === 'simple' ? { getEstimationRules: l => simpleEstimationRules(l) } : {});
      h.manager.beginRound(lobby.id, 0);
      lobby.votingStartedAt = Date.now() - 31_000;
      return { lobby, ...h };
    }

    it('Simple never completes by majority', () => {
      const { lobby, manager, deps } = fourVoters('simple');
      voteAll(manager);
      expect(lobby.revealCountdown).toBeUndefined();
      expect(lobby.gamePhase).toBe('battle');
      expect(deps.emitToLobby.mock.calls.some(c => c[1] === 'estimation:reveal_countdown')).toBe(false);
    });

    it('Battle still reveals by majority', () => {
      const { lobby, manager } = fourVoters('battle');
      voteAll(manager);
      expect(lobby.gamePhase).toBe('discussion');
      expect(lobby.revealReason).toBe('majority');
    });
  });

  it('beginRound clears revealReason and revealCountdown', () => {
    const { lobby, manager } = simpleRound({ autoReveal: true });
    lobby.revealReason = 'host_force';
    lobby.revealCountdown = { startedAt: 1, durationMs: 3000 };
    manager.beginRound(lobby.id, 1);
    expect(lobby.revealReason).toBeUndefined();
    expect(lobby.revealCountdown).toBeUndefined();
  });
});

describe('reconnect grace and timer gates (Phase 57)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  function simpleLobby(opts: { autoReveal?: boolean; timer?: boolean } = {}) {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
    const lobby = makeLobby({ votingStartedAt: null });
    (lobby as { gameMode?: string }).gameMode = 'simple';
    lobby.estimationSettings = { autoReveal: opts.autoReveal === true } as Lobby['estimationSettings'];
    if (opts.timer) lobby.timerSettings = { enabled: true, durationMinutes: 1 } as Lobby['timerSettings'];
    const disconnected = new Set<string>();
    const h = makeDeps(lobby, {
      getEstimationRules: l => simpleEstimationRules(l),
      isPlayerDisconnected: id => disconnected.has(id),
    });
    h.manager.beginRound(lobby.id, 0);
    return { lobby, disconnected, ...h };
  }

  function disconnect(h: ReturnType<typeof simpleLobby>, id: string) {
    h.disconnected.add(id);
    h.manager.handlePlayerDisconnected({ lobbyId: h.lobby.id, playerId: id, disconnectedAt: Date.now() });
  }

  it('a voter disconnected under 15 s still blocks; after 15 s the countdown starts', async () => {
    const h = simpleLobby({ autoReveal: true });
    h.manager.castVote('dev1', 5);
    h.manager.castVote('dev2', 5);
    disconnect(h, 'qa');
    await vi.advanceTimersByTimeAsync(0);
    expect(h.lobby.revealCountdown).toBeUndefined();
    await vi.advanceTimersByTimeAsync(14_000);
    expect(h.lobby.revealCountdown).toBeUndefined();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(h.lobby.revealCountdown).toBeDefined();
    await vi.advanceTimersByTimeAsync(3_000);
    expect(h.lobby.gamePhase).toBe('discussion');
  });

  it('a reconnect inside the window makes the grace recheck a no-op', async () => {
    const h = simpleLobby({ autoReveal: true });
    h.manager.castVote('dev1', 5);
    h.manager.castVote('dev2', 5);
    disconnect(h, 'qa');
    await vi.advanceTimersByTimeAsync(5_000);
    h.disconnected.delete('qa');
    await vi.advanceTimersByTimeAsync(20_000);
    expect(h.lobby.revealCountdown).toBeUndefined();
    expect(h.lobby.gamePhase).toBe('battle');
  });

  it('a grace recheck from round 1 never acts in round 2 and cleanupLobby clears it', async () => {
    const h = simpleLobby({ autoReveal: true });
    h.manager.castVote('dev1', 5);
    h.manager.castVote('dev2', 5);
    disconnect(h, 'qa');
    h.manager.beginRound(h.lobby.id, 1);
    h.manager.castVote('dev1', 5);
    h.manager.castVote('dev2', 5);
    h.disconnected.delete('qa');
    await vi.advanceTimersByTimeAsync(20_000);
    expect(h.lobby.revealCountdown).toBeUndefined();

    const g = simpleLobby({ autoReveal: true });
    g.manager.castVote('dev1', 5);
    g.manager.castVote('dev2', 5);
    disconnect(g, 'qa');
    g.manager.cleanupLobby(g.lobby.id);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(g.lobby.revealCountdown).toBeUndefined();
  });

  it('with autoReveal off the grace recheck never reveals', async () => {
    const h = simpleLobby();
    h.manager.castVote('dev1', 5);
    h.manager.castVote('dev2', 5);
    disconnect(h, 'qa');
    await vi.advanceTimersByTimeAsync(30_000);
    expect(h.lobby.gamePhase).toBe('battle');
    expect(h.lobby.revealCountdown).toBeUndefined();
  });

  it('Battle: a disconnected non-voter stops blocking immediately', async () => {
    vi.useFakeTimers();
    const lobby = makeLobby({ dev1: 5, dev2: 5, votingStartedAt: null });
    const h = makeDeps(lobby, { isPlayerDisconnected: id => id === 'qa' });
    h.manager.beginRound(lobby.id, 0);
    h.manager.castVote('dev1', 5);
    h.manager.castVote('dev2', 5);
    expect(lobby.gamePhase).toBe('discussion');
  });

  it('Simple with the timer enabled reveals at expiry even with autoReveal off (D-26)', () => {
    const h = simpleLobby({ timer: true });
    h.manager.castVote('dev1', 5);
    vi.advanceTimersByTime(59_999);
    expect(h.lobby.gamePhase).toBe('battle');
    vi.advanceTimersByTime(1);
    expect(h.lobby.gamePhase).toBe('discussion');
    expect(h.lobby.revealReason).toBe('timeout');
  });

  it('Simple with the timer off never reveals at the hidden timeout and re-arms (D-27)', () => {
    const h = simpleLobby();
    h.manager.castVote('dev1', 5);
    vi.advanceTimersByTime(3 * 60_000);
    expect(h.lobby.gamePhase).toBe('battle');
    expect(h.lobby.currentTimer).toBeUndefined();
    vi.advanceTimersByTime(3 * 60_000);
    expect(h.lobby.gamePhase).toBe('battle');
    expect(h.lobby.currentTimer).toBeUndefined();
  });

  it('Simple with the timer off and no votes re-arms', () => {
    const h = simpleLobby();
    vi.advanceTimersByTime(7 * 60_000);
    expect(h.lobby.gamePhase).toBe('battle');
  });

  it('Battle with the timer off and one vote reveals at 3 minutes', () => {
    vi.useFakeTimers();
    const lobby = makeLobby({ votingStartedAt: null });
    const h = makeDeps(lobby);
    h.manager.beginRound(lobby.id, 0);
    h.manager.castVote('dev1', 5);
    vi.advanceTimersByTime(3 * 60_000);
    expect(lobby.gamePhase).toBe('discussion');
    expect(lobby.revealReason).toBe('timeout');
  });
});

describe('break vote, split finalize and team switch rules (Phase 57)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  function roundWith(simple: boolean, opts: LobbyOpts = {}) {
    const lobby = makeLobby({ votingStartedAt: 1_000, ...opts });
    if (simple) (lobby as { gameMode?: string }).gameMode = 'simple';
    const h = makeDeps(lobby, simple ? { getEstimationRules: l => simpleEstimationRules(l) } : {});
    return { lobby, ...h };
  }
  const casts = (spy: { mock: { calls: unknown[][] } }) => spy.mock.calls.filter(c => c[0] === 'estimation:vote_cast');
  const find = (lobby: Lobby, id: string) => lobby.players.find(p => p.id === id)!;

  it('Simple accepts a break vote and emits vote_cast once', () => {
    const { lobby, manager, emitSpy } = roundWith(true);
    expect(manager.castVote('dev1', 'break')).toBe(lobby);
    expect(find(lobby, 'dev1').currentScore).toBe('break');
    expect(find(lobby, 'dev1').hasSubmittedScore).toBe(true);
    const c = casts(emitSpy);
    expect(c).toHaveLength(1);
    expect(c[0][1]).toMatchObject({ playerId: 'dev1', vote: 'break' });
    manager.cleanupLobby('LOBBY1');
  });

  it('Simple: a break vote counts as voted for completion', () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
    const lobby = makeLobby({ votingStartedAt: null });
    (lobby as { gameMode?: string }).gameMode = 'simple';
    lobby.estimationSettings = { autoReveal: true } as Lobby['estimationSettings'];
    const { manager } = makeDeps(lobby, { getEstimationRules: l => simpleEstimationRules(l) });
    manager.beginRound(lobby.id, 0);
    manager.castVote('dev1', 5);
    manager.castVote('dev2', 5);
    manager.castVote('qa', 'break');
    expect(lobby.revealCountdown).toEqual({ startedAt: 1_000_000, durationMs: 3000 });
    vi.advanceTimersByTime(3000);
    expect(lobby.gamePhase).toBe('discussion');
  });

  it('break is ignored for team agreement', () => {
    const mixed = computeTeamScores(makeLobby({ dev1: 'break', dev2: '?', qa: 5 }));
    expect(mixed.teamConsensus.developers.hasConsensus).toBe(false);
    const agree = computeTeamScores(makeLobby({ dev1: 5, dev2: 'break', qa: 5 }));
    expect(agree.teamConsensus.developers).toEqual({ hasConsensus: true, score: 5 });
  });

  it('Simple accepts a break discussion re-vote', () => {
    const { manager, lobby } = roundWith(true, { phase: 'discussion', dev1: 5, dev2: 5, qa: 5 });
    expect(manager.updateDiscussionVote('dev1', 'break')).toEqual({ ok: true, lobby });
  });

  it('Battle rejects break silently', () => {
    const { lobby, manager, emitSpy } = roundWith(false);
    expect(manager.castVote('dev1', 'break')).toBeNull();
    expect(find(lobby, 'dev1').hasSubmittedScore).toBe(false);
    expect(casts(emitSpy)).toHaveLength(0);
    lobby.gamePhase = 'discussion';
    expect(manager.updateDiscussionVote('dev1', 'break')).toEqual({ ok: false, reason: 'invalid_score' });
  });

  it('D-11: changing a vote emits no second vote_cast', () => {
    const { lobby, manager, emitSpy } = roundWith(true);
    manager.castVote('dev1', 5);
    manager.castVote('dev1', 8);
    expect(casts(emitSpy)).toHaveLength(1);
    expect(find(lobby, 'dev1').currentScore).toBe(8);
    manager.cleanupLobby('LOBBY1');
  });

  it('D-29: Simple finalizes a split team to any on-deck card, Battle does not', () => {
    const s = roundWith(true, { phase: 'discussion', dev1: 2, dev2: 8, qa: 5 });
    expect(s.manager.hostFinalize('LOBBY1', 'qa', { developers: 7 })).toEqual({ ok: false, reason: 'not_on_deck' });
    expect(s.manager.hostFinalize('LOBBY1', 'qa', { developers: 5 })).toEqual({ ok: true });
    const b = roundWith(false, { phase: 'discussion', dev1: 2, dev2: 8, qa: 5 });
    expect(b.manager.hostFinalize('LOBBY1', 'qa', { developers: 5 })).toEqual({ ok: false, reason: 'invalid_estimate' });
  });

  it('D-31: Simple clears a vote on a developers to qa switch in battle', () => {
    const { lobby, manager } = roundWith(true, { dev1: 5 });
    const spy = vi.spyOn(manager, 'scheduleCompletionRecheck');
    manager.handleTeamChanged({ lobbyId: 'LOBBY1', playerId: 'dev1', oldTeam: 'developers', newTeam: 'qa' });
    expect(find(lobby, 'dev1').currentScore).toBeUndefined();
    expect(find(lobby, 'dev1').hasSubmittedScore).toBe(false);
    expect(spy).toHaveBeenCalledWith('LOBBY1');
    manager.cleanupLobby('LOBBY1');
  });

  it('D-31: the vote is kept after the reveal', () => {
    const { lobby, manager } = roundWith(true, { phase: 'discussion', dev1: 5 });
    manager.handleTeamChanged({ lobbyId: 'LOBBY1', playerId: 'dev1', oldTeam: 'developers', newTeam: 'qa' });
    expect(find(lobby, 'dev1').currentScore).toBe(5);
  });

  it('Battle keeps the vote on a team switch and clears it for spectators', () => {
    const { lobby, manager } = roundWith(false, { dev1: 5 });
    manager.handleTeamChanged({ lobbyId: 'LOBBY1', playerId: 'dev1', oldTeam: 'developers', newTeam: 'qa' });
    expect(find(lobby, 'dev1').currentScore).toBe(5);
    manager.handleTeamChanged({ lobbyId: 'LOBBY1', playerId: 'dev1', oldTeam: 'qa', newTeam: 'spectators' });
    expect(find(lobby, 'dev1').currentScore).toBeUndefined();
    manager.cleanupLobby('LOBBY1');
  });
});

describe('WR-01: grace recheck across round boundaries (gap closure)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  function setup() {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
    const lobby = makeLobby({ votingStartedAt: null });
    (lobby as { gameMode?: string }).gameMode = 'simple';
    lobby.estimationSettings = { autoReveal: true } as Lobby['estimationSettings'];
    const disconnected = new Set<string>();
    const h = makeDeps(lobby, {
      getEstimationRules: l => simpleEstimationRules(l),
      isPlayerDisconnected: id => disconnected.has(id),
    });
    return { lobby, disconnected, ...h };
  }

  it('WR-01a: a voter dropped in discussion no longer stalls the next round', async () => {
    const h = setup();
    h.lobby.gamePhase = 'discussion';
    h.disconnected.add('qa');
    h.manager.handlePlayerDisconnected({ lobbyId: h.lobby.id, playerId: 'qa', disconnectedAt: Date.now() });
    await vi.advanceTimersByTimeAsync(5_000);
    h.lobby.gamePhase = 'battle';
    h.manager.beginRound(h.lobby.id, 1);
    h.manager.castVote('dev1', 5);
    h.manager.castVote('dev2', 5);
    await vi.advanceTimersByTimeAsync(0);
    expect(h.lobby.revealCountdown).toBeUndefined();
    await vi.advanceTimersByTimeAsync(11_000);
    expect(h.lobby.revealCountdown).toBeDefined();
    expect(h.deps.emitToLobby).toHaveBeenCalledWith('LOBBY1', 'estimation:reveal_countdown', { remainingMs: 3000 });
    await vi.advanceTimersByTimeAsync(3_000);
    expect(h.lobby.gamePhase).toBe('discussion');
  });

  it('WR-01b: a voter dropped in battle shortly before the reveal does not stall the next round', async () => {
    const h = setup();
    h.manager.beginRound(h.lobby.id, 0);
    h.disconnected.add('qa');
    h.manager.handlePlayerDisconnected({ lobbyId: h.lobby.id, playerId: 'qa', disconnectedAt: Date.now() });
    await vi.advanceTimersByTimeAsync(5_000);
    h.manager.beginRound(h.lobby.id, 1);
    h.manager.castVote('dev1', 5);
    h.manager.castVote('dev2', 5);
    await vi.advanceTimersByTimeAsync(11_000);
    expect(h.lobby.revealCountdown).toBeDefined();
    await vi.advanceTimersByTimeAsync(3_000);
    expect(h.lobby.gamePhase).toBe('discussion');
  });

  it('WR-01c: a voter already past grace at beginRound arms no timer and the last vote completes directly', async () => {
    const h = setup();
    h.disconnected.add('qa');
    h.manager.handlePlayerDisconnected({ lobbyId: h.lobby.id, playerId: 'qa', disconnectedAt: Date.now() - 20_000 });
    h.manager.beginRound(h.lobby.id, 0);
    expect(vi.getTimerCount()).toBe(1); // only the voting timeout
    h.manager.castVote('dev1', 5);
    h.manager.castVote('dev2', 5);
    await vi.advanceTimersByTimeAsync(0);
    expect(h.lobby.revealCountdown).toBeDefined();
  });

  it('WR-01d: connected voters get no grace timer', () => {
    const h = setup();
    h.manager.beginRound(h.lobby.id, 0);
    expect(vi.getTimerCount()).toBe(1);
  });
});

describe('WR-02: dead countdown is cancelled (gap closure)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  function setup() {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
    const lobby = makeLobby({ votingStartedAt: null });
    (lobby as { gameMode?: string }).gameMode = 'simple';
    lobby.estimationSettings = { autoReveal: true } as Lobby['estimationSettings'];
    const disconnected = new Set<string>();
    const h = makeDeps(lobby, {
      getEstimationRules: l => simpleEstimationRules(l),
      isPlayerDisconnected: id => disconnected.has(id),
    });
    h.manager.beginRound(lobby.id, 0);
    return { lobby, disconnected, ...h };
  }

  async function runningCountdown(h: ReturnType<typeof setup>) {
    h.manager.castVote('dev1', 5);
    h.manager.castVote('dev2', 5);
    h.manager.castVote('qa', 5);
    await vi.advanceTimersByTimeAsync(0);
    expect(h.lobby.revealCountdown).toBeDefined();
  }

  async function expectCancelled(h: ReturnType<typeof setup>) {
    await vi.advanceTimersByTimeAsync(0);
    expect(h.deps.emitToLobby).toHaveBeenCalledWith('LOBBY1', 'estimation:reveal_countdown', { remainingMs: null });
    expect(h.lobby.revealCountdown).toBeUndefined();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(h.lobby.gamePhase).toBe('battle');
  }

  it('WR-02a: a joining voter cancels the countdown', async () => {
    const h = setup();
    await runningCountdown(h);
    h.lobby.players.push({ id: 'new', name: 'new', team: 'developers', hasSubmittedScore: false } as never);
    h.manager.handlePlayerJoined({ lobbyId: h.lobby.id, playerId: 'new' });
    await expectCancelled(h);
  });

  it('WR-02b: a team switch that clears a vote cancels the countdown', async () => {
    const h = setup();
    await runningCountdown(h);
    h.manager.handleTeamChanged({ lobbyId: h.lobby.id, playerId: 'dev1', oldTeam: 'developers', newTeam: 'qa' });
    await expectCancelled(h);
  });

  it('WR-02c: a past-grace absent voter reconnecting cancels the countdown', async () => {
    const h = setup();
    h.manager.castVote('dev1', 5);
    h.manager.castVote('dev2', 5);
    h.disconnected.add('qa');
    h.manager.handlePlayerDisconnected({ lobbyId: h.lobby.id, playerId: 'qa', disconnectedAt: Date.now() - 20_000 });
    await vi.advanceTimersByTimeAsync(0);
    expect(h.lobby.revealCountdown).toBeDefined();
    h.disconnected.delete('qa');
    h.manager.handlePlayerConnectionChanged({ lobbyId: h.lobby.id, playerId: 'qa', connected: true });
    await expectCancelled(h);
  });

  it('WR-02d: every vote cleared cancels the countdown', async () => {
    const h = setup();
    await runningCountdown(h);
    for (const p of h.lobby.players) {
      p.currentScore = undefined;
      p.hasSubmittedScore = false;
    }
    h.manager.scheduleCompletionRecheck(h.lobby.id);
    await expectCancelled(h);
  });

  it('Battle: a join mid-round emits nothing', async () => {
    vi.useFakeTimers();
    const lobby = makeLobby({ votingStartedAt: null });
    const h = makeDeps(lobby);
    h.manager.beginRound(lobby.id, 0);
    h.manager.castVote('dev1', 5);
    h.deps.emitToLobby.mockClear();
    h.manager.handlePlayerJoined({ lobbyId: lobby.id, playerId: 'dev1' });
    await vi.advanceTimersByTimeAsync(0);
    expect(h.deps.emitToLobby).not.toHaveBeenCalled();
    expect(lobby.gamePhase).toBe('battle');
  });
});

describe('EstimationManager boss introduction hold (Phase 59 D-15)', () => {
  const ROUND_MS = 180_000;
  const START = 1_000_000;

  afterEach(() => vi.useRealTimers());

  /** A 3-minute Battle round whose seam asks for a hold; `intro` changes what it answers. */
  function held(opts: LobbyOpts = {}) {
    vi.useFakeTimers();
    vi.setSystemTime(START);
    const lobby = makeLobby(opts);
    lobby.timerSettings = { enabled: true, durationMinutes: 3 } as Lobby['timerSettings'];
    lobby.boss = { id: 'b1', name: 'B', maxHealth: 10, currentHealth: 10, phase: 1, maxPhases: 1, sprite: 'new.png', defeated: false };
    const made = makeDeps(lobby);
    const intro: { value?: { introMs: number } } = { value: { introMs: BOSS_INTRO_MS } };
    made.deps.battle.onRoundBegin.mockImplementation(() => intro.value);
    return { lobby, intro, ...made };
  }

  it('starts the voting clock when the hold ends, with the full duration', () => {
    const { lobby, manager } = held();
    manager.beginRound('LOBBY1', 0);

    expect(lobby.votingStartedAt).toBe(START + BOSS_INTRO_MS);
    expect(lobby.currentTimer).toEqual({ startedAt: START + BOSS_INTRO_MS, durationMs: ROUND_MS, isActive: true });

    vi.advanceTimersByTime(BOSS_INTRO_MS);
    manager.castVote('dev1', 5);
    vi.advanceTimersByTime(ROUND_MS - 1);
    expect(lobby.gamePhase).toBe('battle');
    vi.advanceTimersByTime(1);
    expect(lobby.gamePhase).toBe('discussion');
    manager.cleanupLobby('LOBBY1');
  });

  it('does not add the hold again when a timeout with no votes re-arms', () => {
    const { lobby, deps, manager } = held();
    manager.beginRound('LOBBY1', 0);

    vi.advanceTimersByTime(BOSS_INTRO_MS + ROUND_MS);
    expect(lobby.currentTimer).toEqual({ startedAt: Date.now(), durationMs: ROUND_MS, isActive: true });
    expect(deps.emitToLobby).toHaveBeenCalledWith('LOBBY1', 'estimation:timer_updated', { currentTimer: lobby.currentTimer });
    manager.cleanupLobby('LOBBY1');
  });

  it('shows the introduction until the hold ends', () => {
    const { lobby, manager } = held();
    manager.beginRound('LOBBY1', 0);

    expect(lobby.bossIntro).toEqual({ bossId: 'b1', sprite: 'new.png' });
    vi.advanceTimersByTime(BOSS_INTRO_MS - 1);
    expect(lobby.bossIntro).toBeDefined();
    vi.advanceTimersByTime(1);
    expect(lobby.bossIntro).toBeUndefined();
    manager.cleanupLobby('LOBBY1');
  });

  it.each<[string, (m: EstimationManager) => void]>([
    ['reveal', (m) => { m.revealRound('LOBBY1', 'host_force'); }],
    ['a phase change', (m) => m.handlePhaseChanged({ lobbyId: 'LOBBY1', newPhase: 'game_over' })],
    ['cleanup', (m) => m.cleanupLobby('LOBBY1')],
  ])('drops the introduction at once on %s', (_label, end) => {
    const { lobby, manager } = held();
    manager.beginRound('LOBBY1', 0);
    end(manager);
    expect(lobby.bossIntro).toBeUndefined();
    manager.cleanupLobby('LOBBY1');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('accepts a vote during the hold and times it from the round start', () => {
    const { lobby, emitSpy, manager } = held();
    manager.beginRound('LOBBY1', 0);
    vi.advanceTimersByTime(1000);

    expect(manager.castVote('dev1', 5)).toBe(lobby);
    expect(lobby.players[0].currentScore).toBe(5);
    expect(emitSpy).toHaveBeenCalledWith('estimation:vote_cast', expect.objectContaining({
      votingStartedAt: START + BOSS_INTRO_MS,
      votedAt: START + BOSS_INTRO_MS,
    }));
    manager.cleanupLobby('LOBBY1');
  });

  it('never reports consensus voting as starting in the future', () => {
    const { emitSpy, manager } = held();
    manager.beginRound('LOBBY1', 0);
    for (const id of ['dev1', 'dev2', 'qa']) manager.castVote(id, 5);

    expect(emitSpy).toHaveBeenCalledWith('estimation:full_consensus_reached', expect.objectContaining({
      votingStartedAt: START - 1,
    }));
    manager.cleanupLobby('LOBBY1');
  });

  it('keeps an old round\'s intro timer away from the next round', () => {
    const { lobby, manager } = held();
    manager.beginRound('LOBBY1', 0);
    vi.advanceTimersByTime(1000);
    manager.beginRound('LOBBY1', 0);

    // The first round's hold would have ended here.
    vi.advanceTimersByTime(BOSS_INTRO_MS - 1000);
    expect(lobby.bossIntro).toBeDefined();
    vi.advanceTimersByTime(1000);
    expect(lobby.bossIntro).toBeUndefined();
    manager.cleanupLobby('LOBBY1');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('starts a round without an introduction exactly as before', () => {
    const { lobby, intro, manager } = held();
    manager.beginRound('LOBBY1', 0);
    intro.value = undefined;
    manager.beginRound('LOBBY1', 0);

    expect(lobby.bossIntro).toBeUndefined();
    expect(lobby.votingStartedAt).toBe(START);
    expect(lobby.currentTimer).toEqual({ startedAt: START, durationMs: ROUND_MS, isActive: true });
    expect(vi.getTimerCount()).toBe(1);

    manager.castVote('dev1', 5);
    vi.advanceTimersByTime(ROUND_MS);
    expect(lobby.gamePhase).toBe('discussion');
    manager.cleanupLobby('LOBBY1');
  });
});
