import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';

const emit = vi.hoisted(() => vi.fn());

vi.mock('@/lib/stores/useWebSocket', () => ({
  useWebSocket: (selector?: (s: unknown) => unknown) => {
    const state = { emit, isConnected: true, socket: null };
    return selector ? selector(state) : state;
  },
}));
vi.mock('@/components/game/SpriteRenderer', () => ({
  SpriteRenderer: ({ avatarClass, animation }: any) => (
    <div data-testid="sprite" data-avatar={avatarClass} data-anim={animation} />
  ),
}));
vi.mock('framer-motion', async (orig) => ({
  ...(await orig<typeof import('framer-motion')>()),
  motion: new Proxy(
    {},
    {
      get: (_t, tag: string) =>
        ({ initial, animate, exit, transition, whileHover, whileTap, layout, onAnimationStart, onAnimationComplete, ...rest }: any) => {
          const Tag = tag as any;
          return <Tag {...rest} />;
        },
    },
  ),
}));

import { PlayerNameplate } from './PlayerNameplate';
import { TableSeat } from './TableSeat';
import { SpectatorBench } from './SpectatorBench';
import { SimpleTable } from './SimpleTable';
import { SrVoterList } from './SrVoterList';
import { useThrowStore } from './throwStore';

function seed(viewerIsHost: boolean) {
  const me = { id: 'me', name: 'Me', team: 'developers', avatar: 'wizard' };
  const other = { id: 'o', name: 'Other', team: 'qa', avatar: 'paladin' };
  useGameState.setState({
    currentPlayer: me as any,
    currentLobby: {
      id: 'L1',
      gamePhase: 'battle',
      hostId: viewerIsHost ? 'me' : 'o',
      coHostIds: [],
      players: [me, other],
      offlinePlayerIds: [],
    } as any,
  });
}

const pos = { x: 30, y: 40, angle: 0, ring: 0 };
const base = {
  playerId: 'o',
  name: 'Other',
  avatarClass: 'paladin' as any,
  isSelf: false,
  isOffline: false,
  dimmed: false,
  cardState: 'empty' as const,
  flipDelayMs: 0,
  position: pos,
  layout: 'wide' as const,
  bobPaused: false,
};

beforeEach(() => {
  seed(true);
  emit.mockReset();
  useThrowStore.getState().reset();
});

