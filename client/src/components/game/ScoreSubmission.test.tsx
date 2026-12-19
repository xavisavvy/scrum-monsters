import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import { ScoreSubmission } from './ScoreSubmission';

vi.mock('./simple/SimpleHand', () => ({ SimpleHand: () => <div data-testid="simple-hand" /> }));

const mockEmit = vi.fn();
vi.mock('@/lib/stores/useWebSocket', () => ({
  useWebSocket: (selector?: (s: unknown) => unknown) => {
    const state = { emit: mockEmit };
    return selector ? selector(state) : state;
  },
}));

function seed(role: 'host' | 'cohost' | 'player') {
  const other = { id: 'p2', name: 'Other', team: 'qa', avatar: 'paladin', hasSubmittedScore: true };
  const me = { id: 'p1', name: 'Me', team: 'developers', avatar: 'wizard', hasSubmittedScore: false };
  useGameState.setState({
    currentPlayer: me as any,
    currentLobby: {
      id: 'L1',
      gamePhase: 'battle',
      hostId: role === 'host' ? 'p1' : 'p2',
      coHostIds: role === 'cohost' ? ['p1'] : [],
      players: [me, other],
      tickets: [],
      currentTicket: { id: 't1', title: 'T-1', description: 'd' },
    } as any,
  });
}

describe('ScoreSubmission Force Reveal gate', () => {
  it.each(['host', 'cohost'] as const)('%s sees Force Reveal once someone voted', (role) => {
    seed(role);
    render(<ScoreSubmission />);
    expect(screen.getByText(/Force Reveal Scores/)).toBeTruthy();
  });

  it('ordinary player does not see Force Reveal', () => {
    seed('player');
    render(<ScoreSubmission />);
    expect(screen.queryByText(/Force Reveal Scores/)).toBeNull();
  });
});

describe('ScoreSubmission variant="simple"', () => {
  it('renders only the deck for a developer', () => {
    seed('host');
    render(<ScoreSubmission variant="simple" />);
    expect(screen.getByText('Submit Your Estimate')).toBeTruthy();
    expect(screen.queryByText('Current Objective')).toBeNull();
    expect(screen.queryByText('Team Battle Status')).toBeNull();
    expect(screen.queryByText(/Force Reveal/)).toBeNull();
  });

  it('renders nothing for a spectator', () => {
    seed('player');
    useGameState.setState({
      currentPlayer: { id: 'p1', name: 'Me', team: 'spectators', avatar: 'wizard' } as any,
    });
    const { container } = render(<ScoreSubmission variant="simple" />);
    expect(container.innerHTML).toBe('');
  });
});

describe('ScoreSubmission after a reload', () => {
  it.each(['battle', 'simple'] as const)(
    '%s: a player the server marks as voted sees the submitted panel, not the deck',
    (variant) => {
      seed('player');
      const me = { id: 'p1', name: 'Me', team: 'developers', avatar: 'wizard', hasSubmittedScore: true };
      const s = useGameState.getState();
      useGameState.setState({
        currentPlayer: me as any,
        currentLobby: { ...s.currentLobby!, players: [me, s.currentLobby!.players[1]] } as any,
      });
      render(<ScoreSubmission variant={variant} />);
      expect(screen.queryByText('Submit Your Estimate')).toBeNull();
      expect(screen.getByText('Estimate Submitted!')).toBeTruthy();
      // The value is redacted until reveal, so no empty "Your estimate:".
      expect(screen.getByText('Your vote is in.')).toBeTruthy();
      expect(screen.queryByText(/Your estimate:/)).toBeNull();
    },
  );
});

describe('ScoreSubmission reads the voted flag from the lobby', () => {
  it('a stale currentPlayer.hasSubmittedScore from the last ticket does not hide the deck', () => {
    seed('player');
    // currentPlayer still says "voted" from the previous ticket, but the
    // lobby list (reset by session:ticket_advanced) says not yet.
    useGameState.setState({
      currentPlayer: { id: 'p1', name: 'Me', team: 'developers', avatar: 'wizard', hasSubmittedScore: true } as any,
    });
    render(<ScoreSubmission variant="simple" />);
    expect(screen.getByText('Submit Your Estimate')).toBeTruthy();
    expect(screen.queryByText('Estimate Submitted!')).toBeNull();
  });
});

describe('ScoreSubmission layout="hand"', () => {
  it('simple + hand delegates to SimpleHand', () => {
    seed('player');
    render(<ScoreSubmission variant="simple" layout="hand" />);
    expect(screen.getByTestId('simple-hand')).toBeTruthy();
  });

  it('simple without layout keeps the Phase 56 deck', () => {
    seed('player');
    render(<ScoreSubmission variant="simple" />);
    expect(screen.queryByTestId('simple-hand')).toBeNull();
    expect(screen.getByText('Submit Your Estimate')).toBeTruthy();
  });

  it('battle never shows the break card', () => {
    seed('player');
    render(<ScoreSubmission />);
    expect(screen.queryByTestId('simple-hand')).toBeNull();
    expect(screen.queryByText('☕')).toBeNull();
  });
});
