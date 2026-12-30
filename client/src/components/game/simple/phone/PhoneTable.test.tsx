import type { ComponentProps } from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import { useQuality } from '@/lib/settings/qualitySettings';
import { getFlipDelayMs } from '../table/tableGeometry';
import { MoreSeat, type MoreSeatProps } from './MoreSeat';
import { PhoneSeat, type PhoneSeatProps } from './PhoneSeat';
import { PhoneTable } from './PhoneTable';

const sprites = vi.hoisted(() => ({ count: 0 }));
vi.mock('@/components/game/SpriteRenderer', () => ({
  SpriteRenderer: () => {
    sprites.count++;
    return null;
  },
}));
// The real card, with the delay it was given beside it.
vi.mock('../table/SeatCard', async (importActual) => {
  const { SeatCard } = await importActual<typeof import('../table/SeatCard')>();
  return {
    SeatCard: (props: ComponentProps<typeof SeatCard>) => (
      <span data-testid="card" data-delay={props.flipDelayMs} data-size={props.size}>
        <SeatCard {...props} />
      </span>
    ),
  };
});

type P = Record<string, any>;
const size = { width: 359, height: 367 };
/** Not on any scale and in no id, size or count, so a leak cannot hide. */
const SECRET = 7777;

const originalAnimations = useQuality.getState().animations;

beforeEach(() => {
  Object.assign(size, { width: 359, height: 367 });
  sprites.count = 0;
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => size.width);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => size.height);
});
afterEach(() => {
  vi.restoreAllMocks();
  useQuality.setState({ animations: originalAnimations });
});

const seats = () => screen.queryAllByTestId('phone-seat');
const seat = (id: string) => seats().find((el) => el.dataset.playerId === id)!;
const cardOf = (el: HTMLElement) => el.querySelector<HTMLElement>('[data-flips]')!;

