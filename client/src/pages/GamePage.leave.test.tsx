import { act, fireEvent, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import { PlayerNameStorage } from '@/lib/utils/playerNameStorage';
import GamePage from './GamePage';

// WR-01: the Leave Game flow must never re-join the lobby, even when a phase
// change unmounts the end screen while the data-router navigation is pending.

const { mockEmit, mockReconnect, mockSocket } = vi.hoisted(() => ({
  mockEmit: vi.fn(),
  mockReconnect: vi.fn(() => true),
  mockSocket: { on: () => {}, off: () => {}, connected: true },
}));

vi.mock('@/lib/stores/useWebSocket', () => {
  const api = {
    socket: mockSocket,
    emit: mockEmit,
    reconnectToLobby: mockReconnect,
    getReconnectToken: () => null,
    clearReconnectionState: vi.fn(),
  };
  const useWebSocket: any = (selector?: (s: typeof api) => unknown) => (selector ? selector(api) : api);
  useWebSocket.getState = () => ({ ...api, lastLobbySnapshot: null });
  useWebSocket.setState = vi.fn();
  return { useWebSocket };
});
vi.mock('@/lib/stores/useAudio', () => ({
  useAudio: (selector?: (s: any) => unknown) => { const api = { fadeOutMenuMusic: vi.fn() }; return selector ? selector(api) : api; },
}));
vi.mock('@/components/tutorial/TutorialOverlay', () => ({ TutorialOverlay: () => null }));
vi.mock('@/components/ui/YoutubeAudioPlayer', () => ({ YoutubeAudioPlayer: () => null }));
vi.mock('@/components/seo/PageMeta', () => ({ PageMeta: () => null }));
vi.mock('@/components/game/BattleScreen', () => ({ BattleScreen: () => <div data-testid="battle-screen" /> }));
vi.mock('@/components/game/Lobby', () => ({ Lobby: () => <div data-testid="lobby" /> }));
vi.mock('@/components/game/AvatarSelection', () => ({ AvatarSelection: () => <div data-testid="avatar" /> }));
vi.mock('@/components/game/endScreens/battleSlots', () => ({
  BattleTicketArt: () => null,
  BattleTicketHeadline: () => null,
  BattleVictoryArt: () => null,
  BattleVictoryHeadline: () => null,
  BattleVictorySubhead: () => null,
  BattleReport: () => null,
  BattleDefeatArt: () => null,
  BattleDefeatHeadline: () => null,
}));
vi.mock('@/components/game/endScreens/TicketCompleteScreen', () => ({ TicketCompleteScreen: () => null }));
vi.mock('@/components/game/endScreens/GameOverScreen', () => ({ GameOverScreen: () => null }));
vi.mock('@/components/game/endScreens/VictoryScreen', async () => {
  const { useLeaveGame } = await import('@/components/game/endScreens/useLeaveGame');
  return {
    VictoryScreen: () => {
      const { leave } = useLeaveGame();
      return (
        <button data-testid="victory-screen" onClick={leave}>
          Leave Game
        </button>
      );
    },
  };
});

const lobby = (gamePhase: string) =>
  ({ id: 'ABC123', gamePhase, tickets: [], completedTickets: [], players: [] }) as any;

function renderWithPendingHome() {
  let resolveHome!: () => void;
  const homeLoaded = new Promise<null>((resolve) => {
    resolveHome = () => resolve(null);
  });
  const router = createMemoryRouter(
    [
      { path: '/game/:lobbyId', element: <GamePage /> },
      // The real index route has a loader, so navigate('/') goes through a
      // `loading` state; keep it pending to hold the window open.
      { path: '/', loader: () => homeLoaded, element: <div>home</div> },
      { path: '/other', element: <div>other</div> },
    ],
    { initialEntries: ['/game/ABC123'] },
  );
  render(<RouterProvider router={router} />);
  return { router, resolveHome };
}

const joinCalls = () => mockEmit.mock.calls.filter((c) => c[0] === 'join_lobby');

describe('GamePage leave flow (WR-01)', () => {
  beforeEach(() => {
    mockEmit.mockClear();
    mockReconnect.mockClear();
    PlayerNameStorage.saveName('Alice');
    useGameState.setState({
      currentLobby: lobby('victory'),
      currentPlayer: { id: 'p1', hasSelectedAvatar: true, isHost: false } as any,
      isBattleUnmounting: false,
      isLeavingLobby: false,
    });
  });

  afterEach(() => {
    localStorage.clear();
    useGameState.getState().clearAll();
  });

  it('does not re-join when the phase changes and the store empties before navigation commits', async () => {
    const { router, resolveHome } = renderWithPendingHome();
    fireEvent.click(await screen.findByTestId('victory-screen'));

    expect(mockEmit.mock.calls.filter((c) => c[0] === 'leave_lobby')).toHaveLength(1);
    expect(useGameState.getState().isLeavingLobby).toBe(true);
    expect(router.state.navigation.state).toBe('loading');

    // Host returns everyone to the lobby: the end screen unmounts, GamePage stays.
    act(() => useGameState.setState({ currentLobby: lobby('lobby') }));
    await screen.findByTestId('lobby');
    expect(screen.queryByTestId('victory-screen')).toBeNull();
    // Even an emptied store must not trigger the auto-join while leaving.
    act(() => useGameState.setState({ currentLobby: null }));

    expect(joinCalls()).toHaveLength(0);
    expect(mockReconnect).not.toHaveBeenCalled();

    await act(async () => resolveHome());
    await screen.findByText('home');
    expect(useGameState.getState().currentLobby).toBeNull();
    expect(useGameState.getState().isLeavingLobby).toBe(false);
    expect(joinCalls()).toHaveLength(0);
  });

  it('still auto-joins an empty store when the player is not leaving', async () => {
    useGameState.setState({ currentLobby: null });
    renderWithPendingHome();
    await vi.waitFor(() => expect(joinCalls()).toHaveLength(1));
    expect(joinCalls()[0][1]).toEqual({ lobbyId: 'ABC123', playerName: 'Alice' });
  });

  it('does not clear the store when GamePage unmounts without a leave', async () => {
    const { router } = renderWithPendingHome();
    await screen.findByTestId('victory-screen');
    await act(async () => {
      await router.navigate('/other');
    });
    await screen.findByText('other');
    expect(useGameState.getState().currentLobby).not.toBeNull();
  });
});
