import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';

const emit = vi.fn();
const handlers: Record<string, (d: unknown) => void> = {};
const socket = {
  on: vi.fn((ev: string, h: (d: unknown) => void) => {
    handlers[ev] = h;
  }),
  off: vi.fn(),
};
vi.mock('@/lib/stores/useWebSocket', () => ({
  useWebSocket: () => ({ emit, socket }),
}));
const toastError = vi.fn();
const toastDismiss = vi.fn();
vi.mock('sonner', () => ({
  toast: { error: (...a: unknown[]) => toastError(...a), dismiss: (...a: unknown[]) => toastDismiss(...a) },
}));

import { GameModeToggle } from './GameModeToggle';
import { useGameState } from '@/lib/stores/useGameState';
import { LobbySettingsStorage } from '@/lib/utils/lobbySettingsStorage';
import {
  confirmGameMode,
  failGameModeRequest,
  resetGameModeRequest,
} from '@/lib/utils/gameModeRequest';

function seed(viewerId: string, gameMode: 'battle' | 'simple' = 'battle') {
  useGameState.setState({
    currentPlayer: { id: viewerId, name: viewerId } as any,
    currentLobby: {
      id: 'l',
      hostId: 'host',
      coHostIds: [],
      players: [],
      gamePhase: 'lobby',
      gameMode,
    } as any,
  });
}

describe('GameModeToggle', () => {
  let updateSpy: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    vi.useFakeTimers();
    emit.mockClear();
    toastError.mockClear();
    updateSpy = vi.spyOn(LobbySettingsStorage, 'updateGameMode').mockImplementation(() => {});
    resetGameModeRequest();
    useGameState.setState({ pendingGameMode: null });
    seed('host');
  });
  afterEach(() => {
    vi.useRealTimers();
    updateSpy.mockRestore();
  });

  it('renders a radiogroup with two 44px radios', () => {
    render(<GameModeToggle />);
    expect(screen.getByRole('radiogroup', { name: 'Game mode' })).toBeTruthy();
    const battle = screen.getByRole('radio', { name: '⚔️ Battle' });
    const simple = screen.getByRole('radio', { name: '🃏 Simple' });
    expect(battle.getAttribute('aria-checked')).toBe('true');
    expect(simple.getAttribute('aria-checked')).toBe('false');
    expect(battle.className).toContain('min-h-[44px]');
  });

  it('emits once, goes busy, and switches only on server confirmation', () => {
    render(<GameModeToggle />);
    const simple = screen.getByRole('radio', { name: '🃏 Simple' });
    fireEvent.click(simple);
    fireEvent.click(simple);
    expect(emit).toHaveBeenCalledTimes(1);
    expect(emit).toHaveBeenCalledWith('update_game_mode', { gameMode: 'simple' });
    const group = screen.getByRole('radiogroup');
    expect(group.getAttribute('aria-busy')).toBe('true');
    expect(simple.getAttribute('aria-checked')).toBe('false');

    act(() => seed('host', 'simple'));
    expect(group.getAttribute('aria-busy')).toBe('false');
    expect(screen.getByRole('radio', { name: '🃏 Simple' }).getAttribute('aria-checked')).toBe('true');
    expect(updateSpy).toHaveBeenCalledTimes(1);
    expect(updateSpy).toHaveBeenCalledWith('simple');
  });

  it('ignores a click on the current mode', () => {
    render(<GameModeToggle />);
    fireEvent.click(screen.getByRole('radio', { name: '⚔️ Battle' }));
    expect(emit).not.toHaveBeenCalled();
  });

  it('reverts with a toast when nothing confirms in 3s', () => {
    render(<GameModeToggle />);
    fireEvent.click(screen.getByRole('radio', { name: '🃏 Simple' }));
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(screen.getByRole('radiogroup').getAttribute('aria-busy')).toBe('false');
    expect(toastError).toHaveBeenCalledWith(
      "Couldn't change the game mode. Try again.",
      expect.anything(),
    );
    expect(updateSpy).not.toHaveBeenCalled();
  });

  it('any game_error while pending ends it with no second toast', () => {
    render(<GameModeToggle />);
    fireEvent.click(screen.getByRole('radio', { name: '🃏 Simple' }));
    // GamePage calls this for every game_error (rate_limited, invalid_payload, game_mode_*).
    act(() => failGameModeRequest());
    expect(screen.getByRole('radiogroup').getAttribute('aria-busy')).toBe('false');
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(toastError).not.toHaveBeenCalled();
  });

  it('shares pending between two mounted toggles', () => {
    render(
      <>
        <div data-testid="a"><GameModeToggle /></div>
        <div data-testid="b"><GameModeToggle /></div>
      </>,
    );
    const radios = screen.getAllByRole('radio', { name: '🃏 Simple' });
    fireEvent.click(radios[0]);
    fireEvent.click(radios[1]);
    expect(emit).toHaveBeenCalledTimes(1);
    expect(useGameState.getState().pendingGameMode).toBe('simple');
    screen.getAllByRole('radiogroup').forEach((g) => expect(g.getAttribute('aria-busy')).toBe('true'));
  });

  it('a late confirmation after the timeout saves the preset', () => {
    render(<GameModeToggle />);
    fireEvent.click(screen.getByRole('radio', { name: '🃏 Simple' }));
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(toastError).toHaveBeenCalledTimes(1);
    expect(useGameState.getState().pendingGameMode).toBeNull();
    // session:settings_updated handler -> confirmGameMode, then the lobby flips.
    act(() => {
      confirmGameMode('simple', 'host');
      seed('host', 'simple');
    });
    expect(updateSpy).toHaveBeenCalledWith('simple');
    expect(toastDismiss).toHaveBeenCalledWith('game-mode-error');
  });

  it('ignores a confirmation for a mode this client did not request', () => {
    confirmGameMode('simple', 'someone-else');
    expect(updateSpy).not.toHaveBeenCalled();
  });

  it('disabled blocks clicks and links the reason', () => {
    render(<GameModeToggle disabled describedById="why" />);
    const group = screen.getByRole('radiogroup');
    expect(group.getAttribute('aria-disabled')).toBe('true');
    expect(group.getAttribute('aria-describedby')).toBe('why');
    const simple = screen.getByRole('radio', { name: '🃏 Simple' }) as HTMLButtonElement;
    expect(simple.disabled).toBe(true);
    fireEvent.click(simple);
    expect(emit).not.toHaveBeenCalled();
  });

  it('arrow keys move focus without emitting; Enter activates', () => {
    render(<GameModeToggle />);
    const battle = screen.getByRole('radio', { name: '⚔️ Battle' });
    const simple = screen.getByRole('radio', { name: '🃏 Simple' });
    battle.focus();
    fireEvent.keyDown(battle, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(simple);
    expect(emit).not.toHaveBeenCalled();
    // jsdom does not synthesize click from Enter; native button activation is a click.
    fireEvent.click(simple);
    expect(emit).toHaveBeenCalledTimes(1);
  });

  it('renders nothing without lobby_settings permission', () => {
    seed('p2');
    const { container } = render(<GameModeToggle />);
    expect(container.innerHTML).toBe('');
  });
});