describe('PhoneSeat', () => {
  const props = (extra: Partial<PhoneSeatProps> = {}): PhoneSeatProps => ({
    playerId: 'mia',
    name: 'Mia',
    team: 'developers',
    avatarClass: 'wizard',
    isSelf: false,
    isOffline: false,
    dimmed: false,
    revealed: false,
    hasVoted: true,
    wideCard: false,
    flipDelayMs: 0,
    shape: 'rows',
    side: 'left',
    x: 10,
    y: 20,
    width: 180,
    height: 45,
    bobPaused: false,
    onOpen: vi.fn(),
    ...extra,
  });
  const draw = (extra: Partial<PhoneSeatProps> = {}) => {
    const all = props(extra);
    const view = render(<PhoneSeat {...all} />);
    return { ...view, all, button: screen.getByTestId('phone-seat') };
  };

  it('is one button of its box, without a button inside', () => {
    const { button, container } = draw();
    expect(container.querySelectorAll('button')).toHaveLength(1);
    expect(button.dataset).toMatchObject({ playerId: 'mia', shape: 'rows' });
    expect(button.style).toMatchObject({
      width: '180px', height: '45px', transform: 'translate(10px, 20px)',
    });
  });

  it.each(['seat-avatar', 'seat-name', 'seat-card-slot'])('opens the player once on a tap on %s', (id) => {
    const { button, all } = draw();
    fireEvent.click(within(button).getByTestId(id));
    expect(all.onOpen).toHaveBeenCalledTimes(1);
    expect(all.onOpen).toHaveBeenCalledWith('mia');
  });

  it('has focus before the panel opens', () => {
    let focused: Element | null = null;
    const { button } = draw({ onOpen: () => { focused = document.activeElement; } });
    fireEvent.click(button);
    expect(focused).toBe(button);
  });

  it.each<[string, Partial<PhoneSeatProps>]>([
    ['Mia, Developer, has voted', {}],
    ['Mia, QA, has not voted', { team: 'qa', hasVoted: false }],
    ['Mia, Developer, has voted, offline', { isOffline: true }],
    ['Mia, Developer, has voted, host, your seat', { role: 'host', isSelf: true }],
    ['Mia, Developer, has voted, co-host', { role: 'co-host' }],
    ['Mia, Developer, voted 8', { revealed: true, voteLabel: '8' }],
    ['Mia, Developer, no vote', { revealed: true, hasVoted: false }],
    ['Mia, Developer, needs a break', { revealed: true, voteLabel: '☕' }],
    ['Bartholomew Longfellow the Third, Developer, has voted', { name: 'Bartholomew Longfellow the Third' }],
  ])('is read as "%s"', (label, extra) => {
    expect(draw(extra).button.getAttribute('aria-label')).toBe(label);
  });

  it('shows no value before the reveal, even when it is given one', () => {
    const { container } = draw({ voteLabel: String(SECRET), isSelf: true });
    expect(container.innerHTML).not.toContain(String(SECRET));
    expect(cardOf(container).dataset.state).toBe('hidden');
  });

  it('keeps hero, name and card the same elements when rows turn into mirrored pairs', () => {
    const { button, rerender, all } = draw();
    const parts = () => ['seat-avatar-box', 'seat-name', 'seat-card-slot'].map((id) => within(button).getByTestId(id));
    const before = parts();
    const card = cardOf(button);
    rerender(<PhoneSeat {...all} shape="pairs" side="right" width={90} height={52} />);
    expect(parts()).toEqual(before);
    parts().forEach((el, i) => expect(el).toBe(before[i]));
    expect(cardOf(button)).toBe(card);
    expect(button.dataset).toMatchObject({ shape: 'pairs', side: 'right' });
    expect(button.style.gridTemplateRows).toBe('36px 16px');
  });

  it('gives the card a fixed size, 40px wide only for the doubling scale', () => {
    const { button, rerender, all } = draw();
    const slot = within(button).getByTestId('seat-card-slot');
    expect(slot.style).toMatchObject({ width: '28px', height: '32px' });
    expect(within(slot).getByTestId('card').dataset.size).toBe('fill');
    rerender(<PhoneSeat {...all} wideCard />);
    expect(slot.style.width).toBe('40px');
  });

  it.each([['host', '*'], ['co-host', '+']] as const)('marks the %s outside the hero box', (role, mark) => {
    const { button } = draw({ role });
    const el = within(button).getByTestId('seat-role');
    expect(el.textContent).toBe(mark);
    expect(el.closest('[data-testid="seat-avatar-box"]')).toBeNull();
    expect(within(button).getByTestId('seat-name').textContent).toBe('Mia');
  });

  it('shows the lines of fitName and keeps a same-name number', () => {
    const { button } = draw({ name: 'Bartholomew Longfellow (2)' });
    const lines = Array.from(within(button).getByTestId('seat-name').children, (el) => el.textContent!);
    expect(lines).toHaveLength(2);
    expect(lines[1]).toMatch(/… \(2\)$/);
  });

  it('outlines your hero inside its edge and dims only the hero of who is away', () => {
    const { button } = draw({ isSelf: true, isOffline: true, dimmed: true });
    const hero = within(button).getByTestId('seat-avatar');
    expect(hero.style.outlineOffset).toBe('-2px');
    expect(hero.className).toContain('opacity-50');
    expect(button.querySelectorAll('.opacity-50')).toHaveLength(1);
    expect(button.className).toContain('pst-own');
    expect(button.className).toContain('pst-offline');
  });

  it('stands still in a pair with no room to bob', () => {
    const { button, rerender, all } = draw({ shape: 'pairs', width: 90, height: 44 });
    const hero = within(button).getByTestId('seat-avatar');
    expect(hero.className).toContain('seat-bob-off');
    rerender(<PhoneSeat {...all} height={80} />);
    expect(hero.className).not.toContain('seat-bob-off');
  });
});

