import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useThrowPrefs } from '@/lib/settings/throwPrefs';
import { useGameState } from '@/lib/stores/useGameState';
import { DOUBLE_TAP_GUARD_MS } from '@/lib/utils/ignoreTaps';
import { useSimpleHand } from '../useSimpleHand';
import { useSimpleRound } from '../useSimpleRound';
import { PhoneCards } from './PhoneCards';
import { PhoneStatus } from './PhoneStatus';
import { PhoneVotedLine } from './PhoneVotedLine';

const mockEmit = vi.fn();
let connected = true;
vi.mock('@/lib/stores/useWebSocket', () => ({
  useWebSocket: (selector: (s: unknown) => unknown) =>
    selector({ emit: mockEmit, isConnected: connected }),
}));
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));

type P = { id: string; team: string; hasSubmittedScore: boolean; currentScore?: number | string };
const player = (id: string, voted = false, team = 'developers', extra: Partial<P> = {}): P => ({
  id,
  team,
  hasSubmittedScore: voted,
  ...extra,
});

/** `me` is the host unless another hostId is given. */
function seed(me: P, others: P[] = [], lobby: Record<string, unknown> = {}) {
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
/** A real tap: `detail` is 0 for a keyboard press, which the double-tap guard lets through. */
const tap = (element: Element) => fireEvent.click(element, { detail: 1 });
const passGuard = () => act(() => void vi.advanceTimersByTime(DOUBLE_TAP_GUARD_MS));

const onSent = vi.fn();
const onClose = vi.fn();
const onOpenCards = vi.fn();

function Cards({ reopened = false, lowest = false }: { reopened?: boolean; lowest?: boolean }) {
  const hand = useSimpleHand();
  return <PhoneCards hand={hand} reopened={reopened} lowest={lowest} onSent={onSent} onClose={onClose} />;
}
function Line({ takeFocus = false, lowest = false }: { takeFocus?: boolean; lowest?: boolean }) {
  const hand = useSimpleHand();
  const round = useSimpleRound()!;
  return (
    <PhoneVotedLine
      hand={hand}
      round={round}
      lowest={lowest}
      takeFocus={takeFocus}
      onOpenCards={onOpenCards}
    />
  );
}
/** Votes through the cards, then shows the line, with one hand for both. */
function VoteThenLine() {
  const hand = useSimpleHand();
  const round = useSimpleRound()!;
  return hand.hasVoted ? (
    <PhoneVotedLine hand={hand} round={round} lowest={false} takeFocus onOpenCards={onOpenCards} />
  ) : (
    <PhoneCards hand={hand} reopened={false} lowest={false} onSent={onSent} onClose={onClose} />
  );
}
function Status({ cardsOpen }: { cardsOpen: boolean }) {
  return <PhoneStatus hand={useSimpleHand()} round={useSimpleRound()!} cardsOpen={cardsOpen} />;
}

const cards = () => screen.getAllByTestId('vote-button');
const card = (option: number | string) =>
  cards().find((c) => c.dataset.option === String(option))!;
const submit = () => screen.getByTestId('vote-submit');
const line = () => screen.getByTestId('voted-line');

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  connected = true;
  useThrowPrefs.setState({ hintDismissed: true });
});
afterEach(() => {
  // Ends a running double-tap guard, which would swallow the next test's taps.
  vi.runOnlyPendingTimers();
  vi.useRealTimers();
});

