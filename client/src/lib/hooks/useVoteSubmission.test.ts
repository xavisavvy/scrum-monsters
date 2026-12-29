import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { toast } from 'sonner';
import { useGameState } from '@/lib/stores/useGameState';
import { useVoteSubmission, VOTE_CONFIRM_TIMEOUT_MS } from './useVoteSubmission';

const mockEmit = vi.fn();
vi.mock('@/lib/stores/useWebSocket', () => ({
  useWebSocket: (selector?: (s: unknown) => unknown) => {
    const state = { emit: mockEmit };
    return selector ? selector(state) : state;
  },
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const mk = (id: string, team: string, hasSubmittedScore = false) => ({
  id, name: id, team, avatar: 'wizard', hasSubmittedScore,
});

function seed(players = [mk('p1', 'developers'), mk('p2', 'qa')], estimationSettings?: unknown) {
  useGameState.setState({
    currentPlayer: players[0] as any,
    currentLobby: { id: 'L1', gamePhase: 'battle', players, estimationSettings } as any,
  });
}

/** The server's view of who has voted (p1 is the viewer). */
function serverVoted(voted: boolean) {
  const lobby = useGameState.getState().currentLobby!;
  act(() => {
    useGameState.setState({
      currentLobby: {
        ...lobby,
        players: lobby.players.map(p => (p.id === 'p1' ? { ...p, hasSubmittedScore: voted } : p)),
      },
    });
  });
}

describe('useVoteSubmission', () => {
  beforeEach(() => {
    mockEmit.mockClear();
    vi.mocked(toast.success).mockClear();
  });

  it('gives the deck back when the lobby never gets the vote, and keeps the pick', () => {
    vi.useFakeTimers();
    try {
      seed();
      const { result } = renderHook(() => useVoteSubmission({ toast: false }));
      act(() => result.current.select(5));
      act(() => result.current.submit());
      expect(result.current.submitted).toBe(true);
      act(() => vi.advanceTimersByTime(VOTE_CONFIRM_TIMEOUT_MS));
      expect(result.current.submitted).toBe(false);
      expect(result.current.selected).toBe(5);
      expect(toast.error).toHaveBeenCalledTimes(1);

      act(() => result.current.submit());
      serverVoted(true);
      act(() => vi.advanceTimersByTime(VOTE_CONFIRM_TIMEOUT_MS * 2));
      expect(result.current.submitted).toBe(true);
      expect(toast.error).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not wait for offline players or spectators', () => {
    seed([mk('p1', 'developers'), mk('p2', 'qa'), mk('p3', 'qa'), mk('p4', 'spectators')]);
    useGameState.setState({ currentLobby: { ...useGameState.getState().currentLobby!, offlinePlayerIds: ['p3'] } as any });
    expect(renderHook(() => useVoteSubmission()).result.current.waitingFor).toBe(2);
  });

  it('submits a Fibonacci value with a toast', () => {
    seed();
    const { result } = renderHook(() => useVoteSubmission());
    expect(result.current.options.map(o => o.label).at(-1)).toBe('?');
    act(() => result.current.select(5));
    expect(result.current.submittedLabel).toBeNull();
    act(() => result.current.submit());
    expect(mockEmit).toHaveBeenCalledWith('submit_score', { score: 5 });
    expect(result.current.submitted).toBe(true);
    expect(result.current.submittedLabel).toBe('5');
    expect(toast.success).toHaveBeenCalledWith(
      'Estimate Submitted!',
      expect.objectContaining({ description: 'You voted 5 story points' }),
    );
  });

  it('sends a T-shirt size as points and labels it without them', () => {
    seed(undefined, { scaleType: 'tshirt' });
    const { result } = renderHook(() => useVoteSubmission());
    expect(result.current.options.find(o => o.value === 'M')?.label).toBe('M (5pt)');
    act(() => result.current.select('M'));
    act(() => result.current.submit());
    expect(mockEmit).toHaveBeenCalledWith('submit_score', { score: 5 });
    expect(result.current.submittedLabel).toBe('M');
  });

  it("submits '?'", () => {
    seed();
    const { result } = renderHook(() => useVoteSubmission());
    act(() => result.current.select('?'));
    act(() => result.current.submit());
    expect(mockEmit).toHaveBeenCalledWith('submit_score', { score: '?' });
    expect(result.current.submittedLabel).toBe('?');
  });

  it('does nothing with nothing picked', () => {
    seed();
    const { result } = renderHook(() => useVoteSubmission());
    act(() => result.current.submit());
    expect(mockEmit).not.toHaveBeenCalled();
    expect(result.current.submitted).toBe(false);
  });

  it('does not know the value after a reload', () => {
    seed([mk('p1', 'developers', true), mk('p2', 'qa')]);
    const { result } = renderHook(() => useVoteSubmission());
    expect(result.current.submitted).toBe(true);
    expect(result.current.submittedLabel).toBeNull();
    expect(result.current.selected).toBeNull();
  });

  it('sends no toast with toast false', () => {
    seed();
    const { result } = renderHook(() => useVoteSubmission({ toast: false }));
    act(() => result.current.select(3));
    act(() => result.current.submit());
    expect(mockEmit).toHaveBeenCalledWith('submit_score', { score: 3 });
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('resets when a new round starts', () => {
    seed();
    const { result } = renderHook(() => useVoteSubmission());
    act(() => result.current.select(8));
    act(() => result.current.submit());
    serverVoted(true);
    serverVoted(false);
    expect(result.current.submitted).toBe(false);
    expect(result.current.selected).toBeNull();
    expect(result.current.submittedLabel).toBeNull();
  });

  it('counts votes by team and leaves spectators out', () => {
    seed([
      mk('p1', 'developers', true),
      mk('p2', 'developers'),
      mk('p3', 'qa'),
      mk('p4', 'spectators'),
    ]);
    const { result } = renderHook(() => useVoteSubmission());
    expect(result.current.teams).toEqual({
      dev: { voted: 1, total: 2 },
      qa: { voted: 0, total: 1 },
      all: { voted: 1, total: 3 },
    });
    expect(result.current.waitingFor).toBe(2);
  });
});