describe('MoreSeat', () => {
  const draw = (extra: Partial<MoreSeatProps> = {}) => {
    const onOpen = vi.fn();
    const all: MoreSeatProps = {
      team: 'developers', hidden: 9, voted: 7, revealed: false, shape: 'rows', side: 'left',
      x: 0, y: 0, width: 180, height: 45, onOpen, ...extra,
    };
    render(<MoreSeat {...all} />);
    return { onOpen, button: screen.getByTestId('more-seat') };
  };

  it.each<[string, Partial<MoreSeatProps>]>([
    ['+97 voted', {}],
    ['+97/9', { shape: 'pairs' }],
    ['+9see votes', { revealed: true }],
    ['+9votes', { revealed: true, shape: 'pairs' }],
  ])('shows "%s"', (text, extra) => {
    expect(draw(extra).button.textContent).toBe(text);
  });

  it.each<[string, Partial<MoreSeatProps>]>([
    ['+9 7 voted, more Developers. Show all players', {}],
    ['+1 1 voted, more Developer. Show all players', { hidden: 1, voted: 1 }],
    ['+9 7/9 voted, more QA. Show all players', { team: 'qa', shape: 'pairs' }],
    ['+9 see votes, more QA. Show all players', { team: 'qa', revealed: true }],
    ['+9 votes, more QA. Show all players', { team: 'qa', revealed: true, shape: 'pairs' }],
  ])('is read as "%s"', (label, extra) => {
    expect(draw(extra).button.getAttribute('aria-label')).toBe(label);
  });

  it('has what ThrowLayer looks for, and no player id', () => {
    const { button } = draw({ team: 'qa' });
    expect(button.dataset.throwOverflow).toBe('qa');
    expect(button.hasAttribute('data-player-id')).toBe(false);
    const box = within(button).getByTestId('seat-avatar-box');
    expect(box.style).toMatchObject({ width: '28px', height: '28px' });
    expect(box.querySelector(':scope > [data-testid="seat-avatar-content"]')).not.toBeNull();
  });

  it('takes focus and opens its team once', () => {
    const { button, onOpen } = draw();
    fireEvent.click(button);
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledWith('developers');
    expect(document.activeElement).toBe(button);
  });
});