describe('PhoneCards', () => {
  it.each([
    ['fibonacci', ['1', '2', '3', '5', '8', '13', '21', '34', '55', '?', 'break'], []],
    [
      'doubling',
      ['1', '2', '4', '8', '16', '32', '64', '128', '256', '?', 'break'],
      ['128', '256'],
    ],
  ])('%s: 11 cards in 6 columns', (scaleType, options, long) => {
    seed(player('me'), [], { estimationSettings: { scaleType } });
    render(<Cards />);
    expect(cards().map((c) => c.dataset.option)).toEqual(options);
    expect(cards().map((c) => c.textContent)).toEqual([...options.slice(0, -1), '☕']);
    expect(screen.getByRole('group', { name: 'Your cards' })).toHaveAttribute('data-columns', '6');
    expect(
      cards()
        .filter((c) => c.classList.contains('psc-card-long'))
        .map((c) => c.dataset.option),
    ).toEqual(long);
  });

  it('T-shirt: 7 cards in 4 columns, with points unless they are too long', () => {
    const customTshirtMapping = { XS: 1, S: 3, M: 5, L: 13, XL: 100 };
    seed(player('me'), [], { estimationSettings: { scaleType: 'tshirt', customTshirtMapping } });
    render(<Cards />);
    expect(screen.getByRole('group')).toHaveAttribute('data-columns', '4');
    expect(cards().map((c) => c.textContent)).toEqual([
      'XS1pt', 'S3pt', 'M5pt', 'L13pt', 'XL', '?', '☕',
    ]);
  });

  it('marks the picked card, names the break card and holds each hint target once', () => {
    seed(player('me'));
    const { container } = render(<Cards />);
    fireEvent.click(card(8));
    expect(cards().filter((c) => c.getAttribute('aria-pressed') === 'true')).toEqual([card(8)]);
    expect(card('break')).toHaveAccessibleName('Need a break');
    expect(container.querySelectorAll('[data-hint-target="vote-cards"]')).toHaveLength(1);
    expect(container.querySelectorAll('[data-hint-target="vote-submit"]')).toHaveLength(1);
    expect(submit()).toHaveAttribute('data-hint-target', 'vote-submit');
  });

  it('arrow keys move the focus', () => {
    seed(player('me'));
    render(<Cards />);
    card(1).focus();
    const press = (key: string) => fireEvent.keyDown(document.activeElement!, { key });
    press('ArrowLeft');
    expect(card('break')).toHaveFocus();
    press('ArrowRight');
    expect(card(1)).toHaveFocus();
    press('ArrowDown');
    expect(card(21)).toHaveFocus();
    press('ArrowDown');
    expect(card(21)).toHaveFocus();
    press('ArrowUp');
    expect(card(1)).toHaveFocus();
  });

  it('first vote: one button, disabled until a card is picked, and no focus taken', () => {
    seed(player('me'));
    render(<Cards />);
    expect(document.body).toHaveFocus();
    expect(screen.queryByTestId('keep-vote')).toBeNull();
    expect(submit().textContent).toBe('Cast Vote');
    expect(submit()).toBeDisabled();
    fireEvent.click(card(5));
    expect(submit()).toBeEnabled();
    fireEvent.click(submit());
    expect(mockEmit.mock.calls).toEqual([['submit_score', { score: 5 }]]);
    expect(onSent).toHaveBeenCalledTimes(1);
  });

  it('does not report a vote that could not be sent', () => {
    connected = false;
    seed(player('me'));
    render(<Cards />);
    fireEvent.click(card(5));
    fireEvent.click(submit());
    expect(mockEmit).not.toHaveBeenCalled();
    expect(onSent).not.toHaveBeenCalled();
    expect(card(5)).toHaveAttribute('aria-pressed', 'true');
  });

  it('reopened in battle after a reload: Keep vote, focus on the first card', () => {
    seed(player('me', true));
    render(<Cards reopened />);
    expect(screen.getByTestId('keep-vote').textContent).toBe('Keep vote');
    expect(submit().textContent).toBe('Change Vote');
    expect(card(1)).toHaveFocus();
  });

  it('reopened with a known vote: Keep 5 drops the pick, closes and sends nothing', () => {
    seed(player('me', true, 'developers', { currentScore: 5 }), [], { gamePhase: 'discussion' });
    render(<Cards reopened />);
    expect(card(5)).toHaveFocus();
    const keep = screen.getByTestId('keep-vote');
    expect(keep.textContent).toBe('Keep 5');
    expect(submit().textContent).toBe('Change Vote');
    fireEvent.click(card(8));
    fireEvent.click(keep);
    expect(card(5)).toHaveAttribute('aria-pressed', 'true');
    expect(card(8)).toHaveAttribute('aria-pressed', 'false');
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(mockEmit).not.toHaveBeenCalled();
  });

  it('keeps the size of a T-shirt vote, and the cup of a break', () => {
    const tshirt = { gamePhase: 'discussion', estimationSettings: { scaleType: 'tshirt' } };
    seed(player('me', true, 'developers', { currentScore: 5 }), [], tshirt);
    render(<Cards reopened />);
    expect(screen.getByTestId('keep-vote').textContent).toBe('Keep M');
    reseed(player('me', true, 'developers', { currentScore: 'break' }), [], tshirt);
    expect(screen.getByTestId('keep-vote').textContent).toBe('Keep ☕');
  });

  it('reopened in discussion without a vote: Results and Cast Vote', () => {
    seed(player('me'));
    const { rerender } = render(<Cards />);
    reseed(player('me'), [], { gamePhase: 'discussion' });
    rerender(<Cards reopened />);
    expect(screen.getByTestId('keep-vote').textContent).toBe('Results');
    expect(submit().textContent).toBe('Cast Vote');
    fireEvent.click(screen.getByTestId('keep-vote'));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(mockEmit).not.toHaveBeenCalled();
  });

  it('makes room for the connection icon only as the lowest row', () => {
    seed(player('me'));
    const { rerender } = render(<Cards />);
    expect(submit().closest('.psc-row')).not.toHaveAttribute('data-lowest');
    rerender(<Cards lowest />);
    expect(submit().closest('.psc-row')).toHaveAttribute('data-lowest', 'true');
  });
});

