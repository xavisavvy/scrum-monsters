import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import { SimpleTicketCard } from './SimpleTicketCard';
import { SimpleVoterList } from './SimpleVoterList';
import { SimpleHostBar } from './SimpleHostBar';

const mockEmit = vi.fn();
const mockSocketEmit = vi.fn();
vi.mock('@/lib/stores/useWebSocket', () => ({
  useWebSocket: (selector?: (s: unknown) => unknown) => {
    const state = { emit: mockEmit, socket: { emit: mockSocketEmit } };
    return selector ? selector(state) : state;
  },
}));

const t1 = { id: 't1', title: 'ABC-1', description: '' };
const t2 = { id: 't2', title: 'ABC-2', description: 'Do the thing' };
const t3 = { id: 't3', title: 'ABC-3', description: '' };

function seedTicket(baseUrl?: string, ticket: any = t2) {
  useGameState.setState({
    currentLobby: {
      id: 'L1',
      gamePhase: 'battle',
      tickets: [t1, t2, t3],
      completedTickets: [],
      currentTicket: ticket,
      jiraSettings: baseUrl ? { baseUrl } : undefined,
    } as any,
  });
}

describe('SimpleTicketCard', () => {
  it('shows position, h1 title and description', () => {
    seedTicket();
    render(<SimpleTicketCard />);
    expect(screen.getByText('Ticket 2 of 3')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('ABC-2');
    expect(screen.getByText('Do the thing')).toBeTruthy();
  });

  it('links to Jira for a safe base URL', () => {
    seedTicket('https://x.atlassian.net/browse/');
    render(<SimpleTicketCard />);
    const a = screen.getByRole('link');
    expect(a.getAttribute('href')).toBe('https://x.atlassian.net/browse/ABC-2');
    expect(a.getAttribute('target')).toBe('_blank');
    expect(a.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('renders plain text for an unsafe base URL', () => {
    seedTicket('javascript:alert(1)');
    render(<SimpleTicketCard />);
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('ABC-2');
  });

  it('omits the description when empty', () => {
    seedTicket(undefined, t1);
    render(<SimpleTicketCard />);
    expect(screen.queryByText('Show more')).toBeNull();
  });
});

describe('SimpleVoterList', () => {
  it('shows voted and waiting states with a counter', () => {
    render(
      <SimpleVoterList
        voters={[
          { id: 'a', name: 'Ana', hasVoted: true, isSelf: true, isOffline: false },
          { id: 'b', name: 'Bo', hasVoted: false, isSelf: false, isOffline: true },
        ]}
      />,
    );
    expect(screen.getByText('Ana (you)')).toBeTruthy();
    expect(screen.getByText(/✅ Voted/)).toBeTruthy();
    expect(screen.getByText(/⏳ Waiting/)).toBeTruthy();
    expect(screen.getByText('(offline)', { exact: false })).toBeTruthy();
    expect(screen.getByText('1 of 2 voted')).toBeTruthy();
  });

  it('shows the empty state', () => {
    render(<SimpleVoterList voters={[]} />);
    expect(screen.getByText('Nobody is voting yet')).toBeTruthy();
    expect(
      screen.getByText('Players who join the round will appear here once they can vote.'),
    ).toBeTruthy();
  });
});

function seedHost(phase: 'battle' | 'discussion', role: 'host' | 'player', agreed = true) {
  const me = { id: 'p1', name: 'Me', team: 'developers', hasSubmittedScore: false, currentScore: 5 };
  const other = {
    id: 'p2', name: 'O', team: 'qa', hasSubmittedScore: phase === 'battle',
    currentScore: agreed ? 5 : 8,
  };
  useGameState.setState({
    currentPlayer: me as any,
    currentLobby: {
      id: 'L1',
      gamePhase: phase,
      hostId: role === 'host' ? 'p1' : 'p2',
      coHostIds: [],
      players: [me, other],
      teams: { developers: [me], qa: [other] },
      tickets: [t1],
      currentTicket: t1,
      discussionStatus: {
        ticketId: 't1',
        teamStatuses: agreed
          ? { developers: { status: 'agreed', value: 5, votedValues: [5] }, qa: { status: 'agreed', value: 5, votedValues: [5] } }
          : { developers: { status: 'split', votedValues: [3, 8] }, qa: { status: 'split', votedValues: [3, 8] } },
      },
    } as any,
  });
}

describe('SimpleHostBar', () => {
  beforeEach(() => {
    mockEmit.mockClear();
    mockSocketEmit.mockClear();
  });

  it('battle: Force Reveal emits force_reveal, End Session present', () => {
    seedHost('battle', 'host');
    render(<SimpleHostBar />);
    expect(screen.getByRole('navigation', { name: 'Host controls' })).toBeTruthy();
    fireEvent.click(screen.getByText('Force Reveal'));
    expect(mockEmit).toHaveBeenCalledWith('force_reveal');
    expect(screen.getByText('End Session')).toBeTruthy();
  });

  it('battle with no votes: Force Reveal disabled', () => {
    seedHost('battle', 'host');
    const s = useGameState.getState();
    useGameState.setState({
      currentLobby: {
        ...s.currentLobby!,
        players: s.currentLobby!.players.map((p: any) => ({ ...p, hasSubmittedScore: false })),
      } as any,
    });
    render(<SimpleHostBar />);
    expect((screen.getByText('Force Reveal') as HTMLButtonElement).disabled).toBe(true);
  });

  it('discussion: no duplicate Finalize Estimate button (WR-04)', () => {
    seedHost('discussion', 'host', true);
    render(<SimpleHostBar />);
    expect(screen.queryByText('Finalize Estimate')).toBeNull();
    expect(screen.getByText('End Session')).toBeTruthy();
    expect(screen.queryByText('Force Reveal')).toBeNull();
  });

  it('End Session confirms before emitting abandon_quest', () => {
    seedHost('battle', 'host');
    render(<SimpleHostBar />);
    fireEvent.click(screen.getByText('End Session'));
    expect(mockEmit).not.toHaveBeenCalledWith('abandon_quest');
    // WR-06: session wording, not quest wording.
    expect(screen.getByText(/End this session\?/)).toBeTruthy();
    expect(screen.getByText('Progress on the remaining tickets is discarded.')).toBeTruthy();
    expect(screen.queryByText(/abandon this quest/)).toBeNull();
    const nav = screen.getByRole('navigation', { name: 'Host controls' });
    const confirm = screen
      .getAllByRole('button', { name: 'End Session' })
      .find((b) => !nav.contains(b));
    fireEvent.click(confirm!);
    expect(mockEmit.mock.calls.filter((c) => c[0] === 'abandon_quest')).toHaveLength(1);
  });

  it('non-host gets nothing', () => {
    seedHost('battle', 'player');
    const { container } = render(<SimpleHostBar />);
    expect(container.innerHTML).toBe('');
  });

  it('publishes its height so the connection pill sits inside the bar', () => {
    seedHost('battle', 'host');
    const root = document.documentElement;
    const { unmount } = render(<SimpleHostBar />);
    const nav = screen.getByRole('navigation', { name: 'Host controls' });
    expect(nav.className).toContain('[--pill-room:56px]');
    expect(root.style.getPropertyValue('--end-screen-bar-h')).toMatch(/^\d+px$/);
    expect(root.style.getPropertyValue('--end-screen-pill-shift')).toBe('50%');
    unmount();
    expect(root.style.getPropertyValue('--end-screen-bar-h')).toBe('');
  });

  it('non-host leaves the pill variables alone', () => {
    seedHost('battle', 'player');
    render(<SimpleHostBar />);
    expect(document.documentElement.style.getPropertyValue('--end-screen-bar-h')).toBe('');
  });

  it('has no combat buttons', () => {
    seedHost('battle', 'host');
    render(<SimpleHostBar />);
    expect(screen.queryByText(/Attack|Heal|Revive|Ability|Item/)).toBeNull();
  });
});
