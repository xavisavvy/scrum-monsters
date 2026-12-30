import type { ComponentProps, ComponentRef } from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toast } from 'sonner';
import { VOTE_CONFIRM_TIMEOUT_MS } from '@/lib/hooks/useVoteSubmission';
import { useGameState } from '@/lib/stores/useGameState';
import { useWebSocket } from '@/lib/stores/useWebSocket';
import { DOUBLE_TAP_GUARD_MS } from '@/lib/utils/ignoreTaps';
import { useSimpleHand } from '../useSimpleHand';
import { PhoneSimple } from './PhoneSimple';

vi.mock('sonner', () => ({ toast: { error: vi.fn(), info: vi.fn() } }));
vi.mock('@/components/game/SpriteRenderer', () => ({ SpriteRenderer: () => null }));
// The real table, counted, and broken on demand.
const table = vi.hoisted(() => ({ renders: 0, broken: false }));
vi.mock('./PhoneTable', async (original) => {
  const { PhoneTable } = await original<typeof import('./PhoneTable')>();
  return {
    PhoneTable: (props: ComponentProps<typeof PhoneTable>) => {
      table.renders++;
      if (table.broken) throw new Error('boom');
      return <PhoneTable {...props} />;
    },
  };
});

type P = Record<string, any>;
const person = (id: string, team = 'developers', extra: P = {}): P => ({
  id, name: id, avatar: 'wizard', team, hasSubmittedScore: false, ...extra,
});
const voted = { hasSubmittedScore: true };
const MIA = person('Mia', 'qa');
/** Not on any scale and in no id, size or count, so a leak cannot hide. */
const SECRET = 7777;

let lobby: P;
/** `me` is a Developer and the host. */
function seed(patch: P = {}, me: P = {}, others: P[] = [MIA]) {
  const viewer = person('me', 'developers', me);
  lobby = {
    id: 'L1',
    hostId: 'me',
    coHostIds: [],
    gameMode: 'simple',
    gamePhase: 'battle',
    offlinePlayerIds: [],
    players: [viewer, ...others].map((p, i) => ({ ...p, seatIndex: i })),
    tickets: [{ id: 't1', title: 'T-1' }],
    currentTicket: { id: 't1', title: 'T-1' },
    estimationSettings: { scaleType: 'fibonacci' },
    ...patch,
  };
  useGameState.setState({ currentPlayer: viewer as any, currentLobby: lobby as any });
}
/** Something the server sent. */
const change = (patch: P) =>
  act(() => {
    lobby = { ...lobby, ...patch };
    useGameState.setState({ currentLobby: lobby as any });
  });
const patchPlayer = (id: string, patch: P) =>
  change({ players: lobby.players.map((p: P) => (p.id === id ? { ...p, ...patch } : p)) });
const count = () => change({ revealCountdown: { startedAt: Date.now(), durationMs: 3000 } });
const discuss = () => change({ gamePhase: 'discussion', revealCountdown: undefined });

function Screen() {
  return <PhoneSimple hand={useSimpleHand({ keepPickOnTimeout: true })} announcement="1 of 2 voted" />;
}

const emit = vi.fn();
const sent = (event: string) => emit.mock.calls.filter(([name]) => name === event);
const root = () => screen.getByTestId('simple-screen');
const card = (option: number | string) =>
  screen.getAllByTestId('vote-button').find((c) => c.dataset.option === String(option))!;
const marked = () =>
  screen.getAllByTestId('vote-button').filter((c) => c.getAttribute('aria-pressed') === 'true')
    .map((c) => c.dataset.option);
const cards = () => screen.queryByRole('group', { name: 'Your cards' });
const line = () => screen.getByTestId('voted-line');
const phoneTable = () => screen.getByTestId('phone-table');
const seat = (id: string) =>
  screen.getAllByTestId('phone-seat').find((el) => el.dataset.playerId === id)!;