describe('PhoneVotedLine', () => {
  const two = [player('b'), player('c', false, 'qa')];

  it('says the vote and who is missing, at once and after the lobby counted it', () => {
    seed(player('me'), two);
    render(<VoteThenLine />);
    fireEvent.click(card(5));
    fireEvent.click(submit());
    expect(line().textContent).toBe('You voted 5, waiting for 2');
    expect(line()).toHaveFocus();
    reseed(player('me', true), two);
    expect(line().textContent).toBe('You voted 5, waiting for 2');
    reseed(player('me', true), [player('b', true), player('c', true, 'qa')]);
    expect(line().textContent).toBe('You voted 5, everyone is in');
    reseed(player('me', true), [player('b', true)], { hostId: 'b' });
    expect(line().textContent).toBe('You voted 5, waiting for the host');
  });

  it('after a reload the value is unknown', () => {
    seed(player('me', true), two);
    render(<Line />);
    expect(line().textContent).toBe('Your vote is in, waiting for 2');
    expect(line()).not.toHaveFocus();
  });

  it('does not count offline players', () => {
    seed(player('me', true), two, { offlinePlayerIds: ['b'] });
    render(<Line />);
    expect(line().textContent).toBe('Your vote is in, waiting for 1');
  });

  it('a second tap of a double tap opens nothing', () => {
    seed(player('me', true), two);
    render(<Line />);
    tap(line());
    tap(line());
    expect(onOpenCards).toHaveBeenCalledTimes(1);
    passGuard();
    tap(line());
    expect(onOpenCards).toHaveBeenCalledTimes(2);
  });

  it('a double tap on Cast Vote does not open the cards again', () => {
    seed(player('me'), two);
    render(<VoteThenLine />);
    tap(card(5));
    tap(submit());
    tap(line());
    expect(onOpenCards).not.toHaveBeenCalled();
    passGuard();
    tap(line());
    expect(onOpenCards).toHaveBeenCalledTimes(1);
  });

  it('watching is plain text', () => {
    const me = player('me', false, 'spectators');
    seed(me, two);
    render(<Line />);
    expect(line().textContent).toBe('Watching, waiting for 2');
    expect(screen.queryByRole('button')).toBeNull();
    reseed(me, [player('b', true)]);
    expect(line().textContent).toBe('Watching, everyone is in');
    reseed(me, [player('b', true)], { hostId: 'b' });
    expect(line().textContent).toBe('Watching, waiting for the host');
  });

  it('a watcher reads that nobody is online when every voter is offline', () => {
    const me = player('me', false, 'spectators');
    for (const hostId of ['me', 'b']) {
      seed(me, [player('b', true), player('c')], { offlinePlayerIds: ['b', 'c'], hostId });
      const { unmount } = render(<Line />);
      expect(line().textContent).toBe('Watching, nobody is online');
      unmount();
    }
  });

  it('counts down as plain text, then stays at 1 until the results', () => {
    const revealCountdown = { startedAt: Date.now(), durationMs: 3000 };
    const others = [player('b', true)];
    useThrowPrefs.setState({ hintDismissed: false });
    seed(player('me', true), others, { revealCountdown });
    render(<Line />);
    expect(line().textContent).toBe('Revealing in 3');
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByTestId('throw-hint')).toBeNull();
    act(() => void vi.advanceTimersByTime(1250));
    expect(line().textContent).toBe('Revealing in 2');
    act(() => void vi.advanceTimersByTime(3000));
    expect(line().textContent).toBe('Revealing in 1');
    for (const gamePhase of ['reveal', 'scoring']) {
      reseed(player('me', true), others, { gamePhase });
      expect(line().textContent).toBe('Revealing in 1');
      expect(screen.queryByRole('button')).toBeNull();
    }
  });

  it('shows the throwing hint to voters who wait and have someone to throw at', () => {
    useThrowPrefs.setState({ hintDismissed: false });
    const others = [player('b', true), player('c')];
    const hint = () => screen.queryByTestId('throw-hint');
    seed(player('me', true), others);
    render(<Line />);
    expect(hint()!.textContent).toBe('Waiting? Tap a player to throw something.');
    expect(hint()!.compareDocumentPosition(line())).toBe(Node.DOCUMENT_POSITION_FOLLOWING);

    reseed(player('me', true), [player('b'), player('c')]);
    expect(hint()).toBeNull();
    reseed(player('me', true), others, { offlinePlayerIds: ['b'] });
    expect(hint()).toBeNull();
    reseed(player('me', true), others, {
      estimationSettings: { scaleType: 'fibonacci', throwingEnabled: false },
    });
    expect(hint()).toBeNull();
    reseed(player('me', false, 'spectators'), others);
    expect(hint()).toBeNull();
    reseed(player('me', true), others);
    expect(hint()).not.toBeNull();
    act(() => useThrowPrefs.setState({ hintDismissed: true }));
    expect(hint()).toBeNull();
  });

  it('never holds another player\'s vote', () => {
    seed(player('me', true), [player('b', true, 'qa', { currentScore: 34 }), player('c')]);
    const { container } = render(<Line />);
    expect(container.innerHTML).not.toContain('34');
  });
});

