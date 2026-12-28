import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import { HeroLine } from './HeroLine';
import { createPhoneArena, PhoneArenaContext, type PhoneArena } from './phoneArena';

const renders = vi.hoisted(() => ({} as Record<string, number>));
// One sprite per place and not memoised here, so its renders are the place's.
vi.mock('../SpriteRenderer', () => ({
  SpriteRenderer: ({ avatarClass, animation }: { avatarClass: string; animation: string }) => {
    renders[avatarClass] = (renders[avatarClass] ?? 0) + 1;
    return <div data-testid="sprite" data-animation={animation} />;
  },
}));
const emit = vi.hoisted(() => vi.fn());
vi.mock('@/lib/stores/useWebSocket', () => ({
  useWebSocket: (selector: (s: unknown) => unknown) => selector({ emit, socket: null }),
}));

const size = { width: 359, height: 64 };
let arena: PhoneArena;

interface Seed {
  id: string;
  name?: string;
  team?: string;
  avatar?: string;
  hp?: number;
  isDowned?: boolean;
  reviveEndsAt?: number;
}

function seed(players: Seed[], own = players[0].id) {
  const list = players.map(p => ({
    id: p.id, name: p.name ?? p.id, team: p.team ?? 'developers', avatar: p.avatar ?? p.id,
  }));
  useGameState.setState({
    currentPlayer: list.find(p => p.id === own) as any,
    currentLobby: {
      id: 'L1',
      gamePhase: 'battle',
      players: list,
      playerCombatStates: Object.fromEntries(players.map(p => [p.id, {
        hp: p.hp ?? 100, maxHp: 100, isDowned: !!p.isDowned, reviveEndsAt: p.reviveEndsAt,
      }])),
    } as any,
    pendingDamageEvents: [],
    dodges: {},
    debuffPopups: {},
    activeEffects: {},
    revivalSessions: {},
  });
}

const many = (count: number) => Array.from({ length: count }, (_, i) => ({ id: `p${i}` }));

const view = () => render(
  <PhoneArenaContext.Provider value={arena}>
    <HeroLine />
  </PhoneArenaContext.Provider>,
);

const places = () => screen.queryAllByTestId('hero-place');
const place = (id: string) => places().find(el => el.dataset.playerId === id)!;

