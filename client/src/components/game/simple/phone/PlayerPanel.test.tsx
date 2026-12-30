import { readFileSync } from 'node:fs';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Player } from '@shared/gameEvents';
import { useGameState } from '@/lib/stores/useGameState';

const socket = vi.hoisted(() => ({ emit: vi.fn(), isConnected: true }));
vi.mock('@/lib/stores/useWebSocket', () => ({
  useWebSocket: (selector?: (s: unknown) => unknown) => (selector ? selector(socket) : socket),
}));
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));
const ignoreTapsBriefly = vi.hoisted(() => vi.fn());
vi.mock('@/lib/utils/ignoreTaps', () => ({ ignoreTapsBriefly }));

import { useThrowStore } from '../table/throwStore';
import { PlayerPanel } from './PlayerPanel';

const ITEMS = ['tomato', 'pie', 'snowball', 'mug'];
const ACTIONS = ['Make host', 'Make co-host', 'Remove co-host', 'Remove from game'];

type Patch = Partial<Player> & Record<string, unknown>;

/** The viewer is "me", a player who has voted, unless told otherwise. */
function seed({
  me = {} as Patch,
  mia = {} as Patch,
  lobby = {} as Record<string, unknown>,
  gone = false,
} = {}) {
  const viewer = { id: 'me', name: 'Me', team: 'developers', hasSubmittedScore: true, ...me };
  const target = { id: 'mia', name: 'Mia', team: 'developers', hasSubmittedScore: true, ...mia };
  useGameState.setState({
    currentPlayer: viewer as any,
    currentLobby: {
      id: 'L1',
      hostId: 'someone',
      coHostIds: [],
      gameMode: 'simple',
      gamePhase: 'battle',
      offlinePlayerIds: [],
      players: gone ? [viewer] : [viewer, target],
      ...lobby,
    } as any,
  });
}

const order: string[] = [];
const onClose = vi.fn(() => void order.push('close'));
const onAsk = vi.fn(() => void order.push('ask'));
const ui = (playerId: string | null) => (
  <PlayerPanel playerId={playerId} onClose={onClose} onAsk={onAsk} />
);
const open = (playerId = 'mia') => render(ui(playerId));

const panel = () => screen.getByTestId('player-panel');
const item = (name: string) => screen.getByRole('button', { name: `Throw ${name} at Mia` });
const throwButtons = () => screen.queryAllByRole('button', { name: /^Throw / });
const rows = () =>
  within(panel()).getAllByRole('button').map((b) => b.textContent!).filter((t) => ACTIONS.includes(t));
const row = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });

beforeEach(() => {
  vi.clearAllMocks();
  order.length = 0;
  useThrowStore.getState().reset();
  seed();
});
afterEach(() => {
  vi.restoreAllMocks();
  useThrowStore.getState().reset();
});

describe('PlayerPanel: who it is', () => {
  it('has the whole name as its title, also with 30 characters', () => {
    const name = 'Bartholomew Longfellow-Smythe1';
    expect(name).toHaveLength(30);
    seed({ mia: { name } });
    open();
    const title = screen.getByRole('heading', { name });
    expect(title.textContent).toBe(name);
    expect(title.className).not.toMatch(/truncate|line-clamp/);
  });

  it.each([
    ['Developer', {}, {}],
    ['QA', { team: 'qa' }, {}],
    ['Watching', { team: 'spectators' }, {}],
    ['Developer, host', {}, { hostId: 'mia' }],
    ['QA, co-host, offline', { team: 'qa' }, { coHostIds: ['mia'], offlinePlayerIds: ['mia'] }],
  ])('says "%s"', (text, mia, lobby) => {
    seed({ mia: mia as Patch, lobby });
    open();
    expect(screen.getByText(text)).toBeTruthy();
  });

  it('shows a name as text, never as markup', () => {
    seed({ mia: { name: '<img src=x>' } });
    open();
    expect(screen.getByRole('heading').textContent).toBe('<img src=x>');
    expect(panel().querySelector('img[src="x"]')).toBeNull();
  });

  it.each(['me', 'someone'])('your own seat: only that it is you (host: %s)', (hostId) => {
    seed({ lobby: { hostId } });
    open('me');
    expect(screen.getByText('This is you')).toBeTruthy();
    expect(throwButtons()).toEqual([]);
    expect(screen.queryByTestId('throw-reason')).toBeNull();
    expect(rows()).toEqual([]);
  });
});

