import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import { VOTE_CONFIRM_TIMEOUT_MS } from '@/lib/hooks/useVoteSubmission';
import { everyOnlineVoterVoted, handLabel, useSimpleHand } from './useSimpleHand';

const mockEmit = vi.fn();
let connected = true;
vi.mock('@/lib/stores/useWebSocket', () => ({
  useWebSocket: (selector: (s: unknown) => unknown) =>
    selector({ emit: mockEmit, isConnected: connected }),
}));
const toastError = vi.fn();
vi.mock('sonner', () => ({ toast: { error: (...a: unknown[]) => toastError(...a) } }));

const FAILED = "Couldn't send your vote. Try again.";

function seed(me: Record<string, unknown> = {}, lobby: Record<string, unknown> = {}) {
  const player = { id: 'p1', name: 'Me', team: 'developers', hasSubmittedScore: false, ...me };
  useGameState.setState({
    currentPlayer: player as any,
    currentLobby: {
      id: 'L1',
      gamePhase: 'battle',
      hostId: 'p1',
      players: [player],
      tickets: [],
      currentTicket: { id: 't1', title: 'T-1' },
      ...lobby,
    } as any,
  });
}
const reseed = (...args: Parameters<typeof seed>) => act(() => seed(...args));
const wait = (ms = VOTE_CONFIRM_TIMEOUT_MS) => act(() => void vi.advanceTimersByTime(ms));

function setup(keepPickOnTimeout?: boolean) {
  const view = renderHook((p: { keepPickOnTimeout?: boolean }) => useSimpleHand(p), {
    initialProps: { keepPickOnTimeout },
  });
  const hand = () => view.result.current;
  const pick = (o: number | string) => act(() => hand().pick(o));
  const confirm = () => {
    let sent: boolean | undefined;
    act(() => {
      sent = hand().confirm();
    });
    return sent;
  };
  const cast = (o: number | string) => {
    pick(o);
    return confirm();
  };
  return { ...view, hand, pick, confirm, cast };
}

beforeEach(() => {
  vi.useFakeTimers();
  mockEmit.mockClear();
  toastError.mockClear();
  connected = true;
  seed();
});
afterEach(() => vi.useRealTimers());

