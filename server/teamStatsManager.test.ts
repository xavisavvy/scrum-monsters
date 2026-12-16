import { describe, it, expect } from 'vitest';
import { TeamStatsManager, TeamPerformanceEntry } from './teamStatsManager.js';
import type { CompletedTicket, Lobby, TeamStats, TeamType } from '../shared/gameEvents.js';

// Team stats are only exercised through these static methods in Phase 63:
// no live path calls trackPlayerPerformance yet (Phase 62 wires it).

function zeroStats(): TeamStats {
  return {
    totalStoryPoints: 0,
    ticketsCompleted: 0,
    averageEstimationTime: 0,
    consensusRate: 0,
    accuracyScore: 0,
    participationRate: 0,
    achievements: [],
    currentStreak: 0,
    bestStreak: 0,
  };
}

function closedTicket(storyPoints: number, dev?: number, qa?: number): CompletedTicket {
  return {
    id: 't1',
    title: 'T',
    description: '',
    storyPoints,
    completedAt: new Date().toISOString(),
    teamBreakdown: {
      developers: { participated: true, consensusScore: dev },
      qa: { participated: true, consensusScore: qa },
    },
  };
}

function makeLobby(completed: CompletedTicket[], currentTicketPoints?: number): Lobby {
  return {
    completedTickets: completed,
    currentTicket: currentTicketPoints === undefined ? null : { storyPoints: currentTicketPoints },
    teams: { developers: ['d1'], qa: ['q1'], spectators: [] },
    teamCompetition: {
      developers: zeroStats(),
      qa: zeroStats(),
      currentRound: 0,
      winnerHistory: [],
      seasonStart: new Date().toISOString(),
    },
  } as unknown as Lobby;
}

function entry(team: TeamType): TeamPerformanceEntry {
  return { team, estimationTime: 10, accuracy: 0.5, participationRate: 1, consensusAchieved: false };
}

describe('TeamStatsManager.updateTeamCompetitionStats (D-02)', () => {
  it('adds the last completed ticket summed value to each team', () => {
    const lobby = makeLobby([closedTicket(13, 5, 8)]);
    TeamStatsManager.updateTeamCompetitionStats(lobby, [entry('developers'), entry('qa')]);
    expect(lobby.teamCompetition.developers.totalStoryPoints).toBe(13);
    expect(lobby.teamCompetition.qa.totalStoryPoints).toBe(13);
  });

  it('ignores lobby.currentTicket.storyPoints', () => {
    const lobby = makeLobby([closedTicket(13, 5, 8)], 99);
    TeamStatsManager.updateTeamCompetitionStats(lobby, [entry('developers'), entry('qa')]);
    expect(lobby.teamCompetition.developers.totalStoryPoints).toBe(13);
  });

  it('leaves totals unchanged and does not throw with no completed tickets', () => {
    const lobby = makeLobby([], 99);
    expect(() =>
      TeamStatsManager.updateTeamCompetitionStats(lobby, [entry('developers'), entry('qa')])
    ).not.toThrow();
    expect(lobby.teamCompetition.developers.totalStoryPoints).toBe(0);
    expect(lobby.teamCompetition.qa.totalStoryPoints).toBe(0);
  });

  it('still increments ticketsCompleted once per team entry', () => {
    const lobby = makeLobby([closedTicket(13, 5, 8)]);
    TeamStatsManager.updateTeamCompetitionStats(lobby, [entry('developers'), entry('qa')]);
    expect(lobby.teamCompetition.developers.ticketsCompleted).toBe(1);
    expect(lobby.teamCompetition.qa.ticketsCompleted).toBe(1);
  });
});

describe('TeamStatsManager.calculatePerformanceData (D-03)', () => {
  const perf = (team: TeamType, score: number | '?') => ({ estimationTime: 1000, score, team });
  const find = (data: TeamPerformanceEntry[], team: TeamType) => data.find(d => d.team === team)!;

  it('measures each team against its own value, not the combined sum', () => {
    const lobby = makeLobby([closedTicket(13, 5, 8)]);
    const data = TeamStatsManager.calculatePerformanceData(
      lobby,
      new Map([['d1', perf('developers', 5)], ['q1', perf('qa', 8)]])
    );
    expect(find(data, 'developers').accuracy).toBe(1);
    expect(find(data, 'qa').accuracy).toBe(1);
  });

  it('scores a developer vote of 3 against Dev 5 as 0.6', () => {
    const lobby = makeLobby([closedTicket(13, 5, 8)]);
    const data = TeamStatsManager.calculatePerformanceData(
      lobby,
      new Map([['d1', perf('developers', 3)]])
    );
    expect(find(data, 'developers').accuracy).toBeCloseTo(0.6);
  });

  it('uses 0 as baseline when a team consensusScore is undefined', () => {
    const lobby = makeLobby([closedTicket(5, 5, undefined)]);
    const data = TeamStatsManager.calculatePerformanceData(
      lobby,
      new Map([['q1', perf('qa', 8)]])
    );
    // diff 8, maxDiff 8 -> accuracy 0
    expect(find(data, 'qa').accuracy).toBe(0);
  });

  it('uses 0 baseline with no completed tickets without throwing', () => {
    const lobby = makeLobby([]);
    expect(() =>
      TeamStatsManager.calculatePerformanceData(lobby, new Map([['d1', perf('developers', 5)]]))
    ).not.toThrow();
  });

  it("excludes '?' votes from accuracy and keeps consensus logic", () => {
    const lobby = makeLobby([closedTicket(13, 5, 8)]);
    const data = TeamStatsManager.calculatePerformanceData(
      lobby,
      new Map([['d1', perf('developers', 5)], ['d2', perf('developers', '?')], ['d3', perf('developers', 5)]])
    );
    const dev = find(data, 'developers');
    expect(dev.accuracy).toBe(1);
    expect(dev.consensusAchieved).toBe(true);
  });
});