describe('PlayerPanel: throwing', () => {
  it('has the four items and an empty reason line', () => {
    open();
    expect(throwButtons().map((b) => b.getAttribute('aria-label'))).toEqual(
      ITEMS.map((i) => `Throw ${i} at Mia`),
    );
    for (const b of throwButtons()) {
      expect(b.classList).toContain('psp-item');
      expect(b.hasAttribute('aria-disabled')).toBe(false);
      expect(b.querySelector('svg')!.getAttribute('width')).toBe('32');
    }
    expect(screen.getByTestId('throw-reason').textContent).toBe('');
    expect(screen.queryByText('This is you')).toBeNull();
  });

  it.each([
    ['Throwing is off', { lobby: { estimationSettings: { throwingEnabled: false } } }, {}],
    ['Cards flipping', { lobby: { revealCountdown: {} } }, {}],
    ['Vote to throw', { me: { hasSubmittedScore: false } }, {}],
    ['Away', { lobby: { offlinePlayerIds: ['mia'] } }, {}],
    ['Still voting', { mia: { hasSubmittedScore: false } }, {}],
    ['One moment…', {}, { coolingDown: true }],
  ])('"%s": all four are greyed out and do nothing', (reason, patch, store) => {
    seed(patch);
    useThrowStore.setState(store);
    open();
    const line = screen.getByTestId('throw-reason');
    expect(line.textContent).toBe(reason);
    for (const name of ITEMS) {
      expect(item(name).getAttribute('aria-disabled')).toBe('true');
      expect(item(name).getAttribute('aria-describedby')).toBe(line.id);
      fireEvent.click(item(name));
    }
    expect(socket.emit).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('gives the items 56px and the reason line always 16px', () => {
    // happy-dom loads no style sheets, so read the rules.
    const css = readFileSync('client/src/components/game/simple/phone/phone-panels.css', 'utf8');
    const rule = (selector: string) => css.split(`${selector} {`)[1].split('}')[0];
    expect(rule('.psp-item')).toMatch(/\sheight: 56px;/);
    expect(rule('.psp-reason')).toMatch(/\sheight: 16px;/);
    open();
    expect(screen.getByTestId('throw-reason').classList).toContain('psp-reason');
  });

  it('a throw sends once, closes and guards the double tap', () => {
    open();
    fireEvent.click(item('pie'));
    expect(socket.emit.mock.calls).toEqual([['throw_item', { targetId: 'mia', throwableId: 'pie' }]]);
    expect(ignoreTapsBriefly).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onAsk).not.toHaveBeenCalled();
  });

  it('moves between the items with Left and Right, and wraps', () => {
    open();
    const press = (key: string) => fireEvent.keyDown(document.activeElement!, { key });
    item('tomato').focus();
    press('ArrowLeft');
    expect(document.activeElement).toBe(item('mug'));
    press('ArrowRight');
    press('ArrowRight');
    expect(document.activeElement).toBe(item('pie'));
  });

  it('has no items for someone who watches', () => {
    seed({ mia: { team: 'spectators' }, lobby: { hostId: 'me' } });
    open();
    expect(throwButtons()).toEqual([]);
    expect(screen.queryByTestId('throw-reason')).toBeNull();
    expect(rows()).toEqual(['Make host', 'Make co-host']);
  });

  it('does not show who opted out', () => {
    const html = (id: string, name: string, extra: object) => {
      const other = { team: 'qa', hasSubmittedScore: true, id, name, ...extra } as Patch;
      seed({ mia: other });
      const view = open(id);
      const out = panel().outerHTML
        .replaceAll(name, 'NAME')
        .replace(/(id|aria-labelledby|aria-describedby)="[^"]*"/g, '$1');
      view.unmount();
      return out;
    };
    const yes = html('p1', 'Ann', { allowThrows: true });
    const no = html('p2', 'Bob', { allowThrows: false });
    expect(no).toBe(yes);
    expect(yes).toContain('NAME');
  });
});

describe('PlayerPanel: host actions', () => {
  it.each([
    ['host', { hostId: 'me' }, ['Make host', 'Make co-host']],
    ['host, a co-host', { hostId: 'me', coHostIds: ['mia'] }, ['Make host', 'Remove co-host']],
    [
      'host, offline',
      { hostId: 'me', offlinePlayerIds: ['mia'] },
      ['Make host', 'Make co-host', 'Remove from game'],
    ],
    ['co-host', { coHostIds: ['me'] }, []],
    ['co-host, offline', { coHostIds: ['me'], offlinePlayerIds: ['mia'] }, ['Remove from game']],
    [
      'co-host, an offline co-host',
      { coHostIds: ['me', 'mia'], offlinePlayerIds: ['mia'] },
      [],
    ],
    ['co-host, the offline host', { coHostIds: ['me'], hostId: 'mia', offlinePlayerIds: ['mia'] }, []],
    ['player', {}, []],
    ['player, offline', { offlinePlayerIds: ['mia'] }, []],
  ])('%s', (_who, lobby, expected) => {
    seed({ lobby });
    open();
    expect(rows()).toEqual(expected);
    expect(!!panel().querySelector('.psp-actions')).toBe(expected.length > 0);
  });

  it('greys out the two for an offline player, not the removal', () => {
    seed({ lobby: { hostId: 'me', offlinePlayerIds: ['mia'] } });
    open();
    expect(row('Make host').disabled).toBe(true);
    expect(row('Make co-host').disabled).toBe(true);
    expect(row('Remove from game').disabled).toBe(false);
  });

  it('Make co-host sends and closes', () => {
    seed({ lobby: { hostId: 'me' } });
    open();
    fireEvent.click(row('Make co-host'));
    expect(socket.emit.mock.calls).toEqual([['add_co_host', { targetPlayerId: 'mia' }]]);
    expect(ignoreTapsBriefly).toHaveBeenCalledTimes(1);
    expect(order).toEqual(['close']);
  });

  it.each([
    ['Make host', 'transfer_host', {}],
    ['Remove co-host', 'remove_co_host', { coHostIds: ['mia'] }],
    ['Remove from game', 'remove_player', { offlinePlayerIds: ['mia'] }],
  ])('%s closes and hands over the question', (label, question, lobby) => {
    seed({ lobby: { hostId: 'me', ...lobby } });
    open();
    fireEvent.click(row(label));
    expect(socket.emit).not.toHaveBeenCalled();
    expect(ignoreTapsBriefly).toHaveBeenCalledTimes(1);
    expect(order).toEqual(['close', 'ask']);
    expect(onAsk).toHaveBeenCalledWith({ id: 'mia', name: 'Mia' }, question);
  });
});

describe('PlayerPanel: while it is open', () => {
  it('stays through the reveal, greyed out, with the same parts', () => {
    seed({ lobby: { hostId: 'me' } });
    open();
    const shape = () => Array.from(panel().querySelectorAll('*'), (el) => el.tagName + el.className.toString());
    const before = shape();
    act(() => {
      useThrowStore.setState({ flipLocked: true });
      seed({ lobby: { hostId: 'me', gamePhase: 'discussion' } });
    });
    expect(screen.getByTestId('throw-reason').textContent).toBe('Cards flipping');
    expect(item('mug').getAttribute('aria-disabled')).toBe('true');
    expect(shape()).toEqual(before);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('closes when the player leaves', () => {
    open();
    expect(onClose).not.toHaveBeenCalled();
    act(() => seed({ gone: true }));
    expect(onClose).toHaveBeenCalledTimes(1);
    // Nobody tapped anything.
    expect(ignoreTapsBriefly).not.toHaveBeenCalled();
  });

  it('the close button closes and guards the double tap', () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(ignoreTapsBriefly).toHaveBeenCalledTimes(1);
  });

  it('is not there while closed', () => {
    render(ui(null));
    expect(screen.queryByTestId('player-panel')).toBeNull();
  });

  it('keeps its last content while it slides out, and its buttons do nothing', () => {
    // Radix keeps closing content mounted only while an animation runs.
    const real = window.getComputedStyle.bind(window);
    vi.spyOn(window, 'getComputedStyle').mockImplementation((el, pseudo) => {
      const style = real(el, pseudo);
      return new Proxy(style, {
        get: (target, key) => {
          if (key === 'animationName') return el.getAttribute('data-state');
          const value = Reflect.get(target, key);
          return typeof value === 'function' ? value.bind(target) : value;
        },
      });
    });
    seed({ lobby: { hostId: 'me' } });
    const view = open();
    const content = () => panel().textContent;
    const before = content();
    view.rerender(ui(null));
    act(() => seed({ gone: true, lobby: { hostId: 'me' } }));
    expect(panel().getAttribute('data-state')).toBe('closed');
    expect(content()).toBe(before);
    fireEvent.click(panel().querySelector('.psp-item')!);
    panel().querySelectorAll('.psp-action').forEach((b) => fireEvent.click(b));
    expect(socket.emit).not.toHaveBeenCalled();
    expect(onAsk).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });
});
