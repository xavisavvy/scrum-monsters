/**
 * UAT lead 2026-12-10 (lobby G7J5W0): a lobby stuck in Team Discussion.
 *
 * Host on QA voted 3, the Developers player never voted, the 3-minute voting
 * timeout revealed the votes and moved the lobby to discussion. The teams could
 * not agree (one had no vote), so Advance Now never showed, and the host's
 * finalize_estimate answered "No active estimation for lobby 'G7J5W0'".
 *
 * Cause: finalize_estimate went through EstimationManager, whose estimation and
 * discussion timer the live flow never fills (votes go through
 * gameState.submitScore, discussion through gameState). So the host override
 * never worked in any discussion, timed out or not; the timeout just made a
 * no-consensus discussion likely. Downed players play no part: nothing on the
 * discussion path reads combat state.
 *
 * These tests drive the real timeout path and then the finalize_estimate
 * handler, and expect the host to be able to close the ticket with a voted value.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { gameState } from './gameState';
import { handleFinalizeEstimate } from './websocket.handlers';
import { makeMockSocket } from './test/makeMockSocket';
import { eventBus, sessionManager, progressionManager } from './domains/index.js';
import type { Lobby } from '@shared/gameEvents';

// emitRevealCascade needs the client emitter; the wire side is not under test.
vi.mock('./domains/index.js', async (importOriginal) => {
  const actual = await importOriginal() as Record<string, unknown>;
  return {
    ...actual,
    getClientEventEmitter: vi.fn(() => ({ emitFineGrained: vi.fn() })),
  };
});

const gs = gameState as unknown as {
  io: unknown;
  lobbies: Map<string, Lobby>;
  votingTimeouts: Map<string, NodeJS.Timeout>;
  consensusCountdownIntervals: Map<string, NodeJS.Timeout>;
};

const HOST = 'sl-host';
const DEV = 'sl-dev';

let lobbyId = '';

function battleLobby(opts: { devVote?: number | '?' } = {}): Lobby {
  lobbyId = `SL${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
  const host = { id: HOST, name: 'Preston', team: 'qa', isHost: true, avatar: 'paladin', hasSubmittedScore: true, currentScore: 3, level: 1 };
  const dev = {
    id: DEV, name: 'Mira', team: 'developers', isHost: false, avatar: 'oathbreaker', level: 1,
    hasSubmittedScore: opts.devVote !== undefined,
    ...(opts.devVote !== undefined ? { currentScore: opts.devVote } : {}),
  };
  return {
    id: lobbyId,
    name: 'soft-lock',
    hostId: HOST,
    players: [host, dev],
    teams: { developers: [dev], qa: [host], spectators: [] },
    gamePhase: 'battle',
    tickets: [
      { id: 't1', title: 'TICKET-1', description: '' },
      { id: 't2', title: 'TICKET-2', description: '' },
    ],
    currentTicket: { id: 't1', title: 'TICKET-1', description: '' },
    completedTickets: [],
    boss: { id: 'b', name: 'Boss', maxHealth: 100, currentHealth: 100, defeated: false },
    // Both players downed, as in G7J5W0.
    playerCombatStates: {
      [HOST]: { maxHp: 100, hp: 0, isDowned: true },
      [DEV]: { maxHp: 100, hp: 0, isDowned: true },
    },
    estimationSettings: { scaleType: 'fibonacci' },
  } as unknown as Lobby;
}

/** Runs the live 3-minute voting timeout and returns the lobby in discussion. */
function timeOutIntoDiscussion(opts: { devVote?: number | '?' } = {}): Lobby {
  const lobby = battleLobby(opts);
  gs.lobbies.set(lobby.id, lobby);
  gameState.syncPlayerToLobby(HOST, lobby);
  gameState.syncPlayerToLobby(DEV, lobby);
  gs.io = {}; // emitRevealCascade no-ops without IO
  gameState.handleVotingTimeout(lobby.id);
  expect(lobby.gamePhase).toBe('discussion');
  return lobby;
}