describe('useSimpleHand in battle', () => {
  it('casts once and shows the vote at once', () => {
    const { hand, cast } = setup();
    expect(cast(5)).toBe(true);
    expect(mockEmit.mock.calls).toEqual([['submit_score', { score: 5 }]]);
    expect(hand()).toMatchObject({ selected: null, baseline: 5, current: 5, hasVoted: true });
  });

  it('sends the points of a T-shirt size', () => {
    seed({}, { estimationSettings: { scaleType: 'tshirt' } });
    const { hand, cast } = setup();
    cast('M');
    expect(mockEmit).toHaveBeenCalledWith('submit_score', { score: 5 });
    expect(hand().baseline).toBe('M');
  });

  it('without the option an unconfirmed vote is dropped silently', () => {
    const { hand, cast } = setup();
    cast(5);
    wait(VOTE_CONFIRM_TIMEOUT_MS - 1);
    expect(hand().hasVoted).toBe(true);
    wait(1);
    expect(hand()).toMatchObject({ hasVoted: false, selected: null, current: null });
    expect(toastError).not.toHaveBeenCalled();
  });

  it('with the option it stays picked and says so once, sending nothing by itself', () => {
    const { hand, cast, confirm } = setup(true);
    cast(5);
    wait();
    expect(hand()).toMatchObject({ hasVoted: false, selected: 5, confirmDisabled: false });
    wait(VOTE_CONFIRM_TIMEOUT_MS * 3);
    expect(toastError.mock.calls).toEqual([[FAILED]]);
    expect(mockEmit).toHaveBeenCalledTimes(1);
    expect(confirm()).toBe(true);
    expect(mockEmit).toHaveBeenCalledTimes(2);
    expect(hand()).toMatchObject({ hasVoted: true, baseline: 5, selected: null });
  });

  it('a card picked while waiting is not replaced by the unsent one', () => {
    const { hand, cast, pick } = setup(true);
    cast(5);
    pick(8);
    wait();
    expect(hand().selected).toBe(8);
    expect(toastError).toHaveBeenCalledTimes(1);
  });

  it('a late confirmation counts and clears the restored pick', () => {
    const { hand, cast } = setup(true);
    cast(5);
    wait();
    reseed({ hasSubmittedScore: true });
    expect(hand()).toMatchObject({ hasVoted: true, baseline: 5, selected: null });
  });

  it('a late confirmation keeps another card picked since', () => {
    const { hand, cast, pick } = setup(true);
    cast(5);
    wait();
    pick(8);
    reseed({ hasSubmittedScore: true });
    expect(hand()).toMatchObject({ hasVoted: true, baseline: 5, selected: 8 });
  });

  it('a confirmed vote changes at once, with no timer and no toast', () => {
    const { hand, cast } = setup(true);
    cast(5);
    reseed({ hasSubmittedScore: true });
    expect(cast(8)).toBe(true);
    expect(mockEmit).toHaveBeenLastCalledWith('submit_score', { score: 8 });
    wait(VOTE_CONFIRM_TIMEOUT_MS * 2);
    expect(hand()).toMatchObject({ hasVoted: true, baseline: 8, selected: null });
    expect(toastError).not.toHaveBeenCalled();
  });

  it('disconnected: sends nothing, says so and keeps the pick', () => {
    connected = false;
    const { hand, cast } = setup();
    expect(cast(5)).toBe(false);
    expect(mockEmit).not.toHaveBeenCalled();
    expect(toastError.mock.calls).toEqual([[FAILED]]);
    expect(hand()).toMatchObject({ selected: 5, hasVoted: false });
  });

  it('confirm sends nothing without a pick or with the same card', () => {
    const { confirm, cast } = setup();
    expect(confirm()).toBe(false);
    cast(5);
    mockEmit.mockClear();
    expect(cast(5)).toBe(false);
    expect(mockEmit).not.toHaveBeenCalled();
  });

  it('after a reload the vote is known, its value is not', () => {
    seed({ hasSubmittedScore: true });
    expect(setup().hand()).toMatchObject({ hasVoted: true, baseline: null, current: null });
  });

  it('gives out no score planted in the store (T-67-03)', () => {
    seed(
      { hasSubmittedScore: true, currentScore: 987 },
      {
        players: [
          { id: 'p1', team: 'developers', hasSubmittedScore: true, currentScore: 987 },
          { id: 'p2', team: 'developers', hasSubmittedScore: true, currentScore: 654 },
        ],
      },
    );
    const state = JSON.stringify(setup().hand());
    expect(state).not.toContain('987');
    expect(state).not.toContain('654');
  });

  it('clearPick drops the pick and leaves the vote', () => {
    const { hand, cast, pick } = setup();
    cast(5);
    pick(8);
    expect(hand().current).toBe(8);
    act(() => hand().clearPick());
    expect(hand()).toMatchObject({ selected: null, baseline: 5, current: 5 });
  });

  it('changing the option loses nothing and does not restart the timer', () => {
    const { hand, cast, pick, rerender } = setup(false);
    cast(5);
    pick(8);
    wait(VOTE_CONFIRM_TIMEOUT_MS - 100);
    rerender({ keepPickOnTimeout: true });
    expect(hand()).toMatchObject({ baseline: 5, selected: 8, hasVoted: true });
    wait(100);
    expect(hand()).toMatchObject({ selected: 8, hasVoted: false });
    expect(toastError).toHaveBeenCalledTimes(1);
  });

  it('a new ticket starts clean', () => {
    const { hand, cast } = setup(true);
    cast(5);
    reseed({}, { currentTicket: { id: 't2', title: 'T-2' } });
    wait();
    expect(hand()).toMatchObject({ hasVoted: false, current: null });
    expect(toastError).not.toHaveBeenCalled();
  });
});

