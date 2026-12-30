import { useState, type ComponentRef } from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import { DOUBLE_TAP_GUARD_MS } from '@/lib/utils/ignoreTaps';
import { useFinalizePicks } from '../table/finalizePicksStore';
import { useSimpleHand } from '../useSimpleHand';
import { useSimpleRound } from '../useSimpleRound';
import { PhoneCards } from './PhoneCards';
import { PhoneResults } from './PhoneResults';
import { PhoneRoundButtons } from './PhoneRoundButtons';

const mockEmit = vi.fn();
vi.mock('@/lib/stores/useWebSocket', () => ({
  useWebSocket: (selector: (s: unknown) => unknown) =>
    selector({ emit: mockEmit, isConnected: true }),
}));
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));

type Vote = number | '?' | 'break' | undefined;
interface P {
  id: string;
  team: string;
  hasSubmittedScore: boolean;
  currentScore?: Vote;
}
const player = (id: string, team: string, vote?: Vote): P => ({
  id,
  team,
  hasSubmittedScore: vote !== undefined,
  currentScore: vote,
});
const devs = (...votes: Vote[]) => votes.map((v, i) => player(`d${i}`, 'developers', v));
const qas = (...votes: Vote[]) => votes.map((v, i) => player(`q${i}`, 'qa', v));

const WATCHER = player('me', 'spectators');
const discussion = { gamePhase: 'discussion' };
const guest = { ...discussion, hostId: 'someone' };
const tshirt = { estimationSettings: { scaleType: 'tshirt' } };

/** The viewer is `me`, and the host unless `lobby` says otherwise. */
function seed(me: P, others: P[], lobby: Record<string, unknown> = discussion) {
  useGameState.setState({
    currentPlayer: me as any,
    currentLobby: {
      id: 'L1',
      gamePhase: 'battle',
      hostId: 'me',
      coHostIds: [],
      players: [me, ...others],
      tickets: [],
      currentTicket: { id: 't1', title: 'T-1' },
      estimationSettings: { scaleType: 'fibonacci' },
      ...lobby,
    } as any,
  });
}
const reseed = (...args: Parameters<typeof seed>) => act(() => seed(...args));

const onOpenCards = vi.fn();

/** As the phone screen will hold them: results or cards, then the buttons. */
function Lower({ cardsOpen = false }: { cardsOpen?: boolean }) {
  const hand = useSimpleHand();
  const round = useSimpleRound()!;
  const [ticketValue, setTicketValue] = useState<number | null>(null);
  return (
    <>
      {cardsOpen ? (
        <PhoneCards
          hand={hand}
          reopened={hand.hasVoted || hand.inDiscussion}
          lowest={false}
          onSent={() => {}}
          onClose={() => {}}
        />
      ) : (
        <PhoneResults
          round={round}
          lowest={false}
          ticketValue={ticketValue}
          onTicketValue={setTicketValue}
        />
      )}
      <PhoneRoundButtons
        hand={hand}
        round={round}
        cardsOpen={cardsOpen}
        ticketValue={ticketValue}
        onOpenCards={onOpenCards}
      />
    </>
  );
}

const dev = () => screen.getByTestId('team-result-developers');
const qa = () => screen.getByTestId('team-result-qa');
const result = (box: HTMLElement) => box.querySelector('.psc-box-result')!.textContent;
const useButton = (box: HTMLElement) => within(box).queryByTestId('use-nearest');
const select = (box: HTMLElement) => within(box).queryByTestId<ComponentRef<'select'>>('pick-number');
const choose = (box: HTMLElement, value: number | '') =>
  fireEvent.change(select(box)!, { target: { value: String(value) } });
const main = () => screen.queryByTestId('round-main');
const change = () => screen.queryByTestId('change-vote');
const reveal = () => screen.queryByTestId('reveal-cards');
/** A real tap: `detail` is 0 for a keyboard press, which the double-tap guard lets through. */
const tap = (element: Element) => fireEvent.click(element, { detail: 1 });

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  useFinalizePicks.setState({ ticketId: null, picks: {} });
});
afterEach(() => {
  // Ends a running double-tap guard, which would swallow the next test's taps.
  vi.runOnlyPendingTimers();
  vi.useRealTimers();
});