beforeEach(() => {
  size.width = 359;
  size.height = 64;
  emit.mockClear();
  arena = createPhoneArena(vi.fn());
  for (const key of Object.keys(renders)) delete renders[key];
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => size.width);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => size.height);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('HeroLine', () => {
  it('draws a named hero with sprite, HP and name, and marks yours in gold', () => {
    seed([{ id: 'me', name: 'Me' }, { id: 'mia', name: 'Mia', hp: 80 }]);
    view();
    const mia = within(place('mia'));
    expect(mia.getByRole('img', { name: 'Mia, 80 of 100 HP' })).toBeTruthy();
    expect(mia.getByText('Mia').closest('.ph-name')?.className).not.toContain('ph-own-name');
    expect(within(place('me')).getByText('Me').closest('.ph-name')?.className).toContain('ph-own-name');
    expect(place('me').className).not.toContain('ph-own-mark');
    expect(place('mia').style.width).toBe('88px');
  });

  it('draws a standing hero without a name, with an outline for yours', () => {
    size.height = 44;
    seed([{ id: 'me' }, { id: 'mia', team: 'spectators' }]);
    view();
    expect(place('me').style.width).toBe('44px');
    expect(place('me').textContent).toBe('');
    expect(place('me').className).toContain('ph-own-mark');
    expect(place('mia').className).not.toContain('ph-own-mark');
    expect(place('mia').className).toContain('ph-spectator');
  });

  it('draws a downed hero with a Down tag and no HP bar', () => {
    seed([{ id: 'me' }, { id: 'mia', name: 'Mia', isDowned: true, reviveEndsAt: Date.now() + 9000 }]);
    view();
    expect(place('mia').dataset.state).toBe('downed');
    expect(place('mia').querySelector('.ph-tag-down')?.textContent).toBe('Mia is Down');
    expect(within(place('mia')).queryByRole('img')).toBeNull();
    expect(within(place('mia')).getByTestId('sprite').dataset.animation).toBe('death');
  });

  it('turns Down into Out when the revive window ends, with no new event', () => {
    vi.useFakeTimers();
    seed([{ id: 'me' }, { id: 'mia', isDowned: true, reviveEndsAt: Date.now() + 9000 }]);
    view();
    act(() => { vi.advanceTimersByTime(8999); });
    expect(place('mia').dataset.state).toBe('downed');
    act(() => { vi.advanceTimersByTime(1); });
    expect(place('mia').dataset.state).toBe('out');
    expect(place('mia').querySelector('.ph-tag-out')?.textContent).toContain('Out');
  });

  it('shows 7 of 32 heroes and +25, which opens the whole party', () => {
    seed(many(32));
    view();
    expect(places()).toHaveLength(7);
    const more = screen.getByRole('button', { name: '25 more players. Show everyone' });
    expect(more.textContent).toBe('+25');
    fireEvent.click(more);
    const dialog = screen.getByRole('dialog', { name: 'Party' });
    expect(within(dialog).getAllByTestId('party-row')).toHaveLength(32);
    expect(within(dialog).getAllByText('100 of 100 HP')).toHaveLength(32);

    act(() => {
      useGameState.setState(s => ({ currentLobby: { ...s.currentLobby!, gamePhase: 'reveal' } }));
    });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('says Down and Out in the list', () => {
    seed([...many(30), { id: 'a', isDowned: true }, { id: 'b', isDowned: true, reviveEndsAt: 1 }]);
    view();
    fireEvent.click(screen.getByTestId('hero-overflow'));
    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.getByText('Down')).toBeTruthy();
    expect(dialog.getByText('Out')).toBeTruthy();
  });

  it('keeps the suffix of two players with the same name', () => {
    seed([{ id: 'me', name: 'Alexandria' }, { id: 'x', name: 'Alexandria (2)' }]);
    view();
    const name = place('x').querySelector('.ph-name')!;
    expect(name.querySelector('.truncate')?.textContent).toBe('Alexandria');
    expect(within(place('x')).getByText('(2)')).toBeTruthy();
  });

  it('renders one place for one hit', () => {
    seed([{ id: 'me' }, { id: 'mia' }, { id: 'ben' }]);
    view();
    const before = { ...renders };
    act(() => {
      useGameState.setState(s => ({
        currentLobby: {
          ...s.currentLobby!,
          playerCombatStates: {
            ...s.currentLobby!.playerCombatStates,
            mia: { ...s.currentLobby!.playerCombatStates.mia, hp: 60 },
          },
        },
      }));
    });
    expect(screen.getByRole('img', { name: 'mia, 60 of 100 HP' })).toBeTruthy();
    // Only the HP bar reads HP, so not even the hit place redraws its sprite.
    expect(renders).toEqual(before);

    act(() => {
      useGameState.getState().addPendingDamage({ id: 'd1', playerId: 'mia', amount: 40, position: { x: 0, y: 0 } });
    });
    expect(renders).toEqual(before);
  });

  it('floats new numbers and words over the hero, not ones already there', () => {
    seed([{ id: 'me' }, { id: 'mia' }]);
    useGameState.setState({
      pendingDamageEvents: [{ id: 'old', playerId: 'mia', amount: 9, position: { x: 0, y: 0 } }],
      dodges: { mia: { id: 'old' } },
    });
    view();
    expect(screen.queryByText('-9')).toBeNull();
    expect(screen.queryByText('DODGE')).toBeNull();
    act(() => {
      useGameState.getState().addPendingDamage({ id: 'd1', playerId: 'mia', amount: 4, position: { x: 0, y: 0 } });
      useGameState.getState().addPendingDamage({ id: 'h1', playerId: 'mia', amount: 7, position: { x: 0, y: 0 }, type: 'heal' });
      useGameState.setState({ dodges: { mia: { id: 'new' } }, debuffPopups: { mia: { id: 's', type: 'silenced' } as any } });
    });
    for (const text of ['-4', '+7', 'DODGE', 'SILENCED']) {
      expect(within(place('mia')).getByText(text).closest('[data-over-boss]')).toBeTruthy();
    }
  });

  it('shows at most 2 status icons, and not your own silence', () => {
    seed([{ id: 'me' }, { id: 'mia' }]);
    const live = (effectType: string) =>
      ({ effectType, value: 1, durationMs: 9000, startedAt: Date.now(), expiresAt: Date.now() + 9000 }) as any;
    const all = [live('silenced'), live('drained'), live('dodge')];
    useGameState.setState({ activeEffects: { me: all, mia: all } });
    view();
    const icons = (id: string) =>
      [...place(id).querySelectorAll('[data-testid^="buff-icon-"]:not([data-testid="buff-icon-row"])')]
        .map(el => el.getAttribute('data-testid'));
    expect(icons('mia')).toEqual(['buff-icon-silenced', 'buff-icon-drained']);
    expect(icons('me')).toEqual(['buff-icon-drained', 'buff-icon-dodge']);
  });

  it('tells the arena where each hero and the +N button are, and forgets them', () => {
    seed(many(32));
    const register = vi.spyOn(arena, 'registerHero');
    const overflow = vi.spyOn(arena, 'registerOverflow');
    const { unmount } = view();
    expect(arena.getHeroCenter('p0')).not.toBeNull();
    expect(arena.getHeroCenter('p31')).toBeNull();
    expect(arena.getOverflowCenter()).not.toBeNull();
    unmount();
    expect(register).toHaveBeenCalledWith('p0', null);
    expect(overflow).toHaveBeenLastCalledWith(null);
    expect(arena.getHeroCenter('p0')).toBeNull();
  });
});

describe('HeroLine revive (D-09)', () => {
  const party = (extra: Seed[] = []) => seed([
    { id: 'me', name: 'Me', avatar: 'bard' },
    { id: 'mia', name: 'Mia', isDowned: true, reviveEndsAt: Date.now() + 9000 },
    ...extra,
  ]);
  const channel = (percent: number) => act(() => {
    useGameState.setState({
      revivalSessions: { mia: { reviverId: 'me', targetId: 'mia', percent, startedAt: Date.now(), durationMs: 2500 } },
    });
  });
  // The line also sends the fixed hero position.
  const revives = () => emit.mock.calls.filter(([event]) => event === 'revive_start');
  const button = () => screen.queryByRole('button', { name: 'Revive Mia' });

  it('makes the whole downed place a button that sends one revive_start per tap', () => {
    party();
    view();
    expect(button()).toBe(place('mia'));
    expect(place('mia').querySelector('.ph-tag-down')?.textContent).toContain('Revive');
    fireEvent.click(button()!);
    fireEvent.click(button()!);
    expect(revives()).toEqual([['revive_start', { targetId: 'mia' }]]);
  });

  it.each(['Enter', ' '])('is pressed by the %j key', key => {
    party();
    view();
    fireEvent.keyDown(button()!, { key });
    expect(revives()).toHaveLength(1);
  });

  it('is not a button for a Warrior', () => {
    seed([{ id: 'me', avatar: 'warrior' }, { id: 'mia', name: 'Mia', isDowned: true }]);
    view();
    expect(button()).toBeNull();
    expect(place('mia').querySelector('.ph-tag-down')?.textContent).toBe('Mia is Down');
  });

  it('shows Healing with its bar, says the name once and hands focus to the line', () => {
    party();
    view();
    const before = place('mia');
    before.focus();
    expect(document.activeElement).toBe(before);
    channel(20);
    expect(button()).toBeNull();
    expect(place('mia')).toBe(before);
    expect(place('mia').querySelector('.ph-tag')?.textContent).toContain('Healing');
    expect(place('mia').querySelector<HTMLElement>('.ph-channel > div')?.style.width).toBe('20%');
    expect(document.activeElement).toBe(screen.getByTestId('hero-line'));
    const spoken = screen.getByText('Reviving Mia');
    channel(60);
    expect(screen.getByText('Reviving Mia')).toBe(spoken);
  });

  it('has a Revive button in the list for a hero behind +N', () => {
    const others = many(30).map(p => ({ ...p, isDowned: true }));
    seed([{ id: 'me', avatar: 'paladin' }, ...others]);
    view();
    fireEvent.click(screen.getByTestId('hero-overflow'));
    const dialog = within(screen.getByRole('dialog'));
    fireEvent.click(dialog.getByRole('button', { name: 'Revive p29' }));
    expect(revives()).toEqual([['revive_start', { targetId: 'p29' }]]);
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('revives from any place in the line, each tap for its own hero', () => {
    const down = (id: string, name: string) => ({ id, name, isDowned: true, reviveEndsAt: Date.now() + 9000 });
    seed([{ id: 'me', avatar: 'bard' }, down('mia', 'Mia'), { id: 'pal' }, down('ben', 'Ben'), down('zoe', 'Zoe')]);
    // One channel at a time, so each place is pressed on a line of its own.
    for (const name of ['Zoe', 'Ben', 'Mia']) {
      const { unmount } = view();
      fireEvent.click(within(screen.getByTestId('hero-line')).getByRole('button', { name: `Revive ${name}` }));
      unmount();
    }
    expect(revives()).toEqual(['zoe', 'ben', 'mia'].map(targetId => ['revive_start', { targetId }]));
  });

  it('gives an Out hero no Revive button, in the line or in the list', () => {
    const out = { isDowned: true, reviveEndsAt: 1 };
    seed([{ id: 'me', avatar: 'bard' }, { id: 'mia', name: 'Mia', ...out }]);
    const { unmount } = view();
    expect(place('mia').dataset.state).toBe('out');
    expect(screen.queryByRole('button', { name: /^Revive/ })).toBeNull();
    unmount();

    seed([{ id: 'me', avatar: 'bard' }, ...many(30).map(p => ({ ...p, ...out }))]);
    view();
    fireEvent.click(screen.getByTestId('hero-overflow'));
    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.getAllByText('Out')).toHaveLength(30);
    expect(dialog.queryByRole('button', { name: /^Revive/ })).toBeNull();
  });
});
