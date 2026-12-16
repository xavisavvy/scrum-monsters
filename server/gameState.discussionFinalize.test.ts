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
import { eventBus, sessionManager, progressionManager, estimationManager } from './domains/index.js';
import type { Lobby } from '@shared/gameEvents';

const gs = gameState as unknown as {
  lobbies: Map<string, Lobby>;
};

const sessionLobbies = (sessionManager as unknown as { lobbies: Map<string, Lobby> }).lobbies;
const sessionPlayers = (sessionManager as unknown as { playerToLobby: Map<string, string> }).playerToLobby;

const HOST = 'sl-host';
const DEV = 'sl-dev';
const QA2 = 'sl-qa2';

let lobbyId = '';

type LobbyOpts = { devVote?: number | '?'; qa2Vote?: number | '?' };

function battleLobby(opts: LobbyOpts = {}): Lobby {
  lobbyId = `SL${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
  const host = { id: HOST, name: 'Preston', team: 'qa', isHost: true, avatar: 'paladin', hasSubmittedScore: true, currentScore: 3, level: 1 };
  const dev = {
    id: DEV, name: 'Mira', team: 'developers', isHost: false, avatar: 'oathbreaker', level: 1,
    hasSubmittedScore: opts.devVote !== undefined,
    ...(opts.devVote !== undefined ? { currentScore: opts.devVote } : {}),
  };
  // Phase 63 D-07: a second QA voter makes a real split possible.
  const qa2 = opts.qa2Vote !== undefined
    ? { id: QA2, name: 'Sol', team: 'qa', isHost: false, avatar: 'paladin', level: 1, hasSubmittedScore: true, currentScore: opts.qa2Vote }
    : undefined;
  return {
    id: lobbyId,
    name: 'soft-lock',
    hostId: HOST,
    players: qa2 ? [host, dev, qa2] : [host, dev],
    teams: { developers: [dev], qa: qa2 ? [host, qa2] : [host], spectators: [] },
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
      ...(qa2 ? { [QA2]: { maxHp: 100, hp: 0, isDowned: true } } : {}),
    },
    estimationSettings: { scaleType: 'fibonacci' },
  } as unknown as Lobby;
}

/** Reveals the round as the voting timeout would, and returns the lobby in discussion. */
function timeOutIntoDiscussion(opts: LobbyOpts = {}): Lobby {
  const lobby = battleLobby(opts);
  gs.lobbies.set(lobby.id, lobby);
  gameState.syncPlayerToLobby(HOST, lobby);
  gameState.syncPlayerToLobby(DEV, lobby);
  if (opts.qa2Vote !== undefined) {
    gameState.syncPlayerToLobby(QA2, lobby);
    sessionPlayers.set(QA2, lobby.id);
  }
  // The manager reads lobbies through SessionManager; the wire emitter is not under test.
  sessionLobbies.set(lobby.id, lobby);
  sessionPlayers.set(HOST, lobby.id);
  sessionPlayers.set(DEV, lobby.id);
  estimationManager.revealRound(lobby.id, 'timeout');
  expect(lobby.gamePhase).toBe('discussion');
  return lobby;
}

function finalize(playerId: string, picks: { developers?: number; qa?: number; storyPoints?: number } = {}) {
  const { socket, emitted } = makeMockSocket();
  socket.data.playerId = playerId;
  socket.data.lobbyId = lobbyId;
  handleFinalizeEstimate(socket as never, picks, { estimationManager });
  return emitted;
}

afterEach(() => {
  vi.restoreAllMocks();
  estimationManager.cleanupLobby(lobbyId);
  gs.lobbies.delete(lobbyId);
  sessionLobbies.delete(lobbyId);
  sessionPlayers.delete(HOST);
  sessionPlayers.delete(DEV);
  sessionPlayers.delete(QA2);
});

describe('discussion after a voting timeout with partial votes (UAT lead G7J5W0)', () => {
  // Phase 63 D-12: Developers never voted, so the team is skipped and QA's value closes alone.
  it("closes a timed-out ticket with QA's value when Developers never voted (D-12)", () => {
    const lobby = timeOutIntoDiscussion();

    const emitted = finalize(HOST);

    expect(emitted.filter(e => e.event === 'game_error')).toEqual([]);
    expect(lobby.gamePhase).toBe('next_level');
    expect(lobby.completedTickets).toHaveLength(1);
    expect(lobby.completedTickets[0]).toMatchObject({ id: 't1', storyPoints: 3 });
    expect(lobby.completedTickets[0].teamBreakdown.qa).toMatchObject({ participated: true, present: true, consensusScore: 3 });
    expect(lobby.completedTickets[0].teamBreakdown.developers).toMatchObject({ participated: false, present: true });
    expect(lobby.currentTicket?.id).toBe('t2');
  });

  // Phase 63 D-01/D-04: each team agrees on its own number and the ticket is the sum.
  it('two teams that each agree close with the sum (D-01/D-04)', () => {
    const lobby = timeOutIntoDiscussion({ devVote: 8 });

    finalize(HOST);

    expect(lobby.gamePhase).toBe('next_level');
    expect(lobby.completedTickets[0]).toMatchObject({ storyPoints: 11 });
    expect(lobby.completedTickets[0].teamBreakdown.developers.consensusScore).toBe(8);
    expect(lobby.completedTickets[0].teamBreakdown.qa.consensusScore).toBe(3);
  });

  // Phase 63 D-07/D-08: only a split team takes a pick, and it is one of that team's votes.
  it('the host settles a real QA split with a QA pick (D-07/D-08)', () => {
    const lobby = timeOutIntoDiscussion({ devVote: 8, qa2Vote: 5 });

    const emitted = finalize(HOST, { qa: 5 });

    expect(emitted.filter(e => e.event === 'game_error')).toEqual([]);
    expect(lobby.gamePhase).toBe('next_level');
    expect(lobby.completedTickets[0]).toMatchObject({ storyPoints: 13 });
    expect(lobby.completedTickets[0].teamBreakdown.qa.consensusScore).toBe(5);
    expect(lobby.completedTickets[0].teamBreakdown.developers.consensusScore).toBe(8);
  });

  it('ends the game on the last ticket', () => {
    const lobby = timeOutIntoDiscussion();
    lobby.tickets = lobby.tickets.slice(0, 1);

    finalize(HOST);

    expect(lobby.gamePhase).toBe('victory');
  });

  it('refuses a non-host, without changing the phase', () => {
    const lobby = timeOutIntoDiscussion();

    const emitted = finalize(DEV);

    expect(emitted).toEqual([{ event: 'game_error', data: { message: 'Only the host can finalize the estimate.' } }]);
    expect(lobby.gamePhase).toBe('discussion');
  });

  // Phase 63 D-08: a split team's pick must be one of its votes.
  it('refuses a value nobody on that team voted for, with a message that names no lobby', () => {
    const lobby = timeOutIntoDiscussion({ qa2Vote: 5 });

    const emitted = finalize(HOST, { qa: 13 });

    expect(emitted).toEqual([{ event: 'game_error', data: { message: 'Pick one of the values that team voted for.' } }]);
    expect(lobby.gamePhase).toBe('discussion');
    expect(JSON.stringify(emitted)).not.toContain(lobbyId);
  });

  // Phase 63 D-07: a split team with no pick cannot close.
  it('refuses a split team with no pick', () => {
    const lobby = timeOutIntoDiscussion({ qa2Vote: 5 });

    const emitted = finalize(HOST);

    expect(emitted).toEqual([{ event: 'game_error', data: { message: 'Pick a value for each team that has not agreed.' } }]);
    expect(lobby.gamePhase).toBe('discussion');
    expect(JSON.stringify(emitted)).not.toContain(lobbyId);
  });

  // Phase 63 D-07: an agreed team keeps its value.
  it('refuses a different pick for a team that already agreed', () => {
    const lobby = timeOutIntoDiscussion({ devVote: 8 });

    const emitted = finalize(HOST, { developers: 5 });

    expect(emitted).toEqual([{ event: 'game_error', data: { message: 'That team has already agreed or did not vote, so its value cannot be picked.' } }]);
    expect(lobby.gamePhase).toBe('discussion');
    expect(JSON.stringify(emitted)).not.toContain(lobbyId);
  });

  it('refuses outside discussion with a friendly message', () => {
    const lobby = timeOutIntoDiscussion();
    lobby.gamePhase = 'next_level';

    const emitted = finalize(HOST);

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

    expect(estimationManager.updateDiscussionVote(DEV, value)).toEqual({ ok: true, lobby });
    expect(lobby.players.find(p => p.id === DEV)?.currentScore).toBe(value);
  });

  it('still accepts fibonacci values and ?', () => {
    discussionLobby('fibonacci');
    expect(estimationManager.updateDiscussionVote(DEV, 13).ok).toBe(true);
    expect(estimationManager.updateDiscussionVote(DEV, '?').ok).toBe(true);
  });

  it('rejects values on no scale', () => {
    const lobby = discussionLobby('doubling');

    expect(estimationManager.updateDiscussionVote(DEV, 7).ok).toBe(false);
    expect(estimationManager.updateDiscussionVote(DEV, Number.NaN).ok).toBe(false);
    expect(lobby.players.find(p => p.id === DEV)?.currentScore).toBe(8);
  });
});

/**
 * Advance Now (EstimationManager.advanceNow) used to close the ticket whether or not
 * the teams agreed, with the first developer vote as its story points. In
 * G7J5W0 (no developer vote) that stored storyPoints: undefined, and the
 * victory totals summed to NaN. On a split vote it silently took the
 * developers' number. It now needs the agreement the button is shown for;
 * the host settles anything else with finalize_estimate.
 */
describe('Advance Now needs an agreed estimate', () => {
  // Phase 63 D-12: a team with no vote is skipped, so QA's value closes and points are never undefined.
  it("closes with QA's value when Developers never voted (D-12)", () => {
    const lobby = timeOutIntoDiscussion();

    expect(estimationManager.advanceNow(lobby.id)).toBe(true);
    expect(lobby.gamePhase).toBe('next_level');
    expect(lobby.completedTickets[0]).toMatchObject({ storyPoints: 3 });
  });

  // Phase 63 D-05: a split team blocks Advance Now.
  it('refuses a real split vote instead of taking the developers’ number', () => {
    const lobby = timeOutIntoDiscussion({ devVote: 8, qa2Vote: 5 });

    expect(estimationManager.advanceNow(lobby.id)).toBe(false);
    expect(lobby.gamePhase).toBe('discussion');
    expect(lobby.completedTickets).toEqual([]);
  });

  it('refuses when every vote is ?', () => {
    const lobby = timeOutIntoDiscussion({ devVote: '?' });
    lobby.players.find(p => p.id === HOST)!.currentScore = '?';

    expect(estimationManager.advanceNow(lobby.id)).toBe(false);
    expect(lobby.completedTickets).toEqual([]);
  });

  it('closes the ticket with the agreed value', () => {
    const lobby = timeOutIntoDiscussion({ devVote: 3 });

    expect(estimationManager.advanceNow(lobby.id)).toBe(true);
    expect(lobby.gamePhase).toBe('next_level');
    // Phase 63 D-01: Dev 3 + QA 3 sums to 6.
    expect(lobby.completedTickets[0]).toMatchObject({ id: 't1', storyPoints: 6 });
  });

  it('uses the QA value when the lobby has no developers', () => {
    const lobby = timeOutIntoDiscussion();
    lobby.players = lobby.players.filter(p => p.id !== DEV);
    lobby.teams.developers = [];

    expect(estimationManager.advanceNow(lobby.id)).toBe(true);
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

    // Phase 63 D-09: the pick is Developers' recorded value (was participated:false); QA is absent.
    const emitted = finalize(HOST, { developers: 5 });

    expect(emitted.filter(e => e.event === 'game_error')).toEqual([]);
    expect(lobby.gamePhase).toBe('next_level');
    expect(lobby.completedTickets[0]).toMatchObject({ id: 't1', storyPoints: 5 });
    expect(lobby.completedTickets[0].teamBreakdown.developers).toMatchObject({ participated: true, consensusScore: 5 });
    expect(lobby.completedTickets[0].teamBreakdown.qa).toMatchObject({ present: false });
  });

  it('refuses a value on no deck', () => {
    const lobby = spectatorHostAllUnsure();

    const emitted = finalize(HOST, { developers: 7 });

    expect(emitted).toEqual([{ event: 'game_error', data: { message: 'Pick a value from the estimation deck.' } }]);
    expect(lobby.gamePhase).toBe('discussion');
  });

  // Phase 63 D-07/D-09: an all-'?' team needs a deck pick while the agreed QA team stays locked.
  it("an all-'?' team needs a deck pick while QA stays locked (D-07/D-09)", () => {
    const lobby = timeOutIntoDiscussion({ devVote: '?' }); // host voted 3

    // Teams are checked in order (developers, qa), so Developers' pick must be present to reach QA's lock.
    expect(finalize(HOST, { developers: 5, qa: 5 })).toEqual([{ event: 'game_error', data: { message: 'That team has already agreed or did not vote, so its value cannot be picked.' } }]);
    expect(finalize(HOST)).toEqual([{ event: 'game_error', data: { message: 'Pick a value for each team that has not agreed.' } }]);
    expect(lobby.gamePhase).toBe('discussion');

    expect(finalize(HOST, { developers: 5 }).filter(e => e.event === 'game_error')).toEqual([]);
    expect(lobby.gamePhase).toBe('next_level');
    expect(lobby.completedTickets[0]).toMatchObject({ storyPoints: 8 });
  });
});

/**
 * D-16 (WR-04): when no team took part, the host picks ONE deck value for the
 * ticket and every team shows N/A, instead of inventing a value per team.
 */
describe('D-16: one ticket value when nobody took part', () => {
  function nobodyVoted(): Lobby {
    const lobby = timeOutIntoDiscussion(); // Developers never voted; host voted 3 on QA
    const host = lobby.players.find(p => p.id === HOST)!;
    delete host.currentScore; // QA has a member but no vote: both present teams are skipped
    return lobby;
  }

  it('closes with the one ticket pick and no team participating', () => {
    const lobby = nobodyVoted();

    const emitted = finalize(HOST, { storyPoints: 5 });

    expect(emitted.filter(e => e.event === 'game_error')).toEqual([]);
    expect(lobby.gamePhase).toBe('next_level');
    expect(lobby.completedTickets[0]).toMatchObject({ id: 't1', storyPoints: 5 });
    expect(lobby.completedTickets[0].teamBreakdown.developers).toMatchObject({ participated: false, present: true });
    expect(lobby.completedTickets[0].teamBreakdown.qa).toMatchObject({ participated: false, present: true });
    expect(lobby.completedTickets[0].teamBreakdown.developers.consensusScore).toBeUndefined();
  });

  it('refuses an empty finalize with a clear message', () => {
    const lobby = nobodyVoted();
    expect(finalize(HOST)).toEqual([{ event: 'game_error', data: { message: 'No team is taking part in this ticket. Pick one value for the ticket.' } }]);
    expect(lobby.gamePhase).toBe('discussion');
  });

  it('refuses a ticket value once a team voted', () => {
    const lobby = timeOutIntoDiscussion(); // host voted 3 on QA, Developers skipped
    expect(finalize(HOST, { storyPoints: 5 })).toEqual([{ event: 'game_error', data: { message: 'A team voted on this ticket, so pick a value for each team that has not agreed instead.' } }]);
    expect(lobby.gamePhase).toBe('discussion');
  });
});

/**
 * The item each player gets when a ticket closes hangs off
 * estimation:discussion_ended, which only the old EstimationManager emitted.
 * Closing a ticket in gameState now announces it. Consensus XP comes earlier,
 * from revealScores (gameState.consensusRewards.test.ts), so closing must not
 * announce consensus a second time.
 */
describe('closing a ticket announces the ticket end', () => {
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

  it('an agreed ticket gives every player an item, and no second consensus XP', () => {
    const lobby = timeOutIntoDiscussion({ devVote: 3 });
    vi.spyOn(sessionManager, 'getLobby').mockImplementation((id: string) => gs.lobbies.get(id) ?? null as never);
    const xpBefore = { host: progressionManager.getPlayerXP(lobby.id, HOST), dev: progressionManager.getPlayerXP(lobby.id, DEV) };
    const { seen, stop } = capture();

    estimationManager.advanceNow(lobby.id);
    stop();

    expect(seen.filter(e => e.event === 'estimation:full_consensus_reached')).toEqual([]);
    expect(seen.filter(e => e.event === 'estimation:discussion_ended').map(e => e.payload)).toEqual([
      // Phase 63 D-01: finalEstimate is the sum, Dev 3 + QA 3.
      { lobbyId: lobby.id, reason: 'consensus', finalEstimate: 6 },
    ]);
    expect(progressionManager.getPlayerXP(lobby.id, HOST)).toBe(xpBefore.host);
    expect(progressionManager.getPlayerXP(lobby.id, DEV)).toBe(xpBefore.dev);
    expect(seen.filter(e => e.event === 'item:awarded').map(e => e.payload.playerId).sort()).toEqual([DEV, HOST].sort());
    // The ticket is recorded once, by closeTicket.
    expect(lobby.completedTickets).toHaveLength(1);
  });

  it('a host-finalized split vote ends the ticket without consensus XP', () => {
    // Phase 63 D-07: a real QA split settled by the host's QA pick.
    const lobby = timeOutIntoDiscussion({ devVote: 8, qa2Vote: 5 });
    vi.spyOn(sessionManager, 'getLobby').mockImplementation((id: string) => gs.lobbies.get(id) ?? null as never);
    const xpBefore = progressionManager.getPlayerXP(lobby.id, HOST);
    const { seen, stop } = capture();

    finalize(HOST, { qa: 5 });
    stop();

    expect(seen.filter(e => e.event === 'estimation:full_consensus_reached')).toEqual([]);
    expect(seen.filter(e => e.event === 'estimation:discussion_ended').map(e => e.payload)).toEqual([
      { lobbyId: lobby.id, reason: 'host_finalized', finalEstimate: 13 },
    ]);
    expect(progressionManager.getPlayerXP(lobby.id, HOST)).toBe(xpBefore);
    expect(seen.filter(e => e.event === 'item:awarded')).toHaveLength(3);
    expect(lobby.completedTickets).toHaveLength(1);
  });
});