describe('PlayerNameplate', () => {
  it('truncates with full name in title and shows host star', () => {
    render(<PlayerNameplate playerId="me" name="A very long name" isOffline={false} maxWidthClass="max-w-[72px]" />);
    expect(screen.getByText('A very long name').getAttribute('title')).toBe('A very long name');
    expect(screen.getByText('A very long name').className).toContain('truncate');
    expect(screen.getByLabelText('Host')).toBeTruthy();
  });
  it('marks offline in the title', () => {
    render(<PlayerNameplate playerId="o" name="Bo" isOffline maxWidthClass="" />);
    expect(screen.getByText('Bo').getAttribute('title')).toBe('Bo (offline)');
  });
  it('shows the full name in a popover when tapped (touch has no title)', () => {
    render(<PlayerNameplate playerId="o" name="Maximiliano" isOffline={false} maxWidthClass="max-w-[56px]" />);
    expect(screen.queryByTestId('seat-fullname')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show full name: Maximiliano' }));
    expect(screen.getByTestId('seat-fullname').textContent).toBe('Maximiliano');
  });
  it('adds offline to the popover text', () => {
    render(<PlayerNameplate playerId="o" name="Bo" isOffline maxWidthClass="" />);
    fireEvent.click(screen.getByRole('button', { name: 'Show full name: Bo (offline)' }));
    expect(screen.getByTestId('seat-fullname').textContent).toBe('Bo (offline)');
  });
});

describe('TableSeat', () => {
  it('opens the full-name popover when the avatar is tapped', () => {
    render(<TableSeat {...base} name="Wilhelmina" cardState="hidden" />);
    expect(screen.queryByTestId('seat-fullname')).toBeNull();
    fireEvent.click(screen.getByTestId('seat-avatar'));
    expect(screen.getByTestId('seat-fullname').textContent).toBe('Wilhelmina');
  });
  it('positions and renders idle sprite, nameplate and card', () => {
    const { container } = render(<TableSeat {...base} cardState="hidden" />);
    const seat = screen.getByTestId('table-seat');
    expect(seat.style.left).toBe('30%');
    expect(seat.style.top).toBe('40%');
    expect(seat.className).toContain('min-h-[44px]');
    expect(seat.className).toContain('min-w-[44px]');
    expect(screen.getByTestId('sprite').getAttribute('data-anim')).toBe('idle');
    expect(screen.getByTestId('sprite').getAttribute('data-avatar')).toBe('paladin');
    expect(screen.getByText('Other')).toBeTruthy();
    expect(container.querySelector('[data-state="hidden"]')).toBeTruthy();
  });
  it('own seat gets ring and label', () => {
    render(<TableSeat {...base} isSelf playerId="me" name="Me" />);
    expect(screen.getByLabelText('Me, your seat')).toBeTruthy();
    expect(screen.getByTestId('seat-avatar').style.outline).toContain('#ffd700');
  });
  it('dimmed avatar is faded', () => {
    render(<TableSeat {...base} isOffline dimmed />);
    expect(screen.getByTestId('seat-avatar').className).toContain('opacity-50');
  });
  it('draws the avatar at the seat size, not the 60px sprite default', () => {
    const { rerender } = render(<TableSeat {...base} layout="portrait" />);
    expect(screen.getByTestId('seat-avatar-box').style.width).toBe('28px');
    expect(screen.getByTestId('seat-avatar-box').style.height).toBe('28px');
    rerender(<TableSeat {...base} layout="wide" />);
    expect(screen.getByTestId('seat-avatar-box').style.width).toBe('48px');
  });
  it('actions menu only for the host', () => {
    seed(false);
    const { unmount } = render(<TableSeat {...base} />);
    expect(screen.queryByLabelText('Player actions for Other')).toBeNull();
    expect(screen.getByTestId('seat-actions').childElementCount).toBe(0);
    unmount();
    seed(true);
    render(<TableSeat {...base} />);
    expect(screen.getByLabelText('Player actions for Other')).toBeTruthy();
  });
  it('portrait uses the small card', () => {
    const { container } = render(<TableSeat {...base} layout="portrait" />);
    expect(container.querySelector('[data-state="empty"]')!.className).toContain('w-8');
  });
  it('phone card sits straight beside the seat, clear of the name row', () => {
    const left = render(<TableSeat {...base} layout="portrait" position={{ ...pos, angle: 37 }} />);
    expect(left.getByTestId('seat-card-slot').style.transform).toContain('+ 54px), calc(-50% + 0px)');
    left.unmount();
    const right = render(
      <TableSeat {...base} layout="portrait" position={{ ...pos, angle: 143 }} />,
    );
    expect(right.getByTestId('seat-card-slot').style.transform).toContain('+ -54px), calc(-50% + 0px)');
  });
  it('phone actions button sits on the outer side of the avatar', () => {
    const dev = render(<TableSeat {...base} layout="portrait" position={{ ...pos, angle: 37 }} />);
    expect(dev.getByTestId('seat-actions').style.right).toBe('100%');
    dev.unmount();
    const qa = render(<TableSeat {...base} layout="portrait" position={{ ...pos, angle: 143 }} />);
    expect(qa.getByTestId('seat-actions').style.left).toBe('100%');
  });
  it('wide card sits beside the avatar toward the centre, lifted off the name row', () => {
    // A top seat leans steeply toward the centre; the card still goes straight across.
    const right = render(<TableSeat {...base} position={{ ...pos, angle: 70 }} />);
    expect(right.getByTestId('seat-card-slot').style.transform).toBe(
      'translate(calc(-50% + 50px), calc(-50% + -6px))',
    );
    right.unmount();
    const left = render(<TableSeat {...base} position={{ ...pos, angle: 110 }} />);
    expect(left.getByTestId('seat-card-slot').style.transform).toBe(
      'translate(calc(-50% + -50px), calc(-50% + -6px))',
    );
  });
  it('wide actions button sits at the outer end of the name row', () => {
    const dev = render(<TableSeat {...base} position={{ ...pos, angle: 20 }} />);
    expect(dev.getByTestId('seat-actions').parentElement!.className).toContain('flex-row-reverse');
    dev.unmount();
    const qa = render(<TableSeat {...base} position={{ ...pos, angle: 160 }} />);
    expect(qa.getByTestId('seat-actions').parentElement!.className).not.toContain('flex-row-reverse');
  });
});

describe('TableSeat compact', () => {
  it('puts the actions button on the outer side of the avatar, not in the name row', () => {
    const dev = render(<TableSeat {...base} compact position={{ ...pos, angle: 20 }} />);
    expect(dev.getByTestId('seat-actions').style.right).toBe('100%');
    dev.unmount();
    const qa = render(<TableSeat {...base} compact position={{ ...pos, angle: 160 }} />);
    expect(qa.getByTestId('seat-actions').style.left).toBe('100%');
  });
});

describe('TableSeat throwing', () => {
  const nameplate = () => screen.getByRole('button', { name: 'Other. Show name and throw' });
  const tomato = () => screen.getByRole('button', { name: 'Throw tomato at Other' });
  const qa = { ...pos, angle: 160 };

  function seedVoted() {
    const lobby = useGameState.getState().currentLobby!;
    useGameState.setState({
      currentLobby: {
        ...lobby,
        players: lobby.players.map((p) => ({ ...p, hasSubmittedScore: true })),
      },
    });
  }

  it("another player's popover is labelled and holds the four items under the name", () => {
    render(<TableSeat {...base} />);
    fireEvent.click(nameplate());
    const popover = screen.getByRole('dialog', { name: 'Throw at Other' });
    expect(popover.className).toContain('w-[220px]');
    expect(popover.className).toContain('p-2');
    expect(screen.getByTestId('seat-fullname').textContent).toBe('Other');
    expect(screen.getAllByRole('button', { name: /^Throw .* at Other$/ })).toHaveLength(4);
  });

  it('opening it from the nameplate puts focus on the tomato', () => {
    render(<TableSeat {...base} />);
    nameplate().focus();
    fireEvent.click(nameplate());
    expect(document.activeElement).toBe(tomato());
  });

  it('keeps the offline suffix in the label and the name', () => {
    render(<TableSeat {...base} isOffline />);
    fireEvent.click(screen.getByRole('button', { name: 'Other (offline). Show name and throw' }));
    expect(screen.getByTestId('seat-fullname').textContent).toBe('Other (offline)');
  });

  it('throwing closes the popover and focus returns to the nameplate', async () => {
    seedVoted();
    render(<TableSeat {...base} />);
    nameplate().focus();
    fireEvent.click(nameplate());
    fireEvent.click(tomato());
    expect(emit).toHaveBeenCalledWith('throw_item', { targetId: 'o', throwableId: 'tomato' });
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(nameplate()));
  });

  it("the viewer's own seat shows the name only", () => {
    render(<TableSeat {...base} isSelf playerId="me" name="Me" />);
    fireEvent.click(screen.getByRole('button', { name: 'Show full name: Me' }));
    expect(screen.getByTestId('seat-fullname').textContent).toBe('Me');
    expect(screen.queryByRole('group')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Throw / })).toBeNull();
  });

  it.each([
    ['portrait', { layout: 'portrait' as const }],
    ['compact', { compact: true }],
  ])('%s seats have a 44px hit area that opens the popover', (_label, props) => {
    const { rerender } = render(<TableSeat {...base} {...props} />);
    const hit = screen.getByTestId('seat-avatar-hit');
    expect(hit.parentElement!.firstElementChild).toBe(hit);
    expect(hit.getAttribute('aria-hidden')).toBe('true');
    expect(hit.hasAttribute('tabindex')).toBe(false);
    expect(hit.style.width).toBe('44px');
    expect(hit.style.height).toBe('44px');
    expect(hit.className).toContain('absolute');
    expect(hit.className).toContain('top-0');
    // Developers: from the avatar's outer (left) edge toward the centre.
    expect(hit.style.left).toBe('0px');
    expect(hit.style.right).toBe('');
    fireEvent.click(hit);
    expect(tomato()).toBeTruthy();
    rerender(<TableSeat {...base} {...props} position={qa} />);
    expect(screen.getByTestId('seat-avatar-hit').style.right).toBe('0px');
    expect(screen.getByTestId('seat-avatar-hit').style.left).toBe('');
  });

  it('wide seats have no hit area', () => {
    render(<TableSeat {...base} />);
    expect(screen.queryByTestId('seat-avatar-hit')).toBeNull();
  });

  it('gives the throw layer positioned boxes and a sprite wrapper to hide', () => {
    render(<TableSeat {...base} />);
    const box = screen.getByTestId('seat-avatar-box');
    expect(box.className.split(' ')).toContain('relative');
    const sprite = screen.getByTestId('seat-avatar-sprite');
    const content = screen.getByTestId('seat-avatar-content');
    expect(box.firstElementChild).toBe(content);
    expect(content.firstElementChild).toBe(sprite);
    expect(sprite.contains(screen.getByTestId('sprite'))).toBe(true);
    // The name row paints above the hit area, so the nameplate keeps its taps.
    const row = screen.getByTestId('seat-nameplate').parentElement!;
    expect(row.className.split(' ')).toContain('relative');
  });
});

