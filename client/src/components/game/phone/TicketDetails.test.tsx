import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useVoteSubmission } from '@/lib/hooks/useVoteSubmission';
import { useGameState } from '@/lib/stores/useGameState';
import { TicketDetails } from './TicketDetails';

const emit = vi.hoisted(() => vi.fn());
vi.mock('@/lib/stores/useWebSocket', () => ({
  useWebSocket: (selector: (s: unknown) => unknown) => selector({ emit }),
}));
vi.mock('./YourButtons', () => ({ YourButtons: () => <div data-testid="your-buttons" /> }));

function seed({
  team = 'developers',
  voted = false,
  othersVoted = true,
  host = false,
  phase = 'battle',
  baseUrl = 'https://jira.example.com/browse/',
} = {}) {
  const me = { id: 'p1', name: 'Me', team, avatar: 'wizard', hasSubmittedScore: voted };
  const other = {
    id: 'p2', name: 'Other', team: 'qa', avatar: 'paladin',
    hasSubmittedScore: othersVoted, currentScore: 89,
  };
  useGameState.setState({
    currentPlayer: me as any,
    currentLobby: {
      id: 'L1',
      gamePhase: phase,
      hostId: host ? 'p1' : 'p2',
      coHostIds: [],
      players: [me, other],
      currentTicket: { id: 't1', title: 'ABC-1', description: 'Add a login page' },
      jiraSettings: { baseUrl },
    } as any,
  });
}

const onOpenChange = vi.fn();
function Harness() {
  const vote = useVoteSubmission({ toast: false });
  return <TicketDetails open onOpenChange={onOpenChange} vote={vote} />;
}

const dialog = () => screen.getByRole('dialog', { name: 'Ticket details' });
const forceReveal = () => screen.queryByRole('button', { name: 'Force Reveal Scores' });

beforeEach(() => {
  emit.mockClear();
  onOpenChange.mockClear();
});

describe('TicketDetails', () => {
  it('shows the ticket, the Jira link and the team counts', () => {
    seed();
    render(<Harness />);
    const text = dialog().textContent;
    expect(text).toContain('Add a login page');
    expect(text).toContain('Developers 0/1');
    expect(text).toContain('QA Engineers 1/1');
    expect(text).toContain('All 1/2');
    const link = screen.getByRole('link', { name: 'ABC-1' });
    expect(link.getAttribute('href')).toBe('https://jira.example.com/browse/ABC-1');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    expect(screen.queryByTestId('your-buttons')).toBeNull();
    expect(text).not.toContain('You are watching');
  });

  it('renders no link for a javascript: base URL', () => {
    seed({ baseUrl: 'javascript:alert(1)//' });
    render(<Harness />);
    expect(dialog().textContent).toContain('ABC-1');
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('never shows another player vote', () => {
    seed({ host: true, voted: true });
    render(<Harness />);
    expect(dialog().textContent).not.toContain('89');
  });

  it('shows your buttons once you have voted', () => {
    seed({ voted: true });
    render(<Harness />);
    expect(screen.getByTestId('your-buttons')).toBeTruthy();
  });

  it('tells a spectator they are watching, with no buttons', () => {
    seed({ team: 'spectators', voted: true });
    render(<Harness />);
    expect(dialog().textContent).toContain('You are watching. Developers and QA vote.');
    expect(dialog().textContent).toContain('Developers No members');
    expect(screen.queryByTestId('your-buttons')).toBeNull();
  });

  it('lets a host force the reveal', () => {
    seed({ host: true });
    render(<Harness />);
    fireEvent.click(forceReveal()!);
    expect(emit).toHaveBeenCalledWith('force_reveal');
    expect(forceReveal()!.className).not.toMatch(/danger|red/);
  });

  it.each([
    ['without run_round', {}],
    ['before the first vote', { host: true, othersVoted: false }],
    ['outside the battle phase', { host: true, phase: 'discussion' }],
  ])('has no Force Reveal %s', (_name, options) => {
    seed(options);
    render(<Harness />);
    expect(forceReveal()).toBeNull();
  });

  it('closes when the phase changes, and not before', () => {
    seed();
    render(<Harness />);
    expect(onOpenChange).not.toHaveBeenCalled();
    act(() => seed({ phase: 'reveal' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