function finalize(playerId: string, estimate: number) {
  const { socket, emitted } = makeMockSocket();
  socket.data.playerId = playerId;
  socket.data.lobbyId = lobbyId;
  handleFinalizeEstimate(socket as never, { estimate }, { gameState });
  return emitted;
}

afterEach(() => {
  vi.restoreAllMocks();
  const interval = gs.consensusCountdownIntervals.get(lobbyId);
  if (interval) clearInterval(interval);
  gs.consensusCountdownIntervals.delete(lobbyId);
  const timeout = gs.votingTimeouts.get(lobbyId);
  if (timeout) clearTimeout(timeout);
  gs.votingTimeouts.delete(lobbyId);
  gs.lobbies.delete(lobbyId);
  gs.io = undefined;
});

describe('discussion after a voting timeout with partial votes (UAT lead G7J5W0)', () => {
  it('lets the host finalize with a voted value and moves on to the next ticket', () => {
    const lobby = timeOutIntoDiscussion();

    const emitted = finalize(HOST, 3);

    expect(emitted.filter(e => e.event === 'game_error')).toEqual([]);
    expect(lobby.gamePhase).toBe('next_level');
    expect(lobby.completedTickets).toHaveLength(1);
    expect(lobby.completedTickets[0]).toMatchObject({ id: 't1', storyPoints: 3 });
    expect(lobby.completedTickets[0].teamBreakdown.qa).toMatchObject({ participated: true, consensusScore: 3 });
    expect(lobby.completedTickets[0].teamBreakdown.developers).toMatchObject({ participated: false });
    expect(lobby.currentTicket?.id).toBe('t2');
  });

  it('lets the host settle a split vote, not only a missing one', () => {
    const lobby = timeOutIntoDiscussion({ devVote: 8 });

    finalize(HOST, 8);

    expect(lobby.gamePhase).toBe('next_level');
    expect(lobby.completedTickets[0]).toMatchObject({ storyPoints: 8 });
    // Each team's breakdown keeps its own vote.
    expect(lobby.completedTickets[0].teamBreakdown.developers.consensusScore).toBe(8);
    expect(lobby.completedTickets[0].teamBreakdown.qa.consensusScore).toBe(3);
  });

  it('ends the game on the last ticket', () => {
    const lobby = timeOutIntoDiscussion();
    lobby.tickets = lobby.tickets.slice(0, 1);

    finalize(HOST, 3);

    expect(lobby.gamePhase).toBe('victory');
  });

  it('refuses a non-host, without changing the phase', () => {
    const lobby = timeOutIntoDiscussion();

    const emitted = finalize(DEV, 3);

    expect(emitted).toEqual([{ event: 'game_error', data: { message: 'Only the host can finalize the estimate.' } }]);
    expect(lobby.gamePhase).toBe('discussion');
  });

  it('refuses a value nobody voted for, with a message that names no lobby', () => {
    const lobby = timeOutIntoDiscussion();

    const emitted = finalize(HOST, 13);

    expect(emitted).toEqual([{ event: 'game_error', data: { message: 'Pick one of the values your team voted for.' } }]);
    expect(lobby.gamePhase).toBe('discussion');
  });

  it('refuses outside discussion with a friendly message', () => {
    const lobby = timeOutIntoDiscussion();
    lobby.gamePhase = 'next_level';

    const emitted = finalize(HOST, 3);

    expect(emitted).toEqual([{ event: 'game_error', data: { message: 'The estimate can only be finalized during team discussion.' } }]);
    expect(JSON.stringify(emitted)).not.toContain(lobbyId);
  });
});

describe('discussion re-vote follows the lobby estimation scale', () => {
  function discussionLobby(scaleType: string): Lobby {
    const lobby = timeOutIntoDiscussion({ devVote: 8 });
    lobby.estimationSettings = { scaleType } as Lobby['estimationSettings'];
    return lobby;
  }

  it.each([4, 16, 32, 64, 128, 256])('accepts doubling-deck value %i', (value) => {
    const lobby = discussionLobby('doubling');

    expect(gameState.updateDiscussionVote(DEV, value)).toBe(lobby);
    expect(lobby.players.find(p => p.id === DEV)?.currentScore).toBe(value);
  });

  it('still accepts fibonacci values and ?', () => {
    discussionLobby('fibonacci');
    expect(gameState.updateDiscussionVote(DEV, 13)).not.toBeNull();
    expect(gameState.updateDiscussionVote(DEV, '?')).not.toBeNull();
  });

  it('rejects values on no scale', () => {
    const lobby = discussionLobby('doubling');

    expect(gameState.updateDiscussionVote(DEV, 7)).toBeNull();
    expect(gameState.updateDiscussionVote(DEV, Number.NaN)).toBeNull();
    expect(lobby.players.find(p => p.id === DEV)?.currentScore).toBe(8);
  });
});

