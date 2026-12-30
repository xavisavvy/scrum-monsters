import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';

const socket = vi.hoisted(() => ({ emit: vi.fn(), isConnected: true }));
vi.mock('@/lib/stores/useWebSocket', () => ({
  useWebSocket: (selector?: (s: unknown) => unknown) => (selector ? selector(socket) : socket),
}));
const ignoreTapsBriefly = vi.hoisted(() => vi.fn());
vi.mock('@/lib/utils/ignoreTaps', () => ({ ignoreTapsBriefly }));

import { PlayersList } from './PlayersList';
import { WatchingList } from './WatchingList';

const p = (id: string, team: string, seatIndex?: number, extra: object = {}) => ({
  id,
  name: id[0].toUpperCase() + id.slice(1),
  team,
  seatIndex,
  avatar: 'warrior',
  avatarClass: 'warrior',
  hasSubmittedScore: false,
  ...extra,
});

/** Not in seat order on purpose. */
const TABLE = [
  p('mia', 'developers', 1),
  p('me', 'developers', 0, { hasSubmittedScore: true }),
  p('kai', 'qa', 1, { hasSubmittedScore: true }),
  p('ana', 'qa', 0),
  p('wes', 'spectators'),
  p('zoe', 'spectators'),
];

function seed(lobby: Record<string, unknown> = {}) {
  useGameState.setState({
    currentPlayer: { id: 'me', name: 'Me' } as any,
    currentLobby: {
      id: 'L1',
      hostId: 'someone',
      coHostIds: [],
      gameMode: 'simple',
      gamePhase: 'battle',
      offlinePlayerIds: [],
      players: TABLE,
      ...lobby,
    } as any,
  });
}

const order: string[] = [];
const onClose = vi.fn(() => void order.push('close'));
const onPick = vi.fn((id: string) => void order.push(id));
const players = (team: 'developers' | 'qa' | null = 'developers') => (
  <PlayersList team={team} onClose={onClose} onPick={onPick} />
);
const watching = (open = true) => <WatchingList open={open} onClose={onClose} onPick={onPick} />;

const rows = () => screen.getAllByTestId('player-row');
/** Name and state, without the hero's placeholder. */
const texts = () =>
  rows().map((r) => Array.from(r.querySelectorAll('.psp-name, .psp-state'), (el) => el.textContent).join(''));
const row = (name: string) => rows().find((r) => r.querySelector('.psp-name')!.textContent === name)!;
const headings = () =>
  within(screen.getByTestId('players-list')).getAllByRole('heading', { level: 3 }).map((h) => h.textContent);

const scrolled: string[] = [];
const realScroll = Element.prototype.scrollIntoView;

/** Radix keeps closing content mounted only while an animation runs. */
function animateClosing() {
  const real = window.getComputedStyle.bind(window);
  vi.spyOn(window, 'getComputedStyle').mockImplementation(
    (el, pseudo) =>
      new Proxy(real(el, pseudo), {
        get: (target, key) => {
          if (key === 'animationName') return el.getAttribute('data-state');
          const value = Reflect.get(target, key);
          return typeof value === 'function' ? value.bind(target) : value;
        },
      }),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  order.length = 0;
  scrolled.length = 0;
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this.textContent ?? '');
  };
  seed();
});
afterEach(() => {
  vi.restoreAllMocks();
  Element.prototype.scrollIntoView = realScroll;
});

