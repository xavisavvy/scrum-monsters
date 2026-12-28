import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import { useDiscussion } from './useDiscussion';

const mockEmit = vi.fn();
const mockSocketEmit = vi.fn();
const socket = { emit: mockSocketEmit };
vi.mock('@/lib/stores/useWebSocket', () => ({
  useWebSocket: (selector?: (s: unknown) => unknown) => {
    const state = { emit: mockEmit, socket };
    return selector ? selector(state) : state;
  },
}));

const mk = (id: string, team: string, currentScore?: number | '?') => ({
  id, name: id, team, avatar: 'warrior', hasSubmittedScore: currentScore !== undefined,
  ...(currentScore !== undefined ? { currentScore } : {}),
});
type P = ReturnType<typeof mk>;

function seed(players: P[], { me = players[0], lobby = {} as Record<string, unknown> } = {}) {
  useGameState.setState({ currentPlayer: me as any });
  useGameState.getState().setLobby({
    id: 'L1',
    gamePhase: 'discussion',
    hostId: 'host',
    coHostIds: [],
    players,
    currentTicket: { id: 't1', title: 'T-1', description: 'd' },
    ...lobby,
  } as any);
}

function hook() {
  return renderHook(() => useDiscussion()).result;
}

describe('useDiscussion', () => {
  beforeEach(() => {
    mockEmit.mockClear();
    mockSocketEmit.mockClear();
  });

  it('is null without a lobby, player or ticket', () => {
    useGameState.setState({ currentLobby: null, currentPlayer: null });
    expect(hook().current).toBeNull();
    seed([mk('host', 'developers', 5)], { lobby: { currentTicket: undefined } });
    expect(hook().current).toBeNull();
  });

  it('does not show the vote of the previous ticket as yours', () => {
    seed([mk('host', 'developers'), mk('q', 'qa', 3)], { me: mk('host', 'developers', 5) });
    const result = hook();
    expect(result.current!.ownVote).toBeUndefined();
    act(() => result.current!.select(5));
    expect(result.current!.hasChange).toBe(true);
  });

  it('does not advance a split team', () => {
    seed([mk('host', 'developers', 8), mk('b', 'developers', 3), mk('q', 'qa', 5)]);
    const result = hook();
    const d = result.current!;
    expect(d.statuses.developers.status).toBe('split');
    expect(d.allAgreed).toBe(false);
    expect(d.noTeamTakesPart).toBe(false);
    expect(d.votes.developers.map((p) => p.score)).toEqual([3, 8]);
    expect(d.tallies.developers).toEqual([{ value: 3, count: 1 }, { value: 8, count: 1 }]);
    act(() => d.advance());
    expect(mockSocketEmit).not.toHaveBeenCalled();
    act(() => d.finalize({ developers: 5 }));
    expect(mockSocketEmit).toHaveBeenCalledWith('finalize_estimate', { developers: 5 });
  });

  it('advances once every team agreed, only in discussion', () => {
    seed([mk('host', 'developers', 5), mk('q', 'qa', 3)], {
      lobby: { estimationSettings: { scaleType: 'fibonacci', autoAdvance: true } },
    });
    const d = hook().current!;
    expect(d.allAgreed).toBe(true);
    expect(d.autoAdvance).toBe(true);
    act(() => d.advance());
    expect(mockSocketEmit).toHaveBeenCalledWith('advancePhaseNow', { lobbyId: 'L1', playerId: 'host' });

    mockSocketEmit.mockClear();
    seed([mk('host', 'developers', 5)], { lobby: { gamePhase: 'battle' } });
    const inBattle = hook().current!;
    act(() => inBattle.advance());
    expect(mockSocketEmit).not.toHaveBeenCalled();
  });

  it("is not agreed when every vote is '?'", () => {
    seed([mk('host', 'developers', '?'), mk('q', 'qa', '?')]);
    const d = hook().current!;
    expect(d.statuses.developers.status).toBe('unsure');
    expect(d.allAgreed).toBe(false);
    expect(d.noTeamTakesPart).toBe(false);
  });

  it('reports when no team takes part', () => {
    seed([mk('host', 'spectators'), mk('d', 'developers'), mk('q', 'qa')]);
    const d = hook().current!;
    expect(d.noTeamTakesPart).toBe(true);
    expect(d.allAgreed).toBe(false);
  });

  it('uses the published statuses for the current ticket', () => {
    const teamStatuses = {
      developers: { status: 'agreed', value: 5, votedValues: [5] },
      qa: { status: 'absent', votedValues: [] },
    };
    seed([mk('host', 'developers', 3), mk('d', 'developers', 5)], {
      lobby: { discussionStatus: { ticketId: 't1', teamStatuses } },
    });
    expect(hook().current!.allAgreed).toBe(true);
  });

  it('gives a spectator with run_round the round actions but no vote', () => {
    seed([mk('host', 'spectators'), mk('d', 'developers', 5)]);
    const d = hook().current!;
    expect(d.canRunRound).toBe(true);
    expect(d.canVote).toBe(false);
    expect(d.options).toEqual([]);
    act(() => d.select(5));
    act(() => d.updateVote());
    expect(mockEmit).not.toHaveBeenCalled();
  });

  it('gives a spectator without run_round nothing to do', () => {
    seed([mk('s', 'spectators'), mk('d', 'developers', 5)]);
    const d = hook().current!;
    expect(d.canRunRound).toBe(false);
    expect(d.canVote).toBe(false);
  });

  it('starts from your own vote and sends a change in story points', () => {
    seed([mk('me', 'developers', 8)], { lobby: { estimationSettings: { scaleType: 'tshirt' } } });
    const result = hook();
    expect(result.current!.selected).toBe(8);
    expect(result.current!.ownVote).toBe(8);
    expect(result.current!.hasChange).toBe(false);
    const m = result.current!.options.find((o) => o.option === 'M')!;
    expect(m).toMatchObject({ value: 5, label: 'M (5pt)' });
    expect(result.current!.options.at(-1)).toMatchObject({ option: '?', value: '?' });
    act(() => result.current!.select(m.value));
    expect(result.current!.hasChange).toBe(true);
    act(() => result.current!.updateVote());
    expect(mockEmit).toHaveBeenCalledWith('update_discussion_vote', { score: 5 });
  });

  it('does not render its user again on a boss HP change', () => {
    seed([mk('host', 'developers', 5), mk('q', 'qa', 3)], { lobby: { boss: { currentHealth: 100 } } });
    let renders = 0;
    renderHook(() => {
      renders++;
      return useDiscussion();
    });
    const before = renders;
    const lobby = useGameState.getState().currentLobby!;
    act(() => {
      useGameState.getState().setLobby({ ...lobby, boss: { currentHealth: 40 } as any });
    });
    expect(useGameState.getState().currentLobby!.boss).toMatchObject({ currentHealth: 40 });
    expect(renders).toBe(before);
  });
});
