import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import { PlayerHUD } from './PlayerHUD';

const mockEmit = vi.fn();
vi.mock('@/lib/stores/useWebSocket', () => ({
  useWebSocket: (selector?: (s: unknown) => unknown) => {
    const state = { emit: mockEmit };
    return selector ? selector(state) : state;
  },
}));
vi.mock('@/components/tutorial/HelpMenu', () => ({ HelpMenu: () => null }));
vi.mock('./XPBar', () => ({ XPBar: () => null }));

function seed(gamePhase: string, isHost: boolean, coHost = false) {
  const me = { id: 'p1', name: 'Me', avatar: 'wizard', team: 'developers', isHost };
  useGameState.setState({
    currentPlayer: me as any,
    currentLobby: {
      id: 'L1',
      hostId: isHost ? 'p1' : 'other',
      coHostIds: coHost ? ['p1'] : [],
      gamePhase,
      tickets: [],
      completedTickets: [],
      playerCombatStates: {},
      players: [me],
    } as any,
  });
}

describe('PlayerHUD host buttons', () => {
  beforeEach(() => mockEmit.mockClear());

  it.each(['battle', 'scoring', 'reveal', 'discussion'])('host sees Abandon Quest in %s', phase => {
    seed(phase, true);
    render(<PlayerHUD />);
    expect(screen.getByText('Abandon Quest')).toBeTruthy();
  });

  it.each(['next_level', 'victory', 'game_over'])('host sees no end-phase buttons in %s', phase => {
    seed(phase, true);
    render(<PlayerHUD />);
    expect(screen.queryByText('Abandon Quest')).toBeNull();
    expect(screen.queryByText('Return Home')).toBeNull();
    expect(screen.queryByText('Next Level')).toBeNull();
  });

  it('co-host sees Abandon Quest', () => {
    seed('battle', false, true);
    render(<PlayerHUD />);
    expect(screen.getByText('Abandon Quest')).toBeTruthy();
  });

  it('non-host sees no Abandon Quest', () => {
    seed('battle', false);
    render(<PlayerHUD />);
    expect(screen.queryByText('Abandon Quest')).toBeNull();
  });

  it('offers Nudge while someone else still has to vote, in battle only', () => {
    const others = () => useGameState.setState(s => ({
      currentLobby: { ...s.currentLobby!, players: [...s.currentLobby!.players, { id: 'p2', name: 'Ada', avatar: 'wizard', team: 'developers' } as any] },
    }));
    seed('battle', true);
    others();
    const { unmount } = render(<PlayerHUD />);
    fireEvent.click(screen.getByRole('button', { name: "Nudge 1 player who hasn't voted" }));
    expect(mockEmit).toHaveBeenCalledWith('nudge_players');
    unmount();

    seed('discussion', true);
    others();
    render(<PlayerHUD />);
    expect(screen.queryByTestId('nudge-button')).toBeNull();
  });

  it('confirming abandon emits abandon_quest', () => {
    seed('battle', true);
    render(<PlayerHUD />);
    fireEvent.click(screen.getByText('Abandon Quest'));
    // The modal's confirm button is also labelled "Abandon Quest" and renders after the HUD one.
    const matches = screen.getAllByText('Abandon Quest');
    expect(matches.length).toBe(2);
    fireEvent.click(matches[1]);
    expect(mockEmit).toHaveBeenCalledWith('abandon_quest');
  });
});
