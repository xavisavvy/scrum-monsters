import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Lobby, Player } from '@shared/gameEvents';
import { useGameState } from '@/lib/stores/useGameState';
import { useThrowPrefs } from '@/lib/settings/throwPrefs';

const socket = vi.hoisted(() => ({ emit: vi.fn(), isConnected: true }));
const toastError = vi.hoisted(() => vi.fn());

vi.mock('@/lib/stores/useWebSocket', () => ({
  useWebSocket: (selector?: (s: unknown) => unknown) => (selector ? selector(socket) : socket),
}));
vi.mock('sonner', () => ({ toast: { error: toastError } }));

import { ThrowPicker } from './ThrowPicker';
import { useThrowStore } from './throwStore';

const ITEMS = ['tomato', 'pie', 'snowball', 'mug'];

type PlayerPatch = Partial<Player>;

function seed({
  me = {},
  sam = {},
  lobby = {},
  current = {},
}: {
  me?: PlayerPatch;
  sam?: PlayerPatch;
  lobby?: Partial<Lobby>;
  /** Extra fields on useGameState.currentPlayer only; the picker must ignore them. */
  current?: PlayerPatch;
} = {}) {
  const viewer = { id: 'me', name: 'Me', team: 'developers', hasSubmittedScore: true, ...me };
  const target = { id: 's', name: 'Sam', team: 'qa', hasSubmittedScore: true, ...sam };
  useGameState.setState({
    currentPlayer: { ...viewer, ...current } as any,
    currentLobby: {
      id: 'L1',
      gamePhase: 'battle',
      players: [viewer, target],
      offlinePlayerIds: [],
      ...lobby,
    } as any,
  });
}

const button = (item: string) => screen.getByRole('button', { name: `Throw ${item} at Sam` });
const buttons = () => ITEMS.map(button);

function expectReady() {
  for (const b of buttons()) {
    expect(b.getAttribute('aria-disabled')).toBeNull();
    expect(b.getAttribute('aria-describedby')).toBeNull();
    expect(b.className).not.toContain('opacity-50');
  }
}

function expectGreyed(reason: string) {
  const line = screen.getByText(reason);
  for (const b of buttons()) {
    expect(b.getAttribute('aria-disabled')).toBe('true');
    // aria-disabled, never disabled, so focus stays where it is.
    expect(b.hasAttribute('disabled')).toBe(false);
    expect(b.getAttribute('aria-describedby')).toBe(line.id);
    expect(b.className).toContain('opacity-50');
    expect(b.className).toContain('cursor-not-allowed');
  }
}

const onThrown = vi.fn();
const picker = () => render(<ThrowPicker targetId="s" onThrown={onThrown} />);

beforeEach(() => {
  socket.emit.mockReset();
  socket.isConnected = true;
  toastError.mockReset();
  onThrown.mockReset();
  useThrowStore.getState().reset();
  useThrowPrefs.setState({ hintDismissed: false });
  seed();
});

afterEach(() => {
  useThrowStore.getState().reset();
  vi.useRealTimers();
});

