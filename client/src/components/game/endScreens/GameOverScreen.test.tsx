import React from 'react';
import { render, screen, fireEvent, act, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MemoryRouter } from 'react-router';
import { useGameState } from '@/lib/stores/useGameState';
import { MOBILE_QUERY } from '@/hooks/use-is-mobile';
import { GameOverScreen } from './GameOverScreen';

const { mockEmit } = vi.hoisted(() => ({ mockEmit: vi.fn() }));

vi.mock('@/lib/stores/useWebSocket', () => ({
  useWebSocket: Object.assign(() => ({ emit: mockEmit }), {
    setState: vi.fn(),
    getState: () => ({ socket: { connected: true } }),
  }),
}));
vi.mock('@/components/ui/MusicControls', () => ({ MusicControls: () => <div /> }));
vi.mock('@/components/ui/CinematicBackground', () => ({ CinematicBackground: () => <div /> }));
vi.mock('framer-motion', async (orig) => ({
  ...(await orig<typeof import('framer-motion')>()),
  useReducedMotion: () => false,
  // Stable component per tag so re-renders do not remount.
  motion: (() => {
    const cache: Record<string, any> = {};
    return new Proxy(cache, {
      get: (_t, tag: string) =>
        (cache[tag] ??= ({ initial, animate, transition, whileHover, whileTap, ...rest }: any) =>
          React.createElement(tag, rest)),
    });
  })(),
}));

const tickets = [
  { id: 't1', title: 'One', description: 'd1' },
  { id: 't2', title: 'Two', description: 'desc two' },
  { id: 't3', title: 'Three', description: 'd3' },
];

function setLobby(extra: Record<string, unknown> = {}, isHost = false) {
  useGameState.setState({
    currentLobby: { id: 'L1', hostId: isHost ? 'p1' : 'other', coHostIds: [], tickets, currentTicket: tickets[1], ...extra } as any,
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

describe('GameOverScreen action bar', () => {
  beforeEach(() => {
    mockEmit.mockClear();
  });

  it('host gets only Back to Lobby', () => {
    setLobby({}, true);
    renderScreen();
    const nav = screen.getByRole('navigation', { name: 'Actions' });
    const buttons = within(nav).getAllByRole('button');
    expect(buttons).toHaveLength(1);
    expect(buttons[0].textContent).toBe('Back to Lobby');
    fireEvent.click(buttons[0]);
    expect(mockEmit).toHaveBeenCalledTimes(1);
    expect(mockEmit).toHaveBeenCalledWith('return_to_lobby');
    expect(screen.queryByText(/Waiting for host/)).toBeNull();
    expect(screen.queryByText(/Try Again/)).toBeNull();
  });

  it('non-host gets only Leave Game, which emits leave_lobby once and disables', () => {
    setLobby({}, false);
    renderScreen();
    const nav = screen.getByRole('navigation', { name: 'Actions' });
    const buttons = within(nav).getAllByRole('button');
    expect(buttons).toHaveLength(1);
    expect(buttons[0].textContent).toBe('Leave Game');
    fireEvent.click(buttons[0]);
    fireEvent.click(buttons[0]);
    expect(mockEmit.mock.calls.filter((c) => c[0] === 'leave_lobby')).toHaveLength(1);
  });

  it('shows host actions to a co-host', () => {
    setLobby({ coHostIds: ['p1'] }, false);
    renderScreen();
    const nav = screen.getByRole('navigation', { name: 'Actions' });
    expect(within(nav).getByText('Back to Lobby')).toBeTruthy();
  });

  it('swaps buttons when host status flips after mount', () => {
    setLobby({}, false);
    renderScreen();
    const nav = screen.getByRole('navigation', { name: 'Actions' });
    expect(within(nav).getByText('Leave Game')).toBeTruthy();
    act(() => {
      useGameState.setState({ currentLobby: { ...useGameState.getState().currentLobby, hostId: 'p1' } as any });
    });
    expect(within(nav).getByText('Back to Lobby')).toBeTruthy();
    expect(within(nav).queryByText('Leave Game')).toBeNull();
  });
});

/** Makes useIsMobile() true, as on a phone. Returns the undo. */
function onPhone(): () => void {
  const real = window.matchMedia;
  window.matchMedia = ((query: string) => ({
    matches: query === MOBILE_QUERY,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
  })) as unknown as typeof window.matchMedia;
  return () => {
    window.matchMedia = real;
  };
}

/** The buttons of the bottom bar. */
const barButtons = () =>
  within(screen.getByRole('navigation', { name: 'Actions' }))
    .queryAllByRole('button')
    .map((b) => b.textContent);

describe('GameOverScreen on a phone', () => {
  let restore: () => void;
  beforeEach(() => {
    mockEmit.mockClear();
    restore = onPhone();
  });
  afterEach(() => restore());

  it('the host has one button in the bar, Back to Lobby', () => {
    setLobby({}, true);
    renderScreen();
    expect(barButtons()).toEqual(['Back to Lobby']);
    fireEvent.click(screen.getByRole('button', { name: 'Back to Lobby' }));
    expect(mockEmit).toHaveBeenCalledWith('return_to_lobby');
    expect(screen.getByRole('button', { name: 'Menu' })).toBeTruthy();
  });

  it('without the right the one button is Leave Game', () => {
    setLobby();
    renderScreen();
    expect(barButtons()).toEqual(['Leave Game']);
    expect(screen.getByRole('button', { name: 'Leave Game' }).className).toContain('phone-primary');
  });
});