const settle = () => act(async () => { await vi.advanceTimersByTimeAsync(DOUBLE_TAP_GUARD_MS); });
const press = async (el: HTMLElement) => {
  fireEvent.click(el);
  await settle();
};
const cast = async (option: number | string) => {
  fireEvent.click(card(option));
  await press(screen.getByTestId('vote-submit'));
};
/** Votes, and the server confirms it. */
const vote = async (option: number | string) => {
  await cast(option);
  patchPlayer('me', voted);
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  Object.assign(table, { renders: 0, broken: false });
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(359);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(367);
  useWebSocket.setState({ emit, isConnected: true } as any);
  seed();
});
afterEach(() => {
  act(() => { vi.runOnlyPendingTimers(); });
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('PhoneSimple: the root', () => {
  it('says what the screen shows', async () => {
    render(<Screen />);
    expect(root().tagName).toBe('MAIN');
    expect(root()).toHaveAttribute('data-phone-shell');
    expect(root().dataset).toMatchObject({ state: 'voting', cards: 'open', viewer: 'host', watching: '0' });
    await vote(5);
    expect(root().dataset).toMatchObject({ state: 'voted', viewer: 'host' });
    expect(root()).not.toHaveAttribute('data-cards');
    count();
    expect(root().dataset.state).toBe('countdown');
    discuss();
    expect(root().dataset.state).toBe('discussion');
  });

  it.each([[1, '1'], [9, '1'], [10, '2']])('%i watchers: data-watching %s', (n, digits) => {
    seed({}, {}, Array.from({ length: n }, (_, i) => person(`w${i}`, 'spectators')));
    render(<Screen />);
    expect(root().dataset.watching).toBe(digits);
  });

  it.each([
    ['voter', { hostId: 'Mia' }, {}, 'voting'],
    ['spectator', { hostId: 'Mia' }, { team: 'spectators' }, 'watching'],
    ['host', {}, { team: 'spectators' }, 'watching'],
  ])('viewer: %s', (viewer, patch, me, state) => {
    seed(patch, me);
    render(<Screen />);
    expect(root().dataset).toMatchObject({ viewer, state });
  });

  it('ends with the throw layer, and has every announcement', () => {
    render(<Screen />);
    expect(root().lastElementChild).toHaveAttribute('data-testid', 'throw-layer');
    expect(screen.getByTestId('simple-announcement').textContent).toBe('1 of 2 voted');
    expect(screen.getByTestId('throw-announcement')).toBeTruthy();
  });

  it('keeps the page from scrolling while it is mounted', () => {
    const { unmount } = render(<Screen />);
    expect(document.body).toHaveClass('battle-mode-no-scroll');
    unmount();
    expect(document.body).not.toHaveClass('battle-mode-no-scroll');
  });

  it('shows no value before the reveal but your own, in the line, Keep and the marked card', async () => {
    seed({}, {}, [person('Mia', 'qa', { ...voted, currentScore: SECRET }), person('Sam', 'developers', { ...voted, currentScore: SECRET })]);
    render(<Screen />);
    await vote(21);
    patchPlayer('me', { currentScore: SECRET });
    expect(document.documentElement.outerHTML).not.toContain(String(SECRET));
    expect(line().textContent).toContain('21');
    // Nowhere else, not even on your own seat.
    expect(root().textContent!.match(/21/g)).toHaveLength(1);
    root().querySelectorAll('[aria-label]').forEach((el) => expect(el.getAttribute('aria-label')).not.toContain('21'));
    await press(line());
    expect(document.documentElement.outerHTML).not.toContain(String(SECRET));
    expect(screen.getByTestId('keep-vote').textContent).toBe('Keep 21');
  });
});

describe('PhoneSimple: voting', () => {
  it('Cast Vote closes the cards and puts the focus on the line', async () => {
    render(<Screen />);
    await cast(5);
    expect(cards()).toBeNull();
    expect(line().textContent).toBe('You voted 5, waiting for 1');
    expect(line()).toHaveFocus();
    expect(sent('submit_score')).toEqual([['submit_score', { score: 5 }]]);
  });

  it('a pick draws the table no second time', () => {
    render(<Screen />);
    const before = table.renders;
    fireEvent.click(card(5));
    fireEvent.click(card(8));
    expect(marked()).toEqual(['8']);
    expect(table.renders).toBe(before);
  });

  it('an unconfirmed vote brings the cards back with the card marked and focused, and one toast', async () => {
    render(<Screen />);
    await cast(5);
    act(() => void vi.advanceTimersByTime(VOTE_CONFIRM_TIMEOUT_MS));
    expect(marked()).toEqual(['5']);
    expect(card(5)).toHaveFocus();
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('vote-submit')).toBeEnabled();
  });

  it('a tap on the line opens the cards, and Keep closes them without sending', async () => {
    render(<Screen />);
    await vote(5);
    await press(line());
    expect(marked()).toEqual(['5']);
    expect(card(5)).toHaveFocus();
    fireEvent.click(card(8));
    const keep = screen.getByTestId('keep-vote');
    expect(keep.textContent).toBe('Keep 5');
    await press(keep);
    expect(cards()).toBeNull();
    expect(line().textContent).toContain('You voted 5');
    expect(line()).toHaveFocus();
    expect(sent('submit_score')).toHaveLength(1);
  });

  it('another card and Change Vote sends and closes at once', async () => {
    render(<Screen />);
    await vote(5);
    await press(line());
    fireEvent.click(card(8));
    expect(screen.getByTestId('vote-submit').textContent).toBe('Change Vote');
    fireEvent.click(screen.getByTestId('vote-submit'));
    expect(cards()).toBeNull();
    expect(line().textContent).toContain('You voted 8');
    expect(sent('submit_score').at(-1)).toEqual(['submit_score', { score: 8 }]);
  });
});

describe('PhoneSimple: the reveal', () => {
  it.each([['the countdown', count], ['discussion', discuss]])(
    'open cards close at %s, and a pick that was not sent is gone',
    async (_name, reveal) => {
      render(<Screen />);
      await vote(5);
      await press(line());
      fireEvent.click(card(8));
      reveal();
      expect(cards()).toBeNull();
      patchPlayer('me', { currentScore: 5 });
      discuss();
      expect(cards()).toBeNull();
      await press(screen.getByTestId('change-vote'));
      expect(marked()).toEqual(['5']);
    },
  );

  it('the focus of a line that turns into the countdown goes to the table', async () => {
    render(<Screen />);
    await vote(5);
    expect(line()).toHaveFocus();
    count();
    expect(line().tagName).toBe('P');
    expect(phoneTable()).toHaveFocus();
  });

  it('the countdown takes no focus that was not lost, and the reveal takes it from the body', () => {
    render(<Screen />);
    count();
    expect(document.body).toHaveFocus();
    discuss();
    expect(phoneTable()).toHaveFocus();
  });

  it('Reveal Cards does not hand its focus to Change Vote', async () => {
    seed({}, voted, [person('Mia', 'qa', voted)]);
    render(<Screen />);
    screen.getByTestId('reveal-cards').focus();
    await press(screen.getByTestId('reveal-cards'));
    discuss();
    expect(screen.getByTestId('change-vote')).not.toHaveFocus();
    expect(phoneTable()).toHaveFocus();
  });

  it('the reveal leaves the focus on an element that stayed', () => {
    render(<Screen />);
    screen.getByTestId('menu-button').focus();
    discuss();
    expect(screen.getByTestId('menu-button')).toHaveFocus();
  });

  it('Change Vote puts the cards in place of the results until it is sent', async () => {
    seed({}, { ...voted }, [person('Mia', 'qa', { ...voted, currentScore: 3 })]);
    render(<Screen />);
    patchPlayer('me', { currentScore: 5 });
    discuss();
    expect(screen.getByTestId('team-result-qa')).toBeTruthy();
    await press(screen.getByTestId('change-vote'));
    expect(screen.queryByTestId('team-result-qa')).toBeNull();
    expect(screen.queryByTestId('round-main')).toBeNull();
    expect(root().dataset).toMatchObject({ state: 'discussion', cards: 'open' });
    expect(card(5)).toHaveFocus();
    await cast(8);
    expect(sent('update_discussion_vote')).toEqual([['update_discussion_vote', { score: 8 }]]);
    expect(screen.getByTestId('team-result-qa')).toBeTruthy();
    expect(screen.getByTestId('change-vote')).toHaveFocus();
  });

  it("the ticket's number stays until the next ticket", async () => {
    const { rerender } = render(<Screen />);
    discuss();
    const select = () => screen.getByTestId<ComponentRef<'select'>>('pick-number');
    fireEvent.change(select(), { target: { value: '8' } });
    rerender(<Screen />);
    expect(screen.getByTestId('round-main').textContent).toBe('Finalize 8');
    await press(screen.getByRole('button', { name: /Vote$/ }));
    await press(screen.getByRole('button', { name: 'Results' }));
    expect(screen.getByTestId('round-main').textContent).toBe('Finalize 8');
    change({ currentTicket: { id: 't2', title: 'T-2' } });
    expect(select().value).toBe('');
    expect(screen.getByTestId('round-main').textContent).toBe('Finalize');
  });
});

describe('PhoneSimple: panels', () => {
  const crowd = Array.from({ length: 20 }, (_, i) => person(`Dev${i}`));
  const more = () => screen.getByTestId('more-seat');

  it('Make host: the panel closes, then the question opens, and Cancel returns to the seat', async () => {
    render(<Screen />);
    await press(seat('Mia'));
    fireEvent.click(screen.getByRole('button', { name: 'Make host' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    await settle();
    expect(screen.queryByTestId('player-panel')).toBeNull();
    const question = screen.getByRole('alertdialog');
    expect(question.textContent).toContain('Make Mia the host?');
    await press(within(question).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(seat('Mia')).toHaveFocus();
    expect(sent('transfer_host')).toEqual([]);
  });

  it('the second half of a double tap on a seat presses nothing in the panel', async () => {
    render(<Screen />);
    fireEvent.click(seat('Mia'), { detail: 1 });
    const action = () => screen.getByRole('button', { name: 'Make co-host' });
    fireEvent.click(action(), { detail: 2 });
    expect(emit).not.toHaveBeenCalled();
    await settle();
    fireEvent.click(action(), { detail: 1 });
    expect(emit).toHaveBeenCalledTimes(1);
  });

  it('"+N", then a row: the list closes, then the panel opens and keeps the focus', async () => {
    seed({}, {}, crowd);
    render(<Screen />);
    await press(more());
    const row = within(screen.getByTestId('players-list')).getByRole('button', { name: /^Dev19/ });
    fireEvent.click(row);
    expect(screen.queryByTestId('player-panel')).toBeNull();
    await settle();
    expect(screen.queryByTestId('players-list')).toBeNull();
    const panel = screen.getByTestId('player-panel');
    expect(within(panel).getByRole('heading').textContent).toBe('Dev19');
    expect(panel.contains(document.activeElement)).toBe(true);
    await press(within(panel).getByRole('button', { name: 'Close' }));
    expect(more()).toHaveFocus();
  });

  it('the watching button opens the list, and a row its person', async () => {
    seed({}, {}, [person('Wat', 'spectators')]);
    render(<Screen />);
    await press(screen.getByTestId('watching-button'));
    await press(within(screen.getByTestId('watching-list')).getByTestId('player-row'));
    await press(within(screen.getByTestId('player-panel')).getByRole('button', { name: 'Close' }));
    expect(screen.getByTestId('watching-button')).toHaveFocus();
  });

  it.each([
    ['players-list', more],
    ['watching-list', () => screen.getByTestId('watching-button')],
    ['ticket-panel', () => screen.getByTestId('ticket-row')],
  ])('%s closes when the phase changes, and the focus returns', async (id, opener) => {
    seed({}, {}, [...crowd, person('Wat', 'spectators')]);
    render(<Screen />);
    await press(opener());
    expect(screen.getByTestId(id)).toBeTruthy();
    discuss();
    await settle();
    expect(screen.queryByTestId(id)).toBeNull();
    expect(opener()).toHaveFocus();
  });

  it('the player panel stays open through the reveal and keeps the focus', async () => {
    render(<Screen />);
    await press(seat('Mia'));
    count();
    discuss();
    await settle();
    expect(screen.getByTestId('player-panel').contains(document.activeElement)).toBe(true);
  });

  it('closes when its player is removed, and the focus goes to the table', async () => {
    render(<Screen />);
    await press(seat('Mia'));
    change({ players: lobby.players.filter((p: P) => p.id !== 'Mia') });
    await settle();
    expect(screen.queryByTestId('player-panel')).toBeNull();
    expect(phoneTable()).toHaveFocus();
  });
});

describe('PhoneSimple: a broken table', () => {
  it('leaves its text, and the vote and the menu still work', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    table.broken = true;
    render(<Screen />);
    expect(screen.getByText(/^Something went wrong showing the table/)).toBeTruthy();
    expect(root().lastElementChild).toHaveAttribute('data-testid', 'throw-layer');
    await cast(5);
    expect(sent('submit_score')).toHaveLength(1);
    await press(screen.getByTestId('menu-button'));
    expect(screen.getByRole('dialog', { name: 'Menu' })).toBeTruthy();
  });
});
