import React from 'react';
import { render, screen, within, fireEvent } from '@testing-library/react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import { Discussion } from './Discussion';

const mockEmit = vi.fn();
vi.mock('@/lib/stores/useWebSocket', () => ({
  useWebSocket: () => ({ emit: mockEmit, socket: null }),
}));

function setup(estimationSettings?: Record<string, unknown>) {
  const me = {
    id: 'p1',
    name: 'Me',
    team: 'developers',
    avatar: 'wizard',
    isHost: true,
    currentScore: 8,
    hasSubmittedScore: true,
  };
  useGameState.setState({
    currentPlayer: me as any,
    discussionTimer: null,
    currentLobby: {
      id: 'lobby-1',
      gamePhase: 'discussion',
      hostId: 'p1',
      players: [me],
      teams: { developers: [me], qa: [], spectators: [] },
      currentTicket: { id: 't1', title: 'TICKET-1', description: 'desc' },
      ...(estimationSettings ? { estimationSettings } : {}),
    } as any,
  });
  const { container } = render(<Discussion />);
  // Scope to the re-vote grid so vote-tally chips and Advance/Finalize buttons never match.
  const grid = container.querySelector('.fibonacci-grid') as HTMLElement;
  return within(grid.parentElement as HTMLElement);
}

function pickerLabels(scope: ReturnType<typeof within>): string[] {
  return scope
    .getAllByRole('button')
    .map((b: HTMLElement) => b.textContent ?? '')
    .filter((t: string) => t !== 'No Change' && t !== 'Update Vote');
}

describe('Discussion re-vote picker uses the lobby estimation scale', () => {
  beforeEach(() => {
    mockEmit.mockClear();
  });

  it('shows the doubling deck (1..256 and ?) for a doubling scale', () => {
    const scope = setup({ scaleType: 'doubling' });
    expect(pickerLabels(scope)).toEqual(['1', '2', '4', '8', '16', '32', '64', '128', '256', '?']);
  });

  it('shows XS..XL for a tshirt scale and sends the mapped story points', () => {
    const scope = setup({ scaleType: 'tshirt' });
    const labels = pickerLabels(scope);
    expect(labels).toHaveLength(6);
    expect(labels.slice(0, 5).map((l) => l.split(' ')[0])).toEqual(['XS', 'S', 'M', 'L', 'XL']);
    fireEvent.click(scope.getByText(/^M\b/));
    fireEvent.click(scope.getByText('Update Vote'));
    expect(mockEmit).toHaveBeenCalledWith('update_discussion_vote', { score: 5 });
  });

  it('shows the fibonacci deck plus ? when the lobby has no estimation settings', () => {
    const scope = setup();
    const labels = pickerLabels(scope);
    expect(labels).toEqual(expect.arrayContaining(['1', '2', '3', '5', '8', '13', '21']));
    expect(labels[labels.length - 1]).toBe('?');
  });
});
