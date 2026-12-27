import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import { useWebSocket } from '@/lib/stores/useWebSocket';
import { BattleMenu } from './BattleMenu';
import { createPhoneArena, PhoneArenaContext } from './phoneArena';

const phone = vi.hoisted(() => ({ on: false }));
vi.mock('@/hooks/use-is-mobile', () => ({ useIsMobile: () => phone.on }));
vi.mock('../TeamScoreboard', () => ({ TeamScoreboard: () => <p>scores</p> }));

const emit = vi.fn();
const sendEmote = vi.fn();

type Role = 'host' | 'cohost' | 'player' | 'spectator';

function seed(role: Role, phase = 'battle', lobby: Record<string, unknown> = {}) {
  const me = {
    id: role === 'host' || role === 'spectator' ? 'h' : 'p',
    name: 'Me',
    avatar: 'wizard',
    team: role === 'spectator' ? 'spectators' : 'developers',
  };
  useGameState.setState({
    currentPlayer: me as any,
    currentLobby: {
      id: 'L1',
      hostId: role === 'spectator' ? 'x' : 'h',
      coHostIds: role === 'cohost' ? ['p'] : [],
      players: [me],
      gamePhase: phase,
      ...lobby,
    } as any,
  });
}

function show() {
  const arena = createPhoneArena(() => {});
  arena.sendEmote.current = sendEmote;
  return render(
    <PhoneArenaContext.Provider value={arena}>
      <BattleMenu />
    </PhoneArenaContext.Provider>,
  );
}

const button = () => screen.getByTestId('menu-button');
const openMenu = () => fireEvent.click(button());
const rows = () =>
  within(screen.getByRole('dialog', { name: 'Menu' }))
    .getAllByRole('button')
    .map(b => b.textContent)
    .filter(name => name !== 'Close');
/** Lets the menu give focus back and the row's action run. */
const settle = () => act(async () => { await vi.runOnlyPendingTimersAsync(); });
const choose = async (name: string) => {
  openMenu();
  fireEvent.click(screen.getByRole('button', { name }));
  await settle();
  await settle();
};

const COMMON = ['Sound on', 'Settings', 'Replay tutorial', 'Reset all hints'];
// Read after the fake clock is in, so a slow run cannot change the number.
const timer = () => ({ isActive: true, startedAt: Date.now(), durationMs: 252_000 });

beforeEach(() => {
  vi.useFakeTimers();
  emit.mockClear();
  sendEmote.mockClear();
  useWebSocket.setState({ emit } as any);
});
afterEach(() => {
  act(() => {
    vi.runOnlyPendingTimers();
  });
  vi.useRealTimers();
});

describe('BattleMenu rows', () => {
  const cases: Array<[Role, string, string[]]> = [
    ['host', 'battle', ['Emote', ...COMMON, 'Abandon Quest']],
    ['cohost', 'battle', ['Emote', ...COMMON, 'Abandon Quest']],
    ['player', 'battle', ['Emote', ...COMMON]],
    ['spectator', 'battle', ['Emote', ...COMMON]],
    ['host', 'discussion', [...COMMON, 'Abandon Quest']],
    ['cohost', 'discussion', [...COMMON, 'Abandon Quest']],
    ['player', 'discussion', COMMON],
    ['spectator', 'discussion', COMMON],
  ];
  it.each(cases)('%s in %s', (role, phase, expected) => {
    seed(role, phase);
    show();
    openMenu();
    expect(rows()).toEqual(expected);
  });

  it('adds Team Stats when there is a team competition', async () => {
    seed('player', 'battle', { teamCompetition: {} });
    show();
    openMenu();
    expect(rows().slice(0, 2)).toEqual(['Emote', 'Team Stats']);
    fireEvent.click(screen.getByRole('button', { name: 'Team Stats' }));
    await settle();
    await settle();
    expect(screen.getByRole('dialog', { name: /Team Competition/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await settle();
    expect(document.activeElement).toBe(button());
  });

  it('shows the voting time only while the timer runs', () => {
    seed('player', 'battle', { currentTimer: timer(), timerSettings: { enabled: true } });
    show();
    openMenu();
    expect(screen.getByText('Voting time left 4:12')).toBeTruthy();
  });

  it('shows no voting time with the timer off', () => {
    seed('player', 'battle', { currentTimer: timer(), timerSettings: { enabled: false } });
    show();
    openMenu();
    expect(screen.queryByText(/Voting time left/)).toBeNull();
  });

  it('closes when the phase changes', () => {
    seed('player');
    show();
    openMenu();
    act(() => seed('player', 'discussion'));
    expect(screen.queryByRole('dialog', { name: 'Menu' })).toBeNull();
  });
});

describe('BattleMenu actions', () => {
  it('sends an emote and gives focus back to the menu button', async () => {
    seed('player');
    show();
    await choose('Emote');
    const input = screen.getByLabelText('Your Message:');
    fireEvent.change(input, { target: { value: ' hello ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Say It!' }));
    await settle();
    expect(sendEmote).toHaveBeenCalledWith('hello');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(button());
  });

  it.each([
    [true, true],
    [false, false],
  ])('makes the emote input 16px on a phone only (phone: %s)', async (mobile, large) => {
    phone.on = mobile;
    seed('player');
    show();
    await choose('Emote');
    expect(screen.getByLabelText('Your Message:').classList.contains('text-base')).toBe(large);
    phone.on = false;
  });

  it('abandons only after the confirm', async () => {
    seed('host');
    show();
    await choose('Abandon Quest');
    expect(emit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await settle();
    expect(emit).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(button());

    await choose('Abandon Quest');
    const confirm = screen.getByRole('alertdialog');
    fireEvent.click(within(confirm).getByRole('button', { name: 'Abandon Quest' }));
    await settle();
    expect(emit).toHaveBeenCalledWith('abandon_quest');
    expect(document.activeElement).toBe(button());
  });
});