/**
 * Advance Now (manualAdvancePhase) used to close the ticket whether or not
 * the teams agreed, with the first developer vote as its story points. In
 * G7J5W0 (no developer vote) that stored storyPoints: undefined, and the
 * victory totals summed to NaN. On a split vote it silently took the
 * developers' number. It now needs the agreement the button is shown for;
 * the host settles anything else with finalize_estimate.
 */
describe('Advance Now needs an agreed estimate', () => {
  it('refuses when one team has no vote, instead of storing undefined points', () => {
    const lobby = timeOutIntoDiscussion();

    expect(gameState.manualAdvancePhase(lobby.id)).toBeNull();
    expect(lobby.gamePhase).toBe('discussion');
    expect(lobby.completedTickets).toEqual([]);
  });

  it('refuses a split vote instead of taking the developers’ number', () => {
    const lobby = timeOutIntoDiscussion({ devVote: 8 });

    expect(gameState.manualAdvancePhase(lobby.id)).toBeNull();
    expect(lobby.gamePhase).toBe('discussion');
    expect(lobby.completedTickets).toEqual([]);
  });

  it('refuses when every vote is ?', () => {
    const lobby = timeOutIntoDiscussion({ devVote: '?' });
    lobby.players.find(p => p.id === HOST)!.currentScore = '?';

    expect(gameState.manualAdvancePhase(lobby.id)).toBeNull();
    expect(lobby.completedTickets).toEqual([]);
  });

  it('closes the ticket with the agreed value', () => {
    const lobby = timeOutIntoDiscussion({ devVote: 3 });

    expect(gameState.manualAdvancePhase(lobby.id)).not.toBeNull();
    expect(lobby.gamePhase).toBe('next_level');
    expect(lobby.completedTickets[0]).toMatchObject({ id: 't1', storyPoints: 3 });
  });

  it('uses the QA value when the lobby has no developers', () => {
    const lobby = timeOutIntoDiscussion();
    lobby.players = lobby.players.filter(p => p.id !== DEV);
    lobby.teams.developers = [];

    expect(gameState.manualAdvancePhase(lobby.id)).not.toBeNull();
    expect(lobby.completedTickets[0]).toMatchObject({ storyPoints: 3 });
  });
});

/**
 * Nobody gave a number (every vote '?', or no votes at all): there is no voted
 * value to finalize with and no agreement for Advance Now. A host on a team
 * could re-vote a number first; a spectator host could not, and the lobby sat
 * in discussion for good. The host may now pick any value on the deck.
 */
describe('host finalize when nobody gave a number', () => {
  function spectatorHostAllUnsure(): Lobby {
    const lobby = timeOutIntoDiscussion({ devVote: '?' });
    const host = lobby.players.find(p => p.id === HOST)!;
    host.team = 'spectators';
    delete host.currentScore;
    lobby.teams.qa = [];
    lobby.teams.spectators = [host];
    return lobby;
  }

  it('lets a spectator host close the ticket with a deck value', () => {
    const lobby = spectatorHostAllUnsure();

    const emitted = finalize(HOST, 5);

    expect(emitted.filter(e => e.event === 'game_error')).toEqual([]);
    expect(lobby.gamePhase).toBe('next_level');
    expect(lobby.completedTickets[0]).toMatchObject({ id: 't1', storyPoints: 5 });
    expect(lobby.completedTickets[0].teamBreakdown.developers).toMatchObject({ participated: false });
  });

  it('refuses a value on no deck', () => {
    const lobby = spectatorHostAllUnsure();

    const emitted = finalize(HOST, 7);

    expect(emitted).toEqual([{ event: 'game_error', data: { message: 'Pick a value from the estimation deck.' } }]);
    expect(lobby.gamePhase).toBe('discussion');
  });

  it('still limits the host to voted values once anyone gave a number', () => {
    const lobby = timeOutIntoDiscussion({ devVote: '?' }); // host voted 3

    expect(finalize(HOST, 5)).toEqual([{ event: 'game_error', data: { message: 'Pick one of the values your team voted for.' } }]);
    expect(lobby.gamePhase).toBe('discussion');
  });
});

