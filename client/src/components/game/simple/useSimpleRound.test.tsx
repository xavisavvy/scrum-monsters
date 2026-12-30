import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import { useFinalizePicks } from './table/finalizePicksStore';
import { everyOnlineVoterVoted } from './useSimpleHand';
import { useSimpleRound } from './useSimpleRound';

const mockEmit = vi.fn();
vi.mock('@/lib/stores/useWebSocket', () => ({
  useWebSocket: (selector: (s: unknown) => unknown) => selector({ emit: mockEmit }),
}));

const AGREED = (value: number) => ({ status: 'agreed', value, votedValues: [value] });
const SPLIT = { status: 'split', votedValues: [3, 8] };
const SKIPPED = { status: 'skipped', votedValues: [] };

const voter = (id: string, voted = false, team = 'developers') => ({
  id,
  team,
  hasSubmittedScore: voted,
});

function seed(lobby: Record<string, unknown> = {}, me = voter('host')) {
  useGameState.setState({
    currentPlayer: me as any,
    currentLobby: {
      id: 'L1',
      gamePhase: 'battle',
      hostId: 'host',
      coHostIds: [],
      players: [me],
      tickets: [],
      currentTicket: { id: 't1', title: 'T-1' },
      ...lobby,
    } as any,
  });
}
function discuss(developers: unknown, qa: unknown, me?: ReturnType<typeof voter>) {
  const discussionStatus = { ticketId: 't1', teamStatuses: { developers, qa } };
  seed({ gamePhase: 'discussion', discussionStatus }, me);
}
const setPick = useFinalizePicks.getState().setPick;
const round = () => renderHook(() => useSimpleRound()).result.current!;

beforeEach(() => {
  mockEmit.mockClear();
  useFinalizePicks.setState({ ticketId: null, picks: {} });
});

describe('useSimpleRound counts', () => {
  it('waits for online voters only, and spectators count nowhere', () => {
    seed({
      offlinePlayerIds: ['off', 'offVoted'],
      players: [
        voter('host'),
        voter('b', false, 'qa'),
        voter('off'),
        voter('offVoted', true),
        voter('s', false, 'spectators'),
        voter('s2', true, 'spectators'),
      ],
    });
    expect(round()).toMatchObject({ waitingFor: 2, submitted: 1, allVoted: false });
  });

  it.each([true, false])('allVoted is everyOnlineVoterVoted (%s)', (voted) => {
    seed({ offlinePlayerIds: ['off'], players: [voter('host', voted), voter('off')] });
    expect(everyOnlineVoterVoted(useGameState.getState().currentLobby)).toBe(voted);
    expect(round().allVoted).toBe(voted);
  });
});

describe('useSimpleRound sends', () => {
  it('reveals in battle', () => {
    seed();
    round().reveal();
    expect(mockEmit.mock.calls).toEqual([['force_reveal']]);
  });

  it('does not reveal outside battle', () => {
    discuss(SPLIT, SPLIT);
    round().reveal();
    expect(mockEmit).not.toHaveBeenCalled();
  });

  it('sends nothing without the right to run the round', () => {
    const guest = voter('guest');
    seed({}, guest);
    expect(round()).toMatchObject({ canRunRound: false, canEndGame: false });
    round().reveal();
    discuss(AGREED(3), AGREED(5), guest);
    round().advance();
    round().finalize();
    discuss(SKIPPED, SKIPPED, guest);
    round().finalize(8);
    expect(mockEmit).not.toHaveBeenCalled();
  });

  it('advances only when every team agrees in discussion', () => {
    discuss(AGREED(3), SPLIT);
    round().advance();
    const teams = { teamStatuses: { developers: AGREED(3), qa: AGREED(5) }, ticketId: 't1' };
    seed({ discussionStatus: teams });
    round().advance();
    expect(mockEmit).not.toHaveBeenCalled();
    discuss(AGREED(3), AGREED(5));
    round().advance();
    expect(mockEmit.mock.calls).toEqual([
      ['advancePhaseNow', { lobbyId: 'L1', playerId: 'host' }],
    ]);
  });

  it('finalizes once, with the valid picks, when no number is missing', () => {
    discuss(SPLIT, SPLIT);
    setPick('t1', 'developers', 5);
    expect(round().canFinalize).toBe(false);
    round().finalize();
    expect(mockEmit).not.toHaveBeenCalled();
    setPick('t1', 'qa', 4); // not a card
    expect(round().canFinalize).toBe(false);
    setPick('t1', 'qa', 8);
    expect(round().canFinalize).toBe(true);
    round().finalize();
    expect(mockEmit.mock.calls).toEqual([['finalize_estimate', { developers: 5, qa: 8 }]]);
  });

  it('nobody takes part: one number for the ticket', () => {
    discuss(SKIPPED, SKIPPED);
    expect(round()).toMatchObject({ ticketPick: true, canFinalize: false, total: undefined });
    round().finalize();
    round().finalize(4); // not a card
    expect(mockEmit).not.toHaveBeenCalled();
    round().finalize(8);
    expect(mockEmit.mock.calls).toEqual([['finalize_estimate', { storyPoints: 8 }]]);
  });
});

describe('useSimpleRound picks', () => {
  it('adds agreed values and picks', () => {
    discuss(AGREED(3), SPLIT);
    setPick('t1', 'qa', 8);
    expect(round()).toMatchObject({ total: 11, validPicks: { qa: 8 }, canFinalize: true });
  });

  it('a team without votes needs no pick', () => {
    discuss(AGREED(3), SKIPPED);
    expect(round()).toMatchObject({ canFinalize: true, ticketPick: false, total: 3 });
  });

  it('ignores picks for another ticket', () => {
    discuss(SPLIT, SPLIT);
    setPick('t0', 'developers', 5);
    setPick('t0', 'qa', 8);
    expect(round()).toMatchObject({ validPicks: {}, canFinalize: false, total: undefined });
  });
});

it('is null without a lobby and follows when one arrives', () => {
  useGameState.setState({ currentLobby: null, currentPlayer: null });
  const { result } = renderHook(() => useSimpleRound());
  expect(result.current).toBeNull();
  act(() => seed());
  expect(result.current).toMatchObject({ phase: 'battle', ticketId: 't1', canRunRound: true });
});