describe('PlayersList', () => {
  it('lists both teams in seat order, with who has voted', () => {
    seed({ offlinePlayerIds: ['ana'] });
    render(players());
    expect(screen.getByRole('heading', { name: 'Players' })).toBeTruthy();
    expect(headings()).toEqual(['Developers 1/2', 'QA 1/2']);
    expect(texts()).toEqual(['MeVoted', 'MiaNot yet', 'AnaOffline', 'KaiVoted']);
    expect(screen.getByRole('button', { name: 'Mia, Not yet' })).toBe(row('Mia'));
  });

  it('draws each row as one button with a 32px hero and the whole name', () => {
    const name = 'Bartholomew Longfellow-Smythe1';
    seed({ players: [p('me', 'developers', 0), p('bart', 'developers', 1, { name })] });
    render(players());
    for (const r of rows()) {
      expect(r.tagName).toBe('BUTTON');
      expect(r.className).toContain('psp-row');
      expect(r.querySelectorAll('button')).toHaveLength(0);
      expect(r.querySelector<HTMLElement>('[data-testid="seat-avatar-box"]')!.style.width).toBe('32px');
    }
    expect(row(name)).toBeTruthy();
    expect(document.querySelector('[data-player-id]')).toBeNull();
  });

  it('marks your own name and who is offline', () => {
    seed({ offlinePlayerIds: ['ana'] });
    render(players());
    const nameClass = (name: string) => row(name).querySelector('.psp-name')!.className;
    expect(nameClass('Me')).toContain('psp-name-self');
    expect(nameClass('Ana')).toContain('psp-name-offline');
    expect(nameClass('Mia')).not.toMatch(/self|offline/);
    expect(row('Ana').querySelector('[data-testid="seat-avatar"]')!.className).toContain('opacity-50');
    expect(row('Mia').querySelector('[data-testid="seat-avatar"]')!.className).not.toContain('opacity-50');
  });

  it('has no heading for a team with nobody', () => {
    seed({ players: TABLE.filter((x) => x.team !== 'qa') });
    render(players());
    expect(headings()).toEqual(['Developers 1/2']);
  });

  it('holds no vote before the reveal, your own included', () => {
    seed({ players: TABLE.map((x) => ({ ...x, currentScore: 987 })) });
    render(players());
    expect(screen.getByTestId('players-list').outerHTML).not.toContain('987');
    expect(texts()).toEqual(['MeVoted', 'MiaVoted', 'AnaVoted', 'KaiVoted']);
  });

  it('shows the votes after the reveal', () => {
    const vote: Record<string, unknown> = { me: 8, ana: 'break', kai: '?' };
    seed({
      gamePhase: 'discussion',
      offlinePlayerIds: ['me', 'mia'],
      players: TABLE.map((x) => ({ ...x, currentScore: vote[x.id] })),
    });
    render(players());
    expect(headings()).toEqual(['Developers', 'QA']);
    expect(texts()).toEqual(['MeOffline, 8', 'MiaOffline', 'Ana☕', 'Kai?']);
    expect(rows().map((r) => r.getAttribute('aria-label'))).toEqual([
      'Me, offline, voted 8',
      'Mia, offline, No vote',
      'Ana, needs a break',
      'Kai, voted ?',
    ]);
  });

  it('says who did not vote', () => {
    seed({ gamePhase: 'discussion', players: TABLE });
    render(players());
    expect(texts()[1]).toBe('MiaNo vote');
  });

  it('shows a T-shirt vote as its size', () => {
    seed({
      gamePhase: 'discussion',
      estimationSettings: { scaleType: 'tshirt', customTshirtMapping: { XS: 1, S: 2, M: 3, L: 5 } },
      players: [p('me', 'developers', 0, { currentScore: 3 })],
    });
    render(players());
    expect(texts()).toEqual(['MeM']);
  });

  it.each([
    ['qa', 'QA 1/2', 'Ana'],
    ['developers', 'Developers 1/2', 'Me'],
  ] as const)('opened with %s: scrolls there and focuses its first row', (team, heading, first) => {
    render(players(team));
    expect(scrolled).toEqual([heading]);
    expect(document.activeElement).toBe(row(first));
  });

  it('a row closes the list, then opens that player', () => {
    render(players());
    fireEvent.click(row('Kai'));
    expect(order).toEqual(['close', 'kai']);
    expect(ignoreTapsBriefly).toHaveBeenCalledTimes(1);
  });

  it('the close button guards the double tap', () => {
    render(players());
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(order).toEqual(['close']);
    expect(ignoreTapsBriefly).toHaveBeenCalledTimes(1);
  });

  it('closes when the phase changes, without showing the votes first', () => {
    animateClosing();
    const scored = TABLE.map((x) => ({ ...x, currentScore: 987 }));
    seed({ players: scored });
    const view = render(players());
    const before = texts();
    act(() => seed({ players: scored, gamePhase: 'discussion' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    view.rerender(players(null));
    expect(screen.getByTestId('players-list').getAttribute('data-state')).toBe('closed');
    expect(texts()).toEqual(before);
    // Opened again before it is gone: the votes are there, and it stays open.
    view.rerender(players());
    expect(texts()[0]).toBe('Me987');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('stays open for votes and people who come and go', () => {
    render(players());
    act(() => seed({ players: [...TABLE, p('raj', 'qa', 2)] }));
    expect(headings()).toEqual(['Developers 1/2', 'QA 1/3']);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('is not there while closed', () => {
    render(players(null));
    expect(screen.queryByTestId('players-list')).toBeNull();
    act(() => seed({ gamePhase: 'discussion' }));
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('WatchingList', () => {
  it('counts and names who watches, with no state unless offline', () => {
    seed({ offlinePlayerIds: ['zoe'] });
    render(watching());
    expect(screen.getByRole('heading', { name: '2 watching' })).toBeTruthy();
    expect(texts()).toEqual(['Wes', 'ZoeOffline']);
  });

  it.each([
    ['player', {}, ['DIV', 'DIV']],
    ['co-host: only the offline one can be removed', { coHostIds: ['me'], offlinePlayerIds: ['zoe'] }, ['DIV', 'BUTTON']],
    ['host', { hostId: 'me' }, ['BUTTON', 'BUTTON']],
  ])('rows for a %s', (_who, lobby, tags) => {
    seed(lobby);
    render(watching());
    expect(rows().map((r) => r.tagName)).toEqual(tags);
  });

  it('a host who watches is plain text in their own list', () => {
    seed({ hostId: 'me', players: [p('me', 'spectators'), p('wes', 'spectators')] });
    render(watching());
    expect(row('Me').tagName).toBe('DIV');
    expect(row('Wes').tagName).toBe('BUTTON');
  });

  it('a row closes the list, then opens that person', () => {
    seed({ hostId: 'me' });
    render(watching());
    fireEvent.click(screen.getByRole('button', { name: 'Zoe' }));
    expect(order).toEqual(['close', 'zoe']);
    expect(ignoreTapsBriefly).toHaveBeenCalledTimes(1);
  });

  it('closes when the last watcher leaves, not before', () => {
    render(watching());
    act(() => seed({ players: TABLE.filter((x) => x.id !== 'zoe') }));
    expect(screen.getByRole('heading', { name: '1 watching' })).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
    act(() => seed({ players: TABLE.filter((x) => x.team !== 'spectators') }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes when the phase changes', () => {
    render(watching());
    act(() => seed({ gamePhase: 'discussion' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('is not there while closed', () => {
    render(watching(false));
    expect(screen.queryByTestId('watching-list')).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });
});
