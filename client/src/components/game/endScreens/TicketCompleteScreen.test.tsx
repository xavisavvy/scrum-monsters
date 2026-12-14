import React from 'react';
import { render, screen, within, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import { formatTicketResult } from './formatResults';
import { TicketCompleteScreen } from './TicketCompleteScreen';

const mockEmit = vi.fn();
vi.mock('@/lib/stores/useWebSocket', () => ({
  useWebSocket: () => ({ emit: mockEmit }),
}));
vi.mock('@/components/ui/MusicControls', () => ({ MusicControls: () => null }));
vi.mock('@/components/ui/CinematicBackground', () => ({ CinematicBackground: () => null }));
vi.mock('framer-motion', async (orig) => ({
  ...(await orig<typeof import('framer-motion')>()),
  motion: { div: ({ initial, animate, transition, ...rest }: any) => <div {...rest} /> },
}));

const t = (id: string) => ({ id, title: `Title ${id}`, description: `Desc ${id}` });
const c1 = {
  ...t('t1'),
  storyPoints: 5,
  teamBreakdown: {
    developers: { participated: true, consensusScore: 5 },
    qa: { participated: true, consensusScore: 3 },
  },
};

function seed(opts: { isHost?: boolean; completed?: unknown; current?: unknown } = {}) {
  const me = { id: 'p1', name: 'Me', team: 'developers', avatar: 'wizard', isHost: opts.isHost ?? true };
  useGameState.setState({
    currentPlayer: me as any,
    currentLobby: {
      id: 'l1',
      gamePhase: 'next_level',
      hostId: 'p1',
      players: [me],
      tickets: [t('t1'), t('t2'), t('t3')],
      completedTickets: 'completed' in opts ? opts.completed : [c1],
      currentTicket: 'current' in opts ? opts.current : t('t2'),
    } as any,
  });
}

describe('TicketCompleteScreen content', () => {
  beforeEach(() => {
    mockEmit.mockClear();
  });

  it('renders completed ticket, progress and up next', () => {
    seed();
    render(<TicketCompleteScreen />);
    expect(screen.getByTestId('ticket-complete-screen')).toBeTruthy();
    expect(screen.getAllByText('Objective Complete!').length).toBeGreaterThan(0);
    const row = screen.getByTestId('ticket-result-row');
    expect(row.getAttribute('data-variant')).toBe('detail');
    expect(within(row).getByText('Title t1')).toBeTruthy();
    expect(within(row).getByText('Desc t1')).toBeTruthy();
    expect(screen.getByText('Progress: 1 / 3')).toBeTruthy();
    expect(screen.getByText('Up next:').parentElement?.textContent).toContain('Title t2');
  });

  it('omits Up next when currentTicket is missing or already completed', () => {
    seed({ current: undefined });
    const { unmount } = render(<TicketCompleteScreen />);
    expect(screen.queryByText('Up next:')).toBeNull();
    unmount();
    seed({ current: t('t1') });
    render(<TicketCompleteScreen />);
    expect(screen.queryByText('Up next:')).toBeNull();
  });

  it('is neutral without slots', () => {
    seed();
    const { container } = render(<TicketCompleteScreen />);
    expect(screen.queryByText(/Boss Defeated/)).toBeNull();
    expect(container.querySelector('img')).toBeNull();
  });

  it('renders slots in position', () => {
    seed();
    render(
      <TicketCompleteScreen
        art={<div data-testid="art" />}
        headline={<div data-testid="hl" />}
        report={<div data-testid="rp" />}
      />,
    );
    const row = screen.getByTestId('ticket-result-row');
    expect(screen.getByTestId('art').compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByTestId('hl').compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(row.compareDocumentPosition(screen.getByTestId('rp')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('handles missing completedTickets', () => {
    seed({ completed: undefined });
    render(<TicketCompleteScreen />);
    expect(screen.getByText('Progress: 0 / 3')).toBeTruthy();
    expect(screen.queryByTestId('ticket-result-row')).toBeNull();
  });

  it('returns null without a lobby', () => {
    useGameState.setState({ currentLobby: null as any });
    const { container } = render(<TicketCompleteScreen />);
    expect(container.innerHTML).toBe('');
  });
});