describe('PhoneResults', () => {
  it('names each team\'s result', () => {
    seed(WATCHER, [...devs(5, 5), ...qas(3, 13)], guest);
    render(<Lower />);
    expect(result(dev())).toBe('Agreed 5');
    expect(dev()).toHaveAttribute('data-agreed', 'true');
    expect(result(qa())).toBe('Nearest 8');
    expect(qa()).not.toHaveAttribute('data-agreed');
    reseed(WATCHER, [...devs('?', 'break'), ...qas(undefined)], guest);
    expect(result(dev())).toBe('No estimate');
    expect(result(qa())).toBe('No votes');
  });

  it('leaves out a team without members', () => {
    seed(WATCHER, devs(5));
    render(<Lower />);
    expect(dev()).toBeInTheDocument();
    expect(screen.queryByTestId('team-result-qa')).toBeNull();
  });

  it('takes the nearest card from every vote, not from the different ones', () => {
    seed(WATCHER, devs(3, 3, 5));
    render(<Lower />);
    expect(result(dev())).toBe('Nearest 3');
  });

  it('host, split: Use 8 picks and a second tap clears', () => {
    seed(WATCHER, [...devs(3, 13), ...qas(5)]);
    render(<Lower />);
    const button = useButton(dev())!;
    expect(button.textContent).toBe('Use 8');
    expect(button).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(button);
    expect(useFinalizePicks.getState()).toMatchObject({ ticketId: 't1', picks: { developers: 8 } });
    expect(button.textContent).toBe('8');
    expect(button.querySelector('svg')).not.toBeNull();
    expect(button).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(button);
    expect(useFinalizePicks.getState().picks).toEqual({});
    expect(button.textContent).toBe('Use 8');
  });

  it('host, split: the list has every card, and choosing the named number works', () => {
    seed(WATCHER, [...devs(3, 13), ...qas(5, 8)]);
    render(<Lower />);
    const list = select(dev())!;
    expect(list).toHaveAccessibleName('Developers, choose a number');
    expect(select(qa())).toHaveAccessibleName('QA, choose a number');
    expect([...list.options].map((o) => o.value)).toEqual([
      '', '1', '2', '3', '5', '8', '13', '21', '34', '55',
    ]);
    // Not 8 already, or choosing 8 would fire no change event.
    expect(list.value).toBe('');
    choose(dev(), 8);
    expect(useButton(dev())!.textContent).toBe('8');
    choose(dev(), 21);
    expect(useButton(dev())!.textContent).toBe('21');
    expect(useFinalizePicks.getState().picks).toEqual({ developers: 21 });
    choose(dev(), '');
    expect(useFinalizePicks.getState().picks).toEqual({});
  });

  it('host, unsure: only the list, and clearing its pick returns the focus to it', () => {
    seed(WATCHER, devs('?'));
    render(<Lower />);
    expect(useButton(dev())).toBeNull();
    expect(select(dev())!.parentElement).toHaveClass('psc-select-wide');
    expect(select(dev())!.parentElement!.querySelector('span')!.textContent).toBe('Pick one');
    choose(dev(), 13);
    expect(useButton(dev())!.textContent).toBe('13');
    expect(main()!.textContent).toBe('Finalize 13');
    tap(useButton(dev())!);
    expect(useButton(dev())).toBeNull();
    expect(select(dev())).toHaveFocus();
  });

  it('host: a team without votes has no controls and does not hold up Finalize', () => {
    seed(WATCHER, [...devs(3, 13), ...qas(undefined)]);
    render(<Lower />);
    expect(result(qa())).toBe('No votes');
    expect(select(qa())).toBeNull();
    expect(main()).toBeDisabled();
    fireEvent.click(useButton(dev())!);
    expect(main()).toBeEnabled();
    expect(main()!.textContent).toBe('Finalize 8');
  });

  it('no controls for an agreed team, nor for others than the host', () => {
    seed(WATCHER, [...devs(5), ...qas(3, 13)]);
    render(<Lower />);
    expect(select(dev())).toBeNull();
    expect(useButton(dev())).toBeNull();
    expect(select(qa())).not.toBeNull();
    reseed(WATCHER, [...devs(5), ...qas(3, 13)], guest);
    expect(screen.queryByTestId('pick-number')).toBeNull();
    expect(screen.queryByTestId('use-nearest')).toBeNull();
  });

  it('T-shirt: sizes in the box, points in the total', () => {
    seed(WATCHER, devs(3, 5, 8), { ...discussion, ...tshirt });
    render(<Lower />);
    expect(result(dev())).toBe('Nearest M');
    expect(useButton(dev())!.textContent).toBe('Use M');
    expect([...select(dev())!.options].map((o) => o.textContent)).toEqual([
      'Pick one', 'XS', 'S', 'M', 'L', 'XL',
    ]);
    fireEvent.click(useButton(dev())!);
    expect(useButton(dev())!.textContent).toBe('M');
    expect(main()!.textContent).toBe('Finalize 5');
  });

  it('no team takes part: one number for the ticket', () => {
    seed(WATCHER, [...devs(undefined), ...qas(undefined)]);
    render(<Lower />);
    const ticket = screen.getByTestId('ticket-result');
    expect(screen.queryByTestId('team-result-developers')).toBeNull();
    expect(ticket.querySelector('.psc-box-title')!.textContent).toBe('Ticket');
    expect(result(ticket)).toBe('No team is taking part');
    expect(select(ticket)).toHaveAccessibleName('Ticket, choose a number');
    expect(main()!.textContent).toBe('Finalize');
    expect(main()).toBeDisabled();
    choose(ticket, 8);
    expect(useFinalizePicks.getState().picks).toEqual({});
    expect(main()!.textContent).toBe('Finalize 8');
    fireEvent.click(main()!);
    expect(mockEmit.mock.calls).toEqual([['finalize_estimate', { storyPoints: 8 }]]);
    reseed(WATCHER, devs(undefined), guest);
    expect(select(screen.getByTestId('ticket-result'))).toBeNull();
  });

  it('shows no vote before the reveal', () => {
    seed(WATCHER, [...devs(34, 34), ...qas(21, 55)], {});
    const { container } = render(<Lower />);
    expect(container.innerHTML).not.toMatch(/21|34|55/);
    expect(screen.queryByTestId('team-result-developers')).toBeNull();
  });

  it('makes room for the connection icon only as the lowest row', () => {
    seed(WATCHER, devs(5), guest);
    function Results({ lowest }: { lowest: boolean }) {
      const round = useSimpleRound()!;
      return <PhoneResults round={round} lowest={lowest} ticketValue={null} onTicketValue={() => {}} />;
    }
    const { rerender } = render(<Results lowest={false} />);
    expect(dev().parentElement).not.toHaveAttribute('data-lowest');
    rerender(<Results lowest />);
    expect(dev().parentElement).toHaveAttribute('data-lowest', 'true');
  });
});

