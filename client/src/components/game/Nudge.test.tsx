import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NUDGE_COOLDOWN_MS } from '@shared/nudge';
import { useGameState } from '@/lib/stores/useGameState';
import { NudgeButton, ReadyCount } from './Nudge';

const emit = vi.hoisted(() => vi.fn());
vi.mock('@/lib/stores/useWebSocket', () => ({
  useWebSocket: (select: (s: { emit: typeof emit }) => unknown) => select({ emit }),
}));

const player = (id: string, extra = {}) => ({ id, name: id, team: 'developers', hasSubmittedScore: false, ...extra });

function seed(me: string, gamePhase: string, players: object[]) {
  useGameState.setState({
    currentPlayer: { id: me } as any,
    currentLobby: { id: 'L1', hostId: 'host', coHostIds: ['co'], gamePhase, players } as any,
  });
}

describe('nudging', () => {
  beforeEach(() => {
    emit.mockClear();
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it('counts who is ready, and says when all are', () => {
    seed('a', 'lobby', [player('host', { isReady: true }), player('a')]);
    const { rerender } = render(<ReadyCount />);
    expect(screen.getByTestId('ready-count')).toHaveTextContent('1 of 2 ready');
    act(() => seed('a', 'lobby', [player('host', { isReady: true }), player('a', { isReady: true })]));
    expect(screen.getByTestId('ready-count')).toHaveTextContent('All 2 ready');
    act(() => seed('a', 'lobby', [player('host')]));
    rerender(<ReadyCount />);
    expect(screen.queryByTestId('ready-count')).toBeNull();
  });

  it('sends one nudge, then waits out the cooldown', () => {
    seed('host', 'lobby', [player('host'), player('a'), player('b')]);
    render(<NudgeButton />);
    const button = screen.getByRole('button', { name: "Nudge 2 players who aren't ready" });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(emit.mock.calls).toEqual([['nudge_players']]);
    expect(button).toHaveAccessibleName('Nudge sent');
    act(() => { vi.advanceTimersByTime(NUDGE_COOLDOWN_MS); });
    fireEvent.click(button);
    expect(emit).toHaveBeenCalledTimes(2);
  });

  it('is there for a co-host in a round, not for players or when only you are missing', () => {
    const round = [player('host', { hasSubmittedScore: true }), player('co'), player('a')];
    seed('co', 'battle', round);
    render(<NudgeButton />);
    expect(screen.getByRole('button', { name: "Nudge 1 player who hasn't voted" })).toBeInTheDocument();
    act(() => seed('a', 'battle', round));
    expect(screen.queryByRole('button')).toBeNull();
    act(() => seed('co', 'battle', [player('host', { hasSubmittedScore: true }), player('co')]));
    expect(screen.queryByRole('button')).toBeNull();
  });
});
