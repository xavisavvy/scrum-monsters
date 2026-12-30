import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HostAction } from '@shared/permissions';
import { useGameState } from '@/lib/stores/useGameState';
import { useWebSocket } from '@/lib/stores/useWebSocket';
import { DOUBLE_TAP_GUARD_MS } from '@/lib/utils/ignoreTaps';
import { END_SESSION_MODAL } from '../../gameModeCopy';
import { SimpleMenu } from './SimpleMenu';

// Null: the real rules. Else only these actions are allowed.
const allowed = vi.hoisted(() => ({ only: null as string[] | null }));
vi.mock('@/lib/permissions', async (original) => {
  const actual = await original<typeof import('@/lib/permissions')>();
  return {
    ...actual,
    useCanPerform: (action: HostAction) => {
      const real = actual.useCanPerform(action);
      return allowed.only ? allowed.only.includes(action) : real;
    },
  };
});

const emit = vi.fn();
type Role = 'host' | 'cohost' | 'player' | 'spectator';

function seed(role: Role, phase = 'battle', throwingEnabled = true) {
  const me = { id: 'me', name: 'Me', avatar: 'wizard', team: role === 'spectator' ? 'spectators' : 'developers' };
  useGameState.setState({
    currentPlayer: me as any,
    currentLobby: {
      id: 'L1',
      hostId: role === 'host' ? 'me' : 'x',
      coHostIds: role === 'cohost' ? ['me'] : [],
      players: [me],
      gamePhase: phase,
      gameMode: 'simple',
      estimationSettings: { scaleType: 'tshirt', throwingEnabled },
      teamCompetition: {},
    } as any,
  });
}

const button = () => screen.getByTestId('menu-button');
const openMenu = () => fireEvent.click(button());
const menu = () => screen.queryByRole('dialog', { name: 'Menu' });
/** Every row in order, the switch included. */
const rows = () =>
  Array.from(menu()!.querySelectorAll('button'))
    .map((b) => b.textContent)
    .filter((name) => name !== 'Close');
const settle = () => act(async () => { await vi.runOnlyPendingTimersAsync(); });
const askToEnd = async () => {
  openMenu();
  fireEvent.click(screen.getByRole('button', { name: 'End Session' }));
  await settle();
  await settle();
};

const COMMON = ['Sound on', 'Settings', 'Replay tutorial', 'Reset all hints'];

beforeEach(() => {
  vi.useFakeTimers();
  allowed.only = null;
  emit.mockClear();
  useWebSocket.setState({ emit } as any);
});
afterEach(() => {
  act(() => { vi.runOnlyPendingTimers(); });
  vi.useRealTimers();
});

describe('SimpleMenu rows', () => {
  it.each<[Role, string[]]>([
    ['host', ['ThrowingOn', ...COMMON, 'End Session']],
    ['cohost', ['ThrowingOn', ...COMMON, 'End Session']],
    ['player', COMMON],
    ['spectator', COMMON],
  ])('%s', (role, expected) => {
    seed(role);
    render(<SimpleMenu />);
    openMenu();
    expect(rows()).toEqual(expected);
  });

  it.each<[string, string[]]>([
    ['lobby_settings', ['ThrowingOn', ...COMMON]],
    ['end_game', [...COMMON, 'End Session']],
  ])('follows %s alone', (permission, expected) => {
    allowed.only = [permission];
    seed('player');
    render(<SimpleMenu />);
    openMenu();
    expect(rows()).toEqual(expected);
  });

  it.each(['battle', 'scoring', 'reveal', 'discussion'])('offers End Session in %s', (phase) => {
    seed('host', phase);
    render(<SimpleMenu />);
    openMenu();
    expect(rows().at(-1)).toBe('End Session');
    expect(menu()!.querySelector('hr')).toBeTruthy();
  });

  it('has the menu button as its first element, without a wrapper', () => {
    seed('host');
    const { container } = render(<SimpleMenu />);
    expect(container.firstElementChild).toBe(button());
  });

  it('closes when the phase changes', async () => {
    seed('host');
    render(<SimpleMenu />);
    openMenu();
    act(() => seed('host', 'reveal'));
    await settle();
    expect(menu()).toBeNull();
  });
});

describe('SimpleMenu throwing', () => {
  it.each([[true, 'On'], [false, 'Off']])('shows its state (%s) and sends once per tap', (on, word) => {
    seed('host', 'battle', on);
    render(<SimpleMenu />);
    openMenu();
    const row = screen.getByRole('switch', { name: 'Throwing' });
    expect(row.getAttribute('aria-checked')).toBe(String(on));
    expect(within(row).getByText(word)).toBeTruthy();

    fireEvent.click(row);
    expect(emit).toHaveBeenCalledTimes(1);
    expect(emit).toHaveBeenCalledWith('update_estimation_settings', {
      estimationSettings: { scaleType: 'tshirt', throwingEnabled: !on },
    });
    expect(menu()).toBeTruthy();
  });
});

describe('SimpleMenu End Session', () => {
  it('asks first, and Cancel gives the focus back', async () => {
    seed('host');
    render(<SimpleMenu />);
    await askToEnd();
    expect(menu()).toBeNull();
    const question = screen.getByRole('alertdialog');
    expect(question.textContent).toContain(END_SESSION_MODAL.title);
    expect(question.textContent).toContain(END_SESSION_MODAL.body);
    fireEvent.click(within(question).getByRole('button', { name: 'Cancel' }));
    await settle();
    expect(emit).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(button());
  });

  it('ends the session after the confirm button', async () => {
    seed('host');
    render(<SimpleMenu />);
    await askToEnd();
    expect(emit).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'End Session' }));
    await settle();
    expect(emit).toHaveBeenCalledTimes(1);
    expect(emit).toHaveBeenCalledWith('abandon_quest');
  });

  it.each([
    ['the menu', openMenu, () => screen.getByRole('button', { name: 'Close' })],
    ['the question', askToEnd, () => screen.getByRole('button', { name: 'Cancel' })],
  ])('the second half of a double tap that closes %s presses nothing under it', async (_, show, closer) => {
    seed('host');
    const under = vi.fn();
    render(<><SimpleMenu /><button type="button" data-testid="under" onClick={under} /></>);
    await show();
    await act(async () => { await vi.advanceTimersByTimeAsync(DOUBLE_TAP_GUARD_MS); });
    fireEvent.click(closer(), { detail: 1 });
    fireEvent.click(screen.getByTestId('under'), { detail: 2 });
    expect(under).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(DOUBLE_TAP_GUARD_MS); });
    fireEvent.click(screen.getByTestId('under'), { detail: 1 });
    expect(under).toHaveBeenCalledTimes(1);
  });
});
