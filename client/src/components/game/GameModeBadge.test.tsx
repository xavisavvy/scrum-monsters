import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('@/lib/stores/useWebSocket', () => ({
  useWebSocket: () => ({ emit: vi.fn(), socket: { on: vi.fn(), off: vi.fn() } }),
}));
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));

import { GameModeBadge, LobbyGameModeBar } from './GameModeBadge';
import { getStartButtonLabel } from './gameModeCopy';
import { useGameState } from '@/lib/stores/useGameState';

function seed(viewerId: string, gameMode?: 'battle' | 'simple') {
  useGameState.setState({
    currentPlayer: { id: viewerId, name: viewerId } as any,
    currentLobby: {
      id: 'l',
      hostId: 'host',
      coHostIds: ['co'],
      players: [],
      gamePhase: 'lobby',
      ...(gameMode ? { gameMode } : {}),
    } as any,
  });
}

describe('GameModeBadge', () => {
  it('shows the Simple badge and hint', () => {
    seed('p2', 'simple');
    render(<GameModeBadge />);
    expect(screen.getByRole('status').getAttribute('aria-label')).toBe('Game mode: Simple');
    expect(screen.getByText('🃏 Simple')).toBeTruthy();
    expect(screen.getByText('No boss: just estimate together.')).toBeTruthy();
  });

  it('shows the Battle badge and hint', () => {
    seed('p2', 'battle');
    render(<GameModeBadge />);
    expect(screen.getByRole('status').getAttribute('aria-label')).toBe('Game mode: Battle');
    expect(screen.getByText('Fight bosses as you estimate.')).toBeTruthy();
  });

  it('falls back to Battle for a legacy lobby', () => {
    seed('p2');
    render(<GameModeBadge />);
    expect(screen.getByRole('status').getAttribute('aria-label')).toBe('Game mode: Battle');
  });
});

describe('LobbyGameModeBar', () => {
  it('plain player sees no toggle', () => {
    seed('p2', 'battle');
    render(<LobbyGameModeBar />);
    expect(screen.getByRole('status')).toBeTruthy();
    expect(screen.queryByRole('radiogroup')).toBeNull();
  });

  it.each(['host', 'co'])('%s sees the toggle', (id) => {
    seed(id, 'battle');
    render(<LobbyGameModeBar />);
    expect(screen.getByRole('status')).toBeTruthy();
    expect(screen.getByRole('radiogroup')).toBeTruthy();
  });
});

describe('getStartButtonLabel (D-25)', () => {
  it('labels by mode and ticket count', () => {
    expect(getStartButtonLabel('simple', 3)).toBe('Start Estimating! (3 tickets)');
    expect(getStartButtonLabel('simple', 1)).toBe('Start Estimating! (1 ticket)');
    expect(getStartButtonLabel('battle', 3)).toBe('Begin Battle! (3 tickets)');
    expect(getStartButtonLabel('battle', 1)).toBe('Begin Battle! (1 ticket)');
  });
});
