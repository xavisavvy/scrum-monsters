import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import { createPhoneArena, PhoneArenaContext, type PhoneVote } from './phoneArena';
import { VotedLine } from './VotedLine';

const openDetails = vi.fn();
const arena = createPhoneArena(openDetails);

function seed({ team = 'developers', phase = 'battle', counted = true } = {}) {
  const me = { id: 'p1', name: 'Me', team, avatar: 'wizard', hasSubmittedScore: counted };
  useGameState.setState({
    currentPlayer: me as any,
    currentLobby: { id: 'L1', gamePhase: phase, players: [me] } as any,
  });
}

const vote = (submittedLabel: string | null, waitingFor: number, submitted = true) =>
  ({ submitted, submittedLabel, waitingFor }) as unknown as PhoneVote;

const view = (v: PhoneVote) => (
  <PhoneArenaContext.Provider value={arena}>
    <VotedLine vote={v} />
  </PhoneArenaContext.Provider>
);

const line = () => screen.getByTestId('voted-line');

beforeEach(() => openDetails.mockClear());

describe('VotedLine', () => {
  it.each([
    ['voted', {}, vote('5', 2), 'You voted 5, waiting for 2'],
    ['voted ?', {}, vote('?', 2), 'You voted ?, waiting for 2'],
    ['voted a T-shirt size', {}, vote('M', 2), 'You voted M, waiting for 2'],
    ['value unknown after a reload', {}, vote(null, 2), 'Your vote is in, waiting for 2'],
    ['nobody left', {}, vote('5', 0), 'You voted 5, revealing'],
    ['a spectator', { team: 'spectators', counted: false }, vote(null, 2, false), 'Spectating, waiting for 2'],
  ])('%s', (_name, player, v, text) => {
    seed(player);
    render(view(v));
    expect(line().textContent).toBe(text);
    fireEvent.click(line());
    expect(openDetails).toHaveBeenCalledTimes(1);
  });

  it('does not count you as missing before the lobby has your vote', () => {
    seed({ counted: false });
    render(view(vote('5', 2)));
    expect(line().textContent).toBe('You voted 5, waiting for 1');
  });

  it('is read once, not on every change of the number', () => {
    seed();
    const { rerender } = render(view(vote('5', 2)));
    const status = screen.getByRole('status');
    expect(status.textContent).toBe('You voted 5, waiting for 2');
    rerender(view(vote('5', 1)));
    expect(line().textContent).toBe('You voted 5, waiting for 1');
    expect(status.textContent).toBe('You voted 5, waiting for 2');
  });

  it('is not read to a spectator', () => {
    seed({ team: 'spectators', counted: false });
    render(view(vote(null, 2, false)));
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it.each(['reveal', 'scoring'])('shows the reveal as plain text in the %s phase', phase => {
    seed({ phase });
    render(view(vote('5', 0)));
    expect(line().textContent).toBe('Revealing estimates');
    expect(screen.queryByRole('button')).toBeNull();
    act(() => seed());
    expect(screen.getByRole('button')).toBeTruthy();
  });
});
