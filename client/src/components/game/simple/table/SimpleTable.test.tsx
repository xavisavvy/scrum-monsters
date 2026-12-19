import { render, screen, act, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import { computeTeamStatuses } from '@shared/teamConsensus';
import { getSeatPosition, getFlipDelayMs } from './tableGeometry';
import { SimpleTable } from './SimpleTable';

vi.mock('@/lib/stores/useWebSocket', () => ({
  useWebSocket: (selector?: (s: unknown) => unknown) => {
    const state = { emit: vi.fn(), socket: null };
    return selector ? selector(state) : state;
  },
}));
vi.mock('@/components/game/discussion/TeamFinalizePanel', () => ({
  TeamFinalizePanel: () => <div data-testid="ticket-finalize" />,
}));
vi.mock('./TableSeat', () => ({
  TableSeat: (p: any) => (
    <div
      data-testid="table-seat"
      data-state={p.cardState}
      data-label={p.cardLabel ?? ''}
      data-delay={p.flipDelayMs}
      data-dimmed={String(p.dimmed)}
      data-can-manage={String(p.canManage)}
      style={{ left: `${p.position.x}%`, top: `${p.position.y}%` }}
    />
  ),
}));
vi.mock('@/components/game/SpriteRenderer', () => ({ SpriteRenderer: () => null }));
vi.mock('@/components/game/PlayerActionsMenu', () => ({ PlayerActionsMenu: () => null }));

type P = Record<string, any>;
const pl = (id: string, team: string, extra: P = {}): P => ({
  id,
  name: id.toUpperCase(),
  team,
  avatar: 'wizard',
  avatarClass: 'wizard',
  hasSubmittedScore: false,
  ...extra,
});

function seed(players: P[], extra: P = {}, me = 'p1') {
  const teams = {
    developers: players.filter((p) => p.team === 'developers'),
    qa: players.filter((p) => p.team === 'qa'),
    spectators: players.filter((p) => p.team === 'spectators'),
  };
  useGameState.setState({
    currentPlayer: players.find((p) => p.id === me) as any,
    currentLobby: {
      id: 'L1',
      gameMode: 'simple',
      gamePhase: 'battle',
      hostId: 'p9',
      coHostIds: [],
      players,
      teams,
      offlinePlayerIds: [],
      tickets: [],
      currentTicket: { id: 't1', title: 'T-1', description: 'd' },
      ...extra,
    } as any,
  });
}

const votingPlayers = () => [
  pl('p1', 'developers', { seatIndex: 0, hasSubmittedScore: true, currentScore: 5 }),
  pl('p2', 'developers', { seatIndex: 2 }),
  pl('p3', 'qa', { seatIndex: 0, hasSubmittedScore: true, currentScore: 3 }),
  pl('p4', 'developers'),
  pl('s1', 'spectators'),
];

const seatOf = (id: string) =>
  document.querySelector(`[data-player-id="${id}"] [data-testid="table-seat"]`) as HTMLElement | null;

beforeEach(() => {
  Object.defineProperty(window, 'innerWidth', { value: 1024, configurable: true });
});
afterEach(() => vi.useRealTimers());

describe('SimpleTable voting', () => {
  beforeEach(() => seed(votingPlayers()));

  it('seats only seated voters with hidden/empty cards and never reads scores', () => {
    render(<SimpleTable />);
    expect(seatOf('p1')?.dataset.state).toBe('hidden');
    expect(seatOf('p2')?.dataset.state).toBe('empty');
    expect(seatOf('p3')?.dataset.state).toBe('hidden');
    expect(seatOf('p1')?.dataset.label).toBe('');
    expect(seatOf('p4')).toBeNull();
    expect(seatOf('s1')).toBeNull();
    expect(screen.getAllByTestId('table-seat')).toHaveLength(3);
    expect(screen.getByRole('group', { name: 'Round table' })).toBeTruthy();
    expect(screen.getByText('Watching')).toBeTruthy();
    expect(screen.getByText('Developers')).toBeTruthy();
    expect(screen.getByText('QA')).toBeTruthy();
  });

  it('centre shows voted count across all non-spectators', () => {
    render(<SimpleTable />);
    expect(screen.getByText('2 of 4 voted')).toBeTruthy();
  });

  it('seat position matches getSeatPosition and stays stable when others join', () => {
    const { rerender } = render(<SimpleTable />);
    const expected = getSeatPosition(0, 'developers', 'wide');
    expect(seatOf('p1')?.style.left).toBe(`${expected.x}%`);
    expect(seatOf('p1')?.style.top).toBe(`${expected.y}%`);
    const before = seatOf('p1')?.getAttribute('style');
    act(() => seed([...votingPlayers(), pl('p5', 'developers', { seatIndex: 1 })]));
    rerender(<SimpleTable />);
    expect(seatOf('p1')?.getAttribute('style')).toBe(before);
    expect(seatOf('p5')).not.toBeNull();
  });

  it('empty state when nobody is seated and no spectators', () => {
    seed([pl('p1', 'developers')]);
    render(<SimpleTable />);
    expect(screen.getByText('Nobody is at the table yet')).toBeTruthy();
    expect(
      screen.getByText(
        'Players take a seat when they join as Developers or QA. Spectators sit at the bar.',
      ),
    ).toBeTruthy();
  });

  it('only the host gets seat management', () => {
    seed(votingPlayers(), { hostId: 'p1' });
    render(<SimpleTable />);
    expect(seatOf('p1')?.dataset.canManage).toBe('true');
  });

  it('non-host has no seat management', () => {
    render(<SimpleTable />);
    expect(seatOf('p1')?.dataset.canManage).toBe('false');
  });
});

describe('SimpleTable reveal', () => {
  const revealPlayers = () => [
    pl('p1', 'developers', { seatIndex: 0, hasSubmittedScore: true, currentScore: 8 }),
    pl('p2', 'developers', { seatIndex: 2 }),
    pl('p3', 'qa', { seatIndex: 0, hasSubmittedScore: true, currentScore: 'break' }),
  ];

  it('flips cards, shows team results and the break line', () => {
    seed(revealPlayers(), { gamePhase: 'discussion' });
    render(<SimpleTable />);
    expect(seatOf('p1')?.dataset.state).toBe('revealed');
    expect(seatOf('p1')?.dataset.label).toBe('8');
    expect(seatOf('p3')?.dataset.label).toBe('☕');
    expect(seatOf('p2')?.dataset.state).toBe('empty');
    expect(screen.getByTestId('team-result-developers')).toBeTruthy();
    expect(screen.getByTestId('team-result-qa')).toBeTruthy();
    expect(screen.getByText('☕ 1 wants a break')).toBeTruthy();
  });

  it('pluralises breaks and hides the line with none', () => {
    const ps = revealPlayers();
    ps[1] = pl('p2', 'developers', { seatIndex: 2, hasSubmittedScore: true, currentScore: 'break' });
    seed(ps, { gamePhase: 'discussion' });
    const { unmount } = render(<SimpleTable />);
    expect(screen.getByText('☕ 2 want a break')).toBeTruthy();
    unmount();
    seed([pl('p1', 'developers', { seatIndex: 0, currentScore: 8 })], { gamePhase: 'discussion' });
    render(<SimpleTable />);
    expect(screen.queryByText(/a break/)).toBeNull();
  });

  it('smallest-x seat gets the first flip delay', () => {
    seed(revealPlayers(), { gamePhase: 'discussion' });
    render(<SimpleTable />);
    const xs = ['p1', 'p2', 'p3'].map((id) => ({ id, x: parseFloat(seatOf(id)!.style.left) }));
    xs.sort((a, b) => a.x - b.x);
    expect(Number(seatOf(xs[0].id)!.dataset.delay)).toBe(getFlipDelayMs(0, 3));
  });

  it('a live re-vote updates the card and the spread', () => {
    seed(revealPlayers(), { gamePhase: 'discussion' });
    render(<SimpleTable />);
    expect(screen.getByText('8 ×1')).toBeTruthy();
    act(() => seed(
      revealPlayers().map((p) => (p.id === 'p1' ? { ...p, currentScore: 13 } : p)),
      { gamePhase: 'discussion' },
    ));
    expect(seatOf('p1')?.dataset.label).toBe('13');
    expect(screen.getByText('13 ×1')).toBeTruthy();
  });

  it('host sees the ticket-value panel when no team takes part', () => {
    seed([pl('p1', 'developers', { seatIndex: 0 })], { gamePhase: 'discussion', hostId: 'p1' });
    render(<SimpleTable />);
    expect(screen.getByTestId('ticket-finalize')).toBeTruthy();
  });

  it('non-host does not see the ticket-value panel', () => {
    seed([pl('p1', 'developers', { seatIndex: 0 })], { gamePhase: 'discussion' });
    render(<SimpleTable />);
    expect(screen.queryByTestId('ticket-finalize')).toBeNull();
  });

  it('feeds the SR list with revealed labels', () => {
    seed(revealPlayers(), { gamePhase: 'discussion' });
    const { container } = render(<SimpleTable />);
    const sr = container.querySelector('ul.sr-only') as HTMLElement;
    expect(within(sr).getByText('P1: voted 8')).toBeTruthy();
    expect(within(sr).getByText('P3: need a break')).toBeTruthy();
    expect(within(sr).getByText('P2: no vote')).toBeTruthy();
  });
});

describe('SimpleTable offline', () => {
  it('lists offline at once and dims after 15 s', () => {
    vi.useFakeTimers();
    seed(votingPlayers(), { offlinePlayerIds: ['p2'] });
    const { container } = render(<SimpleTable />);
    const sr = container.querySelector('ul.sr-only') as HTMLElement;
    expect(within(sr).getByText('P2: offline')).toBeTruthy();
    expect(seatOf('p2')?.dataset.dimmed).toBe('false');
    act(() => {
      vi.advanceTimersByTime(15_100);
    });
    expect(seatOf('p2')?.dataset.dimmed).toBe('true');
  });
});

describe('statuses sanity', () => {
  it('caps the phone oval with svh, so a hiding address bar does not resize it', () => {
    const height = window.innerHeight;
    Object.defineProperty(window, 'innerWidth', { value: 375, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 812, configurable: true });
    try {
      seed(votingPlayers());
      render(<SimpleTable />);
      expect(screen.getByTestId('table-centre')).toBeTruthy(); // portrait layout
      const oval = screen.getByRole('group', { name: 'Round table' }).parentElement as HTMLElement;
      expect(oval.style.maxHeight).toContain('60svh');
      expect(oval.style.maxHeight).not.toContain('dvh');
    } finally {
      Object.defineProperty(window, 'innerHeight', { value: height, configurable: true });
    }
  });

  it('computeTeamStatuses is importable for the table', () => {
    expect(computeTeamStatuses([]).qa.status).toBe('absent');
  });
});