describe('ThrowPicker', () => {
  it('offers tomato, pie, snowball and mug in that order, as a group', () => {
    picker();
    const all = screen.getAllByRole('button');
    expect(all.map((b) => b.getAttribute('aria-label'))).toEqual(
      ITEMS.map((i) => `Throw ${i} at Sam`),
    );
    expect(all.map((b) => b.getAttribute('title'))).toEqual(['Tomato', 'Pie', 'Snowball', 'Mug']);
    for (const b of all) {
      expect(b.getAttribute('type')).toBe('button');
      expect(b.className).toContain('h-11');
      expect(b.className).toContain('w-11');
      expect(b.querySelector('svg')!.getAttribute('width')).toBe('24');
    }
    expect(screen.getByRole('group').className).toContain('gap-2');
  });

  it('a ready click throws once, starts the cooldown, dismisses the hint and reports it', () => {
    picker();
    expectReady();
    fireEvent.click(button('pie'));
    fireEvent.click(button('pie'));
    expect(socket.emit).toHaveBeenCalledTimes(1);
    expect(socket.emit).toHaveBeenCalledWith('throw_item', { targetId: 's', throwableId: 'pie' });
    expect(Object.keys(socket.emit.mock.calls[0][1])).toEqual(['targetId', 'throwableId']);
    expect(useThrowStore.getState().coolingDown).toBe(true);
    expect(useThrowPrefs.getState().hintDismissed).toBe(true);
    expect(onThrown).toHaveBeenCalledTimes(1);
  });

  it('keeps an empty reason line so the buttons never move', () => {
    const { container } = picker();
    const line = container.querySelector('p')!;
    expect(line.textContent).toBe('');
    expect(line.className).toContain('min-h-[18px]');
  });

  it.each([
    ['Throwing is off', { lobby: { estimationSettings: { throwingEnabled: false } as any } }],
    ['Cards flipping', { lobby: { gamePhase: 'reveal' as any } }],
    ['Vote to throw', { me: { hasSubmittedScore: false } }],
    ['Away', { lobby: { offlinePlayerIds: ['s'] } }],
    ['Still voting', { sam: { hasSubmittedScore: false } }],
  ])('greys all four with "%s", and clicks do nothing', (reason, patch) => {
    seed(patch);
    picker();
    expectGreyed(reason);
    buttons().forEach((b) => fireEvent.click(b));
    expect(socket.emit).not.toHaveBeenCalled();
    expect(onThrown).not.toHaveBeenCalled();
    expect(useThrowStore.getState().coolingDown).toBe(false);
    expect(useThrowPrefs.getState().hintDismissed).toBe(false);
  });

  it('greys all four with "One moment…" while the cooldown runs', () => {
    vi.useFakeTimers();
    useThrowStore.getState().startCooldown();
    picker();
    expectGreyed('One moment…');
    fireEvent.click(button('mug'));
    expect(socket.emit).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(2000));
    expectReady();
  });

  it('updates while open: the target votes, the countdown starts, the host switches off', () => {
    seed({ sam: { hasSubmittedScore: false } });
    picker();
    expectGreyed('Still voting');
    act(() => seed());
    expectReady();
    act(() => seed({ lobby: { revealCountdown: {} as any } }));
    expectGreyed('Cards flipping');
    act(() => seed({ lobby: { estimationSettings: { throwingEnabled: false } as any } }));
    expectGreyed('Throwing is off');
  });

  it('greys for the flip lock and clears itself', () => {
    vi.useFakeTimers();
    seed({ lobby: { gamePhase: 'discussion' } });
    picker();
    act(() => useThrowStore.getState().lockForFlip());
    expectGreyed('Cards flipping');
    act(() => void vi.advanceTimersByTime(1500));
    expectReady();
  });

  it('allows a target who first voted in discussion', () => {
    seed({
      lobby: { gamePhase: 'discussion' },
      sam: { hasSubmittedScore: false, currentScore: 5 },
    });
    picker();
    expectReady();
  });

  it('lets a spectator who has not voted throw', () => {
    seed({ me: { team: 'spectators', hasSubmittedScore: false } });
    picker();
    expectReady();
    fireEvent.click(button('tomato'));
    expect(socket.emit).toHaveBeenCalledTimes(1);
  });

  it("is ready when the lobby says voted, even if currentPlayer says otherwise", () => {
    seed({ current: { hasSubmittedScore: false, currentScore: undefined } });
    picker();
    expectReady();
  });

  it("is greyed when the lobby says unvoted, even if currentPlayer says voted", () => {
    seed({
      me: { hasSubmittedScore: false },
      current: { hasSubmittedScore: true, currentScore: 8 },
    });
    picker();
    expectGreyed('Vote to throw');
  });

  it.each(['me', 's'])('renders nothing when %s is not in the lobby list', (missing) => {
    const lobby = useGameState.getState().currentLobby!;
    useGameState.setState({
      currentLobby: { ...lobby, players: lobby.players.filter((p) => p.id !== missing) },
    });
    const { container } = picker();
    expect(container.firstChild).toBeNull();
  });

  it('says so and stays open when disconnected', () => {
    socket.isConnected = false;
    picker();
    fireEvent.click(button('snowball'));
    expect(socket.emit).not.toHaveBeenCalled();
    expect(onThrown).not.toHaveBeenCalled();
    expect(useThrowStore.getState().coolingDown).toBe(false);
    expect(toastError).toHaveBeenCalledWith(
      "Couldn't throw that. Check your connection and try again.",
    );
  });

  it('moves between the four buttons with Left and Right, and wraps', () => {
    picker();
    const press = (key: string) => fireEvent.keyDown(document.activeElement!, { key });
    button('tomato').focus();
    press('ArrowRight');
    expect(document.activeElement).toBe(button('pie'));
    press('ArrowLeft');
    press('ArrowLeft');
    expect(document.activeElement).toBe(button('mug'));
    press('ArrowRight');
    expect(document.activeElement).toBe(button('tomato'));
    expect(socket.emit).not.toHaveBeenCalled();
  });
});