describe('PhoneRoundButtons in battle', () => {
  const me = player('me', 'developers', 5);

  it('host: Reveal Cards waits for the first vote and sends once', () => {
    seed(player('me', 'developers'), devs(undefined), {});
    render(<Lower cardsOpen />);
    expect(reveal()!.textContent).toBe('Reveal Cards');
    expect(reveal()).toBeDisabled();
    expect(screen.getByTestId('nudge-button')).toBeInTheDocument();
    reseed(me, devs(undefined), {});
    expect(reveal()).toBeEnabled();
    tap(reveal()!);
    tap(reveal()!);
    expect(mockEmit.mock.calls).toEqual([['force_reveal']]);
  });

  it('countdown and flip: Reveal stays, disabled, without the Nudge', () => {
    const others = devs(undefined);
    const revealCountdown = { startedAt: Date.now(), durationMs: 3000 };
    seed(me, others, { revealCountdown });
    render(<Lower />);
    for (const lobby of [{ revealCountdown }, { gamePhase: 'reveal' }, { gamePhase: 'scoring' }]) {
      reseed(me, others, lobby);
      expect(reveal()).toBeDisabled();
      expect(screen.queryByTestId('nudge-button')).toBeNull();
      expect(reveal()).toHaveAttribute('data-pulse', 'false');
    }
  });

  it('pulses only when everyone is in and the host must act', () => {
    seed(me, devs(undefined), {});
    render(<Lower />);
    expect(reveal()).toHaveAttribute('data-pulse', 'false');
    reseed(me, devs(3), {});
    expect(reveal()).toHaveAttribute('data-pulse', 'true');
    reseed(me, devs(3), { estimationSettings: { scaleType: 'fibonacci', autoReveal: true } });
    expect(reveal()).toHaveAttribute('data-pulse', 'false');
  });

  it('nothing without the right to run the round', () => {
    seed(me, devs(3), { hostId: 'd0' });
    const { container } = render(<Lower />);
    expect(container.innerHTML).toBe('');
  });
});