describe('SpectatorBench', () => {
  const specs = [
    { id: 's1', name: 'Wat', avatarClass: 'wizard' as any, isSelf: false, isOffline: false },
    { id: 'me', name: 'Chr', avatarClass: 'wizard' as any, isSelf: true, isOffline: false },
  ];
  it('renders nothing when empty', () => {
    const { container } = render(<SpectatorBench spectators={[]} />);
    expect(container.firstChild).toBeNull();
  });
  it('lists spectators without cards', () => {
    const { container } = render(<SpectatorBench spectators={specs} />);
    expect(screen.getByRole('region', { name: 'Watching' })).toBeTruthy();
    expect(screen.getByText('Wat')).toBeTruthy();
    expect(screen.getByText('Chr')).toBeTruthy();
    // Seat cards carry data-flips; the nameplate popover trigger has data-state too.
    expect(container.querySelector('[data-flips]')).toBeNull();
  });
  it('shows Watcher in full with a 120px max width, long names truncate with title', () => {
    const long = 'A'.repeat(60);
    render(
      <SpectatorBench
        spectators={[
          { id: 'w', name: 'Watcher', avatarClass: 'wizard' as any, isSelf: false, isOffline: false },
          { id: 'l', name: long, avatarClass: 'wizard' as any, isSelf: false, isOffline: false },
        ]}
      />,
    );
    const w = screen.getByText('Watcher');
    expect(w.className + (w.parentElement?.className ?? '')).toContain('max-w-[120px]');
    expect(screen.getByText(long).getAttribute('title')).toBe(long);
  });
  it('anchors each sprite for the throw layer and offers no items', () => {
    const { container } = render(<SpectatorBench spectators={specs} />);
    const anchor = container.querySelector('[data-throw-anchor="s1"]')!;
    expect(anchor.querySelector('[data-testid="sprite"]')).toBeTruthy();
    expect(container.querySelectorAll('[data-throw-anchor]')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Show full name: Wat' }));
    expect(screen.queryByRole('button', { name: /^Throw / })).toBeNull();
  });
  it('host gets a menu per non-self spectator', () => {
    render(<SpectatorBench spectators={specs} />);
    expect(screen.getByLabelText('Player actions for Wat')).toBeTruthy();
    expect(screen.queryByLabelText('Player actions for Chr')).toBeNull();
  });
});

describe('remove menu at the table (Phase 64)', () => {
  const who = (id: string, team: string, extra: Record<string, unknown> = {}) => ({
    id,
    name: id,
    team,
    avatar: 'wizard',
    avatarClass: 'wizard',
    ...extra,
  });
  const everyone = () => [
    who('me', 'developers', { seatIndex: 0 }),
    who('boss', 'developers', { seatIndex: 1 }),
    who('mate', 'qa', { seatIndex: 0 }),
    who('off', 'qa', { seatIndex: 1 }),
    who('watch', 'spectators'),
    who('gone', 'spectators'),
  ];

  function table(role: 'host' | 'co-host' | 'player', players = everyone()) {
    const hostId = role === 'host' ? 'me' : 'boss';
    useGameState.setState({
      currentPlayer: players[0] as any,
      currentLobby: {
        id: 'L1',
        gameMode: 'simple',
        gamePhase: 'battle',
        hostId,
        coHostIds: role === 'co-host' ? ['me'] : [],
        players,
        teams: {
          developers: players.filter((p) => p.team === 'developers'),
          qa: players.filter((p) => p.team === 'qa'),
          spectators: players.filter((p) => p.team === 'spectators'),
        },
        offlinePlayerIds: ['off', 'gone'],
        tickets: [],
      } as any,
    });
  }

  const buttons = () =>
    screen
      .queryAllByRole('button', { name: /^Player actions for / })
      .map((b) => b.getAttribute('aria-label')!.replace('Player actions for ', ''))
      .sort();

  it.each([
    { role: 'host' as const, expected: ['boss', 'gone', 'mate', 'off', 'watch'] },
    { role: 'co-host' as const, expected: ['gone', 'off'] },
    { role: 'player' as const, expected: [] },
  ])('seats and bench: the $role gets the button on $expected', ({ role, expected }) => {
    table(role);
    render(<SimpleTable />);
    expect(screen.getAllByTestId('table-seat')).toHaveLength(4);
    expect(buttons()).toEqual(expected);
  });

  it('focus moves to the list that held the removed player', async () => {
    table('co-host');
    render(<SimpleTable />);
    const root = screen.getByTestId('simple-table');
    const bench = screen.getByRole('region', { name: 'Watching' });
    expect(root.getAttribute('tabindex')).toBe('-1');
    expect(bench.getAttribute('tabindex')).toBe('-1');

    screen.getByRole('button', { name: 'Player actions for gone' }).focus();
    act(() => table('co-host', everyone().filter((p) => p.id !== 'gone')));
    await waitFor(() => expect(document.activeElement).toBe(bench));

    screen.getByRole('button', { name: 'Player actions for off' }).focus();
    act(() => table('co-host', everyone().filter((p) => p.id !== 'gone' && p.id !== 'off')));
    await waitFor(() => expect(document.activeElement).toBe(root));
  });

  it('focus moves to the table when the bench goes with its last spectator', async () => {
    const players = everyone().filter((p) => p.id !== 'watch');
    table('co-host', players);
    render(<SimpleTable />);
    screen.getByRole('button', { name: 'Player actions for gone' }).focus();
    act(() => table('co-host', players.filter((p) => p.id !== 'gone')));
    expect(screen.queryByRole('region', { name: 'Watching' })).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId('simple-table')));
  });
});

