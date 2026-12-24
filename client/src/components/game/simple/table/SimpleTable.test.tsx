import { render, screen, act, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import { computeTeamStatuses } from '@shared/teamConsensus';
import {
  getSeatPosition,
  getFlipDelayMs,
  getTableExtentPct,
  TABLE_TOP_CLEARANCE_PX,
} from './tableGeometry';
import { SimpleTable } from './SimpleTable';
import { useThrowStore } from './throwStore';

const seatRenders = vi.hoisted(() => ({ count: 0 }));
vi.mock('@/lib/stores/useAudio', () => ({
  useAudio: { getState: () => ({ playSplat: vi.fn() }) },
}));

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
  TableSeat: (p: any) => {
    seatRenders.count++;
    return (
      <div
        data-testid="table-seat"
        data-state={p.cardState}
        data-label={p.cardLabel ?? ''}
        data-delay={p.flipDelayMs}
        data-dimmed={String(p.dimmed)}
        data-can-manage={String(p.canManage)}
        style={{ left: `${p.position.x}%`, top: `${p.position.y}%` }}
      >
        <span data-testid="seat-avatar-box">
          <span data-testid="seat-avatar-content" />
        </span>
      </div>
    );
  },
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

const team = (t: 'developers' | 'qa', n: number, prefix: string) =>
  Array.from({ length: n }, (_, i) => pl(`${prefix}${i}`, t, { seatIndex: i }));

const boxOf = () => {
  const group = screen.getByRole('group', { name: 'Round table' });
  return { group, outer: group.parentElement as HTMLElement };
};

function withPhone(fn: () => void) {
  const height = window.innerHeight;
  Object.defineProperty(window, 'innerWidth', { value: 375, configurable: true });
  Object.defineProperty(window, 'innerHeight', { value: 812, configurable: true });
  try {
    fn();
  } finally {
    Object.defineProperty(window, 'innerHeight', { value: height, configurable: true });
  }
}

describe('SimpleTable box sizing', () => {
  it('wide: grows to hold a stool row, from getTableExtentPct', () => {
    const players = [...team('developers', 7, 'd'), ...team('qa', 2, 'q')];
    seed(players, {}, 'd0');
    render(<SimpleTable />);
    const seats = players.map((p) => ({
      seatIndex: p.seatIndex,
      y: getSeatPosition(p.seatIndex, p.team, 'wide', false).y,
    }));
    const { bottomPct } = getTableExtentPct(seats, 'wide', false);
    expect(bottomPct).toBeGreaterThan(100);
    const { group, outer } = boxOf();
    expect(parseFloat(outer.style.aspectRatio)).toBeCloseTo(2 / (bottomPct / 100), 4);
    expect(parseFloat(group.style.height)).toBeCloseTo(100 / (bottomPct / 100), 4);
  });

  it('wide: 6 per team grows at most by the rim tail', () => {
    const players = [...team('developers', 6, 'd'), ...team('qa', 6, 'q')];
    seed(players, {}, 'd0');
    render(<SimpleTable />);
    const seats = players.map((p) => ({
      seatIndex: p.seatIndex,
      y: getSeatPosition(p.seatIndex, p.team, 'wide', false).y,
    }));
    const { bottomPct } = getTableExtentPct(seats, 'wide', false);
    expect(parseFloat(boxOf().outer.style.aspectRatio)).toBeCloseTo(2 / (bottomPct / 100), 4);
  });

  it('puts the shared clearance above the oval, not mb-8 / mb-2', () => {
    seed(votingPlayers());
    const { unmount } = render(<SimpleTable />);
    const labels = screen.getByTestId('table-team-labels');
    expect(labels.style.marginBottom).toBe(`${TABLE_TOP_CLEARANCE_PX.wide}px`);
    expect(labels.className).not.toContain('mb-8');
    unmount();
    withPhone(() => {
      seed(votingPlayers());
      render(<SimpleTable />);
      const centre = screen.getByTestId('table-centre');
      expect(centre.style.marginBottom).toBe(`${TABLE_TOP_CLEARANCE_PX.portrait}px`);
      expect(centre.className).not.toContain('mb-2');
    });
  });

  it('keeps every seat in place when a seventh player grows the box', () => {
    const base = [...team('developers', 6, 'd'), ...team('qa', 1, 'q')];
    seed(base, {}, 'd0');
    const { rerender } = render(<SimpleTable />);
    const before = base.map((p) => seatOf(p.id)?.getAttribute('style'));
    const ratioBefore = boxOf().outer.style.aspectRatio;
    act(() => seed([...base, pl('d6', 'developers', { seatIndex: 6 })], {}, 'd0'));
    rerender(<SimpleTable />);
    expect(boxOf().outer.style.aspectRatio).not.toBe(ratioBefore);
    expect(base.map((p) => seatOf(p.id)?.getAttribute('style'))).toEqual(before);
  });
});

describe('SimpleTable phone oval shrink', () => {
  const ovalHeight = () => parseFloat(screen.getByTestId('table-oval').style.height);

  it('4 per team: oval is at most 75% and the group ignores pointer events', () => {
    withPhone(() => {
      seed([...team('developers', 4, 'd'), ...team('qa', 4, 'q')], {}, 'd0');
      render(<SimpleTable />);
      expect(ovalHeight()).toBeLessThanOrEqual(75);
      expect(boxOf().group.className).toContain('pointer-events-none');
    });
  });

  it('6 per team, a stool seat, or an empty table: full height oval', () => {
    withPhone(() => {
      seed([...team('developers', 6, 'd'), ...team('qa', 6, 'q')], {}, 'd0');
      const { unmount } = render(<SimpleTable />);
      expect(ovalHeight()).toBe(100);
      unmount();
      seed([...team('developers', 4, 'd'), pl('d6', 'developers', { seatIndex: 6 })], {}, 'd0');
      const second = render(<SimpleTable />);
      expect(ovalHeight()).toBe(100);
      second.unmount();
      seed([pl('d0', 'developers')], {}, 'd0');
      render(<SimpleTable />);
      expect(ovalHeight()).toBe(100);
    });
  });

  it('wide: oval is always full height', () => {
    seed(team('developers', 2, 'd'), {}, 'd0');
    render(<SimpleTable />);
    expect(ovalHeight()).toBe(100);
  });

  it('seats stay put when the oval grows from 4 to 5 per team', () => {
    withPhone(() => {
      const base = [...team('developers', 4, 'd'), ...team('qa', 4, 'q')];
      seed(base, {}, 'd0');
      const { rerender } = render(<SimpleTable />);
      const before = base.map((p) => seatOf(p.id)?.getAttribute('style'));
      const h = ovalHeight();
      act(() => seed([...base, pl('d4', 'developers', { seatIndex: 4 })], {}, 'd0'));
      rerender(<SimpleTable />);
      expect(ovalHeight()).toBeGreaterThan(h);
      expect(base.map((p) => seatOf(p.id)?.getAttribute('style'))).toEqual(before);
    });
  });
});

describe('SimpleTable throws', () => {
  beforeEach(() => seed(votingPlayers()));

  it('mounts the throw layer last in a positioned root', () => {
    render(<SimpleTable />);
    const root = screen.getByTestId('simple-table');
    expect(root.className).toContain('relative');
    expect(root.lastElementChild).toBe(screen.getByTestId('throw-layer'));
  });

  it('adds no seat renders for throws', () => {
    vi.useFakeTimers();
    // happy-dom's own animate rejects a promise on cancel that a browser marks handled.
    vi.spyOn(HTMLElement.prototype, 'animate').mockReturnValue({ cancel: vi.fn() } as any);
    render(<SimpleTable />);
    const before = seatRenders.count;
    for (const [i, outcome] of (['hit', 'hit', 'blocked'] as const).entries()) {
      act(() =>
        useThrowStore.getState().receiveThrown({
          throwId: `r${i}`,
          fromId: 'p1',
          targetId: 'p3',
          throwableId: 'mug',
          outcome,
        }),
      );
      act(() => void vi.advanceTimersByTime(700));
    }
    expect(screen.getAllByTestId('throw-splat')).toHaveLength(2);
    expect(screen.getByTestId('throw-mark')).toBeTruthy();
    expect(seatRenders.count).toBe(before);
    vi.restoreAllMocks();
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