describe('PhoneStatus', () => {
  const status = () => screen.getByTestId('phone-status');
  const votes = (dev: (number | undefined)[], qa: (number | undefined)[] = []) => [
    ...dev.map((v, i) => player(`d${i}`, v !== undefined, 'developers', { currentScore: v })),
    ...qa.map((v, i) => player(`q${i}`, v !== undefined, 'qa', { currentScore: v })),
  ];
  const watcher = player('me', false, 'spectators');
  const discussion = { gamePhase: 'discussion' };
  const guest = { ...discussion, hostId: 'd0' };

  it('asks for a card while the cards are open in battle, else is empty', () => {
    seed(player('me'));
    const { rerender } = render(<Status cardsOpen />);
    const element = status();
    expect(element).toHaveAttribute('aria-live', 'polite');
    expect(element.textContent).toBe('Pick a card to vote');
    rerender(<Status cardsOpen={false} />);
    expect(element.textContent).toBe('');
    reseed(watcher, votes([3, 8]), discussion);
    expect(status()).toBe(element);
  });

  it.each([
    ['host, split', [3, 8], [5], discussion, 'Pick a number per team'],
    ['host, split after time ran out', [3, 8], [5], { ...discussion, revealReason: 'timeout' }, 'Pick a number per team'],
    ['host, no team', [undefined], [], discussion, "Pick the ticket's number"],
    ['others, no team', [undefined], [], guest, 'Waiting for the host'],
    ['host, agreed', [5, 5], [3], discussion, 'Everyone agrees'],
    ['others, agreed', [5, 5], [3], { ...guest, revealReason: 'timeout' }, 'Everyone agrees'],
    ['others, time ran out', [3, 8], [], { ...guest, revealReason: 'timeout' }, "Time's up. Cards revealed."],
    ['others, split', [3, 8], [], guest, 'Votes are in. Discuss.'],
  ] as const)('discussion, %s', (_name, dev, qa, lobby, text) => {
    seed(watcher, votes([...dev], [...qa]), lobby);
    const { rerender } = render(<Status cardsOpen={false} />);
    expect(status().textContent).toBe(text);
    rerender(<Status cardsOpen />);
    expect(status().textContent).toBe(text);
  });
});
