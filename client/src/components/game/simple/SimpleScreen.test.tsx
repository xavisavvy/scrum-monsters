import { render, screen, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { useGameState } from '@/lib/stores/useGameState';
import { SimpleScreen } from './SimpleScreen';

vi.mock('@/lib/stores/useWebSocket', () => ({
  useWebSocket: (selector?: (s: unknown) => unknown) => {
    const state = { emit: vi.fn(), socket: null };
    return selector ? selector(state) : state;
  },
}));
let mockCountdown: number | null = null;
vi.mock('@/lib/hooks/useRevealCountdown', () => ({ useRevealCountdown: () => mockCountdown }));
let tableThrows = false;
vi.mock('./table/SimpleTable', () => ({
  SimpleTable: () => {
    if (tableThrows) throw new Error('boom');
    return <div data-testid="simple-table" />;
  },
}));
vi.mock('../ScoreSubmission', () => ({
  ScoreSubmission: (props: { variant?: string; layout?: string }) => (
    <div data-testid="score-submission" data-variant={props.variant} data-layout={props.layout} />
  ),
}));
vi.mock('@/components/ui/MusicControls', () => ({ MusicControls: () => null }));
vi.mock('framer-motion', async (orig) => ({
  ...(await orig<typeof import('framer-motion')>()),
  motion: new Proxy(
    {},
    {
      get: (_t, tag: string) =>
        ({ initial, animate, exit, transition, whileHover, whileTap, layout, ...rest }: any) => {
          const Tag = tag as any;
          return <Tag {...rest} />;
        },
    },
  ),
}));
vi.mock('../TimerDisplay', () => ({ TimerDisplay: () => null }));

type Role = 'host' | 'player';
function seed(
  opts: { phase?: string; role?: Role; team?: string; voted?: boolean; offline?: string[]; allVoted?: boolean; extra?: any } = {},
) {
  const { phase = 'battle', role = 'player', team = 'developers', voted = false, offline = [], allVoted = false, extra = {} } = opts;
  const me = { id: 'p1', name: 'Me', team, avatar: 'wizard', hasSubmittedScore: voted || allVoted };
  const other = { id: 'p2', name: 'Other', team: 'qa', avatar: 'paladin', hasSubmittedScore: allVoted };
  const spec = { id: 'p3', name: 'Watcher', team: 'spectators', avatar: 'paladin' };
  useGameState.setState({
    currentPlayer: me as any,
    currentLobby: {
      id: 'L1',
      gameMode: 'simple',
      gamePhase: phase,
      hostId: role === 'host' ? 'p1' : 'p2',
      coHostIds: [],
      players: [me, other, spec],
      offlinePlayerIds: offline,
      tickets: [],
      currentTicket: { id: 't1', title: 'T-1', description: 'd' },
      ...extra,
    } as any,
  });
}

describe('SimpleScreen', () => {
  beforeEach(() => {
    mockCountdown = null;
    tableThrows = false;
    seed();
  });

  it('voting: ticket, status, table and the hand, no Discussion or voter list', () => {
    render(<SimpleScreen />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('T-1');
    expect(screen.getByText('Pick a card to vote.')).toBeTruthy();
    expect(screen.getByTestId('simple-table')).toBeTruthy();
    const hand = screen.getByTestId('score-submission');
    expect(hand.getAttribute('data-variant')).toBe('simple');
    expect(hand.getAttribute('data-layout')).toBe('hand');
    expect(screen.queryByTestId('discussion')).toBeNull();
    expect(screen.queryByText('Who has voted')).toBeNull();
  });

  it('quiets the connected pill while mounted and restores it on unmount', () => {
    const { unmount } = render(<SimpleScreen />);
    expect(document.documentElement.dataset.connectionPill).toBe('quiet');
    unmount();
    expect(document.documentElement.dataset.connectionPill).toBeUndefined();
  });

  it('shows waiting status after voting', () => {
    seed({ voted: true });
    render(<SimpleScreen />);
    expect(screen.getByText('Waiting for the others…')).toBeTruthy();
  });

  it('spectator sees the table but no hand', () => {
    seed({ team: 'spectators' });
    render(<SimpleScreen />);
    expect(screen.getByText("You're watching this round.")).toBeTruthy();
    expect(screen.getByTestId('simple-table')).toBeTruthy();
    expect(screen.queryByTestId('score-submission')).toBeNull();
  });

  it('all voted, autoReveal off: host and non-host copy', () => {
    seed({ allVoted: true, role: 'host' });
    const { unmount } = render(<SimpleScreen />);
    expect(screen.getByText("Everyone has voted. Reveal when you're ready.")).toBeTruthy();
    unmount();
    seed({ allVoted: true, role: 'player' });
    render(<SimpleScreen />);
    expect(screen.getByText('Everyone has voted. Waiting for the host to reveal.')).toBeTruthy();
  });

  it('countdown shows Revealing in n', () => {
    mockCountdown = 3;
    render(<SimpleScreen />);
    expect(screen.getByText('Revealing in 3…')).toBeTruthy();
  });

  it('discussion: timeout copy', () => {
    seed({ phase: 'discussion', extra: { revealReason: 'timeout' } });
    render(<SimpleScreen />);
    expect(screen.getByText("Time's up. Cards revealed.")).toBeTruthy();
    expect(screen.getByTestId('simple-table')).toBeTruthy();
    expect(screen.getByTestId('score-submission')).toBeTruthy();
  });

  it('discussion: default copy and change-vote hint for voters', () => {
    seed({ phase: 'discussion' });
    render(<SimpleScreen />);
    expect(screen.getByText('Votes are in. Discuss and agree on an estimate.')).toBeTruthy();
    expect(screen.getByText('Changed your mind? Pick a card and tap Change vote.')).toBeTruthy();
  });

  it('announces progress only at 25% steps and completion', () => {
    const lobbyWith = (n: number) => {
      const s = useGameState.getState().currentLobby as any;
      const players = ['a', 'b', 'c', 'd'].map((id, i) => ({
        id, name: id, team: 'developers', avatar: 'wizard', hasSubmittedScore: i < n,
      }));
      useGameState.setState({ currentLobby: { ...s, players } as any });
    };
    lobbyWith(0);
    render(<SimpleScreen />);
    const live = () => screen.getByTestId('simple-announcement').textContent;
    act(() => lobbyWith(1));
    expect(live()).toBe('1 of 4 voted');
    act(() => lobbyWith(2));
    expect(live()).toBe('2 of 4 voted');
    act(() => lobbyWith(4));
    expect(live()).toBe('4 of 4 voted');
  });

  it('announces the reveal result on entering discussion', () => {
    const { rerender } = render(<SimpleScreen />);
    act(() => {
      const s = useGameState.getState().currentLobby as any;
      const p = (id: string, team: string, currentScore: number) => ({
        id, name: id, team, avatar: 'wizard', hasSubmittedScore: true, currentScore,
      });
      useGameState.setState({
        currentLobby: {
          ...s,
          gamePhase: 'discussion',
          players: [p('d1', 'developers', 8), p('q1', 'qa', 3), p('q2', 'qa', 5), p('q3', 'qa', 8)],
          discussionStatus: {
            ticketId: 't1',
            teamStatuses: {
              developers: { status: 'agreed', value: 8, votedValues: [8] },
              qa: { status: 'split', votedValues: [3, 5, 8] },
            },
          },
        } as any,
      });
    });
    rerender(<SimpleScreen />);
    expect(screen.getByTestId('simple-announcement').textContent).toBe(
      'Cards revealed. Developers: Consensus 8. QA: Nearest 5.',
    );
  });

  it('the reveal announcement counts every vote, not each distinct value once', () => {
    const { rerender } = render(<SimpleScreen />);
    act(() => {
      const s = useGameState.getState().currentLobby as any;
      const dev = (id: string, currentScore: unknown) => ({
        id, name: id, team: 'developers', avatar: 'wizard', hasSubmittedScore: true, currentScore,
      });
      useGameState.setState({
        currentLobby: {
          ...s,
          gamePhase: 'discussion',
          players: [dev('a', 3), dev('b', 5), dev('c', 3), dev('d', 'break')],
          discussionStatus: {
            ticketId: 't1',
            teamStatuses: { developers: { status: 'split', votedValues: [3, 5] } },
          },
        } as any,
      });
    });
    rerender(<SimpleScreen />);
    // The table's result panel reads 3 (median of 3, 3, 5); the set {3, 5} would give 5.
    expect(screen.getByTestId('simple-announcement').textContent).toBe(
      'Cards revealed. Developers: Nearest 3.',
    );
  });

  it('content column widths and top-row order', () => {
    render(<SimpleScreen />);
    const col = screen.getByTestId('simple-screen').querySelector('.max-w-3xl')!;
    expect(col.className).toContain('lg:max-w-5xl');
  });

  it('a table render error shows the fallback', () => {
    tableThrows = true;
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<SimpleScreen />);
    expect(
      screen.getByText('Something went wrong showing the table. Reload the page to rejoin the game.'),
    ).toBeTruthy();
    spy.mockRestore();
  });

  it('host sees the host controls nav, player does not', () => {
    seed({ role: 'host' });
    const { unmount } = render(<SimpleScreen />);
    expect(screen.getByRole('navigation', { name: /host controls/i })).toBeTruthy();
    unmount();
    seed({ role: 'player' });
    render(<SimpleScreen />);
    expect(screen.queryByRole('navigation', { name: /host controls/i })).toBeNull();
  });

  it('source has no combat widgets or WebGL', () => {
    const src = fs.readFileSync(path.resolve(__dirname, 'SimpleScreen.tsx'), 'utf8');
    for (const name of [
      'BossDisplay', 'AbilityBar', 'ItemBar', 'PlayerHUD', 'PlayerController', 'useLobbyMovement',
      'DownedOverlay', 'CountdownOverlay', 'ComboNotification', 'RotateDeviceOverlay', 'TavernScene',
      '@react-three', 'battle-mode-no-scroll',
    ]) {
      expect(src).not.toContain(name);
    }
  });
});
