import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import { PhoneBattle } from './PhoneBattle';
import { createPhoneArena, phoneHeroSpot, type PhoneVote } from './phoneArena';

const renders = vi.hoisted(() => ({ panel: 0, boss: 0, heroes: 0, bar: 0 }));

vi.mock('@/lib/stores/useWebSocket', () => ({
  useWebSocket: (selector: (s: unknown) => unknown) => selector({ emit: vi.fn() }),
}));
vi.mock('./PhoneBossArea', () => ({
  PhoneBossArea: () => {
    renders.boss++;
    return <div data-testid="boss-area" />;
  },
}));
vi.mock('./HeroLine', () => ({
  HeroLine: () => {
    renders.heroes++;
    return <div data-testid="hero-line" />;
  },
}));
vi.mock('./PhoneBar', () => ({
  PhoneBar: () => {
    renders.bar++;
    return <div data-testid="bar" />;
  },
}));
vi.mock('./BattleMenu', () => ({
  BattleMenu: () => <button type="button" data-testid="menu-button" />,
}));
vi.mock('./VotePanel', () => ({
  VotePanel: ({ vote }: { vote: PhoneVote }) => {
    renders.panel++;
    return (
      <div data-testid="vote-panel">
        <button type="button" onClick={() => vote.select(5)}>pick {String(vote.selected)}</button>
      </div>
    );
  },
}));
vi.mock('./VotedLine', () => ({ VotedLine: () => <div data-testid="voted-line" /> }));
vi.mock('./ActionButtons', () => ({ ActionButtons: () => <div data-testid="actions" /> }));
vi.mock('./PhoneDiscussion', () => ({ PhoneDiscussion: () => <div data-testid="discussion" /> }));

function seed(phase: string, { team = 'developers', voted = false } = {}) {
  const me = { id: 'p1', name: 'Me', team, avatar: 'wizard', hasSubmittedScore: voted };
  useGameState.setState({
    currentPlayer: me as any,
    currentLobby: {
      id: 'L1',
      gamePhase: phase,
      players: [me],
      boss: { id: 'b', name: 'Boss', sprite: 'x' },
    } as any,
  });
}

const PARTS = ['vote-panel', 'voted-line', 'actions', 'discussion', 'hero-line'];

beforeEach(() => {
  renders.panel = renders.boss = renders.heroes = renders.bar = 0;
});

describe('PhoneBattle states', () => {
  it.each([
    ['voting', 'battle', {}, 'voting', ['vote-panel', 'hero-line']],
    ['voted', 'battle', { voted: true }, 'voted', ['voted-line', 'actions', 'hero-line']],
    ['a spectator', 'battle', { team: 'spectators' }, 'spectator', ['voted-line', 'hero-line']],
    ['reveal', 'reveal', {}, 'reveal', ['voted-line', 'hero-line']],
    ['scoring', 'scoring', {}, 'reveal', ['voted-line', 'hero-line']],
    ['discussion', 'discussion', {}, 'discussion', ['discussion']],
  ])('%s: data-state, parts and one menu button', (_name, phase, player, state, parts) => {
    seed(phase, player);
    render(<PhoneBattle />);
    const root = screen.getByTestId('phone-battle');
    expect(root.getAttribute('data-state')).toBe(state);
    expect(root.hasAttribute('data-phone-shell')).toBe(true);
    for (const part of PARTS) {
      expect([part, !!screen.queryByTestId(part)]).toEqual([part, parts.includes(part)]);
    }
    expect(screen.getByTestId('boss-area')).toBeTruthy();
    expect(screen.getByTestId('bar')).toBeTruthy();

    const menus = screen.getAllByTestId('menu-button');
    expect(menus).toHaveLength(1);
    expect(menus[0].parentElement?.className).toBe('phone-battle-grid');
    expect(menus[0].parentElement?.closest('button, a, [role="button"]')).toBeNull();
  });

  it('keeps the same menu button, after the boss area, from voting to voted', () => {
    seed('battle');
    render(<PhoneBattle />);
    const menu = screen.getByTestId('menu-button');
    expect(menu.previousElementSibling).toBe(screen.getByTestId('boss-area'));
    act(() => seed('battle', { voted: true }));
    expect(screen.getByTestId('phone-battle').getAttribute('data-state')).toBe('voted');
    expect(screen.getByTestId('menu-button')).toBe(menu);
  });

  it('picking a value renders the panel and not the boss area, hero line or bar', () => {
    seed('battle');
    render(<PhoneBattle />);
    const before = { ...renders };
    fireEvent.click(screen.getByText('pick null'));
    expect(screen.getByText('pick 5')).toBeTruthy();
    expect(renders.panel).toBeGreaterThan(before.panel);
    expect({ ...renders, panel: 0 }).toEqual({ ...before, panel: 0 });
  });

  it('gives the grid the number of vote rows', () => {
    seed('battle');
    render(<PhoneBattle />);
    const root = () => screen.getByTestId('phone-battle');
    expect(root().style.getPropertyValue('--vote-rows')).toBe('3');
    act(() => {
      const lobby = useGameState.getState().currentLobby!;
      useGameState.setState({
        currentLobby: { ...lobby, estimationSettings: { scaleType: 'tshirt' } } as any,
      });
    });
    expect(root().style.getPropertyValue('--vote-rows')).toBe('2');
  });
});

describe('phone arena', () => {
  const at = (left: number, top: number, width: number, height: number) => {
    const element = document.createElement('div');
    element.getBoundingClientRect = () => new DOMRect(left, top, width, height);
    return element;
  };

  beforeEach(() => seed('battle'));

  it('gives the centre of a registered hero and forgets it on null', () => {
    const arena = createPhoneArena(() => {});
    arena.registerHero('p2', at(10, 20, 40, 60));
    expect(arena.getHeroCenter('p2')).toEqual({ x: 30, y: 50 });
    arena.registerHero('p2', null);
    expect(arena.getHeroCenter('p2')).toBeNull();
  });

  it('gives the centre of the +N button and forgets it on null', () => {
    const arena = createPhoneArena(() => {});
    expect(arena.getOverflowCenter()).toBeNull();
    arena.registerOverflow(at(300, 400, 44, 44));
    expect(arena.getOverflowCenter()).toEqual({ x: 322, y: 422 });
    arena.registerOverflow(null);
    expect(arena.getOverflowCenter()).toBeNull();
  });

  it('puts your own centre at your hero, else at the bottom middle of the sprite box', () => {
    const arena = createPhoneArena(() => {});
    arena.spriteBoxRef.current = at(0, 100, 300, 200);
    expect(arena.getSpriteRect()?.height).toBe(200);
    expect(arena.getOwnCenter()).toEqual({ x: 150, y: 300 });
    arena.registerHero('p1', at(100, 320, 44, 44));
    expect(arena.getOwnCenter()).toEqual({ x: 122, y: 342 });
    arena.registerHero('p1', null);
    expect(arena.getOwnCenter()).toEqual({ x: 150, y: 300 });
  });

  it('places the tenth phone hero after the ninth and starts over', () => {
    expect(phoneHeroSpot(0)).toEqual({ x: 32, y: 18 });
    expect(phoneHeroSpot(9)).toEqual({ x: 68, y: 18 });
    expect(phoneHeroSpot(10)).toEqual({ x: 32, y: 18 });
  });
});