describe('PhoneTable', () => {
  const pl = (id: string, team: string, extra: P = {}): P => ({
    id, name: id.toUpperCase(), team, avatar: 'wizard', avatarClass: 'wizard', hasSubmittedScore: false, ...extra,
  });
  const team = (name: string, prefix: string, count: number, extra: P = {}) =>
    Array.from({ length: count }, (_, i) => pl(`${prefix}${i}`, name, { seatIndex: i, ...extra }));
  const both = (devs: number, qas: number, extra: P = {}) => [
    ...team('developers', 'd', devs, extra),
    ...team('qa', 'q', qas, extra),
  ];

  function seed(players: P[], lobby: P = {}) {
    useGameState.setState({
      currentPlayer: players.find((p) => p.id === 'd0') as any,
      currentLobby: {
        id: 'L1', gameMode: 'simple', gamePhase: 'battle', hostId: 'd0', coHostIds: ['q0'],
        players, offlinePlayerIds: [], tickets: [], ...lobby,
      } as any,
    });
  }
  const reseed = (players: P[], lobby: P = {}) => act(() => seed(players, lobby));

  function view() {
    const calls = { onOpenPlayer: vi.fn(), onOpenPlayers: vi.fn(), onLayoutKey: vi.fn() };
    // New functions on every render, as a careless parent would pass them.
    const ui = (layoutState: string) => (
      <PhoneTable
        layoutState={layoutState}
        onOpenPlayer={(id) => calls.onOpenPlayer(id)}
        onOpenPlayers={(t) => calls.onOpenPlayers(t)}
        onLayoutKey={(key) => calls.onLayoutKey(key)}
      />
    );
    const result = render(ui('voting'));
    return { ...result, ...calls, setState: (s: string) => result.rerender(ui(s)) };
  }
  const ids = () => seats().map((el) => el.dataset.playerId);
  const labels = () => screen.queryAllByTestId('team-label').map((el) => el.textContent);

  it('seats 8 and 8 in seat order, whatever the list order', () => {
    seed(both(8, 8).reverse());
    view();
    expect(ids()).toEqual([...both(8, 8).map((p) => p.id)]);
    expect(screen.queryAllByTestId('more-seat')).toHaveLength(0);
    expect(seat('d0').getAttribute('aria-label')).toBe('D0, Developer, has not voted, host, your seat');
    expect(seat('q0').getAttribute('aria-label')).toBe('Q0, QA, has not voted, co-host');
  });

  it('shows 14 of 16 and 16, and two "+N" that open their team', () => {
    seed([...team('developers', 'd', 16, { hasSubmittedScore: true }), ...team('qa', 'q', 16)]);
    const { onOpenPlayers, onOpenPlayer } = view();
    expect(seats()).toHaveLength(14);
    const [devs, qa] = screen.getAllByTestId('more-seat');
    expect(devs.textContent).toBe('+99 voted');
    expect(qa.textContent).toBe('+90 voted');
    fireEvent.click(qa);
    expect(onOpenPlayers).toHaveBeenCalledWith('qa');
    fireEvent.click(seat('d1'));
    expect(onOpenPlayer).toHaveBeenCalledWith('d1');
  });

  it('draws no seats before it has a size', () => {
    Object.assign(size, { width: 0, height: 0 });
    seed(both(3, 3));
    view();
    expect(seats()).toHaveLength(0);
    expect(labels()).toEqual(['Developers 0/3', 'QA 0/3']);
  });

  it('keeps every seat and card the same element while seats shrink and turn into pairs', () => {
    seed(both(8, 2));
    view();
    expect(seat('d0').dataset.shape).toBe('rows');
    const nodes = new Map(seats().map((el) => [el.dataset.playerId!, [el, cardOf(el)]]));
    reseed(both(9, 2));
    expect(seat('d0').dataset.shape).toBe('pairs');
    expect(seats()).toHaveLength(11);
    for (const [id, [el, card]] of nodes) {
      expect(seat(id)).toBe(el);
      expect(cardOf(seat(id))).toBe(card);
    }
  });

  it('keeps the element of a player who changes team', () => {
    seed(both(3, 2));
    view();
    const el = seat('d2');
    reseed(both(3, 2).map((p) => (p.id === 'd2' ? { ...p, team: 'qa', seatIndex: 2 } : p)));
    expect(seat('d2')).toBe(el);
    expect(el.dataset.side).toBe('right');
  });

  it('counts votes in the labels, a first vote without the submitted flag included', () => {
    const players = both(8, 8).map((p) => {
      const n = Number(p.id.slice(1));
      if (p.team === 'qa') return { ...p, hasSubmittedScore: n < 6 };
      return n === 0 ? { ...p, currentScore: 3 } : { ...p, hasSubmittedScore: n < 5 };
    });
    seed(players);
    view();
    expect(labels()).toEqual(['Developers 5/8', 'QA 6/8']);
    reseed(players, { gamePhase: 'discussion' });
    expect(labels()).toEqual(['Developers', 'QA']);
  });

  it('has no label for a team without players', () => {
    seed([...team('qa', 'q', 2), pl('s', 'spectators')]);
    view();
    expect(labels()).toEqual(['QA 0/2']);
  });

  it('shows and reads the break votes, only after the reveal', () => {
    const vote = (n: number) => both(2, 1).map((p, i) => ({
      ...p, hasSubmittedScore: true, currentScore: i < n ? 'break' : 5,
    }));
    seed(vote(2));
    view();
    expect(screen.queryByTestId('break-count')).toBeNull();
    reseed(vote(2), { gamePhase: 'discussion' });
    expect(within(screen.getByTestId('break-count')).getByTestId('break-glyph')).toBeTruthy();
    expect(screen.getByText('x2')).toBeTruthy();
    expect(screen.getByText('2 want a break')).toBeTruthy();
    expect(seat('d0').getAttribute('aria-label')).toContain('needs a break');
    reseed(vote(1), { gamePhase: 'discussion' });
    expect(screen.getByText('1 wants a break')).toBeTruthy();
  });

  it('gives a new layout key for places, sizes and people, and none for a vote', () => {
    seed(both(16, 16));
    const { onLayoutKey, setState } = view();
    const keys = () => onLayoutKey.mock.calls.map(([key]) => key);
    const before = keys().length;
    const drawn = sprites.count;

    reseed(both(16, 16).map((p) => (p.id === 'd1' ? { ...p, hasSubmittedScore: true } : p)));
    expect(keys()).toHaveLength(before);
    // One vote draws one seat, not all of them.
    expect(sprites.count).toBe(drawn + 1);

    // Someone joins behind "+N": no box changes, only the people.
    reseed(both(17, 16));
    expect(keys()).toHaveLength(before + 1);

    size.height = 417;
    setState('voted');
    expect(keys()).toHaveLength(before + 2);
    expect(new Set(keys()).size).toBe(keys().length);
  });

  it('measures again when the screen state changes, before the next paint', () => {
    seed(both(8, 8));
    const { setState } = view();
    expect(seat('d0').style.height).toBe('45px');
    size.height = 417;
    setState('voted');
    expect(seat('d0').style.height).toBe('52px');
  });

  it('flips left to right, then down, and a changed vote flips alone', () => {
    const voted = both(2, 2, { hasSubmittedScore: true, currentScore: 5 });
    seed(voted);
    view();
    reseed(voted, { gamePhase: 'discussion' });
    ['d0', 'd1', 'q0', 'q1'].forEach((id, rank) => {
      expect(within(seat(id)).getByTestId('card').dataset.delay).toBe(String(getFlipDelayMs(rank, 4)));
      expect(cardOf(seat(id)).dataset).toMatchObject({ state: 'revealed', flips: '1' });
    });
    reseed(voted.map((p) => (p.id === 'q0' ? { ...p, currentScore: 8 } : p)), { gamePhase: 'discussion' });
    expect(seats().map((el) => cardOf(el).dataset.flips)).toEqual(['1', '1', '2', '1']);
    expect(seat('q0').getAttribute('aria-label')).toContain('voted 8');
  });

  it('says so when nobody is at the table', () => {
    seed([]);
    view();
    expect(screen.getByText('Nobody is at the table yet')).toBeTruthy();
    expect(screen.getByText('Players sit down when they join as Developers or QA.')).toBeTruthy();
    expect(screen.queryByTestId('table-board')).toBeNull();
  });

  it('takes the focus of a removed player, and only that', () => {
    seed(both(3, 1));
    view();
    const table = screen.getByTestId('phone-table');
    expect(table.hasAttribute('data-player-list')).toBe(true);
    expect(table.tabIndex).toBe(-1);

    reseed(both(3, 1).filter((p) => p.id !== 'd1'));
    expect(document.activeElement).toBe(document.body);

    act(() => seat('d2').focus());
    reseed(both(2, 1).filter((p) => p.id !== 'd1'));
    expect(document.activeElement).toBe(table);
  });

  it.each(['battle', 'scoring'])('holds no vote anywhere in %s', (gamePhase) => {
    seed(both(16, 16, { hasSubmittedScore: true, currentScore: SECRET }), { gamePhase });
    const { container, onLayoutKey } = view();
    expect(screen.getAllByTestId('more-seat')).toHaveLength(2);
    expect(container.innerHTML).not.toContain(String(SECRET));
    expect(JSON.stringify(onLayoutKey.mock.calls)).not.toContain(String(SECRET));
    // The search does find it once it may be shown.
    reseed(both(16, 16, { hasSubmittedScore: true, currentScore: SECRET }), { gamePhase: 'discussion' });
    expect(container.innerHTML).toContain(String(SECRET));
  });

  it('moves seats without a slide when animations are reduced', () => {
    act(() => useQuality.setState({ animations: 'full' }));
    seed(both(1, 1));
    view();
    const table = screen.getByTestId('phone-table');
    expect(table.dataset.reduced).toBe('false');
    act(() => useQuality.setState({ animations: 'reduced' }));
    expect(table.dataset.reduced).toBe('true');
  });
});
