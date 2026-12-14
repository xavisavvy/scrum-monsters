import React from 'react';
import { render, screen, fireEvent, act, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter } from 'react-router';
import { useGameState } from '@/lib/stores/useGameState';
import { GameOverScreen } from './GameOverScreen';

const { mockEmit } = vi.hoisted(() => ({ mockEmit: vi.fn() }));

vi.mock('@/lib/stores/useWebSocket', () => ({
  useWebSocket: Object.assign(() => ({ emit: mockEmit }), { setState: vi.fn() }),
}));
vi.mock('@/components/ui/MusicControls', () => ({ MusicControls: () => <div /> }));
vi.mock('@/components/ui/CinematicBackground', () => ({ CinematicBackground: () => <div /> }));
vi.mock('framer-motion', async (orig) => ({
  ...(await orig<typeof import('framer-motion')>()),
  useReducedMotion: () => false,
  motion: {
    div: ({ initial, animate, transition, ...rest }: any) => <div {...rest} />,
  },
}));

const tickets = [
  { id: 't1', title: 'One', description: 'd1' },
  { id: 't2', title: 'Two', description: 'desc two' },
  { id: 't3', title: 'Three', description: 'd3' },
];

function setLobby(extra: Record<string, unknown> = {}, isHost = false) {
  useGameState.setState({
    currentLobby: { id: 'L1', tickets, currentTicket: tickets[1], ...extra } as any,
    currentPlayer: { id: 'p1', isHost } as any,
  });
}

function renderScreen(props: React.ComponentProps<typeof GameOverScreen> = {}) {
  return render(
    <MemoryRouter>
      <GameOverScreen {...props} />
    </MemoryRouter>,
  );
}

describe('GameOverScreen content', () => {
  beforeEach(() => {
    mockEmit.mockClear();
    setLobby();
  });

  it('is neutral without slots', () => {
    const { container } = renderScreen();
    expect(screen.getByTestId('game-over-screen')).toBeTruthy();
    expect(screen.getAllByText('Session ended').length).toBeGreaterThan(0);
    expect(screen.queryByText(/Total Party Kill/)).toBeNull();
    expect(container.querySelector('img')).toBeNull();
    expect(screen.queryByText(/proven too powerful/)).toBeNull();
  });

  it('renders slots in order and report after Current Objective', () => {
    renderScreen({
      art: <div data-testid="a" />,
      headline: <div data-testid="h" />,
      subhead: <div data-testid="s" />,
      report: <div data-testid="r" />,
    });
    const order = ['a', 'h', 's', 'r'].map((id) => screen.getByTestId(id));
    for (let i = 0; i < order.length - 1; i++) {
      expect(
        order[i].compareDocumentPosition(order[i + 1]) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }
    const objective = screen.getByText('Current Objective');
    expect(
      objective.compareDocumentPosition(screen.getByTestId('r')) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('shows the Current Objective with its index', () => {
    renderScreen();
    expect(screen.getByText('Ticket #2 of 3')).toBeTruthy();
    expect(screen.getByText('Two')).toBeTruthy();
    expect(screen.getByText('desc two')).toBeTruthy();
  });

  it('shows ? for a ticket not in the list and hides the card with no ticket', () => {
    setLobby({ currentTicket: { id: 'x', title: 'X', description: '' } });
    const { unmount } = renderScreen();
    expect(screen.getByText('Ticket #? of 3')).toBeTruthy();
    unmount();
    setLobby({ currentTicket: undefined });
    renderScreen();
    expect(screen.queryByText('Current Objective')).toBeNull();
  });

  it('links the title for an https Jira base URL', () => {
    setLobby({ jiraSettings: { baseUrl: 'https://jira.example.com/browse/' } });
    renderScreen();
    const link = screen.getByRole('link', { name: 'Two' });
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('drops the dead estimate form (D-15)', () => {
    setLobby({}, true);
    renderScreen();
    expect(screen.queryByText(/Submit Your Estimate/)).toBeNull();
    expect(screen.queryByText(/Even in defeat/)).toBeNull();
    expect(screen.queryByText(/You can still vote/)).toBeNull();
    expect(screen.queryByRole('button', { name: /Submit Score/ })).toBeNull();
  });
});