describe('useSimpleHand in discussion', () => {
  const discussion = { gamePhase: 'discussion' };

  it.each([8, '?', 'break'])('the baseline is the own revealed vote %s', (score) => {
    seed({ hasSubmittedScore: true, currentScore: score }, discussion);
    expect(setup().hand()).toMatchObject({ baseline: score, hasVoted: true, joinedLate: false });
  });

  it('re-votes with update_discussion_vote', () => {
    seed({ hasSubmittedScore: true, currentScore: 8 }, discussion);
    const { hand, cast } = setup(true);
    expect(cast(13)).toBe(true);
    expect(mockEmit.mock.calls).toEqual([['update_discussion_vote', { score: 13 }]]);
    expect(hand().baseline).toBe(13);
    wait();
    expect(hand()).toMatchObject({ baseline: 8, selected: null });
    expect(toastError).not.toHaveBeenCalled();
  });

  it('someone who was not there for the voting joined late', () => {
    seed({}, discussion);
    expect(setup().hand().joinedLate).toBe(true);
  });

  describe('with the list of voters from the server', () => {
    const status = (voterIds: string[], ticketId = 't1') => ({
      ...discussion,
      discussionStatus: { ticketId, teamStatuses: {}, voterIds },
    });

    it('someone on it can vote after a reload or a lost connection', () => {
      seed({}, status(['p1', 'p2']));
      const { hand, cast } = setup();
      expect(hand()).toMatchObject({ joinedLate: false, hasVoted: false });
      expect(cast(5)).toBe(true);
      expect(mockEmit.mock.calls).toEqual([['update_discussion_vote', { score: 5 }]]);
    });

    it('someone not on it joined late, even after seeing the voting as a spectator', () => {
      seed({ team: 'spectators' });
      const { hand } = setup();
      reseed({ team: 'qa' }, status(['p2']));
      expect(hand().joinedLate).toBe(true);
    });

    it('a list from another ticket does not count', () => {
      seed({}, status(['p1'], 't0'));
      expect(setup().hand().joinedLate).toBe(true);
    });
  });

  it('someone who was there without voting did not', () => {
    const { hand } = setup();
    reseed({}, discussion);
    expect(hand()).toMatchObject({ joinedLate: false, hasVoted: false });
  });

  it('a spectator who joins a team now did', () => {
    seed({ team: 'spectators' });
    const { hand } = setup();
    reseed({ team: 'qa' }, discussion);
    expect(hand()).toMatchObject({ playing: true, joinedLate: true });
  });
});

describe('useSimpleHand without a hand to play', () => {
  it('follows the team without a hook error', () => {
    const { hand, pick } = setup();
    expect(hand().playing).toBe(true);
    pick(5);
    reseed({ team: 'spectators' });
    expect(hand()).toMatchObject({ playing: false, selected: null });
    reseed({ team: 'qa' });
    expect(hand()).toMatchObject({ playing: true, selected: null });
  });

  it('is not playing without a ticket or a lobby', () => {
    seed({}, { currentTicket: null });
    const { hand } = setup();
    expect(hand().playing).toBe(false);
    act(() => useGameState.setState({ currentLobby: null, currentPlayer: null }));
    expect(hand()).toMatchObject({ playing: false, hasVoted: false });
  });
});

describe('helpers', () => {
  it('handLabel is the bare card', () => {
    expect([5, 'M', '?', 'break'].map(handLabel)).toEqual(['5', 'M', '?', '☕']);
  });

  it('everyOnlineVoterVoted ignores offline voters and spectators', () => {
    const lobby = (extra: unknown[]) =>
      ({
        offlinePlayerIds: ['off'],
        players: [
          { id: 'off', team: 'qa', hasSubmittedScore: false },
          { id: 's', team: 'spectators', hasSubmittedScore: false },
          ...extra,
        ],
      }) as any;
    expect(everyOnlineVoterVoted(null)).toBe(false);
    expect(everyOnlineVoterVoted(lobby([]))).toBe(false);
    expect(everyOnlineVoterVoted(lobby([{ id: 'a', team: 'qa', hasSubmittedScore: true }]))).toBe(true);
  });
});