/**
 * Consensus XP, consensus class-mastery XP, consensus stats and the item each
 * player gets when a ticket closes all hang off estimation:full_consensus_reached
 * and estimation:discussion_ended. Only the old EstimationManager emitted those,
 * and the live flow never fed it, so none of these rewards ever reached a
 * player. Closing a ticket in gameState now announces both.
 */
describe('closing a ticket announces consensus and the ticket end', () => {
  function capture() {
    const seen: { event: string; payload: Record<string, unknown> }[] = [];
    const events = ['estimation:full_consensus_reached', 'estimation:discussion_ended', 'item:awarded'] as const;
    const handlers = events.map((event) => {
      const h = (payload: unknown) => { if ((payload as { lobbyId: string }).lobbyId === lobbyId) seen.push({ event, payload: payload as Record<string, unknown> }); };
      eventBus.on(event, h as never);
      return () => eventBus.off(event, h as never);
    });
    return { seen, stop: () => handlers.forEach((off) => off()) };
  }

  it('an agreed ticket gives every voter consensus XP and an item', () => {
    const lobby = timeOutIntoDiscussion({ devVote: 3 });
    vi.spyOn(sessionManager, 'getLobby').mockImplementation((id: string) => gs.lobbies.get(id) ?? null as never);
    const xpBefore = { host: progressionManager.getPlayerXP(lobby.id, HOST), dev: progressionManager.getPlayerXP(lobby.id, DEV) };
    const { seen, stop } = capture();

    gameState.manualAdvancePhase(lobby.id);
    stop();

    expect(seen.filter(e => e.event === 'estimation:full_consensus_reached')).toEqual([
      { event: 'estimation:full_consensus_reached', payload: { lobbyId: lobby.id, ticketId: 't1' } },
    ]);
    expect(seen.filter(e => e.event === 'estimation:discussion_ended').map(e => e.payload)).toEqual([
      { lobbyId: lobby.id, reason: 'consensus', finalEstimate: 3 },
    ]);
    expect(progressionManager.getPlayerXP(lobby.id, HOST) - xpBefore.host).toBe(50);
    expect(progressionManager.getPlayerXP(lobby.id, DEV) - xpBefore.dev).toBe(50);
    expect(seen.filter(e => e.event === 'item:awarded').map(e => e.payload.playerId).sort()).toEqual([DEV, HOST].sort());
    // The ticket is recorded once, by completeConsensus.
    expect(lobby.completedTickets).toHaveLength(1);
  });

  it('a host-finalized split vote ends the ticket without consensus XP', () => {
    const lobby = timeOutIntoDiscussion({ devVote: 8 });
    vi.spyOn(sessionManager, 'getLobby').mockImplementation((id: string) => gs.lobbies.get(id) ?? null as never);
    const xpBefore = progressionManager.getPlayerXP(lobby.id, HOST);
    const { seen, stop } = capture();

    finalize(HOST, 8);
    stop();

    expect(seen.filter(e => e.event === 'estimation:full_consensus_reached')).toEqual([]);
    expect(seen.filter(e => e.event === 'estimation:discussion_ended').map(e => e.payload)).toEqual([
      { lobbyId: lobby.id, reason: 'host_finalized', finalEstimate: 8 },
    ]);
    expect(progressionManager.getPlayerXP(lobby.id, HOST)).toBe(xpBefore);
    expect(seen.filter(e => e.event === 'item:awarded')).toHaveLength(2);
    expect(lobby.completedTickets).toHaveLength(1);
  });
});