describe('SrVoterList', () => {
  it('announces voting state', () => {
    const { container } = render(
      <SrVoterList
        revealed={false}
        voters={[
          { id: 'a', name: 'Ana', hasVoted: true, isOffline: false },
          { id: 'b', name: 'Bo', hasVoted: false, isOffline: false },
          { id: 'c', name: 'Cy', hasVoted: false, isOffline: true },
        ]}
      />,
    );
    expect(container.querySelector('ul')!.className).toContain('sr-only');
    expect(screen.getByText('Ana: voted')).toBeTruthy();
    expect(screen.getByText('Bo: not voted yet')).toBeTruthy();
    expect(screen.getByText('Cy: offline')).toBeTruthy();
  });
  it('announces revealed state', () => {
    render(
      <SrVoterList
        revealed
        voters={[
          { id: 'a', name: 'Ana', hasVoted: true, isOffline: false, revealedLabel: '8' },
          { id: 'b', name: 'Bo', hasVoted: false, isOffline: false },
          { id: 'd', name: 'Dee', hasVoted: true, isOffline: false, revealedLabel: '☕' },
        ]}
      />,
    );
    expect(screen.getByText('Ana: voted 8')).toBeTruthy();
    expect(screen.getByText('Bo: no vote')).toBeTruthy();
    expect(screen.getByText('Dee: need a break')).toBeTruthy();
  });
});