describe('PhoneRoundButtons in discussion', () => {
  const me = player('me', 'developers', 5);

  it.each([
    ['every team agrees', devs(5), 'Advance Now', true],
    ['split, numbers missing', devs(13), 'Finalize', false],
  ] as const)('%s', (_name, others, label, enabled) => {
    seed(me, [...others]);
    render(<Lower />);
    expect(change()!.textContent).toBe('Change Vote');
    expect(main()!.textContent).toBe(label);
    expect((main() as HTMLButtonElement).disabled).toBe(!enabled);
    reseed(me, [...others], guest);
    expect(change()!.textContent).toBe('Change Vote');
    expect(main()).toBeNull();
  });

  it('Advance Now sends the advance', () => {
    seed(me, devs(5));
    render(<Lower />);
    fireEvent.click(main()!);
    expect(mockEmit.mock.calls).toEqual([['advancePhaseNow', { lobbyId: 'L1', playerId: 'me' }]]);
  });

  it('split: Finalize 11 only when every team has its number, sent once', () => {
    seed(me, [...devs(13), ...qas(2, 3)]);
    render(<Lower />);
    fireEvent.click(useButton(dev())!);
    // The total would be partial here.
    expect(main()!.textContent).toBe('Finalize');
    expect(main()).toBeDisabled();
    fireEvent.click(useButton(qa())!);
    expect(main()!.textContent).toBe('Finalize 16');
    choose(dev(), 8);
    expect(main()!.textContent).toBe('Finalize 11');
    tap(main()!);
    tap(main()!);
    expect(mockEmit.mock.calls).toEqual([['finalize_estimate', { developers: 8, qa: 3 }]]);
  });

  it('without a vote it says Cast Vote, and joining late a note', () => {
    const none = player('me', 'developers');
    seed(none, devs(5), {});
    const { unmount } = render(<Lower />);
    reseed(none, devs(5));
    expect(change()!.textContent).toBe('Cast Vote');
    unmount();
    render(<Lower />);
    expect(change()).toBeNull();
    expect(screen.getByText('Vote from next ticket')).toBeInTheDocument();
  });

  it('who only watches has no vote button', () => {
    seed(WATCHER, devs(5));
    render(<Lower />);
    expect(change()).toBeNull();
    expect(main()).not.toBeNull();
    reseed(WATCHER, devs(5), guest);
    expect(change()).toBeNull();
    expect(main()).toBeNull();
  });

  it('nothing while the cards are open', () => {
    seed(me, devs(13));
    render(<Lower cardsOpen />);
    expect(change()).toBeNull();
    expect(main()).toBeNull();
  });

  it('a double tap on Change Vote opens the cards once', () => {
    seed(me, devs(13));
    render(<Lower />);
    tap(change()!);
    tap(change()!);
    expect(onOpenCards).toHaveBeenCalledTimes(1);
    act(() => void vi.advanceTimersByTime(DOUBLE_TAP_GUARD_MS));
    tap(change()!);
    expect(onOpenCards).toHaveBeenCalledTimes(2);
  });
});

describe('the gold button', () => {
  const voted = player('me', 'developers', 5);
  const unvoted = player('me', 'developers');
  const battle = {};
  const countdown = { revealCountdown: { startedAt: 0, durationMs: 1 } };
  const asGuest = { hostId: 'someone' };

  it.each<[string, P, P[], Record<string, unknown>, boolean, string | null]>([
    ['host, voting', unvoted, devs(3), battle, true, 'vote-submit'],
    ['host, everyone else is in', unvoted, devs(3, 3), battle, true, 'vote-submit'],
    ['host, waiting', voted, devs(undefined), battle, false, null],
    ['host, cards reopened, everyone in', voted, devs(3), battle, true, 'vote-submit'],
    ['host, everyone in', voted, devs(3), battle, false, 'reveal-cards'],
    ['host, countdown', voted, devs(3), countdown, false, null],
    ['host who watches, waiting', WATCHER, devs(undefined), battle, false, 'reveal-cards'],
    ['host who watches, everyone in', WATCHER, devs(3), battle, false, 'reveal-cards'],
    ['host who watches, countdown', WATCHER, devs(3), countdown, false, null],
    ['voter, voting', unvoted, devs(3), asGuest, true, 'vote-submit'],
    ['voter, waiting', voted, devs(undefined), asGuest, false, null],
    ['voter, everyone in', voted, devs(3), asGuest, false, null],
    ['spectator, everyone in', WATCHER, devs(3), asGuest, false, null],
    ['host, agreed', voted, devs(5), discussion, false, 'round-main'],
    ['host, split', voted, devs(13), discussion, false, 'round-main'],
    ['host, cards reopened in discussion', voted, devs(13), discussion, true, 'vote-submit'],
    ['host who watches, discussion', WATCHER, devs(5), discussion, false, 'round-main'],
    ['host who watches, no team', WATCHER, devs(undefined), discussion, false, 'round-main'],
    ['voter, agreed', voted, devs(5), guest, false, 'change-vote'],
    ['voter, split', voted, devs(13), guest, false, 'change-vote'],
    ['voter, cards reopened in discussion', voted, devs(13), guest, true, 'vote-submit'],
    ['spectator, discussion', WATCHER, devs(13), guest, false, null],
  ])('%s', (_name, me, others, lobby, cardsOpen, gold) => {
    seed(me, others, lobby);
    const { container } = render(<Lower cardsOpen={cardsOpen} />);
    const found = [...container.querySelectorAll<HTMLElement>('.phone-primary')];
    expect(found.map((e) => e.dataset.testid)).toEqual(gold ? [gold] : []);
  });
});
