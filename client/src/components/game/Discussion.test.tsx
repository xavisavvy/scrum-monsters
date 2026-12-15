import React from 'react';
import { render, screen, within, fireEvent } from '@testing-library/react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import { Discussion } from './Discussion';

const mockEmit = vi.fn();
const mockSocketEmit = vi.fn();
vi.mock('@/lib/stores/useWebSocket', () => ({
  useWebSocket: () => ({ emit: mockEmit, socket: { emit: mockSocketEmit } }),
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

describe('Discussion host finalize (UAT lead G7J5W0: stuck in discussion)', () => {
  beforeEach(() => {
    mockSocketEmit.mockClear();
  });

  // Voting timed out: host (QA) voted 3, the Developers player never voted, so
  // there is no consensus and no discussion timer.
  function renderTimedOutDiscussion(meIsHost: boolean, coHost = false) {
    const host = { id: 'host', name: 'Host', team: 'qa', avatar: 'paladin', isHost: true, currentScore: 3, hasSubmittedScore: true };
    const dev = { id: 'dev', name: 'Dev', team: 'developers', avatar: 'warrior', isHost: false, hasSubmittedScore: false };
    useGameState.setState({
      currentPlayer: (meIsHost ? host : dev) as any,
      currentLobby: {
        id: 'lobby-1',
        gamePhase: 'discussion',
        hostId: 'host',
        coHostIds: coHost ? ['dev'] : [],
        players: [host, dev],
        teams: { developers: [dev], qa: [host], spectators: [] },
        currentTicket: { id: 't1', title: 'TICKET-1', description: 'desc' },
      } as any,
    });
    return render(<Discussion />);
  }

  it('shows the host the voted values and sends the pick', () => {
    renderTimedOutDiscussion(true);
    expect(screen.getByText('Finalize with a voted value:')).toBeTruthy();
    expect(screen.queryByText('Advance Now (Host)')).toBeNull();

    const finalizeRow = screen.getByText('Finalize with a voted value:').parentElement as HTMLElement;
    fireEvent.click(within(finalizeRow).getByRole('button', { name: '3' }));
    expect(mockSocketEmit).toHaveBeenCalledWith('finalize_estimate', { estimate: 3 });
  });

  it('shows a co-host the finalize buttons', () => {
    renderTimedOutDiscussion(false, true);
    expect(screen.getByText('Finalize with a voted value:')).toBeTruthy();
  });

  it('does not show finalize buttons to other players', () => {
    renderTimedOutDiscussion(false);
    expect(screen.queryByText('Finalize with a voted value:')).toBeNull();
  });
});

describe('Discussion host finalize when nobody gave a number', () => {
  beforeEach(() => {
    mockSocketEmit.mockClear();
  });

  // Spectator host; the only player voted '?'. The host has no vote to change
  // and there is no voted number to finalize with.
  function renderAllUnsure(estimationSettings?: unknown) {
    const host = { id: 'host', name: 'Host', team: 'spectators', avatar: 'paladin', isHost: true };
    const dev = { id: 'dev', name: 'Dev', team: 'developers', avatar: 'warrior', isHost: false, currentScore: '?', hasSubmittedScore: true };
    useGameState.setState({
      currentPlayer: host as any,
      currentLobby: {
        id: 'lobby-1',
        gamePhase: 'discussion',
        hostId: 'host',
        players: [host, dev],
        teams: { developers: [dev], qa: [], spectators: [host] },
        currentTicket: { id: 't1', title: 'TICKET-1', description: 'desc' },
        estimationSettings,
      } as any,
    });
    return render(<Discussion />);
  }

  it('offers the spectator host the deck and sends the pick', () => {
    renderAllUnsure({ scaleType: 'fibonacci' });
    const label = screen.getByText('Nobody gave a number. Finalize with:');
    const row = label.parentElement as HTMLElement;

    fireEvent.click(within(row).getByRole('button', { name: '5' }));
    expect(mockSocketEmit).toHaveBeenCalledWith('finalize_estimate', { estimate: 5 });
  });

  it('sends T-shirt sizes as their story points', () => {
    renderAllUnsure({ scaleType: 'tshirt' });
    const row = screen.getByText('Nobody gave a number. Finalize with:').parentElement as HTMLElement;

    fireEvent.click(within(row).getByRole('button', { name: 'M (5pt)' }));
    expect(mockSocketEmit).toHaveBeenCalledWith('finalize_estimate', { estimate: 5 });
  });

  it('offers only values the server accepts when the lobby has no settings', () => {
    renderAllUnsure(undefined);
    const row = screen.getByText('Nobody gave a number. Finalize with:').parentElement as HTMLElement;
    const labels = within(row).getAllByRole('button').map((b) => b.textContent);

    expect(labels).toContain('55');
    expect(labels).not.toContain('0');
    expect(labels).not.toContain('89');
  });
});

describe('Discussion Jira link guard (WR-03)', () => {
  function renderWithBaseUrl(baseUrl: string) {
    const me = { id: 'p1', name: 'Me', team: 'developers', avatar: 'wizard', isHost: true };
    useGameState.setState({
      currentPlayer: me as any,
      currentLobby: {
        id: 'lobby-1',
        gamePhase: 'discussion',
        hostId: 'p1',
        players: [me],
        teams: { developers: [me], qa: [], spectators: [] },
        currentTicket: { id: 't1', title: 'TICKET-1', description: 'desc' },
        jiraSettings: { baseUrl },
      } as any,
    });
    render(<Discussion />);
  }

  it('links the ticket title for an https base URL', () => {
    renderWithBaseUrl('https://jira.example.com/browse/');
    const link = screen.getByRole('link', { name: 'TICKET-1' });
    expect(link.getAttribute('href')).toBe('https://jira.example.com/browse/TICKET-1');
  });

  it.each(['javascript:alert(1)//', 'data:text/html,hi', 'jira.example.com/browse/'])(
    'renders plain text for an unsafe base URL %s',
    (baseUrl) => {
      renderWithBaseUrl(baseUrl);
      expect(screen.queryByRole('link', { name: 'TICKET-1' })).toBeNull();
      expect(screen.getAllByText('TICKET-1').length).toBeGreaterThan(0);
    },
  );
});

describe('Discussion roster roles', () => {
  function seedRoster(viewerId: string) {
    const mk = (id: string, name: string) => ({
      id, name, team: 'developers', avatar: 'wizard', isHost: id === 'p1',
      currentScore: 5, hasSubmittedScore: true,
    });
    const players = [mk('p1', 'Host'), mk('p2', 'Bea'), mk('p3', 'Cy')];
    useGameState.setState({
      currentPlayer: players.find((p) => p.id === viewerId) as any,
      currentLobby: {
        id: 'lobby-1',
        gamePhase: 'discussion',
        hostId: 'p1',
        coHostIds: ['p2'],
        players,
        teams: { developers: players, qa: [], spectators: [] },
        currentTicket: { id: 't1', title: 'T', description: 'd' },
      } as any,
    });
    render(<Discussion />);
  }

  it('host sees badges and menus on other rows only', () => {
    seedRoster('p1');
    expect(screen.getAllByLabelText('Host').length).toBeGreaterThan(0);
    expect(screen.getByLabelText('Co-host')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Player actions for Bea' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Player actions for Cy' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Player actions for Host' })).toBeNull();
  });

  it('co-host sees badges but no menus', () => {
    seedRoster('p2');
    expect(screen.getByLabelText('Co-host')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Player actions for/ })).toBeNull();
  });
});
